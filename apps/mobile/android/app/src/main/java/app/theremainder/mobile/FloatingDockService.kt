package app.theremainder.mobile

import android.app.*
import android.content.*
import android.content.pm.ServiceInfo
import android.os.*
import androidx.core.app.NotificationCompat

class FloatingDockService:Service() {
    companion object {
        private const val ID=96
        private const val CHANNEL="daily-dock"
        fun start(c:Context) {
            if(Build.VERSION.SDK_INT>=26 && DockPermissionManager.allowed(c))
                runCatching { c.startForegroundService(Intent(c,FloatingDockService::class.java)) }
                    .onFailure { android.util.Log.i("FloatingDock","Service start unavailable: "+it.javaClass.simpleName) }
        }
    }
    override fun onBind(intent:Intent?) = null
    override fun onStartCommand(intent:Intent?,flags:Int,startId:Int):Int {
        val nm=getSystemService(NotificationManager::class.java)
        if(Build.VERSION.SDK_INT>=26)nm.createNotificationChannel(
            NotificationChannel(CHANNEL,"Floating dock",NotificationManager.IMPORTANCE_LOW))
        val notification=NotificationCompat.Builder(this,CHANNEL)
            .setContentTitle("The Remainder").setContentText("Floating dock active")
            .setSmallIcon(R.drawable.ic_reminder).setContentIntent(home(this))
            .setOnlyAlertOnce(true).setOngoing(false).setDeleteIntent(action(this,"dismissDock"))
            .addAction(0,"Refresh",action(this,"refresh"))
            .addAction(0,"Dismiss dock",action(this,"dismissDock")).build()
        runCatching {
            if(Build.VERSION.SDK_INT>=34)startForeground(ID,notification,ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE)
            else startForeground(ID,notification)
        }.onFailure { stopSelf();return START_NOT_STICKY }
        if(!DockStateManager.active)stopSelf()
        return START_NOT_STICKY
    }
    override fun onDestroy() {
        stopForeground(STOP_FOREGROUND_REMOVE)
        super.onDestroy()
    }
}
