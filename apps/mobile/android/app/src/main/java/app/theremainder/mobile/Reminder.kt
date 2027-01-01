package app.theremainder.mobile

import android.app.*
import android.content.*
import android.media.AudioAttributes
import android.media.RingtoneManager
import android.net.Uri
import android.os.*
import android.provider.Settings
import androidx.core.app.NotificationCompat
import androidx.work.*
import com.facebook.react.ReactPackage
import com.facebook.react.bridge.*
import com.facebook.react.uimanager.ViewManager
import org.json.JSONObject
import java.util.Calendar
import java.util.TimeZone
import java.util.concurrent.TimeUnit

class ReminderPackage : ReactPackage {
    override fun createNativeModules(reactContext: ReactApplicationContext): List<NativeModule> = listOf(Reminder(reactContext))
    override fun createViewManagers(reactContext: ReactApplicationContext): List<ViewManager<*, *>> = emptyList()
}

class Reminder(private val ctx: ReactApplicationContext) : ReactContextBaseJavaModule(ctx) {
    override fun getName() = "Remainder"

    @ReactMethod fun deliveryTest(start: Boolean, promise: Promise) {
        Handler(Looper.getMainLooper()).post {
            val c = ctx.applicationContext
            cancelTest(c)
            if(!start) {
                promise.resolve(null)
                return@post
            }
            val activity = ctx.currentActivity
            runCatching {
                check(activity != null && state(c).contains("snapshot")) { "Open the dashboard first." }
                check(exact(c) && Settings.canDrawOverlays(c) && c.getSystemService(NotificationManager::class.java).areNotificationsEnabled()) { "Allow notifications, overlays and alarms first." }
                planTest(c,System.currentTimeMillis()+30000,1)
                activity.finishAndRemoveTask()
                promise.resolve(null)
            }.onFailure {
                cancelTest(c)
                promise.reject("TEST_FAILED",it.message,it)
            }
        }
    }
    @ReactMethod fun preview(alarm: Boolean) {
        Handler(Looper.getMainLooper()).post {
            val c = ctx.applicationContext
            val o = JSONObject(state(c).getString("snapshot",null) ?: return@post)
            val sample = listOf("LeetCode","Codeforces","GitHub","Monkeytype").mapIndexed { i,name ->
                JSONObject().put("done",i>=2).put("name",name).put("url","remainder://today")
            }
            o.put("testLabel","Preview").put("testNotification",93)
            if (alarm) {
                val nm = c.getSystemService(NotificationManager::class.java)
                if (!nm.areNotificationsEnabled()) return@post
                val shown = Pill.show(c,o,sample,sample.take(2),true)
                val channel = alarmChannel(c,o,shown)
                nm.notify(93, NotificationCompat.Builder(c,channel)
                    .setContentTitle("Practice alarm test").setSmallIcon(R.drawable.ic_reminder)
                    .setCategory(NotificationCompat.CATEGORY_ALARM).setPriority(NotificationCompat.PRIORITY_HIGH)
                    .setTimeoutAfter(5000).setAutoCancel(true).setContentIntent(home(c)).build())
            } else if (Settings.canDrawOverlays(c) && Build.VERSION.SDK_INT >= 26) {
                Pill.show(c,o,sample,sample.take(2))
            } else settings("overlay")
        }
    }

    @ReactMethod fun update(payload: String) {
        Handler(Looper.getMainLooper()).post {
            val snapshot = JSONObject(payload)
            val prefs = state(ctx)
            prefs.edit().putString("snapshot", payload).apply()
            val verified = snapshot.optLong("verifiedAt")
            if(verified>0) prefs.edit().putLong("verified",verified).apply()
            if (!prefs.getBoolean("timerMigrated",false)) {
                WorkManager.getInstance(ctx).cancelUniqueWork("reconcile")
                prefs.edit().putBoolean("timerMigrated",true).apply()
            }
            reconcile(ctx.applicationContext)
        }
    }

