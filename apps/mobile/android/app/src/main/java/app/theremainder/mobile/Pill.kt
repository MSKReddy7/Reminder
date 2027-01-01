package app.theremainder.mobile

import android.app.KeyguardManager
import android.content.Context
import android.graphics.*
import android.graphics.drawable.GradientDrawable
import android.os.Build
import android.view.*
import android.widget.*
import org.json.JSONObject

internal object Pill {
    private val handler = android.os.Handler(android.os.Looper.getMainLooper())
    private val expire = Runnable { hide() }
    private var root: LinearLayout? = null
    private var manager: WindowManager? = null

    fun hideTest() { if(root?.tag == "delivery-test") hide() }
    fun hide() {
        handler.removeCallbacks(expire)
        root?.let { runCatching { manager?.removeViewImmediate(it) } }
        root = null
        manager = null
    }

    fun show(c: Context, data: JSONObject, goals: List<JSONObject>, left: List<JSONObject>, expanded: Boolean = false) {
        hide()
        if (Build.VERSION.SDK_INT < 26 || c.getSystemService(KeyguardManager::class.java).isKeyguardLocked) return
        val wm = c.getSystemService(WindowManager::class.java)
        val density = c.resources.displayMetrics.density
        fun dp(x:Int) = (density*x).toInt()
        val screen = if (Build.VERSION.SDK_INT >= 30) wm.currentWindowMetrics.bounds.width() else c.resources.displayMetrics.widthPixels
        val insets = if (Build.VERSION.SDK_INT >= 30) wm.currentWindowMetrics.windowInsets else null
        val cutout = if (Build.VERSION.SDK_INT >= 30) insets?.displayCutout?.boundingRects?.firstOrNull { it.top == 0 } else null
        val bar = if (Build.VERSION.SDK_INT >= 30) insets?.getInsets(WindowInsets.Type.statusBars())?.top ?: 0 else dp(24)
        val width = minOf(screen-dp(16),dp(if(expanded) 312 else data.getInt("width")))
        if(width<=0)return
        val pos = when (data.getString("position")) {
            "Left" -> 0
            "Right" -> screen
            "Center" -> screen/2
            else -> cutout?.centerX() ?: screen/2
        }
        val params = WindowManager.LayoutParams(width,if(expanded) -2 else dp(data.getInt("height")),
            WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY,
            WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE or WindowManager.LayoutParams.FLAG_NOT_TOUCH_MODAL,
            PixelFormat.TRANSLUCENT).apply {
                gravity=Gravity.TOP or Gravity.LEFT
                x=Policy.offset(screen,this.width,dp(8),pos)
                y=maxOf(bar,cutout?.bottom?:0)+dp(4)
                alpha=data.getInt("opacity")/100f
            }
        val light = data.getString("theme")=="Light"
        val percent = (goals.size-left.size)*100/goals.size
        val test = data.optString("testLabel")
        val box = LinearLayout(c).apply {
            if(test.isNotEmpty()) tag="delivery-test"
            orientation=if(expanded) LinearLayout.VERTICAL else LinearLayout.HORIZONTAL
            gravity=Gravity.CENTER
            background=GradientDrawable().apply { cornerRadius=dp(26).toFloat(); setColor(if(light) Color.WHITE else Color.rgb(12,16,18)) }
            setPadding(dp(10),dp(6),dp(10),dp(6))
            setOnClickListener { if(test.isNotEmpty()) hide() else show(c,data,goals,left,!expanded) }
        }
        fun label(text:String, tap:(()->Unit)?=null) {
            box.addView(TextView(c).apply {
                setTextColor(if(light) Color.BLACK else Color.WHITE)
                textSize=if(expanded) 15f else 12f
                this.text=text
                gravity=Gravity.CENTER
                if(tap!=null){ minHeight=dp(40);setOnClickListener { runCatching { tap() } } }
            })
        }
        val ring=object:View(c) {
            val paint=Paint(Paint.ANTI_ALIAS_FLAG).apply { style=Paint.Style.STROKE;strokeWidth=3*density;strokeCap=Paint.Cap.ROUND }
            override fun onDraw(canvas:Canvas) {
                val r=RectF(5f,5f,this.width.toFloat()-5,this.height.toFloat()-5)
                paint.color=Color.DKGRAY;canvas.drawOval(r,paint)
                paint.color=Color.rgb(64,211,157);canvas.drawArc(r,-90f,360f*percent/100,false,paint)
            }
        }
        box.addView(ring,dp(26),dp(26))
        label(if(test.isNotEmpty()) "  $test" else if(expanded) "The Remainder · $percent%" else "  ${left.size} left · $percent%")
        fun dismiss() {
            if(test.isEmpty()) state(c).edit().putLong("hidden",System.currentTimeMillis()+Policy.interval).apply()
            hide()
        }
        if(!expanded) label("    ×  ") { dismiss() }
        if(expanded) {
            label("Reset in ${(data.getLong("end")-System.currentTimeMillis())/60000} min")
            goals.sortedBy { it.getBoolean("done") }.take(4).forEach { g ->
                label((if(g.getBoolean("done")) "✓ " else "○ ")+g.getString("name")) { openGoal(c,g).send() }
            }
            label("Open dashboard") { hide();home(c).send() }
            label("Hide for 5 minutes") { dismiss() }
        }
        manager=wm
        runCatching {
            wm.addView(box,params)
            root=box
            if(test.isNotEmpty()) box.post {
                android.util.Log.i("ReminderTest","$test overlayAttached=${box.isAttachedToWindow}")
            }
            handler.postDelayed(expire,if(expanded) 45000L else 15000L)
            box.scaleX=.85f;box.scaleY=.85f
            box.animate().scaleX(1f).scaleY(1f).setDuration(220).setInterpolator(android.view.animation.OvershootInterpolator()).start()
        }.onFailure { hide() }
    }
}
