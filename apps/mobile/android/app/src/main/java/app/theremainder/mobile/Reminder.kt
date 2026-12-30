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

    @ReactMethod fun preview(alarm: Boolean) {
        Handler(Looper.getMainLooper()).post {
            val c = ctx.applicationContext
            val o = JSONObject(state(c).getString("snapshot",null) ?: return@post)
            if (alarm) {
                val nm = c.getSystemService(NotificationManager::class.java)
                if (!nm.areNotificationsEnabled()) return@post
                val channel = alarmChannel(c,o)
                nm.notify(93, NotificationCompat.Builder(c,channel)
                    .setContentTitle("Practice alarm test").setSmallIcon(R.drawable.ic_reminder)
                    .setCategory(NotificationCompat.CATEGORY_ALARM).setPriority(NotificationCompat.PRIORITY_HIGH)
                    .setTimeoutAfter(5000).setAutoCancel(true).setContentIntent(home(c)).build())
            } else if (Settings.canDrawOverlays(c) && Build.VERSION.SDK_INT >= 26) {
                val sample = listOf(JSONObject().put("done",false).put("name","Preview").put("url","remainder://today"))
                Pill.show(c,o,sample,sample)
                Handler(Looper.getMainLooper()).postDelayed({reconcile(c)},5000)
            } else settings("overlay")
        }
    }

    @ReactMethod fun update(payload: String) {
        Handler(Looper.getMainLooper()).post {
            val snapshot = JSONObject(payload)
            val prefs = state(ctx)
            prefs.edit().putString("snapshot", payload).apply()
            val work = WorkManager.getInstance(ctx)
            if (snapshot.getJSONArray("goals").length() > 0 && listOf("notify","alarm","float").any { snapshot.getBoolean(it) }) {
                work.enqueueUniquePeriodicWork("reconcile", ExistingPeriodicWorkPolicy.KEEP,
                    PeriodicWorkRequestBuilder<ReminderWork>(15, TimeUnit.MINUTES).build())
            } else work.cancelUniqueWork("reconcile")
            reconcile(ctx.applicationContext)
        }
    }

    @ReactMethod fun diagnostics(promise: Promise) {
        val enabled = ctx.getSystemService(NotificationManager::class.java).areNotificationsEnabled()
        val battery = ctx.getSystemService(PowerManager::class.java).isIgnoringBatteryOptimizations(ctx.packageName)
        promise.resolve("Notifications: $enabled\nOverlay: ${Settings.canDrawOverlays(ctx)}\nExact timing: ${exact(ctx)}\nBattery unrestricted: $battery")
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
        val prefs = state(context)
        val day = JSONObject(prefs.getString("snapshot","{}")!!).optString("day")
        val action = intent.action.orEmpty()
        if (action == "stop") prefs.edit().putString("stop",day).apply()
        if (action.startsWith("snooze:")) {
            val mins = action.substringAfter(':').toLongOrNull() ?: return
            prefs.edit().putLong("ring", Policy.nextRing(System.currentTimeMillis(),mins,JSONObject(prefs.getString("snapshot","{}")!!).optLong("end"))).apply()
        }
        if (action == "stop" || action.startsWith("snooze:")) context.getSystemService(NotificationManager::class.java).cancel(92)
        reconcile(context.applicationContext)
    }
}

internal fun state(c: Context) = c.getSharedPreferences("reminder", Context.MODE_PRIVATE)
private fun exact(c: Context) = Build.VERSION.SDK_INT < 31 || c.getSystemService(AlarmManager::class.java).canScheduleExactAlarms()
private const val flags = PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
private fun action(c: Context, value: String) = PendingIntent.getBroadcast(c,0,Intent(c,ReminderReceiver::class.java).setAction(value),flags)
internal fun home(c: Context) = PendingIntent.getActivity(c,0,Intent(c,MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP),flags)
internal fun openGoal(c: Context, goal: JSONObject): PendingIntent {
    val uri = Uri.parse(goal.getString("url"))
    if (uri.scheme != "https") return home(c)
    return PendingIntent.getActivity(c,1,Intent(Intent.ACTION_VIEW,uri),flags)
}