    @ReactMethod fun diagnostics(promise: Promise) {
        val enabled = ctx.getSystemService(NotificationManager::class.java).areNotificationsEnabled()
        val battery = ctx.getSystemService(PowerManager::class.java).isIgnoringBatteryOptimizations(ctx.packageName)
        promise.resolve("Notifications: $enabled\nOverlay: ${Settings.canDrawOverlays(ctx)}\nExact timing: ${exact(ctx)}\nBattery unrestricted: $battery\nLast background check: ${state(ctx).getLong("verified",0).let { if(it>0) java.util.Date(it).toString() else "Waiting" }}")
    }

    @ReactMethod fun settings(kind: String) {
        val uri = Uri.parse("package:" + ctx.packageName)
        val intent = when {
            kind == "overlay" -> Intent(Settings.ACTION_MANAGE_OVERLAY_PERMISSION, uri)
            kind == "exact" && Build.VERSION.SDK_INT >= 31 -> Intent(Settings.ACTION_REQUEST_SCHEDULE_EXACT_ALARM, uri)
            kind == "sound" && Build.VERSION.SDK_INT >= 26 -> Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE,ctx.packageName)
            else -> Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, uri)
        }
        runCatching { ctx.startActivity(intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)) }
    }
}

class ReminderWork(ctx: Context, params: WorkerParameters) : Worker(ctx, params) {
    override fun doWork(): Result {
        Handler(Looper.getMainLooper()).post { reconcile(applicationContext) }
        return Result.success()
    }
}

class ReminderReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        when(intent.action) {
            CHECK -> { deliverTest(context.applicationContext); return }
            CANCEL_CHECK -> { cancelTest(context.applicationContext); return }
        }
        val prefs = state(context)
        val day = JSONObject(prefs.getString("snapshot","{}")!!).optString("day")
        val action = intent.action.orEmpty()
        if(action=="snoozeCard") {
            prefs.edit().putLong("hidden",System.currentTimeMillis()+Policy.interval).apply()
            Pill.hide()
        }
        if(action=="stop" || action.startsWith("snooze:")) Pill.hide()
        if (action == "stop") prefs.edit().putString("stop",day).apply()
        if (action.startsWith("snooze:")) {
            val mins = action.substringAfter(':').toLongOrNull() ?: return
            prefs.edit().putLong("ring", Policy.nextRing(System.currentTimeMillis(),mins,JSONObject(prefs.getString("snapshot","{}")!!).optLong("end"))).apply()
        }
        if (action == "stop" || action.startsWith("snooze:")) context.getSystemService(NotificationManager::class.java).cancel(92)
        if(action=="dismiss") context.getSystemService(NotificationManager::class.java).cancel(94)
        reconcile(context.applicationContext,action=="refresh")
    }
}

internal fun state(c: Context) = c.getSharedPreferences("reminder", Context.MODE_PRIVATE)
private fun exact(c: Context) = Build.VERSION.SDK_INT < 31 || c.getSystemService(AlarmManager::class.java).canScheduleExactAlarms()
private const val flags = PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
internal fun action(c: Context, value: String) = PendingIntent.getBroadcast(c,0,Intent(c,ReminderReceiver::class.java).setAction(value),flags)
internal fun home(c: Context) = PendingIntent.getActivity(c,0,Intent(c,MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP),flags)
internal fun openGoal(c: Context, goal: JSONObject): PendingIntent {
    val uri = Uri.parse(goal.getString("url"))
    if (uri.scheme != "https") return home(c)
    return PendingIntent.getActivity(c,1,Intent(Intent.ACTION_VIEW,uri),flags)
}

