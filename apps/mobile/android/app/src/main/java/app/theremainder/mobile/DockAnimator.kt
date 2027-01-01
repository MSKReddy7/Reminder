package app.theremainder.mobile

import android.animation.*
import android.view.View
import android.view.animation.PathInterpolator
import androidx.dynamicanimation.animation.*

internal class DockAnimator(private val root:View) {
    var speed=100
    private var motion:ValueAnimator?=null
    private var fade:AnimatorSet?=null
    private var spring:SpringAnimation?=null
    private val ease=PathInterpolator(.2f,.78f,.2f,1f)
    fun duration(ms:Long)=ms*100/speed.coerceIn(50,200)
    fun resize(from:Float,to:Float,frame:(Float)->Unit) {
        motion?.cancel()
        motion=ValueAnimator.ofFloat(from,to).apply {
            duration=this@DockAnimator.duration(if(to>from)330 else 245)
            interpolator=ease
            addUpdateListener { frame(it.animatedValue as Float) }
            start()
        }
    }
    fun pulse(view:View) {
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
            duration=this@DockAnimator.duration(if(show)220 else 175)
            interpolator=ease
            addListener(object:AnimatorListenerAdapter(){override fun onAnimationEnd(animation:Animator){after()}})
            start()
        }
    }
    fun cancel(){motion?.cancel();spring?.cancel();fade?.removeAllListeners();fade?.cancel()}
}
