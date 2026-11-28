package com.ava.accessibility

import android.accessibilityservice.AccessibilityService
import android.accessibilityservice.AccessibilityServiceInfo
import android.content.Intent
import android.view.accessibility.AccessibilityEvent
import android.view.accessibility.AccessibilityNodeInfo
import com.facebook.react.ReactApplication
import com.facebook.react.modules.core.DeviceEventManagerModule

/**
 * AVA Accessibility Service (Fixed)
 *
 * Fix 7: Static XML now properly declares canRetrieveWindowContent.
 *        Increased delays for FuntouchOS (vivo) which has slower Settings UI.
 *        Added recursive node search for FuntouchOS non-standard widget hierarchy.
 *        onAccessibilityEvent now emits screen content to RN for screen-reading.
 */
class AVAAccessibilityService : AccessibilityService() {

    companion object {
        private var instance: AVAAccessibilityService? = null

        val isEnabled: Boolean get() = instance != null

        fun performSettingAction(setting: String, action: String): Boolean {
            val svc = instance ?: return false
            svc.handleSettingAction(setting, action)
            return true
        }

        /** Get the live root accessibility node for screen inspection */
        fun getRootNode(): AccessibilityNodeInfo? {
            return instance?.rootInActiveWindow
        }

        /** Get current screen text for screen-reading feature */
        fun getScreenContent(): String {
            val svc = instance ?: return ""
            return svc.extractScreenText()
        }
    }

    override fun onServiceConnected() {
        super.onServiceConnected()
        instance = this
        // Reinforce capabilities at runtime (belt + suspenders with the XML)
        serviceInfo = serviceInfo?.apply {
            eventTypes = AccessibilityEvent.TYPES_ALL_MASK
            feedbackType = AccessibilityServiceInfo.FEEDBACK_GENERIC
            flags = AccessibilityServiceInfo.FLAG_RETRIEVE_INTERACTIVE_WINDOWS or
                    AccessibilityServiceInfo.FLAG_REQUEST_FILTER_KEY_EVENTS or
                    AccessibilityServiceInfo.FLAG_REPORT_VIEW_IDS or
                    AccessibilityServiceInfo.FLAG_INCLUDE_NOT_IMPORTANT_VIEWS
            notificationTimeout = 100
        }
        // Notify JS that accessibility is now active
        emitEvent("AVA_ACCESSIBILITY_READY", null)
    }

    override fun onDestroy() {
        super.onDestroy()
        instance = null
    }

    override fun onAccessibilityEvent(event: AccessibilityEvent?) {
        if (event == null) return
        // Fix 7: Emit significant UI events to RN for screen-reading
        when (event.eventType) {
            AccessibilityEvent.TYPE_WINDOW_STATE_CHANGED,
            AccessibilityEvent.TYPE_WINDOW_CONTENT_CHANGED -> {
                val packageName = event.packageName?.toString() ?: return
                // Skip AVA itself and system UI to avoid feedback loops
                if (packageName == "com.ava" || packageName == "com.android.systemui") return

                val text = event.text.joinToString(" ").trim()
                if (text.isNotEmpty()) {
                    emitEvent("AVA_SCREEN_CONTENT", text)
                }
            }
        }
    }

    override fun onInterrupt() {}

    // ── Setting actions ───────────────────────────────────────────────────────

    private fun handleSettingAction(setting: String, action: String) {
        when (setting) {
            "wifi" -> navigateAndToggle(
                android.provider.Settings.ACTION_WIFI_SETTINGS,
                listOf("Wi-Fi", "WiFi", "WLAN", "无线局域网"),
                action
            )
            "bluetooth" -> navigateAndToggle(
                android.provider.Settings.ACTION_BLUETOOTH_SETTINGS,
                listOf("Bluetooth", "蓝牙"),
                action
            )
            "airplane_mode" -> toggleQuickSetting(
                listOf("Airplane mode", "Flight mode", "飞行模式"),
                action
            )
            "hotspot" -> navigateAndToggle(
                android.provider.Settings.ACTION_WIRELESS_SETTINGS,
                listOf("Personal hotspot", "Mobile Hotspot", "Hotspot", "Portable hotspot", "个人热点"),
                action
            )
            "location" -> navigateAndToggle(
                android.provider.Settings.ACTION_LOCATION_SOURCE_SETTINGS,
                listOf("Location", "Use location", "位置信息"),
                action
            )
            "do_not_disturb" -> navigateAndToggle(
                android.provider.Settings.ACTION_NOTIFICATION_POLICY_ACCESS_SETTINGS,
                listOf("Do Not Disturb", "DND", "勿扰"),
                action
            )
        }
    }

    // Fix 7: Longer delay (1200ms) for FuntouchOS Settings which loads slowly
    private fun navigateAndToggle(
        settingsAction: String,
        toggleText: List<String>,
        desiredState: String
    ) {
        val intent = Intent(settingsAction).apply { addFlags(Intent.FLAG_ACTIVITY_NEW_TASK) }
        startActivity(intent)

        // First attempt after 1200ms
        postDelayed(1200) {
            if (!tryToggle(toggleText, desiredState)) {
                // FuntouchOS retry after another 800ms if first attempt fails
                postDelayed(800) {
                    tryToggle(toggleText, desiredState)
                }
            }
        }
    }

