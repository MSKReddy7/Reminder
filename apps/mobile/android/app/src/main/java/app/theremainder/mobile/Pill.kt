package app.theremainder.mobile

import android.animation.Animator
import android.animation.AnimatorListenerAdapter
import android.animation.ValueAnimator
import android.app.KeyguardManager
import android.app.NotificationManager
import android.content.Context
import android.graphics.*
import android.graphics.drawable.GradientDrawable
import android.os.*
import android.provider.Settings
import android.text.TextUtils
import android.view.*
import android.view.animation.PathInterpolator
import android.widget.*
import org.json.JSONObject
import kotlin.math.roundToInt

internal object Pill {
    private var card: CameraCard? = null
    fun hideTest() { if(card?.testing == true) hide() }
    fun hide() {
        card?.dispose()
        card = null
    }

    fun show(c: Context, data: JSONObject, goals: List<JSONObject>, remaining: List<JSONObject>, alarm: Boolean = false): Boolean {
        if(Build.VERSION.SDK_INT < 26 || remaining.isEmpty() || !Settings.canDrawOverlays(c) ||
            c.getSystemService(KeyguardManager::class.java).isKeyguardLocked) return false
        hide()
        return runCatching {
            val view = CameraCard(c,data,goals,remaining,alarm)
            card = view
            view.present()
            true
        }.getOrElse { hide(); false }
    }
}

