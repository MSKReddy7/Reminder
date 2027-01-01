package app.theremainder.mobile

import android.graphics.Rect
import android.os.Build
import android.view.*

internal data class DockScreen(val width:Int,val height:Int,val status:Int,val cutout:Rect?,val left:Int,val top:Int)
internal object CameraCutoutDetector {
    @Suppress("DEPRECATION")
    fun read(wm:WindowManager,view:View?):DockScreen {
        val metrics=if(Build.VERSION.SDK_INT>=30)wm.currentWindowMetrics else null
        val bounds=metrics?.bounds ?: Rect().also { wm.defaultDisplay.getRectSize(it) }
        val insets=metrics?.windowInsets ?: view?.rootWindowInsets
        val bars=if(Build.VERSION.SDK_INT>=30)insets?.getInsetsIgnoringVisibility(
            WindowInsets.Type.systemBars() or WindowInsets.Type.displayCutout()) else null
        val status=bars?.top ?: insets?.systemWindowInsetTop ?: 0
        val cut=if(Build.VERSION.SDK_INT>=28) insets?.displayCutout?.boundingRects
            ?.filter { !it.isEmpty && (it.top==0 || it.left==0 || it.right==bounds.width()) }
            ?.minByOrNull { it.top } else null
        val l=bars?.left?:0
        return DockScreen((bounds.width()-l-(bars?.right?:0)).coerceAtLeast(1),
            (bounds.height()-status-(bars?.bottom?:0)).coerceAtLeast(1),status,cut,l,status)
    }
}
