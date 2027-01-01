package app.theremainder.mobile

import android.accessibilityservice.AccessibilityService
import android.content.Intent
import android.view.accessibility.AccessibilityEvent

// Only supplies a window token. No event subscriptions or access to app content.
class DockLayerService : AccessibilityService() {
    companion object {
        internal var current: DockLayerService? = null
            private set
    }

    override fun onServiceConnected() {
        current = this
        DockStateManager.layerChanged()
    }

    private fun disconnect() {
        if (current !== this) return
        current = null
        DockStateManager.layerChanged()
    }

    override fun onUnbind(intent: Intent): Boolean {
        disconnect()
        return super.onUnbind(intent)
    }

    override fun onDestroy() {
        disconnect()
        super.onDestroy()
    }

    override fun onAccessibilityEvent(event: AccessibilityEvent?) = Unit
    override fun onInterrupt() = Unit
}
