package app.theremainder.mobile

import android.content.Context
import android.view.WindowManager
import com.facebook.react.bridge.*
import com.facebook.react.modules.core.DeviceEventManagerModule
import org.json.JSONObject
import java.lang.ref.WeakReference

internal class FloatingDockModule(private val ctx:ReactApplicationContext):
    ReactContextBaseJavaModule(ctx),LifecycleEventListener {
    companion object {
        private var ref:WeakReference<FloatingDockModule>?=null
        fun emit(name:String,value:Any?=null){
            val module=ref?.get()?:return
            if(module.listeners>0 && module.ctx.hasActiveReactInstance())
                module.ctx.getJSModule(DeviceEventManagerModule.RCTDeviceEventEmitter::class.java)
                    .emit("FloatingDock."+name,value)
        }
    }
    private var listeners=0
    private var permission:Promise?=null
    private var last=DockPermissionManager.allowed(ctx)
    private var unwatch:(()->Unit)?=null
    override fun getName()="FloatingDock"
    override fun initialize(){
        super.initialize()
        ref=WeakReference(this)
        ctx.addLifecycleEventListener(this)
        unwatch=DockPermissionManager.watch(ctx){checkPermission()}
    }
    override fun invalidate(){
        unwatch?.invoke()
        ctx.removeLifecycleEventListener(this)
        permission?.resolve(false);permission=null
        if(ref?.get()===this)ref=null
        super.invalidate()
    }
    private fun checkPermission(){
        val allowed=DockPermissionManager.allowed(ctx)
        if(allowed!=last){last=allowed;emit("permissionChanged",allowed)}
    }
    override fun onHostResume(){
        checkPermission()
        permission?.resolve(last);permission=null
    }
    override fun onHostPause()=Unit
    override fun onHostDestroy(){permission?.resolve(false);permission=null}
    @ReactMethod fun addListener(name:String){listeners++}
    @ReactMethod fun removeListeners(count:Double){listeners=(listeners-count.toInt()).coerceAtLeast(0)}
    private fun ui(p:Promise,block:()->Any?){
        UiThreadUtil.runOnUiThread {
            runCatching { block() }.onSuccess { p.resolve(if(it==Unit)null else it) }
                .onFailure { p.reject("DOCK",it.message,it) }
        }
    }
    @ReactMethod fun hasPermission(p:Promise)=ui(p){DockPermissionManager.allowed(ctx)}
    @ReactMethod fun requestPermission(p:Promise){
        UiThreadUtil.runOnUiThread {
            if(DockPermissionManager.allowed(ctx))p.resolve(true)
            else if(ctx.currentActivity==null || permission!=null || android.os.Build.VERSION.SDK_INT<26)p.resolve(false)
            else {
                permission=p
                runCatching { DockPermissionManager.request(ctx) }.onFailure {permission=null;p.reject("PERMISSION",it)}
            }
        }
    }
    private fun goals(o:JSONObject)=o.getJSONArray("goals").let { arr-> (0 until arr.length()).map { arr.getJSONObject(it) } }
    @ReactMethod fun show(config:ReadableMap,p:Promise)=ui(p){
        val data=JSONObject(config.toHashMap())
        val list=goals(data)
        val left=list.filterNot { it.optBoolean("done") }
        if(data.optBoolean("preview"))data.put("testLabel","Preview")
        require(data.getLong("end")>System.currentTimeMillis()){"Choose a future countdown end"}
        if(left.isEmpty())DockStateManager.close(true)
        else {
            check(DockStateManager.show(ctx,data,left,list.size,true)){"Unlock the phone and allow display over other apps"}
            DockStateManager.expand(data.optBoolean("expanded"))
        }
    }
    @ReactMethod fun endPreview(p:Promise)=ui(p){DockStateManager.hideTest()}
    @ReactMethod fun hide(p:Promise)=ui(p){DockStateManager.dismiss(ctx)}
    @ReactMethod fun expand(p:Promise)=ui(p){DockStateManager.expand(true)}
    @ReactMethod fun collapse(p:Promise)=ui(p){DockStateManager.expand(false)}
    @ReactMethod fun updateProgress(data:ReadableMap,p:Promise)=ui(p){DockStateManager.progress(goals(JSONObject(data.toHashMap())))}
    @ReactMethod fun setPosition(x:Double,y:Double,p:Promise)=ui(p){
        DockStateManager.change(JSONObject().put("position","Manual").put("dockX",x).put("dockY",y))
    }
    @ReactMethod fun setOpacity(opacity:Double,p:Promise)=ui(p){
        DockStateManager.change(JSONObject().put("opacity",opacity.coerceIn(.5,1.0)*100))
    }
    @ReactMethod fun isVisible(p:Promise)=ui(p){DockStateManager.visible}
    @ReactMethod fun getCameraBounds(p:Promise)=ui(p){
        val c:Context=ctx.currentActivity?:ctx
        val screen=CameraCutoutDetector.read(c.getSystemService(WindowManager::class.java),ctx.currentActivity?.window?.decorView)
        screen.cutout?.let { r->Arguments.createMap().apply {
            putInt("x",r.left);putInt("y",r.top);putInt("width",r.width());putInt("height",r.height())
            putInt("statusBarHeight",screen.status)
        }}
    }
}