// Animate the actual overlay bounds so touches outside the visible card pass through.
private class CameraCard(
    private val c: Context, private val data: JSONObject,
    private val goals: List<JSONObject>, private val remaining: List<JSONObject>,
    private val alarm: Boolean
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
    private val tall = dp(152)
    private val small = minOf(wide,dp(data.optInt("width",164).coerceIn(125,320)))
    private val short = dp(data.optInt("height",46).coerceIn(42,90))
    private val mint = Color.rgb(100,241,199)
    private val muted = Color.rgb(177,185,196)
    private val red = Color.rgb(255,103,105)
    private val dim = Color.rgb(37,40,46)
    private val shape = GradientDrawable().apply { setColor(Color.rgb(7,8,11)); cornerRadius=short/2f }
    private val params = WindowManager.LayoutParams(small,short,
        WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY,
        WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE or WindowManager.LayoutParams.FLAG_NOT_TOUCH_MODAL,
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
    private val expire=Runnable { animateTo(false,true) }
    private val expand=Runnable { animateTo(true) }
    private val done=goals.size-remaining.size
    private val demo=data.optString("testLabel")
    private val names=remaining.joinToString("  ·  ") { it.getString("name") }

    private fun text(value:String,size:Int,color:Int=Color.WHITE,bold:Boolean=false) = TextView(c).apply {
        text=value; textSize=size.toFloat(); setTextColor(color)
        typeface=Typeface.create(if(bold) "sans-serif-medium" else "sans-serif",Typeface.NORMAL)
        gravity=Gravity.CENTER_VERTICAL
        isSingleLine=true
        ellipsize=TextUtils.TruncateAt.END
        includeFontPadding=false
    }
    private fun ring() = object:View(c) {
        val brush=Paint(Paint.ANTI_ALIAS_FLAG).apply {
            style=Paint.Style.STROKE; strokeWidth=dp(3).toFloat(); strokeCap=Paint.Cap.ROUND
        }
        override fun onDraw(canvas:Canvas) {
            val p=brush.strokeWidth
            val bounds=RectF(p,p,width-p,height-p)
            brush.color=Color.rgb(54,61,66)
            canvas.drawOval(bounds,brush)
            brush.color=mint
            canvas.drawArc(bounds,-90f,360f*done/goals.size,false,brush)
        }
    }
    private fun LinearLayout.fill(view:View) = addView(view,LinearLayout.LayoutParams(0,-1,1f))
    private fun LinearLayout.gap(n:Int) = addView(Space(c),dp(n),1)
    private fun control(label:String,description:String,color:Int,backgroundColor:Int,size:Int=15,click:()->Unit):TextView =
        text(label,size,color,true).apply {
            contentDescription=description
            gravity=Gravity.CENTER
            background=GradientDrawable().apply { cornerRadius=dp(24).toFloat();setColor(backgroundColor) }
            setOnClickListener { click() }
        }
    private fun dismiss() {
        if(alarm) c.getSystemService(NotificationManager::class.java).cancel(if(testing) data.optInt("testNotification",95) else 92)
        animateTo(false,true)
    }
    private fun open(dashboard:Boolean) {
        dismiss()
        if(!testing)runCatching { (if(dashboard) home(c) else openGoal(c,remaining.first())).send() }
    }
    init {
        background=shape
        clipToOutline=true
        compact.apply {
            gravity=Gravity.CENTER
            gap(12);addView(ring(),dp(24),dp(24));gap(6)
            fill(text(if(testing) demo else "${remaining.size} left",14,Color.WHITE,true))
            addView(control("×","Dismiss",muted,Color.TRANSPARENT,22){dismiss()},dp(42),-1)
            setOnClickListener { animateTo(true) }
        }
        panel.orientation=LinearLayout.VERTICAL
        panel.setPadding(dp(16),dp(9),dp(16),dp(12))
        val header=LinearLayout(c).apply {
            gravity=Gravity.CENTER_VERTICAL
            addView(ring(),dp(27),dp(27));gap(8)
            fill(text(if(testing) demo else "$done / ${goals.size} complete",15,mint,true))
            addView(text(if(alarm)"Practice alarm" else "Daily practice",13,muted))
            addView(control("−","Collapse",Color.WHITE,Color.TRANSPARENT,23){animateTo(false)},dp(42),dp(42))
            setOnClickListener { animateTo(false) }
        }
        panel.addView(header,-1,dp(42))
        panel.addView(text(names,19,Color.WHITE,true).apply {setOnClickListener { open(true) }},-1,dp(33))
        panel.addView(Space(c),1,dp(10))
        val buttons=LinearLayout(c).apply {
            gravity=Gravity.CENTER_VERTICAL
            fill(control("Practise  ↗","Practise on "+remaining.first().getString("name"),Color.BLACK,mint){open(false)})
            gap(8)
            if(wide>=dp(334)){
                addView(control("Goals","Open dashboard",Color.WHITE,dim,14){open(true)},dp(72),dp(46))
                gap(8)
            }
            addView(control("5m","Snooze five minutes",Color.WHITE,dim,14){
                if(!testing)runCatching { action(c,if(alarm)"snooze:5" else "snoozeCard").send() }
                dismiss()
            },dp(46),dp(46))
            gap(8)
            addView(control(if(alarm)"■" else "×",if(alarm)"Silence this alarm" else "Dismiss reminder",
                if(alarm)red else Color.WHITE,if(alarm)Color.rgb(58,24,30) else dim,if(alarm)18 else 23){dismiss()},dp(46),dp(46))
        }
        panel.addView(buttons,-1,dp(46))
        panel.visibility=INVISIBLE
        addView(panel,LayoutParams(wide,tall,Gravity.TOP or Gravity.CENTER_HORIZONTAL))
        addView(compact,LayoutParams(small,short,Gravity.TOP or Gravity.CENTER_HORIZONTAL))
    }
    fun present() {
        wm.addView(this,params)
        post { if(!disposed){
            if(testing) android.util.Log.i("ReminderTest","$demo overlayAttached=$isAttachedToWindow")
            postDelayed(expand,460)
        }}
    }
    private fun animateTo(full:Boolean,close:Boolean=false) {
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
                    if(close) dispose() else postDelayed(expire,if(full)20000L else 10000L)
                }
            })
            start()
        }
    }
    fun dispose() {
        if(disposed)return
        disposed=true
        animator?.removeAllListeners();animator?.cancel()
        removeCallbacks(expand);removeCallbacks(expire)
        runCatching { wm.removeViewImmediate(this) }
    }
}
