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

    @ReactMethod fun update(payload: String) {
        Handler(Looper.getMainLooper()).post {
            val snapshot = JSONObject(payload)
            val prefs = state(ctx)
            if(snapshot.optBoolean("dockEnabled") && !JSONObject(prefs.getString("snapshot","{}")!!).optBoolean("dockEnabled"))
                prefs.edit().remove("dockDismissed").apply()
            prefs.edit().putString("snapshot", payload).apply()
            val verified = snapshot.optLong("verifiedAt")
            if(verified>0) {
                val summary = "${snapshot.optInt("refreshed")} refreshed, ${snapshot.optInt("errors")} errors"
                prefs.edit().putLong("verified",verified).putString("summary",summary).apply()
                android.util.Log.i("PracticeSync",summary)
            }
            if (!prefs.getBoolean("timerMigrated",false)) {
                WorkManager.getInstance(ctx).cancelUniqueWork("reconcile")
                prefs.edit().putBoolean("timerMigrated",true).apply()
            }
            reconcile(ctx.applicationContext)
        }
    }

    @ReactMethod fun permissionStatus(promise: Promise) {
        Handler(Looper.getMainLooper()).post {
            runCatching {
                Arguments.createMap().apply {
                    putBoolean("notifications",ctx.getSystemService(NotificationManager::class.java).areNotificationsEnabled())
                    putBoolean("exact",exact(ctx))
                    putBoolean("overlay",DockPermissionManager.allowed(ctx))
                    putBoolean("accessibility",DockLayerService.current!=null)
                    putBoolean("battery",ctx.getSystemService(PowerManager::class.java).isIgnoringBatteryOptimizations(ctx.packageName))
                }
            }.onSuccess { promise.resolve(it) }.onFailure { promise.reject("ACCESS_STATUS",it) }
        }
    }

    @ReactMethod fun settings(kind: String, promise: Promise) {
        val uri = Uri.parse("package:" + ctx.packageName)
        val intent = when {
            kind == "overlay" -> Intent(Settings.ACTION_MANAGE_OVERLAY_PERMISSION, uri)
            kind == "exact" && Build.VERSION.SDK_INT >= 31 -> Intent(Settings.ACTION_REQUEST_SCHEDULE_EXACT_ALARM, uri)
            kind == "accessibility" -> Intent(Settings.ACTION_ACCESSIBILITY_SETTINGS)
            kind == "battery" -> Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS)
            kind == "notifications" && Build.VERSION.SDK_INT >= 26 -> Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE,ctx.packageName)
            else -> Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, uri)
        }
        runCatching { ctx.startActivity(intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)) }
            .onSuccess { promise.resolve(null) }
            .onFailure { promise.reject("OPEN_SETTINGS",it) }
    }
}

class ReminderWork(ctx: Context, params: WorkerParameters) : Worker(ctx, params) {
    override fun doWork(): Result {
        // Hold the worker until the next wakeup has been handed to WorkManager.
        val handoff = java.util.concurrent.FutureTask<Unit> { reconcile(applicationContext) }
        Handler(Looper.getMainLooper()).post(handoff)
        return try {
            handoff.get(20,TimeUnit.SECONDS)
            Result.success()
        } catch (_: java.util.concurrent.TimeoutException) {
            Result.retry()
        }
    }
}

class ReminderReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        when(intent.action) {
            "dismissDock" -> { DockStateManager.dismiss(context);return }
        }
        val prefs = state(context)
        val day = JSONObject(prefs.getString("snapshot","{}")!!).optString("day")
        val action = intent.action.orEmpty()
        if(action==Intent.ACTION_TIME_CHANGED || action==Intent.ACTION_TIMEZONE_CHANGED) {
            WorkManager.getInstance(context).cancelAllWorkByTag("practice-minute")
            prefs.edit().remove("ring").remove("shown").remove("requested").remove("verified").remove("backup").apply()
            val nm=context.getSystemService(NotificationManager::class.java)
            listOf(91,92,94).forEach { nm.cancel(it) }
        }
        if(action=="stop" || action.startsWith("snooze:")) DockStateManager.expand(false)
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
        o.put("day",day).put("dateCheck",true)
        val tomorrow = calendar.clone() as Calendar
        tomorrow.add(Calendar.DAY_OF_MONTH,1)
        tomorrow.set(Calendar.HOUR_OF_DAY,0)
        tomorrow.set(Calendar.MINUTE,0)
        tomorrow.set(Calendar.SECOND,0)
        tomorrow.set(Calendar.MILLISECOND,0)
        o.put("end",tomorrow.timeInMillis)
        prefs.edit().putString("snapshot",o.toString()).remove("ring").remove("stop").remove("hidden").remove("shown").remove("verified").remove("requested").apply()
        nm.cancel(91); nm.cancel(92); nm.cancel(94)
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
        nm.cancel(91); nm.cancel(92); nm.cancel(94)
    }
    fun at(m:Int):Long = (calendar.clone() as Calendar).apply {
        set(Calendar.HOUR_OF_DAY,m/60);set(Calendar.MINUTE,m%60);set(Calendar.SECOND,0);set(Calendar.MILLISECOND,0)
    }.timeInMillis
    val times = (0..2).map { i -> at(o.getJSONArray("minutes").getInt(i)) }
    // Only unfinished automatic goals need minute jobs. Recheck every source on a new date.
    val work = WorkManager.getInstance(c)
    val automatic=goals.filter { it.optBoolean("automatic",true) }
    val dateCheck=o.optBoolean("dateCheck")
    if (Policy.needsCheck(automatic.size,automatic.count { !it.getBoolean("done") },dateCheck,force)) {
        // Recover if the process dies between minute jobs. This is independent of alerts.
        if (!prefs.getBoolean("recovery",false)) {
            work.enqueueUniquePeriodicWork("practice-recovery",ExistingPeriodicWorkPolicy.KEEP,
                PeriodicWorkRequestBuilder<ReminderWork>(15,TimeUnit.MINUTES)
                    .setInitialDelay(15,TimeUnit.MINUTES).build())
            prefs.edit().putBoolean("recovery",true).apply()
        }
        val slot = Policy.checkSlot(now)
        val due = slot + 60000L
        if (prefs.getLong("backup",0)!=due) {
            prefs.edit().putLong("backup",due).apply()
            // A new minute must not cancel the worker currently handing off to it.
            work.enqueueUniqueWork("practice-minute-$due",ExistingWorkPolicy.KEEP,
                OneTimeWorkRequestBuilder<ReminderWork>().addTag("practice-minute")
                    .setInitialDelay(due-now,TimeUnit.MILLISECONDS).build())
        }
        val requested = prefs.getLong("requested",0)
        if(force || requested !in slot..now) {
            prefs.edit().putLong("requested",now).apply()
            work.enqueueUniqueWork("practice-check",ExistingWorkPolicy.KEEP,
                OneTimeWorkRequestBuilder<PracticeCheck>().setInputData(workDataOf("force" to force)).build())
        }
    } else if (prefs.contains("backup") || prefs.contains("recovery")) {
        prefs.edit().remove("recovery").apply()
        work.cancelUniqueWork("practice-recovery")
        prefs.edit().remove("backup").remove("requested").apply()
        work.cancelAllWorkByTag("practice-minute")
    }
    val from = at(o.optInt("quietStart"))
    val until = at(o.optInt("quietEnd"))
    val quiet = (from<until && now>=from && now<until) || (from>until && (now>=from || now<until))
    val dockPrefs=o.optJSONObject("dockStyle")
    val dockStart=at((dockPrefs?.optInt("start",Policy.dockMinute)?:Policy.dockMinute).coerceIn(0,1439))
    val wantsDock=o.optBoolean("dockEnabled",o.optBoolean("float")) && state(c).getString("dockDismissed","")!=day
    val minute=calendar.get(Calendar.HOUR_OF_DAY)*60+calendar.get(Calendar.MINUTE)
    DockStateManager.reconcileDock(c,o,goals.size,left,minute,skip || pause>now || quiet)
    fun dockWake(time:Long)=if(wantsDock && now<dockStart && left.isNotEmpty() && !skip && pause<=dockStart)
        minOf(time,dockStart) else time
    if (left.isEmpty() || skip || pause>now || now<times[0] || !enabled || !allowed || quiet) {
        clear()
        if (goals.isNotEmpty() && (!o.getBoolean("vacation") || automatic.isNotEmpty())) {
            val next = when {
                left.isEmpty() || skip || !enabled || !allowed -> end
                pause>now -> minOf(end,maxOf(pause,times[0]))
                quiet -> if(until>now) until else end
                else -> times[0]
            }
            arm(dockWake(next), dockWake(next)<end || automatic.isNotEmpty())
        }
        return
    }
    val slot = Policy.noticeSlot(now,times[0],times[1],times[2])
    var next = when {
        now<times[1] -> times[1]
        now<times[2] -> minOf(slot+Policy.halfHour,times[2])
        else -> end
    }
    if(from!=until && from>now) next=minOf(next,from)
    val alarmId=alarmChannel(c,o)
    val names = left.joinToString { it.getString("name") }
    val done = goals.size-left.size
    fun notice(channel:String) = NotificationCompat.Builder(c,channel)
        .setSmallIcon(R.drawable.ic_reminder).setContentTitle("$done of ${goals.size} complete · ${left.size} remaining")
        .setContentText(names).setStyle(NotificationCompat.BigTextStyle().bigText(names))
        .setContentIntent(home(c)).setVisibility(NotificationCompat.VISIBILITY_PRIVATE)
        .setOngoing(false).setAutoCancel(true).setTimeoutAfter((next-now).coerceAtLeast(1))
    if(now<times[2]) {
        nm.cancel(92)
        val evening = now>=times[1]
        val id = if(evening) 94 else 91
        nm.cancel(if(evening) 91 else 94)
        if(!o.getBoolean(if(evening) "float" else "notify")) nm.cancel(id)
        else {
            val fresh=prefs.getLong("shown",0)!=slot
            // Update an existing notice in place, never recreate one the user cleared.
            if(fresh || (prefs.getString("names","")!=names && nm.activeNotifications.any { it.id==id })) {
                val n=notice(if(evening) "evening" else "progress")
                    .setOnlyAlertOnce(!fresh).setProgress(goals.size,done,false)
                    .addAction(0,"Practise",openGoal(c,left.first())).addAction(0,"Refresh",action(c,"refresh"))
                nm.notify(id,n.build())
                prefs.edit().putLong("shown",slot).putString("names",names).apply()
            }
        }
    } else {
        nm.cancel(91); nm.cancel(94)
        val active = o.getBoolean("alarm") && prefs.getString("stop","") != day
        val ring = prefs.getLong("ring",0)
        if (!active) {
            nm.cancel(92)
        } else if (Policy.shouldRing(now,times[2],end,ring,false,left.size)) {
            val shown=DockStateManager.visible && !DockStateManager.testing
            if(shown && dockPrefs?.optBoolean("alarmExpand",true)!=false)DockStateManager.expand(true)
            val alarm = notice(if(shown) alarmChannel(c,o,true) else alarmId)
                .setCategory(NotificationCompat.CATEGORY_ALARM).setPriority(NotificationCompat.PRIORITY_HIGH)
                .setTimeoutAfter(minOf(20000L,end-now))
                .setContentIntent(openGoal(c,left.first())).addAction(0,"Stop tonight",action(c,"stop"))
            o.getString("snooze").split(",").take(2).forEach { alarm.addAction(0,"$it min",action(c,"snooze:$it")) }
            nm.notify(92,alarm.build())
            val repeat = o.getLong("repeat")
            val due = if(repeat==5L) minOf(end,slot+Policy.interval) else Policy.nextRing(now,repeat,end)
            prefs.edit().putLong("ring",due).apply()
            next=minOf(next,due)
        } else {
            if(ring>now) next=minOf(next,ring)
        }
    }
    arm(dockWake(next),true)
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