internal fun reconcile(c: Context, force: Boolean = false) {
    val prefs = state(c)
    val o = JSONObject(prefs.getString("snapshot",null) ?: return)
    val alarms = c.getSystemService(AlarmManager::class.java)
    val nm = c.getSystemService(NotificationManager::class.java)
    val tick = action(c,"tick")
    alarms.cancel(tick)
    val now = System.currentTimeMillis()
    val calendar = Calendar.getInstance(TimeZone.getTimeZone(o.getString("zone")))
    val zone = calendar.timeZone
    val day = java.text.SimpleDateFormat("yyyy-MM-dd",java.util.Locale.US).apply { timeZone = zone }.format(calendar.time)
    val list = o.getJSONArray("goals")
    val goals = (0 until list.length()).map { list.getJSONObject(it) }
    if (o.getString("day") != day) {
        goals.forEach { it.put("done",false) }
        o.put("day",day)
        val tomorrow = calendar.clone() as Calendar
        tomorrow.add(Calendar.DAY_OF_MONTH,1)
        tomorrow.set(Calendar.HOUR_OF_DAY,0)
        tomorrow.set(Calendar.MINUTE,0)
        tomorrow.set(Calendar.SECOND,0)
        tomorrow.set(Calendar.MILLISECOND,0)
        o.put("end",tomorrow.timeInMillis)
        prefs.edit().putString("snapshot",o.toString()).remove("ring").remove("stop").remove("hidden").remove("shown").remove("verified").remove("requested").apply()
        nm.cancel(91); nm.cancel(92); Pill.hide()
    }
    val end = o.getLong("end")
    val left = goals.filterNot { it.getBoolean("done") }
    PracticeWidget.render(c,goals.size-left.size,goals.size)
    val rest = o.getJSONArray("rest")
    val skip = o.getBoolean("vacation") || (0 until rest.length()).any { rest.getInt(it) == calendar.get(Calendar.DAY_OF_WEEK)-1 }
    val pause = o.getLong("pause")
    fun arm(time: Long, precise: Boolean = false) {
        if (time <= now) return
        if (precise && exact(c)) {
            try { alarms.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP,time,tick);return }
            catch (_: SecurityException) { /* special access revoked */ }
        }
        alarms.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP,time,tick)
    }
    val enabled = listOf("notify","float","alarm").any { o.getBoolean(it) }
    val allowed = nm.areNotificationsEnabled()
    fun clear() {
        nm.cancel(91); nm.cancel(92); nm.cancel(94); Pill.hide()
    }
    fun at(m:Int):Long = (calendar.clone() as Calendar).apply {
        set(Calendar.HOUR_OF_DAY,m/60);set(Calendar.MINUTE,m%60);set(Calendar.SECOND,0);set(Calendar.MILLISECOND,0)
    }.timeInMillis
    val times = (0..2).map { i -> at(o.getJSONArray("minutes").getInt(i)) }
    if (left.isEmpty() || skip || pause>now || now<times[0]) {
        clear()
        WorkManager.getInstance(c).cancelUniqueWork("practice-backup")
        if (goals.isNotEmpty() && !o.getBoolean("vacation")) {
            val next = when {
                left.isEmpty() || skip -> end
                pause>now -> minOf(end,maxOf(pause,times[0]))
                else -> times[0]
            }
            arm(next, enabled && allowed && next<end)
        }
        return
    }
    val slot = Policy.slot(now,times[0])
    val nextCheck = Policy.nextCheck(now,times[0],end,left.size)
    val from = at(o.optInt("quietStart"))
    val until = at(o.optInt("quietEnd"))
    val quiet = (from<until && now>=from && now<until) || (from>until && (now>=from || now<until))
    val display = enabled && allowed && !quiet
    val precise = display && (o.getBoolean("notify") || nextCheck>=times[1] && o.getBoolean("float") || nextCheck>=times[2] && o.getBoolean("alarm"))
    var next = (times.filter { it>now } + nextCheck).min()
    if(from!=until) {
        if(from>now) next=minOf(next,from)
        if(until>now) next=minOf(next,until)
    }
    // With inexact alarms Android may batch ticks. A delayed worker can update the notification sooner.
    if (!precise || !exact(c)) {
        val backup = OneTimeWorkRequestBuilder<ReminderWork>()
            .setInitialDelay((next-now).coerceAtLeast(1),TimeUnit.MILLISECONDS).build()
        val work = WorkManager.getInstance(c)
        if(prefs.getLong("backup",0)!=next) {
            prefs.edit().putLong("backup",next).apply()
            work.enqueueUniqueWork("practice-backup", ExistingWorkPolicy.REPLACE, backup)
        }
    }
    val checked = prefs.getLong("verified",0)
    val requested = prefs.getLong("requested",0)
    if(goals.any { it.optBoolean("automatic",true) } && (force || checked<slot) && (force || requested<slot || requested>now)) {
        prefs.edit().putLong("requested",now).apply()
        val work = OneTimeWorkRequestBuilder<PracticeCheck>()
            .setInputData(workDataOf("force" to force)).build()
        WorkManager.getInstance(c).enqueueUniqueWork("practice-check", ExistingWorkPolicy.KEEP,work)
        // Keep the next wakeup armed even if Android kills the process during a network call.
        arm(next,precise)
        Handler(Looper.getMainLooper()).postDelayed({reconcile(c)},45000)
        return
    }
    if(!display) {
        clear()
        arm(next)
        return
    }
    if(checked<slot && requested>=slot && now-requested<44000) {
        arm(next,precise)
        return
    }
    var alarmId=alarmChannel(c,o)
    val names = left.joinToString { it.getString("name") }
    val done = goals.size-left.size
    fun notice(channel:String) = NotificationCompat.Builder(c,channel)
        .setSmallIcon(R.drawable.ic_reminder).setContentTitle("$done of ${goals.size} complete · ${left.size} remaining")
        .setContentText(names).setStyle(NotificationCompat.BigTextStyle().bigText(names))
        .setContentIntent(home(c)).setVisibility(NotificationCompat.VISIBILITY_PRIVATE)
        .setTimeoutAfter((end-now).coerceAtLeast(1))
    val active = o.getBoolean("alarm") && prefs.getString("stop","") != day
    val ring = prefs.getLong("ring",0)
    val alarmStage = now>=times[2] && o.getBoolean("alarm")
    val ringing = Policy.shouldRing(now,times[2],end,ring,!active,left.size)
    val floating = now>=times[1] && o.getBoolean("float")
    if (!floating || (alarmStage && !active)) {
        Pill.hide(); nm.cancel(94)
    } else if (alarmStage) {
        nm.cancel(94)
        if (ringing && Pill.show(c,o,goals,left,true)) alarmId=alarmChannel(c,o,true)
    } else if (prefs.getLong("shown",0)!=slot && prefs.getLong("hidden",0)<=now) {
        prefs.edit().putLong("shown",slot).apply()
        if(!Pill.show(c,o,goals,left)) {
            nm.notify(94,notice("evening").setOngoing(false).setAutoCancel(true)
                .setPriority(NotificationCompat.PRIORITY_HIGH).setTimeoutAfter(minOf(Policy.interval,end-now))
                .addAction(0,"Dismiss",action(c,"dismiss")).build())
        }
    }
    if(floating && !alarmStage && prefs.getLong("hidden",0)>now) next=minOf(next,prefs.getLong("hidden",0))
    if (Policy.showProgress(now,times[0],o.getBoolean("notify"),floating,allowed)) {
        nm.notify(91,notice("progress").setOngoing(true).setOnlyAlertOnce(true).setProgress(goals.size,done,false)
            .addAction(0,"Dashboard",home(c)).addAction(0,"Practise",openGoal(c,left.first())).addAction(0,"Refresh",action(c,"refresh")).build())
    } else nm.cancel(91)
    if (active && alarmStage) {
        if (ringing) {
            val alarm = notice(alarmId).setCategory(NotificationCompat.CATEGORY_ALARM).setPriority(NotificationCompat.PRIORITY_HIGH)
                .setTimeoutAfter(minOf(20000L,end-now))
                .setContentIntent(openGoal(c,left.first())).addAction(0,"Stop tonight",action(c,"stop"))
            o.getString("snooze").split(",").take(2).forEach { alarm.addAction(0,"$it min",action(c,"snooze:$it")) }
            nm.notify(92,alarm.build())
            val repeat = o.getLong("repeat")
            val due = if(repeat==5L) nextCheck else Policy.nextRing(now,repeat,end)
            prefs.edit().putLong("ring",due).apply()
            next=minOf(next,due)
        } else if(ring>now) next=minOf(next,ring)
    } else nm.cancel(92)
    arm(next,precise)
}