    private fun tryToggle(toggleText: List<String>, desiredState: String): Boolean {
        val root = rootInActiveWindow ?: return false
        val node = findToggleNodeRecursive(root, toggleText) ?: return false
        clickToggle(node, desiredState)
        node.recycle()
        return true
    }

    /**
     * Fix 7: Recursive search — FuntouchOS nests toggles deeper than stock Android.
     * Also searches by contentDescription (used by some vivo Settings widgets).
     */
    private fun findToggleNodeRecursive(
        root: AccessibilityNodeInfo,
        labels: List<String>
    ): AccessibilityNodeInfo? {
        for (label in labels) {
            // Search by text
            val byText = root.findAccessibilityNodeInfosByText(label)
            if (byText.isNotEmpty()) {
                val result = findSwitchNear(byText[0])
                if (result != null) return result
            }
            // Search by content description
            val byDesc = root.findAccessibilityNodeInfosByViewId("android:id/switch_widget")
            if (byDesc.isNotEmpty()) return byDesc[0]
        }
        // Fallback: find any Switch/ToggleButton in the tree
        return findSwitchInTree(root)
    }

    private fun findSwitchNear(labelNode: AccessibilityNodeInfo): AccessibilityNodeInfo? {
        val parent = labelNode.parent ?: return labelNode
        for (i in 0 until parent.childCount) {
            val child = parent.getChild(i) ?: continue
            val cn = child.className?.toString() ?: ""
            if (cn.contains("Switch") || cn.contains("Toggle") || cn.contains("CheckBox")) {
                return child
            }
        }
        // Walk up one more level
        val grandparent = parent.parent ?: return parent
        for (i in 0 until grandparent.childCount) {
            val child = grandparent.getChild(i) ?: continue
            val cn = child.className?.toString() ?: ""
            if (cn.contains("Switch") || cn.contains("Toggle")) {
                return child
            }
        }
        return parent
    }

    private fun findSwitchInTree(node: AccessibilityNodeInfo): AccessibilityNodeInfo? {
        val cn = node.className?.toString() ?: ""
        if ((cn.contains("Switch") || cn.contains("Toggle")) && node.isEnabled) {
            return node
        }
        for (i in 0 until node.childCount) {
            val child = node.getChild(i) ?: continue
            val result = findSwitchInTree(child)
            if (result != null) return result
        }
        return null
    }

    private fun clickToggle(node: AccessibilityNodeInfo, desiredState: String) {
        val isChecked = node.isChecked
        val shouldClick = when (desiredState) {
            "on" -> !isChecked
            "off" -> isChecked
            else -> true  // toggle
        }
        if (shouldClick) node.performAction(AccessibilityNodeInfo.ACTION_CLICK)
    }

    // Fix 7: Longer delay for quick settings panel on FuntouchOS
    private fun toggleQuickSetting(labels: List<String>, action: String) {
        performGlobalAction(GLOBAL_ACTION_QUICK_SETTINGS)
        postDelayed(800) {
            val root = rootInActiveWindow ?: return@postDelayed
            var found = false
            for (label in labels) {
                val nodes = root.findAccessibilityNodeInfosByText(label)
                if (nodes.isNotEmpty()) {
                    clickToggle(nodes[0], action)
                    found = true
                    break
                }
            }
            if (!found) {
                // Try tile descriptions
                findSwitchInTree(root)?.let { clickToggle(it, action) }
            }
            postDelayed(400) { performGlobalAction(GLOBAL_ACTION_BACK) }
        }
    }

    // ── Screen content extraction (Fix 7) ────────────────────────────────────

    private fun extractScreenText(): String {
        val root = rootInActiveWindow ?: return ""
        val sb = StringBuilder()
        extractTextFromNode(root, sb)
        return sb.toString().trim()
    }

    private fun extractTextFromNode(node: AccessibilityNodeInfo, sb: StringBuilder) {
        node.text?.let { if (it.isNotBlank()) sb.append(it).append(" ") }
        node.contentDescription?.let { if (it.isNotBlank()) sb.append(it).append(" ") }
        for (i in 0 until node.childCount) {
            node.getChild(i)?.let { extractTextFromNode(it, sb) }
        }
    }

    // ── Helpers ───────────────────────────────────────────────────────────────

    private fun postDelayed(ms: Long, action: () -> Unit) {
        android.os.Handler(android.os.Looper.getMainLooper()).postDelayed(action, ms)
    }

    private fun emitEvent(event: String, data: Any?) {
        try {
            val reactApp = application as? ReactApplication ?: return
            val ctx = reactApp.reactNativeHost.reactInstanceManager.currentReactContext ?: return
            ctx.getJSModule(DeviceEventManagerModule.RCTDeviceEventEmitter::class.java)
                .emit(event, data)
        } catch (_: Exception) {}
    }
}
