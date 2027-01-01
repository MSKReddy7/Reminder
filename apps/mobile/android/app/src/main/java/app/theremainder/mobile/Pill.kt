package app.theremainder.mobile

import android.animation.Animator
import android.animation.AnimatorListenerAdapter
import android.animation.ValueAnimator
import android.app.KeyguardManager
import android.content.Context
import android.graphics.*
import android.graphics.drawable.GradientDrawable
import android.os.*
import android.provider.Settings
import android.view.*
import android.view.animation.PathInterpolator
import android.widget.*
import org.json.JSONObject
import kotlin.math.roundToInt

internal object Pill {
    private var card: CameraCard? = null
    fun hideTest() { if(card?.testing == true) hide() }
    fun hideReminder() { if(card?.testing == false) hide() }
    private fun hide() {
        card?.dispose()
        card = null
    }

    fun update(left: List<JSONObject>) { card?.takeUnless { it.testing }?.icons(left) }
    fun show(c: Context, data: JSONObject, remaining: List<JSONObject>): Boolean {
        if(Build.VERSION.SDK_INT < 26 || remaining.isEmpty() || !Settings.canDrawOverlays(c) ||
            c.getSystemService(KeyguardManager::class.java).isKeyguardLocked) return false
        hide()
        return runCatching {
            val view = CameraCard(c,data,remaining)
            card = view
            view.present()
            true
        }.getOrElse { hide(); false }
    }
}

// Animate the actual overlay bounds so touches outside the visible card pass through.
private class CameraCard(
    private val c: Context, private val data: JSONObject,
    remaining: List<JSONObject>
) : FrameLayout(c) {
    val testing = data.optString("testLabel").isNotEmpty()
    private val wm = c.getSystemService(WindowManager::class.java)
    private fun dp(n: Int) = (n*resources.displayMetrics.density).roundToInt()
    private val metrics = if(Build.VERSION.SDK_INT>=30) wm.currentWindowMetrics else null
    private val screen = metrics?.bounds?.width() ?: resources.displayMetrics.widthPixels
    private val cutout = metrics?.windowInsets?.displayCutout?.boundingRects?.firstOrNull { it.top==0 }
    private val center = when(data.optString("position")) {
        "Left" -> 0
        "Right" -> screen
        "Center" -> screen/2
        else -> cutout?.centerX() ?: screen/2
    }
    private val wide = minOf(screen-dp(20),dp(480))
    private val tall = dp(124)
    private val small = minOf(wide,dp(data.optInt("width",164).coerceIn(125,320)))
    private val short = dp(data.optInt("height",46).coerceIn(42,90))
    private val shape = GradientDrawable().apply { setColor(Color.rgb(7,8,11)); cornerRadius=short/2f }
    private val params = WindowManager.LayoutParams(small,short,
        WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY,
        WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE or WindowManager.LayoutParams.FLAG_NOT_TOUCH_MODAL or
            WindowManager.LayoutParams.FLAG_WATCH_OUTSIDE_TOUCH,
        PixelFormat.TRANSLUCENT).apply {
        gravity=Gravity.TOP or Gravity.LEFT
        x=Policy.offset(screen,small,dp(10),center)
        // WindowManager already insets overlays below the system status bar.
        y=dp(3)
        alpha=data.optInt("opacity",95).coerceIn(50,100)/100f
        windowAnimations=0
    }
    private val compact=LinearLayout(c)
    private val panel=LinearLayout(c)
    private var animator: ValueAnimator?=null
    private var fraction=0f

    private var disposed=false
    private var expanded=true
    private val expire=Runnable { animateTo(false) }
    private val expand=Runnable { animateTo(true) }
    private val closeTest=Runnable { dispose() }
    private val row=LinearLayout(c).apply { gravity=Gravity.CENTER }
    private var iconKey=""
    private fun timer(size:Int)= TextView(c).apply {
        typeface=Typeface.create("sans-serif-medium",Typeface.NORMAL)
        setTextColor(Color.WHITE)
        textSize=size.toFloat()
        gravity=Gravity.CENTER
        fontFeatureSettings="tnum"
        isSingleLine=true
        includeFontPadding=false
        setAutoSizeTextTypeUniformWithConfiguration(9,size,1,android.util.TypedValue.COMPLEX_UNIT_DIP)
    }
    private val big=timer(35)
    private val mini=timer(16)
    private val tick=object:Runnable {
        override fun run() {
            if(disposed)return
            val ms=data.getLong("end")-System.currentTimeMillis()
            if(ms<=0) { dispose();return }
            val seconds=(ms+999)/1000
            val value=if(seconds>=3600) "%d:%02d:%02d".format(seconds/3600,seconds/60%60,seconds%60)
                else "%02d:%02d".format(seconds/60,seconds%60)
            big.text=value
            mini.text=value
            postDelayed(this,(ms-1)%1000+1)
        }
    }

    fun icons(left:List<JSONObject>) {
        val key=left.joinToString { it.optString("platform",it.optString("name")) }
        if(iconKey==key)return
        iconKey=key
        row.removeAllViews()
        val cell=minOf(dp(48),(wide-dp(24))/left.size)
        left.forEach { goal ->
            row.addView(GoalIcon(c,goal),cell,minOf(cell,dp(44)))
        }
    }

    init {
        background=shape
        clipToOutline=true
        panel.orientation=LinearLayout.VERTICAL
        panel.gravity=Gravity.CENTER
        panel.addView(big,-1,dp(50))
        panel.addView(row,-1,dp(50))
        icons(remaining)
        compact.gravity=Gravity.CENTER
        compact.addView(mini,LinearLayout.LayoutParams(0,-1,1f))
        compact.addView(Space(c),dp(22),1)
        val badge=FrameLayout(c)
        badge.addView(ImageView(c).apply { setImageResource(R.drawable.mark) },
            LayoutParams(dp(30),dp(30),Gravity.CENTER))
        compact.addView(badge,LinearLayout.LayoutParams(0,-1,1f))
        panel.visibility=INVISIBLE
        addView(panel,LayoutParams(wide,tall,Gravity.TOP or Gravity.CENTER_HORIZONTAL))
        addView(compact,LayoutParams(small,short,Gravity.TOP or Gravity.CENTER_HORIZONTAL))
        setOnClickListener { animateTo(!expanded) }
    }

    override fun dispatchTouchEvent(event:MotionEvent):Boolean {
        if(event.actionMasked==MotionEvent.ACTION_OUTSIDE) {
            if(expanded)animateTo(false)
            return true
        }
        return super.dispatchTouchEvent(event)
    }
    fun present() {
        wm.addView(this,params)
        post(tick)
        postDelayed(expand,460)
        if(testing)postDelayed(closeTest,15000)
    }
    private fun animateTo(full:Boolean) {
        expanded=full
        if(disposed)return
        removeCallbacks(expand); removeCallbacks(expire)
        animator?.removeAllListeners();animator?.cancel()

        val target=if(full)1f else 0f
        animator=ValueAnimator.ofFloat(fraction,target).apply {
            duration=if(full)310L else 215L
            interpolator=PathInterpolator(.18f,.84f,.25f,1f)
            addUpdateListener {
                fraction=it.animatedValue as Float
                params.alpha=1f-(1f-data.optInt("opacity",95).coerceIn(50,100)/100f)*(1f-fraction)
                params.width=small+((wide-small)*fraction).roundToInt()
                params.height=short+((tall-short)*fraction).roundToInt()
                params.x=Policy.offset(screen,params.width,dp(10),center)
                shape.cornerRadius=short/2f+(dp(25)-short/2f)*fraction
                invalidateOutline()
                compact.alpha=(1f-fraction*4f).coerceIn(0f,1f)
                panel.alpha=((fraction-.46f)/.54f).coerceIn(0f,1f)
                compact.visibility=if(compact.alpha>0) VISIBLE else INVISIBLE
                panel.visibility=if(panel.alpha>0) VISIBLE else INVISIBLE
                runCatching { wm.updateViewLayout(this@CameraCard,params) }.onFailure { dispose() }
            }
            addListener(object: AnimatorListenerAdapter(){
                override fun onAnimationEnd(animation:Animator) {
                    if(disposed)return
                    if(full)postDelayed(expire,20000L)
                }
            })
            start()
        }
    }
    fun dispose() {
        if(disposed)return
        disposed=true
        removeCallbacks(tick);removeCallbacks(closeTest)
        animator?.removeAllListeners();animator?.cancel()
        removeCallbacks(expand);removeCallbacks(expire)
        runCatching { wm.removeViewImmediate(this) }
    }
}