internal fun reconcile(c: Context) {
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
        prefs.edit().putString("snapshot",o.toString()).remove("ring").remove("stop").remove("hidden").apply()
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
    if (left.isEmpty() || skip || pause > now || !nm.areNotificationsEnabled() || listOf("notify","float","alarm").none { o.getBoolean(it) }) {
        nm.cancel(91);nm.cancel(92);Pill.hide()
        if (goals.isNotEmpty() && !o.getBoolean("vacation") && listOf("notify","float","alarm").any { o.getBoolean(it) }) arm(if(pause>now) minOf(pause,end) else end)
        return
    }
    fun at(m:Int):Long = (calendar.clone() as Calendar).apply {
            set(Calendar.HOUR_OF_DAY,m/60);set(Calendar.MINUTE,m%60);set(Calendar.SECOND,0);set(Calendar.MILLISECOND,0)
        }.timeInMillis
    val times = (0..2).map { i -> at(o.getJSONArray("minutes").getInt(i)) }
    val from = at(o.optInt("quietStart"))
    val until = at(o.optInt("quietEnd"))
    if ((from<until && now>=from && now<until) || (from>until && (now>=from || now<until))) {
        nm.cancel(91); nm.cancel(92); Pill.hide()
        arm(if (until>now) until else end)
        return
    }
    val alarmChannel=alarmChannel(c,o)
    val names = left.joinToString { it.getString("name") }
    val done = goals.size-left.size
    fun notice(channel:String) = NotificationCompat.Builder(c,channel)
        .setSmallIcon(R.drawable.ic_reminder).setContentTitle("$done of ${goals.size} complete · ${left.size} remaining")
        .setContentText(names).setStyle(NotificationCompat.BigTextStyle().bigText(names))
        .setContentIntent(home(c)).setVisibility(NotificationCompat.VISIBILITY_PRIVATE)
        .setTimeoutAfter((end-now).coerceAtLeast(1))
    val floating = now>=times[1] && o.getBoolean("float")
    if (floating && Settings.canDrawOverlays(c) && Build.VERSION.SDK_INT>=26 && prefs.getLong("hidden",0)<=now) Pill.show(c,o,goals,left)
    else Pill.hide()
    if (Policy.showProgress(now,times[0],o.getBoolean("notify"),floating,nm.areNotificationsEnabled())) {
        nm.notify(91,notice("progress").setOngoing(true).setOnlyAlertOnce(true).setProgress(goals.size,done,false)
            .addAction(0,"Dashboard",home(c)).addAction(0,"Practise",openGoal(c,left.first())).addAction(0,"Refresh",action(c,"tick")).build())
    } else nm.cancel(91)
    val ring = prefs.getLong("ring",0)
    val active = o.getBoolean("alarm") && prefs.getString("stop","") != day
    var next = (times.filter { it>now } + end).min()
    if (active && now>=times[2]) {
        if (Policy.shouldRing(now,times[2],end,ring,!active,left.size)) {
            val alarm = notice(alarmChannel).setCategory(NotificationCompat.CATEGORY_ALARM).setPriority(NotificationCompat.PRIORITY_HIGH)
                .setContentIntent(openGoal(c,left.first())).addAction(0,"Stop",action(c,"stop"))
            o.getString("snooze").split(",").take(3).forEach { alarm.addAction(0,"$it min",action(c,"snooze:$it")) }
            nm.notify(92,alarm.build())
            val repeat = o.getLong("repeat")
            next = Policy.nextRing(now,repeat,end)
            prefs.edit().putLong("ring",next).apply()
        } else next=minOf(next,ring)
    } else nm.cancel(92)
    if (from!=until && from>now) next=minOf(next,from)
    arm(next,active && next>=times[2] && next<end)
}

private fun alarmChannel(c: Context, o: JSONObject): String {
    val nm=c.getSystemService(NotificationManager::class.java)
    val channel=if(o.getBoolean("vibrate")) "alarm-vibration" else "alarm"
    if(Build.VERSION.SDK_INT>=26) {
        nm.createNotificationChannel(NotificationChannel("progress","Daily progress",NotificationManager.IMPORTANCE_LOW))
        nm.createNotificationChannel(NotificationChannel(channel,"Practice alarm" + if(o.getBoolean("vibrate")) " + vibration" else "",NotificationManager.IMPORTANCE_HIGH).apply {
            enableVibration(o.getBoolean("vibrate"))
            setSound(RingtoneManager.getDefaultUri(RingtoneManager.TYPE_ALARM),AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_ALARM).build())
        })
    }
    return channel
}
