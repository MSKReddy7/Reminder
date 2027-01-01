package app.theremainder.mobile

import android.app.*
import android.content.*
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
            val old=JSONObject(prefs.getString("snapshot","{}")!!)
            val changed=old.optString("intervals")!=snapshot.optString("intervals") ||
                old.optString("minutes")!=snapshot.optString("minutes")
            if(changed){
                ReminderSound.stop()
                val nm=ctx.getSystemService(NotificationManager::class.java)
                nm.cancel(91);nm.cancel(94)
                prefs.edit().remove("occurrence").apply()
            }
            if(old.optLong("refreshMinutes",1L)!=snapshot.optLong("refreshMinutes",1L)){
                WorkManager.getInstance(ctx).cancelAllWorkByTag("practice-minute")
                prefs.edit().remove("backup").apply()
            }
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

    @ReactMethod fun silenceAlarm() {
        Handler(Looper.getMainLooper()).post {
            ReminderSound.stop()
            ctx.getSystemService(NotificationManager::class.java).cancel(94)
            DockStateManager.expand(false)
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
        val prefs = state(context)
        val action = intent.action.orEmpty()
        if(action.startsWith("clear:")){
            val key=action.removePrefix("clear:")
            if(prefs.getString("occurrence",null)==key){
                ReminderSound.stopIf(key)
                context.getSystemService(NotificationManager::class.java).cancel(94)
            }
            return
        }
        if(action==Intent.ACTION_TIME_CHANGED || action==Intent.ACTION_TIMEZONE_CHANGED) {
            ReminderSound.stop()
            WorkManager.getInstance(context).cancelAllWorkByTag("practice-minute")
            prefs.edit().putString("occurrence","time-change").remove("requested").remove("verified").remove("backup").apply()
            val nm=context.getSystemService(NotificationManager::class.java)
            listOf(91,92,94).forEach { nm.cancel(it) }
        }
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
    val allowed = nm.areNotificationsEnabled()
    fun clear() {
        nm.cancel(91); nm.cancel(92); nm.cancel(94)
    }
    fun at(m:Int):Long = (calendar.clone() as Calendar).apply {
        set(Calendar.HOUR_OF_DAY,m/60);set(Calendar.MINUTE,m%60);set(Calendar.SECOND,0);set(Calendar.MILLISECOND,0)
    }.timeInMillis
    if(!o.has("intervals") && o.getJSONArray("minutes").toString()=="[720,1080,1380]")
        o.getJSONArray("minutes").put(1,1050)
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
        val step=o.optLong("refreshMinutes",1L).coerceIn(1L,1440L).toInt()
        val minuteOfDay=calendar.get(Calendar.HOUR_OF_DAY)*60+calendar.get(Calendar.MINUTE)
        val slot=Policy.refreshSlot(now,minuteOfDay,step)
        val due=minOf(end,slot+step*60000L)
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
    val minute=calendar.get(Calendar.HOUR_OF_DAY)*60+calendar.get(Calendar.MINUTE)
    val islandStart=o.getJSONArray("minutes").getInt(2)
    val pending=left.isNotEmpty() && !skip && pause<=now && !quiet
    val island=pending && minute>=islandStart && o.optBoolean("dockEnabled")
    DockStateManager.reconcileDock(c,o,goals.size,left,minute,skip || pause>now || quiet)
    val intervals=(0..2).map { i -> o.optJSONArray("intervals")?.optInt(i) ?: if(i==2)10 else 60 }
    val window=Policy.window(now,times,end,intervals,calendar.get(Calendar.MINUTE))
    val period=window.period
    // Each alert has a stable identity. Reconciliation must never revive a cleared slot.
    val key="$period/${window.slot}"
    val previous=prefs.getString("occurrence",null)
    // A new install or upgrade in the middle of a period joins at the next scheduled ring.
    if(previous==null && period>=0 && now-window.slot>=60000L)
        prefs.edit().putString("occurrence",key).apply()
    val fresh=window.slot>0 && previous!=key && (previous!=null || now-window.slot<60000L)
    val periodEnd=times.getOrNull(period+1)?:end
    val limit=if(from!=until && from>now)minOf(periodEnd,from) else periodEnd
    nm.cancel(92)
    if(!pending || period<0){
        clear()
        ReminderSound.stop()
        if(goals.isNotEmpty()){
            val next=when{
                left.isEmpty() || skip -> end
                pause>now -> minOf(end,pause)
                quiet -> if(until>now)minOf(end,until) else end
                else -> window.next
            }
            arm(next,true)
        }
        return
    }
    arm(minOf(window.next,limit),true)
    if(window.slot==0L){ clear();ReminderSound.stop();return }
    if(period==2){
        // No notification channels or notification permission are needed for the island.
        nm.cancel(91);nm.cancel(94)
        if(!island){ ReminderSound.stop();return }
        if(fresh){
            prefs.edit().putString("occurrence",key).apply()
            ReminderSound.start(c,key,true,o.optBoolean("vibrate"),limit)
        }
        if(ReminderSound.ringingIsland && !DockStateManager.testing && !DockStateManager.expanded)
            DockStateManager.expand(true)
        return
    }

    val loud=period==1
    val id=if(loud)94 else 91
    nm.cancel(if(loud)91 else 94)
    if(!allowed || !o.optBoolean(if(loud)"float" else "notify")){
        nm.cancel(id)
        ReminderSound.stop()
        return
    }
    val channel=if(loud)"scheduled-alarms" else "progress"
    if(Build.VERSION.SDK_INT>=26){
        nm.createNotificationChannel(NotificationChannel(channel,if(loud)"Alarm reminders" else "Daily progress",
            if(loud)NotificationManager.IMPORTANCE_DEFAULT else NotificationManager.IMPORTANCE_LOW).apply {
                setSound(null,null)
                enableVibration(false)
            })
        if(nm.getNotificationChannel(channel)?.importance==NotificationManager.IMPORTANCE_NONE){
            ReminderSound.stop();return
        }
    }
    val names=left.joinToString { it.getString("name") }
    val done=goals.size-left.size
    if(!loud)ReminderSound.stop()
    if(!fresh && (prefs.getString("names","")==names || nm.activeNotifications.none { it.id==id }))return
    val notice=NotificationCompat.Builder(c,channel)
        .setSmallIcon(R.drawable.ic_reminder)
        .setContentTitle("$done of ${goals.size} complete · ${left.size} remaining")
        .setContentText(names).setStyle(NotificationCompat.BigTextStyle().bigText(names))
        .setContentIntent(home(c)).setVisibility(NotificationCompat.VISIBILITY_PRIVATE)
        .setSilent(true).setOngoing(false).setAutoCancel(true)
        .setTimeoutAfter((periodEnd-now).coerceAtLeast(1))
        .setOnlyAlertOnce(!fresh).setProgress(goals.size,done,false)
        .addAction(0,"Practise",openGoal(c,left.first())).addAction(0,"Refresh",action(c,"refresh"))
    if(loud)notice.setDeleteIntent(action(c,"clear:$key"))
        .addAction(0,"Silence",action(c,"clear:$key"))
    try {
        nm.notify(id,notice.build())
    }catch(_:SecurityException){ReminderSound.stop();return}
    prefs.edit().putString("occurrence",key).putString("names",names).apply()
    if(fresh && loud)ReminderSound.start(c,key,false,o.optBoolean("vibrate"),limit)
}
