package app.theremainder.mobile

import android.graphics.Rect
import android.os.Build
import android.view.*

internal data class DockScreen(val width:Int,val height:Int,val status:Int,val cutout:Rect?,val left:Int,val top:Int)
internal object CameraCutoutDetector {
    @Suppress("DEPRECATION")
    fun read(wm:WindowManager,view:View?):DockScreen {
        val bounds: Rect
        val insets: WindowInsets?
        val status: Int
        val left: Int
        val right: Int
        val bottom: Int
        if (Build.VERSION.SDK_INT >= 30) {
            val metrics = wm.currentWindowMetrics
            bounds = metrics.bounds
            insets = metrics.windowInsets
            val bars = insets.getInsetsIgnoringVisibility(
                WindowInsets.Type.systemBars() or WindowInsets.Type.displayCutout())
            status = bars.top
            left = bars.left
            right = bars.right
            bottom = bars.bottom
        } else {
            bounds = Rect().also { wm.defaultDisplay.getRectSize(it) }
            insets = view?.rootWindowInsets
            status = insets?.systemWindowInsetTop ?: 0
            left = 0
            right = 0
            bottom = 0
        }
        val cut=if(Build.VERSION.SDK_INT>=28) insets?.displayCutout?.boundingRects
            ?.filter { !it.isEmpty && (it.top==0 || it.left==0 || it.right==bounds.width()) }
            ?.minByOrNull { it.top } else null
        return DockScreen((bounds.width()-left-right).coerceAtLeast(1),
            (bounds.height()-status-bottom).coerceAtLeast(1),status,cut,left,status)
    }
}
