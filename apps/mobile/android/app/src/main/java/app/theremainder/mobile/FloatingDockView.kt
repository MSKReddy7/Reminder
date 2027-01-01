package app.theremainder.mobile

import android.animation.ValueAnimator
import android.content.Context
import android.graphics.*
import android.graphics.drawable.GradientDrawable
import android.net.Uri
import android.content.Intent
import android.os.*
import android.text.SpannableString
import android.text.Spanned
import android.text.style.ForegroundColorSpan
import android.view.*
import android.widget.*
import com.facebook.react.bridge.Arguments
import org.json.JSONObject
import kotlin.math.roundToInt

internal class FloatingDockView(c:Context,data:JSONObject,total:Int,left:List<JSONObject>):FrameLayout(c) {
    private var layer=DockLayerService.current
    private var wm=(layer?:c).getSystemService(WindowManager::class.java)
    private var pending=left
    fun recreate()=FloatingDockView(context,settings,count,pending)
    private val settings=JSONObject(data.toString())
    val testing=data.has("testLabel")
    private val style get()=settings.optJSONObject("dockStyle")?:emptyStyle
    private val emptyStyle=JSONObject()
    private val editor get()=testing && settings.optBoolean("preview")
    private fun color(key:String,fallback:Int)=runCatching {Color.parseColor(style.getString(key))}.getOrDefault(fallback)
    private var panelY=0
    private var pillX=0
    private var panelX=0
    private var pillRadius=0
    private var pillColor=Color.BLACK
    private var panelColor=Color.BLACK
    private var tileLimit=0
    private fun applyStyle(){
        motion.style=style
        motion.speed=style.optInt("speed",settings.optInt("dockSpeed",100)).coerceIn(50,200)
        val base=if(settings.optString("dockTheme")=="Slate")Color.rgb(19,29,42) else Color.BLACK
        pillColor=color("pillColor",base)
        panelColor=color("panelColor",base)
        shape.setStroke(style.optInt("outline",0),color("outlineColor",Color.GRAY))
        mini.setTextColor(color("miniColor",Color.WHITE))
        timer.setTextColor(color("timerColor",Color.WHITE))
        remaining.setTextColor(color("fillColor",mint))
        hint.setTextColor(timer.currentTextColor)
        updateHint()
        val font=when(style.optString("font")){
            "Regular"->Typeface.DEFAULT
            "Bold"->Typeface.DEFAULT_BOLD
            "Mono"->Typeface.MONOSPACE
            else->Typeface.create("sans-serif-medium",Typeface.NORMAL)
        }
        mini.typeface=font;timer.typeface=font
        fun visible(flag:Boolean)=if(flag)VISIBLE else GONE
        mark.visibility=visible(style.optBoolean("showMark",true))
        mini.visibility=visible(style.optBoolean("miniVisible",true) || mark.visibility!=VISIBLE)
        bar.visibility=visible(style.optBoolean("barVisible",true))
        scroll.visibility=visible(style.optBoolean("iconsVisible",settings.optBoolean("dockIcons",true)))
        timer.visibility=visible(style.optBoolean("timerVisible",true) || (bar.visibility!=VISIBLE && scroll.visibility!=VISIBLE))
        for((view,key) in listOf(mark to "mark",mini to "mini",timer to "timer",scroll to "icons",bar to "bar")){
            view.translationX=style.optInt(key+"X").toFloat()
            view.translationY=style.optInt(key+"Y").toFloat()
        }
        bar.invalidate()
        resetTimeout()
    }
    private fun resetTimeout(){
        removeCallbacks(collapseLater)
        val seconds=style.optLong("collapseSec",30)
        if(expanded && seconds>0 && !editor && !ReminderSound.ringingIsland)postDelayed(collapseLater,seconds*1000)
    }
    private fun formatTime(seconds:Long,format:String):String {
        val hours=seconds/3600
        val tail="%02d:%02d".format(seconds/60%60,seconds%60)
        return when(format){
            "MM:SS"->"%02d:%02d".format(seconds/60,seconds%60)
            "HH:MM"->"%02d:%02d".format(hours,seconds/60%60)
            "HH:MM:SS"->"%02d:%s".format(hours,tail)
            else->if(hours>0)"$hours:$tail" else tail
        }
    }
    private val motion=DockAnimator(this)
    private fun dp(value:Int)=(resources.displayMetrics.density*value).roundToInt()
    private val mint=Color.rgb(105,243,193)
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
        if(layer!=null)WindowManager.LayoutParams.TYPE_ACCESSIBILITY_OVERLAY else WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY,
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
        // Keep the system from animating x/y a second time after each resize.
        if(Build.VERSION.SDK_INT>=34)setCanPlayMoveAnimation(false)
        windowAnimations=0
        setTitle("Reminder dock")
    }
    private fun row()=LinearLayout(context).apply { gravity=Gravity.CENTER }
    private val pill=FrameLayout(c)
    private val panel=row().apply{ orientation=LinearLayout.VERTICAL;visibility=INVISIBLE }
    private fun timeLabel()=TextView(context).apply {
        setTextColor(Color.WHITE)
        gravity=Gravity.CENTER
        isSingleLine=true
        typeface=Typeface.create("sans-serif-medium",Typeface.NORMAL)
        includeFontPadding=false
        fontFeatureSettings="tnum"
        layoutDirection=LAYOUT_DIRECTION_LTR
        textDirection=TEXT_DIRECTION_LTR
    }
    private fun rounded(color:Int,r:Int)=GradientDrawable().apply{setColor(color);cornerRadius=dp(r).toFloat()}
    private val mark=ImageView(context).apply { setImageResource(R.drawable.mark) }
    private val mini=timeLabel().apply { gravity=Gravity.END or Gravity.CENTER_VERTICAL }
    private val timer=timeLabel()
    private val remaining=timeLabel()
    private val hint=timeLabel().apply {
        typeface=Typeface.DEFAULT
        alpha=.76f
        setOnClickListener { expand(false) }
    }
    private fun updateHint() {
        val label=Policy.dockHint(ReminderSound.ringingIsland,testing,style.optBoolean("outside",true))
        if(hint.text!=label)hint.text=label
    }
    private fun panelTime(seconds:Long):CharSequence {
        val text=formatTime(seconds,style.optString("format","HH:MM:SS"))
        if(seconds%2L==0L || !ValueAnimator.areAnimatorsEnabled())return text
        // A color span preserves the width of the separators as they blink.
        return SpannableString(text).apply {
            text.forEachIndexed { i,ch ->
                if(ch==':')setSpan(ForegroundColorSpan(Color.TRANSPARENT),i,i+1,Spanned.SPAN_EXCLUSIVE_EXCLUSIVE)
            }
        }
    }
    private val icons=row()
    private val scroll=HorizontalScrollView(c).apply {
        isHorizontalScrollBarEnabled=false
        isFillViewport=true
        addView(icons,LayoutParams(-2,-1))
    }
    private val bar=object:View(c){
        private val pen=Paint(Paint.ANTI_ALIAS_FLAG).apply{strokeCap=Paint.Cap.ROUND}
        override fun onDraw(canvas:Canvas){
            pen.strokeWidth=height.toFloat()
            val r=height/2f
            pen.strokeCap=if(style.optBoolean("barRound",true))Paint.Cap.ROUND else Paint.Cap.BUTT
            pen.color=color("trackColor",Color.rgb(49,53,56))
            canvas.drawLine(r,r,width-r,r,pen)
            if(value>0){
                pen.color=color("fillColor",mint)
                canvas.drawLine(r,r,r+(width-height)*value,r,pen)
            }
        }
    }
    private var screen=CameraCutoutDetector.read(wm,this)
    private var small=1
    private var short=1
    private var wide=1
    private var tall=1
    private var topOffset=0
    private var edgeInset=0
    private var radius=0
    private var blur=0
    private val collapseLater=Runnable {if(!ReminderSound.ringingIsland)expand(false)}
    private val endTest=Runnable {DockStateManager.hideTest()}
    private val tick=object:Runnable {
        override fun run(){
            if(disposed || closing)return
            val ms=settings.optLong("end")-System.currentTimeMillis()
            if(ms<=0 || !DockPermissionManager.allowed(context)){DockStateManager.close();return}
            val seconds=(ms+999)/1000
            if(expanded)updateHint()
            timer.text=panelTime(seconds)
            mini.text=formatTime(seconds,style.optString("miniFormat","Auto"))
            postDelayed(this,(ms-1)%1000+1)
        }
    }
    init {
        background=shape
        clipToOutline=true
        pill.addView(mark)
        pill.addView(mini)
        pill.setOnClickListener{expand(true)}
        timer.setOnClickListener{expand(false)}
        icons.setOnClickListener { expand(false) }
        panel.addView(timer)
        panel.addView(scroll)
        panel.addView(remaining)
        panel.addView(bar)
        panel.addView(hint)
        addView(panel,LayoutParams(1,1,Gravity.TOP or Gravity.CENTER_HORIZONTAL))
        addView(pill,LayoutParams(1,1,Gravity.TOP or Gravity.CENTER_HORIZONTAL))
        setOnClickListener {expand(!expanded)}
        change(data)
        progress(total,left)
    }
    fun present(){
        try {
            wm.addView(this,params)
        } catch(e:RuntimeException){
            if(layer==null)throw e
            android.util.Log.w("FloatingDock","Using ordinary overlay",e)
            layer=null
            wm=context.getSystemService(WindowManager::class.java)
            params.type=WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY
            wm.addView(this,params)
        }
        post {
            if(!disposed){
                arrange();motion.appear(true);tick.run()
                if(testing)postDelayed(endTest,if(editor)300000 else 15000)
            }
        }
    }
    fun change(config:JSONObject) {
        val keys=listOf("dockStyle","width","height","dockClock","expandedWidth","dockFullWidth","opacity","position","dockX","dockY","dockSpeed","dockTheme","dockIcons","end")
        var dirty=small==1
        for(key in keys)if(config.has(key) && settings.opt(key).toString()!=config.opt(key).toString()){
            settings.put(key,config.get(key));dirty=true
        }
        if(!dirty)return
        applyStyle()
        arrange()
    }
    fun arrange(){
        if(disposed)return
        screen=CameraCutoutDetector.read(wm,this)
        val clock=settings.optBoolean("dockClock",true)
        val ref=Policy.clockBounds(screen.width,screen.height+screen.status)
        val pos=settings.optString("position")
        val limit=(screen.width-dp(16)).coerceAtLeast(1)
        val defaultTop=if(pos=="Manual")dp(settings.optInt("dockY")) else if(clock)ref.top else 0
        topOffset=style.optInt("pillTop",defaultTop)
        val inset=if(Build.VERSION.SDK_INT>=28)maxOf(0,screen.status-topOffset) else 0
        val hole=screen.cutout?.takeIf{ it.top==0 && !it.isEmpty && it.bottom>topOffset }
        val gap=if(hole!=null)hole.width()+style.optInt("cameraGap",dp(5)/2)*2 else 0
        small=minOf(limit,maxOf(if(clock)ref.width else dp(settings.optInt("width",164).coerceIn(125,320)),gap+dp(92)))
        small=style.optInt("pillW",small).coerceIn(1,screen.width)
        short=maxOf(if(clock)ref.height else dp(settings.optInt("height",46).coerceIn(36,90)),inset+dp(6))
        short=style.optInt("pillH",short).coerceIn(1,screen.height)
        pillRadius=style.optInt("pillRadius",short/2)
        val left=style.optInt("pillX",Policy.offset(screen.width,small,dp(8),center(pos))).coerceIn(0,screen.width-small)
        pillX=left
        val local=(hole?.centerX()?:0)-screen.left-left
        val overlaps=hole!=null && local+gap/2>0 && local-gap/2<small
        val iconSize=style.optInt("markSize",minOf(short*2/3,ref.icon)).coerceIn(1,minOf(short,small))
        val pad=if(clock)ref.iconInset else dp(10)
        val timePad=if(clock)ref.timeInset else dp(11)
        var iconStart=pad
        var textEnd=small-timePad
        var textStart=iconStart+iconSize+dp(4)
        if(overlaps){
            if(local-gap/2<iconStart+iconSize){
                iconStart=maxOf(pad,local+gap/2)
                textStart=iconStart+iconSize+dp(4)
            }else if(textEnd-local-gap/2<dp(40)){
                textEnd=local-gap/2
            }else textStart=local+gap/2
        }
        val reverse=style.optBoolean("reverse")
        if(reverse){
            iconStart=small-pad-iconSize
            textStart=pad
            textEnd=if(overlaps && local>gap/2+pad)local-gap/2 else iconStart-dp(4)
            mini.gravity=Gravity.START or Gravity.CENTER_VERTICAL
        }else mini.gravity=Gravity.END or Gravity.CENTER_VERTICAL
        mark.layoutParams=LayoutParams(iconSize,iconSize,Gravity.LEFT or Gravity.CENTER_VERTICAL).apply{leftMargin=iconStart}
        mini.layoutParams=LayoutParams((textEnd-textStart).coerceAtLeast(1),-1,Gravity.LEFT).apply{leftMargin=textStart}
        mini.setAutoSizeTextTypeUniformWithConfiguration(10,style.optInt("miniSize",ref.timeSize).coerceAtLeast(11),1,android.util.TypedValue.COMPLEX_UNIT_PX)
        edgeInset=if(clock)ref.side else if(settings.optBoolean("dockFullWidth",true))0 else dp(8)
        val defaultW=if(clock || settings.optBoolean("dockFullWidth",true))screen.width-2*edgeInset
             else maxOf(small,minOf(limit,dp(settings.optInt("expandedWidth",380).coerceIn(280,560))))
        wide=style.optInt("panelW",defaultW).coerceIn(1,screen.width)
        panelX=style.optInt("panelX",Policy.offset(screen.width,wide,if(style.has("panelW"))0 else edgeInset,center(pos)))
            .coerceIn(0,screen.width-wide)
        panelY=style.optInt("panelTop",defaultTop)
        radius=style.optInt("panelRadius",ref.radius)
        val hasIcons=scroll.visibility==VISIBLE
        val hasTimer=timer.visibility==VISIBLE
        val hasBar=bar.visibility==VISIBLE
        val defaultInset=if(Build.VERSION.SDK_INT>=28)maxOf(0,screen.status-panelY) else 0
        val minContent=dp(36)+(if(hasIcons)dp(20) else 0)+(if(hasTimer)dp(14) else 0)+(if(hasBar)dp(4) else 0)
        tall=style.optInt("panelH",maxOf(ref.panelHeight,defaultInset+dp(if(hasIcons)68 else 40)))
            .coerceIn(minContent.coerceAtLeast(1),maxOf(minContent,minOf(screen.height,(screen.height+screen.status)*2/3)))
        val inside=style.optInt("contentTop",defaultInset).coerceIn(0,maxOf(0,tall-minContent))
        val available=(tall-inside).coerceAtLeast(1)
        val side=style.optInt("padding",ref.contentInset).coerceIn(0,wide/3)
        val bottom=style.optInt("bottom",available/9).coerceIn(0,maxOf(0,available-minContent))
        val contentHeight=available-bottom
        val labelHeight=minOf(dp(21),contentHeight/7).coerceAtLeast(dp(14))
        val hintHeight=minOf(dp(23),contentHeight/6).coerceAtLeast(dp(14))
        val hintGap=minOf(dp(4),contentHeight/28)
        val room=contentHeight-labelHeight-hintHeight-hintGap
        val labelWidth=wide-2*side
        remaining.layoutParams=LinearLayout.LayoutParams(labelWidth,labelHeight)
        hint.layoutParams=LinearLayout.LayoutParams(labelWidth,hintHeight).apply { topMargin=hintGap }
        remaining.setAutoSizeTextTypeUniformWithConfiguration(8,dp(13).coerceAtLeast(9),1,android.util.TypedValue.COMPLEX_UNIT_PX)
        hint.setAutoSizeTextTypeUniformWithConfiguration(8,dp(11).coerceAtLeast(9),1,android.util.TypedValue.COMPLEX_UNIT_PX)
        val thickness=if(hasBar)style.optInt("thickness",maxOf(3,available/17)).coerceIn(1,maxOf(1,room/3)) else 0
        val space=if(hasBar)minOf(dp(4),room/12) else 0
        val rows=room-space-thickness
        val iconHeight=if(!hasIcons)0 else if(!hasTimer)rows else
            maxOf(rows*42/100,style.optInt("tileSize",0)).coerceAtMost(rows*3/4)
        tileLimit=iconHeight
        val timeHeight=if(hasTimer)rows-iconHeight else 0
        panel.setPadding(0,inside,0,bottom)
        timer.layoutParams=LinearLayout.LayoutParams(wide,timeHeight.coerceAtLeast(1))
        timer.setAutoSizeTextTypeUniformWithConfiguration(8,style.optInt("timerSize",ref.bigTimeSize).coerceAtLeast(9),1,android.util.TypedValue.COMPLEX_UNIT_PX)
        scroll.layoutParams=LinearLayout.LayoutParams(wide-2*side,iconHeight)
        val barWidth=style.optInt("barWidth",wide-2*side).coerceIn(1,wide)
        bar.layoutParams=LinearLayout.LayoutParams(barWidth,thickness).apply{topMargin=space}
        for(i in 0 until icons.childCount)styleIcon(icons.getChildAt(i) as GoalIcon)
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
        val slide=motion.slide
        val horizontal=if(slide)Policy.slideWidth(f) else f
        val vertical=if(slide)Policy.slideHeight(f) else f
        params.width=small+((wide-small)*horizontal).roundToInt()
        params.height=short+((tall-short)*vertical).roundToInt()
        val p=vertical.coerceIn(0f,1f)
        params.x=(pillX+(panelX-pillX)*horizontal).roundToInt().coerceIn(0,maxOf(0,screen.width-params.width))
        params.y=Policy.dockTop((topOffset+(panelY-topOffset)*p).roundToInt(),screen.height+screen.status,params.height)
        shape.cornerRadius=pillRadius+(radius-pillRadius)*p
        shape.setColor(android.animation.ArgbEvaluator().evaluate(p,pillColor,panelColor) as Int)
        val opacity=style.optInt("pillOpacity",settings.optInt("opacity",95))/100f
        params.alpha=(opacity+(style.optInt("panelOpacity",100)/100f-opacity)*p).coerceIn(.25f,1f)
        invalidateOutline()
        pill.alpha=(1-4*f).coerceIn(0f,1f)
        panel.translationY=if(slide)Policy.slideOffset(params.height,tall) else 0f
        panel.alpha=if(slide)((f-.16f)/.48f).coerceIn(0f,1f) else ((f-.34f)/.66f).coerceIn(0f,1f)
        panel.scaleX=if(slide)1f else .86f+.14f*f
        panel.scaleY=panel.scaleX
        if(Build.VERSION.SDK_INT>=31){
            val next=if(panel.alpha<=0f)0 else ((1f-panel.alpha)*style.optInt("blurPx",dp(9))).roundToInt()
            if(blur!=next){
                blur=next
                panel.setRenderEffect(if(blur==0)null else RenderEffect.createBlurEffect(
                    blur.toFloat(),blur.toFloat(),Shader.TileMode.CLAMP))
            }
        }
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
        if(full)updateHint() else if(!testing)ReminderSound.stopIsland()
        if(expanded==full){if(full)resetTimeout();return}
        expanded=full
        resetTimeout()
        motion.resize(fraction,if(full)1f else 0f){frame(it)}
        FloatingDockModule.emit(if(full)"dockExpanded" else "dockCollapsed")
    }
    override fun dispatchTouchEvent(event:MotionEvent):Boolean {
        if(event.actionMasked==MotionEvent.ACTION_OUTSIDE){
            if(expanded && style.optBoolean("outside",true))expand(false)
            return true
        }
        return super.dispatchTouchEvent(event)
    }
    private fun styleIcon(icon:GoalIcon){
        val size=style.optInt("tileSize",dp(34)).coerceIn(1,maxOf(1,tileLimit))
        val gap=style.optInt("tileGap",2*dp(3))
        icon.background=if(style.optBoolean("transparentTile"))null else
            GradientDrawable().apply {setColor(color("tileColor",surface));cornerRadius=style.optInt("tileRadius",dp(10)).toFloat()}
        icon.applyStyle(style.optInt("glyphSize",67),if(style.optBoolean("brandColors",true))null else color("glyphColor",Color.WHITE))
        icon.layoutParams=LinearLayout.LayoutParams(size,size).apply {setMargins(gap/2,0,gap-gap/2,0)}
    }
    fun progress(total:Int,left:List<JSONObject>){
        if(disposed)return
        pending=left
        count=total
        remaining.text="${left.size}/$total left"
        val done=(total-left.size).coerceAtLeast(0)
        val next=(100f*done/maxOf(total,1)).roundToInt()
        pill.contentDescription="Time until midnight. Expand dock"
        if(target!=next){
            target=next
            progressAnimation?.cancel()
            progressAnimation=ValueAnimator.ofFloat(value,next/100f).apply{
                duration=motion.duration(style.optLong("progressMs",480))
                addUpdateListener{
                    value=it.animatedValue as Float
                    bar.invalidate()
                }
                start()
            }
        }
        val ordered=if(style.optBoolean("reverseIcons"))left.asReversed() else left
        val key=ordered.joinToString { it.optString("name")+it.optString("url") }
        if(key!=lastIcons){
            lastIcons=key
            icons.removeAllViews()
            ordered.forEachIndexed { index,goal->
                val icon=GoalIcon(context,goal).apply{
                    styleIcon(this)
                    alpha=0f
                    animate().alpha(1f).setStartDelay(index.coerceAtMost(7)*style.optLong("stagger",30)).setDuration(motion.duration(style.optLong("iconsMs",230)))
                    setOnClickListener{
                        if(ReminderSound.ringingIsland || !style.optBoolean("launch",true)){expand(false);return@setOnClickListener}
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
                icons.addView(icon)
            }
            if(isAttachedToWindow)motion.pulse(mark)
        }
    }
    fun exit(complete:Boolean,finish:()->Unit){
        closing=true
        removeCallbacks(tick);removeCallbacks(collapseLater);removeCallbacks(endTest)
        if(complete){
            progress(count,emptyList())
            mini.text="✓"
            timer.text="✓"
            motion.pulse(mark)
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
    private var glyphScale=.67f
    fun applyStyle(scale:Int,tint:Int?){glyphScale=scale/100f;paint.color=tint?:Color.parseColor(glyph.first);invalidate()}
    init { contentDescription=goal.optString("name") }
    override fun onDraw(canvas:Canvas) {
        val size=minOf(width,height)*glyphScale
        canvas.translate((width-size)/2,(height-size)/2)
        canvas.scale(size/24f,size/24f)
        path?.let { canvas.drawPath(it,paint) }
    }
}
