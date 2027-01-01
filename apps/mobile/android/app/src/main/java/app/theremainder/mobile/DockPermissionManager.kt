package app.theremainder.mobile

import android.app.AppOpsManager
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.*
import android.provider.Settings

internal object DockPermissionManager {
    fun allowed(c:Context) = Build.VERSION.SDK_INT>=26 && Settings.canDrawOverlays(c)
    fun request(c:Context) {
        c.startActivity(Intent(Settings.ACTION_MANAGE_OVERLAY_PERMISSION,Uri.parse("package:"+c.packageName))
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
    }
    fun watch(c:Context,change:(Boolean)->Unit):()->Unit {
        val ops=c.getSystemService(AppOpsManager::class.java)
        val main=Handler(Looper.getMainLooper())
        val listener=AppOpsManager.OnOpChangedListener { _,pkg ->
            if(pkg==c.packageName) main.post { change(allowed(c)) }
        }
        runCatching { ops.startWatchingMode(AppOpsManager.OPSTR_SYSTEM_ALERT_WINDOW,c.packageName,listener) }
        return { runCatching { ops.stopWatchingMode(listener) } }
    }
}
