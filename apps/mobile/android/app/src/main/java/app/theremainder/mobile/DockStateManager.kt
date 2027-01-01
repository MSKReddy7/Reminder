package app.theremainder.mobile

import android.app.KeyguardManager
import android.content.*
import android.os.*
import android.view.View
import androidx.core.content.ContextCompat
import org.json.JSONObject

// All mutations run on the main looper. No Activity is retained.
internal object DockStateManager {
    private var view:FloatingDockView?=null
    private var unwatch:(()->Unit)?=null
    private var manual=false
    private var resumeAfterTest=false
    val active get()=view!=null
    val visible get()=view?.isShown==true
    val expanded get()=view?.expanded==true
    val hideStatusBar get()=view?.hidesBar==true
    val testing get()=view?.testing==true
    private val screen=object:BroadcastReceiver(){
        override fun onReceive(c:Context,i:Intent){
            when(i.action){
                Intent.ACTION_SCREEN_OFF -> { view?.visibility=View.GONE; view?.syncCover() }
                Intent.ACTION_USER_PRESENT,Intent.ACTION_SCREEN_ON -> if(unlocked(c)){
                    view?.visibility=View.VISIBLE
                    view?.arrange()
                }
                Intent.ACTION_CONFIGURATION_CHANGED -> view?.post { view?.arrange() }
            }
        }
    }
    fun unlocked(c:Context)=c.getSystemService(PowerManager::class.java).isInteractive &&
        !c.getSystemService(KeyguardManager::class.java).isKeyguardLocked
    fun layerChanged(){
        val old=view ?: return
        if(old.closing)return
        val full=old.expanded
        val replacement=old.recreate()
        old.dispose()
        view=replacement
        runCatching {
            replacement.present()
            if(full)replacement.post { if(view===replacement)replacement.expand(true) }
        }.onFailure { remove() }
        MainActivity.syncDockBar()
    }
    fun expand(full:Boolean){ view?.expand(full) }
    fun change(data:JSONObject){ view?.change(data) }
    fun progress(goals:List<JSONObject>){
        val remaining=goals.filterNot { it.optBoolean("done") }
        if(remaining.isEmpty()) close(true) else view?.progress(goals.size,remaining)
    }
    fun show(c:Context,data:JSONObject,left:List<JSONObject>,total:Int,explicit:Boolean=false):Boolean {
        val ctx=c.applicationContext
        if(left.isEmpty() || !DockPermissionManager.allowed(ctx))return false
        val test=data.has("testLabel")
        if(testing && !test && !explicit)return false
        if(manual && !explicit && !test)return visible
        if(view!=null && (testing!=test || view?.closing==true))remove()
        if(view==null){
            if(!unlocked(ctx))return false
            manual=explicit && !test
            resumeAfterTest=test
            return runCatching {
                val fresh=FloatingDockView(ctx,data,total,left)
                view=fresh
                ContextCompat.registerReceiver(ctx,screen,IntentFilter().apply{
                    addAction(Intent.ACTION_SCREEN_OFF);addAction(Intent.ACTION_SCREEN_ON)
                    addAction(Intent.ACTION_USER_PRESENT);addAction(Intent.ACTION_CONFIGURATION_CHANGED)
                },ContextCompat.RECEIVER_NOT_EXPORTED)
                unwatch=DockPermissionManager.watch(ctx){ granted->
                    if(!granted){ FloatingDockModule.emit("permissionChanged",false);remove() }
                }
                fresh.present()
                if(!test && !explicit && data.optJSONObject("dockStyle")?.optBoolean("openFirst")==true)fresh.postDelayed({if(view===fresh)fresh.expand(true)},300)
                if(test && !explicit)fresh.postDelayed({if(view===fresh)fresh.expand(true)},400)
                fresh.postDelayed({
                    if(view===fresh && fresh.isShown && !fresh.closing)
                        FloatingDockService.start(ctx)
                },300)
                true
            }.getOrElse { android.util.Log.e("FloatingDock","Unable to attach",it);remove();false }
        }
        view?.change(data)
        view?.progress(total,left)
        return visible
    }
    fun reconcileDock(c:Context,data:JSONObject,total:Int,left:List<JSONObject>,minute:Int,paused:Boolean){
        if(testing)return
        if(manual){
            if(!DockPermissionManager.allowed(c))remove()
            return
        }
        val dismissed=state(c).getString("dockDismissed","")==data.optString("day")
        val eligible=Policy.dockActive(minute,left.size,data.optBoolean("dockEnabled",data.optBoolean("float")),paused,dismissed,data.optJSONObject("dockStyle")?.optInt("start",Policy.dockMinute)?:Policy.dockMinute)
        if(!eligible || !DockPermissionManager.allowed(c)) close(left.isEmpty() && total>0)
        else show(c,data,left,total)
    }
    fun dismiss(c:Context){
        if(!testing){
            val snapshot=JSONObject(state(c).getString("snapshot","{}")!!)
            state(c).edit().putString("dockDismissed",snapshot.optString("day")).apply()
        }
        FloatingDockModule.emit("dockDismissed")
        close()
    }
    fun hideTest(){if(testing)close()}
    fun close(complete:Boolean=false){
        val old=view?:return
        if(old.closing)return
        val resume=resumeAfterTest
        old.exit(complete){
            if(view===old){
                val c=old.context.applicationContext
                remove()
                if(resume)reconcile(c)
            }
        }
    }
    private fun remove(){
        val old=view?:return
        view=null;manual=false;resumeAfterTest=false
        MainActivity.syncDockBar()
        val c=old.context.applicationContext
        unwatch?.invoke();unwatch=null
        runCatching { c.unregisterReceiver(screen) }
        old.dispose()
        c.stopService(Intent(c,FloatingDockService::class.java))
    }
}
