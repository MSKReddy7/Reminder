package app.theremainder.mobile

import android.animation.*
import android.view.View
import android.view.animation.LinearInterpolator
import androidx.dynamicanimation.animation.*

internal class DockAnimator(private val root:View) {
    var speed=100
    var style=org.json.JSONObject()
    private var motion:ValueAnimator?=null
    private var fade:AnimatorSet?=null
    private var spring:SpringAnimation?=null
    private val ease=android.view.animation.PathInterpolator(.2f,.78f,.2f,1f)
    fun duration(ms:Long)=ms*100/speed.coerceIn(50,200)
    val slide get()=style.optString("easing","Slide")=="Slide"
    fun resize(from:Float,to:Float,frame:(Float)->Unit) {
        motion?.cancel()
        val opening=to>from
        // Morph the bounds in the same phases as the timer, including its small settle.
        val clock=style.optString("easing","Slide")=="Clock"
        val samples=if(!clock)floatArrayOf(0f,1f) else if(opening)floatArrayOf(0f,.06f,.37f,.58f,.76f,.88f,.96f,1f,1.012f,1f)
            else floatArrayOf(0f,.14f,.49f,.83f,.97f,1f)
        val frames=FloatArray(samples.size){from+(to-from)*samples[it]}
        motion=ValueAnimator.ofFloat(*frames).apply {
            val ms=if(opening)style.optLong("openMs",640) else style.optLong("closeMs",520)
            val time=this@DockAnimator.duration(ms)
            duration=if(slide)(time*kotlin.math.abs(to-from)).toLong() else time
            interpolator=if(style.optString("easing")=="Smooth")ease else LinearInterpolator()
            addUpdateListener { frame(it.animatedValue as Float) }
            start()
        }
    }
    fun pulse(view:View) {
        if(!style.optBoolean("pulse",true))return
        spring?.cancel()
        view.scaleX=.78f
        view.scaleY=.78f
        spring=SpringAnimation(view,DynamicAnimation.SCALE_X,1f).apply {
            this.spring.dampingRatio=.7f
            this.spring.stiffness=500f*speed/100
            addUpdateListener { _,value,_-> view.scaleY=value }
            start()
        }
    }
    fun appear(show:Boolean,after:()->Unit={}) {
        fade?.removeAllListeners()
        fade?.cancel()
        if(show){root.alpha=0f;root.scaleX=.84f;root.scaleY=.84f}
        val scale=if(show)1f else .86f
        fade=AnimatorSet().apply {
            playTogether(ObjectAnimator.ofFloat(root,View.ALPHA,if(show)1f else 0f),
                ObjectAnimator.ofFloat(root,View.SCALE_X,scale),ObjectAnimator.ofFloat(root,View.SCALE_Y,scale))
            duration=this@DockAnimator.duration(if(show)style.optLong("inMs",220) else style.optLong("outMs",175))
            interpolator=ease
            addListener(object:AnimatorListenerAdapter(){override fun onAnimationEnd(animation:Animator){after()}})
            start()
        }
    }
    fun cancel(){motion?.cancel();spring?.cancel();fade?.removeAllListeners();fade?.cancel()}
}