// Match the dashboard symbols, with distinct colours on the dark dock.
private class GoalIcon(c:Context, goal:JSONObject):View(c) {
    private val id=goal.optString("platform",goal.optString("name")).lowercase()
    private val glyph=when(id) {
        "leetcode" -> "#FFB84D" to "M15 2L5 12Q3 14 5 16L10 21Q12 23 15 21L18 18 M8 9Q12 5 16 9L19 12 M11 15H22"
        "github" -> "#F4F5FA" to "M9 22V18Q9 16 10 15C3 15 2 9 5 6L5 2L9 4Q12 3 15 4L19 2L19 6C22 9 21 15 14 15Q15 16 15 18V22M9 19C4 20 5 16 2 16"
        "codeforces" -> "#6AB6FF" to "M5 19V10M12 19V4M19 19V13"
        "codechef" -> "#E9BA92" to "M5 21H19V13C25 11 22 4 17 6C15 0 9 0 7 6C2 4 -1 11 5 13ZM5 17H19"
        "hackerrank" -> "#55E397" to "M12 1L21 6V18L12 23L3 18V6ZM9 8V16M15 8V16M9 12H15"
        "gfg" -> "#62CD90" to "M10 10A5 5 0 1 0 11 14H4M14 10A5 5 0 1 1 13 14H20"
        "tuf" -> "#FF685B" to "M5 12L12 5L19 12M5 19L12 12L19 19"
        "monkeytype" -> "#FADA4A" to "M2 5H22V19H2ZM6 9H6.2M10 9H10.2M14 9H14.2M18 9H18.2M7 14H17"
        else -> "#77ECC2" to "M8 6L2 12L8 18M16 6L22 12L16 18"
    }
    private val path=androidx.core.graphics.PathParser.createPathFromPathData(glyph.second)
    private val paint=Paint(Paint.ANTI_ALIAS_FLAG).apply {
        style=Paint.Style.STROKE
        strokeWidth=if(id=="codeforces")4f else 2f
        strokeJoin=Paint.Join.ROUND
        strokeCap=Paint.Cap.ROUND
        color=Color.parseColor(glyph.first)
    }
    init { contentDescription=goal.optString("name") }
    override fun onDraw(canvas:Canvas) {
        val size=minOf(width,height)*.67f
        canvas.translate((width-size)/2,(height-size)/2)
        canvas.scale(size/24f,size/24f)
        path?.let { canvas.drawPath(it,paint) }
    }
}
