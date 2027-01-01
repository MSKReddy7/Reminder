package app.theremainder.mobile

import android.animation.ValueAnimator
import android.content.Context
import android.graphics.*
import android.graphics.drawable.GradientDrawable
import android.net.Uri
import android.content.Intent
import android.os.*
import android.view.*
import android.widget.*
import com.facebook.react.bridge.Arguments
import org.json.JSONObject
import kotlin.math.roundToInt

internal class FloatingDockView(c:Context,data:JSONObject,total:Int,left:List<JSONObject>):FrameLayout(c) {
    private val wm=c.getSystemService(WindowManager::class.java)
    private val settings=JSONObject(data.toString())
    val testing=data.has("testLabel")
    private val motion=DockAnimator(this)
    private fun dp(value:Int)=(resources.displayMetrics.density*value).roundToInt()
    private val mint=Color.rgb(105,243,193)
    private val muted=Color.rgb(178,188,201)
    private val surface=Color.rgb(35,39,45)
    private var fraction=0f
    private var value=0f
    private var target=-1
    private var lastIcons=""
    private var lastPosition=""
    private var progressAnimation:ValueAnimator?=null
    private var count=total
    var expanded=false
        private set
    var closing=false
        private set
    private var disposed=false
    private val shape=GradientDrawable()
    private val params=WindowManager.LayoutParams(1,1,
        WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY,
        WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE or WindowManager.LayoutParams.FLAG_NOT_TOUCH_MODAL or
            WindowManager.LayoutParams.FLAG_WATCH_OUTSIDE_TOUCH,PixelFormat.TRANSLUCENT).apply{
        gravity=Gravity.TOP or Gravity.LEFT
        // Ask for edge-to-edge layout behind transparent system bars. Android
        // still owns bar touches, layering, and any manufacturer safety inset.
        if(Build.VERSION.SDK_INT>=30){
            setFitInsetsTypes(WindowInsets.Type.navigationBars())
            layoutInDisplayCutoutMode=WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_ALWAYS
        }else if(Build.VERSION.SDK_INT>=28){
            flags=flags or WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN
            layoutInDisplayCutoutMode=WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES
        }
        windowAnimations=0
        setTitle("Remainder dock")
    }
    private fun row()=LinearLayout(context).apply { gravity=Gravity.CENTER }
    private val pill=row()
    private val lens=Space(c)
    private val leading=row()
    private val trailing=row()
    private val panel=row().apply{ orientation=LinearLayout.VERTICAL;visibility=INVISIBLE }
    private fun label(textValue:String,size:Int,color:Int=Color.WHITE)=TextView(context).apply {
        text=textValue;setTextColor(color);gravity=Gravity.CENTER;isSingleLine=true
        typeface=Typeface.create("sans-serif-medium",Typeface.NORMAL)
        includeFontPadding=false
        setAutoSizeTextTypeUniformWithConfiguration(9,size,1,android.util.TypedValue.COMPLEX_UNIT_DIP)
        setPadding(dp(2),0,dp(2),0)
    }
    private fun rounded(color:Int,r:Int)=GradientDrawable().apply{setColor(color);cornerRadius=dp(r).toFloat()}
    private fun button(title:String,description:String,primary:Boolean=false,action:()->Unit)=
        label(title,14,if(primary)Color.BLACK else Color.WHITE).apply{
            contentDescription=description
            background=rounded(if(primary)mint else surface,19)
            setOnClickListener { action() }
        }
    private fun LinearLayout.fill(child:View,weight:Float=1f)=addView(child,LinearLayout.LayoutParams(0,-1,weight))
    private fun LinearLayout.gap(width:Int)=addView(Space(context),dp(width),1)
    private fun mark()=ImageView(context).apply {setImageResource(R.drawable.mark)}
    private val mini=label("",14)
    private val miniStatus=label("",13,mint)
    private val title=label("The Remainder",17).apply {gravity=Gravity.START or Gravity.CENTER_VERTICAL}
    private val summary=label("",14,muted).apply{gravity=Gravity.START or Gravity.CENTER_VERTICAL}
    private val percent=label("",17,mint)
    private val timer=label("",20).apply {fontFeatureSettings="tnum"}
    private val icons=row()
    private val scroll=HorizontalScrollView(c).apply {
        isHorizontalScrollBarEnabled=false
        isFillViewport=true
        addView(icons,LayoutParams(-2,-1))
    }
    private inner class Meter(val circle:Boolean):View(context){
        private val pen=Paint(Paint.ANTI_ALIAS_FLAG).apply{strokeCap=Paint.Cap.ROUND}
        override fun onDraw(canvas:Canvas){
            pen.style=Paint.Style.STROKE
            pen.strokeWidth=dp(if(circle)3 else 6).toFloat()
            val inset=pen.strokeWidth/2
            fun draw(amount:Float,color:Int){
                pen.color=color
                if(circle)canvas.drawArc(inset,inset,width-inset,height-inset,-90f,360*amount,false,pen)
                else canvas.drawLine(inset,height/2f,inset+(width-2*inset)*amount,height/2f,pen)
            }
            draw(1f,Color.rgb(54,62,69))
            if(value>0)draw(value,mint)
        }
    }
    private val ring=Meter(true)
    private val bar=Meter(false)
    private val refresh=button("Refresh","Refresh platforms"){
        FloatingDockModule.emit("refreshRequested")
        if(!testing)reconcile(context.applicationContext,true)
        else motion.pulse(ring)
    }
    private var screen=CameraCutoutDetector.read(wm,this)
    private var small=1
    private var short=1
    private var wide=1
    private var tall=1
    private val collapseLater=Runnable {expand(false)}
    private val endTest=Runnable {DockStateManager.hideTest()}
    private val tick=object:Runnable {
        override fun run(){
            if(disposed || closing)return
            val ms=settings.optLong("end")-System.currentTimeMillis()
            if(ms<=0 || !DockPermissionManager.allowed(context)){DockStateManager.close();return}
            val seconds=(ms+999)/1000
            timer.text="%02d:%02d:%02d".format(seconds/3600,seconds/60%60,seconds%60)
            postDelayed(this,(ms-1)%1000+1)
        }
    }
    init {
        background=shape;clipToOutline=true
        shape.setStroke(maxOf(1,dp(1)),Color.argb(65,146,166,172))
        leading.addView(ring,dp(18),dp(18))
        leading.fill(mini)
        trailing.fill(miniStatus)
        trailing.addView(mark(),dp(23),dp(23))
        pill.addView(leading,1,-1)
        pill.addView(lens,1,1)
        pill.addView(trailing,1,-1)
        pill.setOnClickListener{expand(true)}
        panel.setPadding(dp(16),dp(10),dp(16),dp(12))
        val head=row().apply{
            addView(mark(),dp(30),dp(30));gap(6);fill(title);gap(6)
            val countdown=row().apply {
                orientation=LinearLayout.VERTICAL
                addView(label("Until midnight",11,muted).apply{gravity=Gravity.END or Gravity.CENTER_VERTICAL},-1,dp(15))
                timer.gravity=Gravity.END or Gravity.CENTER_VERTICAL
                addView(timer,-1,dp(25))
            }
            addView(countdown,dp(102),dp(40))
            setOnClickListener { expand(false) }
            setOnLongClickListener { DockStateManager.dismiss(context);true }
        }
        panel.addView(head,-1,dp(42))
        panel.addView(row().apply{fill(summary);addView(percent,dp(58),-1)},-1,dp(32))
        panel.addView(bar,-1,dp(10))
        panel.addView(scroll,-1,dp(52))
        panel.addView(Space(c),-1,dp(9))
        panel.addView(row().apply{
            fill(refresh);gap(9)
            fill(button("Dashboard","Open dashboard",true){
                expand(false)
                runCatching {
                    context.startActivity(Intent(Intent.ACTION_VIEW,Uri.parse("remainder://today"),context,MainActivity::class.java)
                        .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP))
                }.onFailure { runCatching {home(context).send()} }
            },1.25f)
        },-1,dp(40))
        addView(panel,LayoutParams(1,1,Gravity.TOP or Gravity.CENTER_HORIZONTAL))
        addView(pill,LayoutParams(1,1,Gravity.TOP or Gravity.CENTER_HORIZONTAL))
        setOnClickListener {expand(!expanded)}
        change(data)
        progress(total,left)
    }
    fun present(){
        wm.addView(this,params)
        post {
            if(!disposed){
                arrange();motion.appear(true);tick.run()
                if(testing)postDelayed(endTest,if(settings.optBoolean("preview"))60000 else 15000)
            }
        }
    }
    fun change(config:JSONObject) {
        val keys=listOf("width","height","expandedWidth","dockFullWidth","opacity","position","dockX","dockY","dockSpeed","dockTheme","dockIcons","end")
        var dirty=small==1
        for(key in keys)if(config.has(key) && settings.opt(key)!=config.opt(key)){
            settings.put(key,config.get(key));dirty=true
        }
        if(!dirty)return
        motion.speed=settings.optInt("dockSpeed",100)
        params.alpha=settings.optInt("opacity",95).coerceIn(50,100)/100f
        shape.setColor(if(settings.optString("dockTheme")=="Slate")Color.rgb(19,29,42) else Color.BLACK)
        scroll.visibility=if(settings.optBoolean("dockIcons",true))VISIBLE else GONE
        arrange()
    }
    fun arrange(){
        if(disposed)return
        screen=CameraCutoutDetector.read(wm,this)
        val limit=(screen.width-dp(16)).coerceAtLeast(1)
        val pos=settings.optString("position")
        val manual=pos=="Manual"
        val top=if(manual)dp(settings.optInt("dockY")) else 0
        val hole=screen.cutout?.takeIf { it.top==0 && !it.isEmpty && it.bottom>top }
        val gap=if(hole!=null)hole.width()+dp(8) else 0
        small=minOf(limit,maxOf(dp(settings.optInt("width",164).coerceIn(125,320)),gap+dp(130)))
        short=dp(settings.optInt("height",46).coerceIn(42,90))
        val inset=if(Build.VERSION.SDK_INT>=28)maxOf(0,screen.status-top) else 0
        if(inset>0)short=maxOf(short,inset+dp(14))
        // Leave space for the lens. A corner camera gets an empty end cap.
        val left=Policy.offset(screen.width,small,dp(8),center(pos))
        val local=(hole?.centerX()?:0)-screen.left-left
        val overlaps=hole!=null && local+gap/2>0 && local-gap/2<small
        val room=dp(55)
        val pad=dp(9)
        val mid=overlaps && local-gap/2>=room && small-local-gap/2>=room
        val start=if(overlaps && !mid && local<small/2)maxOf(pad,local+gap/2) else pad
        val end=if(overlaps && !mid && local>=small/2)maxOf(pad,small-local+gap/2) else pad
        pill.setPadding(start,0,end,0)
        val space=if(mid)gap else 0
        val a=if(mid)local-space/2-start else (small-start-end)/2
        leading.layoutParams=LinearLayout.LayoutParams(maxOf(1,a),-1)
        lens.layoutParams=LinearLayout.LayoutParams(space,1)
        trailing.layoutParams=LinearLayout.LayoutParams(maxOf(1,small-start-end-space-a),-1)
        wide=if(settings.optBoolean("dockFullWidth",true)) screen.width
            else maxOf(small,minOf(limit,dp(settings.optInt("expandedWidth",380).coerceIn(280,560))))
        panel.setPadding(dp(16),inset+dp(10),dp(16),dp(12))
        tall=minOf(screen.height+screen.status,inset+dp(if(scroll.visibility==GONE)155 else 207))
        panel.layoutParams=LayoutParams(wide,tall,Gravity.TOP or Gravity.CENTER_HORIZONTAL)
        pill.layoutParams=LayoutParams(small,short,Gravity.TOP or Gravity.CENTER_HORIZONTAL)
        frame(fraction)
    }
    private fun center(pos:String)=when(pos){
            "Left"->0
            "Right"->screen.width
            "Center"->screen.width/2
            "Manual"->dp(settings.optInt("dockX"))+small/2
            else -> screen.cutout?.let{it.centerX()-screen.left} ?: screen.width/2
        }
    private fun frame(f:Float){
        if(disposed)return
        fraction=f
        val pos=settings.optString("position")
        val center=center(pos)
        params.width=small+((wide-small)*f).roundToInt()
        params.height=short+((tall-short)*f).roundToInt()
        val edge=wide==screen.width
        val margin=if(edge)(dp(8)*(1f-f)).roundToInt() else dp(8)
        params.x=Policy.offset(screen.width,params.width,margin,center)
        params.y=dp(if(pos=="Manual")settings.optInt("dockY") else 0)
            .coerceIn(0,maxOf(0,screen.height-params.height))
        val bottom=short/2f+(dp(26)-short/2f)*f
        val top=if(edge && params.y==0)short/2f*(1-f) else bottom
        shape.cornerRadii=floatArrayOf(top,top,top,top,bottom,bottom,bottom,bottom)
        val opacity=settings.optInt("opacity",95).coerceIn(50,100)/100f
        params.alpha=opacity+(1f-opacity)*f
        shape.setStroke(if(edge && f==1f)0 else dp(1),Color.argb(65,146,166,172))
        invalidateOutline()
        pill.alpha=(1-4*f).coerceIn(0f,1f)
        panel.alpha=((f-.50f)*2).coerceIn(0f,1f)
        pill.visibility=if(pill.alpha>0)VISIBLE else INVISIBLE
        panel.visibility=if(panel.alpha>0)VISIBLE else INVISIBLE
        if(isAttachedToWindow){
            runCatching { wm.updateViewLayout(this,params) }.onFailure {DockStateManager.close()}
            val key="${params.x}:${params.y}"
            if((f==0f || f==1f) && key!=lastPosition){
                lastPosition=key
                FloatingDockModule.emit("positionChanged",Arguments.createMap().apply{
                    putDouble("x",params.x/resources.displayMetrics.density.toDouble())
                    putDouble("y",params.y/resources.displayMetrics.density.toDouble())
                })
            }
        }
    }
    fun expand(full:Boolean){
        if(disposed || closing)return
        removeCallbacks(collapseLater)
        if(full)postDelayed(collapseLater,30000)
        if(expanded==full)return
        expanded=full
        motion.resize(fraction,if(full)1f else 0f){frame(it)}
        FloatingDockModule.emit(if(full)"dockExpanded" else "dockCollapsed")
    }
    override fun dispatchTouchEvent(event:MotionEvent):Boolean {
        if(event.actionMasked==MotionEvent.ACTION_OUTSIDE){
            if(expanded)expand(false)
            return true
        }
        return super.dispatchTouchEvent(event)
    }
    fun progress(total:Int,left:List<JSONObject>){
        if(disposed)return
        count=total
        val done=(total-left.size).coerceAtLeast(0)
        val next=(100f*done/maxOf(total,1)).roundToInt()
        mini.text=if(left.isEmpty())"Done" else "${left.size} left"
        summary.text="$done done   ·   ${left.size} remaining"
        pill.contentDescription="The Remainder, $next percent, ${left.size} remaining. Expand dock"
        if(target!=next){
            target=next
            progressAnimation?.cancel()
            progressAnimation=ValueAnimator.ofFloat(value,next/100f).apply{
                duration=motion.duration(480)
                addUpdateListener{
                    value=it.animatedValue as Float
                    val text="${(100*value).roundToInt()}%"
                    percent.text=text;miniStatus.text=text
                    ring.invalidate();bar.invalidate()
                }
                start()
            }
        }
        val key=left.joinToString { it.optString("name")+it.optString("url") }
        if(key!=lastIcons){
            lastIcons=key
            icons.removeAllViews()
            left.forEachIndexed { index,goal->
                val icon=GoalIcon(context,goal).apply{
                    background=rounded(surface,15)
                    alpha=0f
                    animate().alpha(1f).setStartDelay(index.coerceAtMost(7)*30L).setDuration(motion.duration(230))
                    setOnClickListener{
                        FloatingDockModule.emit("platformClicked",goal.optString("platform",goal.optString("name")))
                        expand(false)
                        val uri=Uri.parse(goal.optString("url"))
                        if(uri.scheme=="https" && !uri.host.isNullOrEmpty()){
                            runCatching { context.startActivity(Intent(Intent.ACTION_VIEW,uri)
                                .addCategory(Intent.CATEGORY_BROWSABLE).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)) }
                                .onFailure{Toast.makeText(context,"No app can open this link",Toast.LENGTH_SHORT).show()}
                        }else runCatching {home(context).send()}
                    }
                }
                icons.addView(icon,LinearLayout.LayoutParams(dp(42),dp(42)).apply {setMargins(dp(3),0,dp(3),0)})
            }
            if(isAttachedToWindow)motion.pulse(ring)
        }
    }
    fun exit(complete:Boolean,finish:()->Unit){
        closing=true
        removeCallbacks(tick);removeCallbacks(collapseLater);removeCallbacks(endTest)
        if(complete){
            progress(count,emptyList())
            title.text="All goals complete"
            motion.pulse(ring)
        }
        if(!isShown){finish();return}
        val disappear=Runnable{if(!disposed)motion.appear(false,finish)}
        if(complete)postDelayed(disappear,motion.duration(850))else disappear.run()
    }
    fun dispose(){
        disposed=true
        motion.cancel();progressAnimation?.cancel()
        removeCallbacks(tick);removeCallbacks(collapseLater);removeCallbacks(endTest)
        runCatching {wm.removeViewImmediate(this)}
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
