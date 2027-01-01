package app.theremainder.mobile

import com.facebook.react.ReactPackage
import com.facebook.react.bridge.*
import com.facebook.react.uimanager.ViewManager

class FloatingDockPackage:ReactPackage {
    override fun createNativeModules(ctx:ReactApplicationContext):List<NativeModule> = listOf(FloatingDockModule(ctx))
    override fun createViewManagers(ctx:ReactApplicationContext):List<ViewManager<*,*>> = emptyList()
}