private fun alarmChannel(c: Context, o: JSONObject, cardVisible: Boolean = false): String {
    val nm=c.getSystemService(NotificationManager::class.java)
    val channel=if(o.getBoolean("vibrate")) "alarm-vibration" else "alarm"
    if(Build.VERSION.SDK_INT>=26) {
        nm.createNotificationChannel(NotificationChannel("evening","Evening check-in",NotificationManager.IMPORTANCE_HIGH).apply {
            setSound(null,null)
            enableVibration(false)
        })
        nm.createNotificationChannel(NotificationChannel("progress","Daily progress",NotificationManager.IMPORTANCE_LOW))
        nm.createNotificationChannel(NotificationChannel(channel,"Practice alarm" + if(o.getBoolean("vibrate")) " + vibration" else "",NotificationManager.IMPORTANCE_HIGH).apply {
            enableVibration(o.getBoolean("vibrate"))
            setSound(RingtoneManager.getDefaultUri(RingtoneManager.TYPE_ALARM),AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_ALARM).build())
        })
        // The card already supplies the visual alert. A heads-up notification would obscure it.
        val base=nm.getNotificationChannel(channel)
        if(cardVisible && base!=null && base.importance>NotificationManager.IMPORTANCE_DEFAULT && base.sound!=null) {
            val cardId="$channel-card"
            nm.createNotificationChannel(NotificationChannel(cardId,
                "Expanded reminder" + if(o.getBoolean("vibrate")) " + vibration" else "",
                NotificationManager.IMPORTANCE_DEFAULT).apply {
                    enableVibration(base.shouldVibrate())
                    setSound(base.sound,base.audioAttributes)
                })
            return cardId
        }
    }
    return channel
}
// A finite, independent test. Never change the user's completion, snooze, or daily timer.
private const val CHECK = "remainder.delivery.test"
private const val CANCEL_CHECK = "remainder.delivery.cancel"
private const val TEST_ID = 95
private fun testPrefs(c: Context) = c.getSharedPreferences("delivery-test",Context.MODE_PRIVATE)
private fun cancelTest(c: Context) {
    c.getSystemService(AlarmManager::class.java).cancel(action(c,CHECK))
    c.getSystemService(NotificationManager::class.java).cancel(TEST_ID)
    testPrefs(c).edit().clear().apply()
    Pill.hideTest()
}
private fun planTest(c: Context, time: Long, round: Int) {
    testPrefs(c).edit().putLong("due",time).putInt("round",round).apply()
    c.getSystemService(AlarmManager::class.java).setExactAndAllowWhileIdle(
        AlarmManager.RTC_WAKEUP,time,action(c,CHECK))
}
private fun deliverTest(c: Context) {
    val prefs = testPrefs(c)
    val due = prefs.getLong("due",0L)
    val round = prefs.getInt("round",0)
    val now = System.currentTimeMillis()
    if(round !in 1..2 || now<due-1000) return
    prefs.edit().clear().apply()
    if(now-due>60000L || !exact(c)) return
    val settings = JSONObject(state(c).getString("snapshot",null) ?: return)
    val nm = c.getSystemService(NotificationManager::class.java)
    if(!nm.areNotificationsEnabled()) return
    val again = round==1 && runCatching {
        planTest(c, due+Policy.interval,2)
    }.isSuccess
    val sample = listOf(JSONObject().put("done",false).put("name","Reminder test").put("url","remainder://today"))
    settings.put("testLabel","Test $round/2")
    val shown=Pill.show(c,settings,sample,sample,true)
    val alarm=NotificationCompat.Builder(c,alarmChannel(c,settings,shown))
        .setCategory(NotificationCompat.CATEGORY_ALARM).setPriority(NotificationCompat.PRIORITY_HIGH)
        .setContentTitle("Reminder test $round of 2").setSmallIcon(R.drawable.ic_reminder)
        .setContentText(if(again) "Next test in 5 minutes" else "Test finished")
        .setTimeoutAfter(10000L).setAutoCancel(true)
        .addAction(0,if(again) "Cancel test" else "Dismiss",action(c,CANCEL_CHECK))
    nm.notify(TEST_ID,alarm.build())
    android.util.Log.i("ReminderTest","round=$round due=$due fired=$now notification=$TEST_ID next=$again")
}
