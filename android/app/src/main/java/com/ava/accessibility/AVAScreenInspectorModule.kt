package com.ava.accessibility

import com.ava.accessibility.AVAAccessibilityService
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.bridge.WritableMap
import com.facebook.react.bridge.WritableNativeMap
import com.facebook.react.bridge.WritableArray
import com.facebook.react.bridge.WritableNativeArray
import android.view.accessibility.AccessibilityNodeInfo
import android.content.pm.PackageManager

/**
 * AVA Screen Inspector Module (Phase 3 Step 1)
 *
 * Exposes the Accessibility tree to the React Native bridge as a structured
 * ScreenContext payload. The LLM autonomously decides to call read_screen()
 * as a tool — this module executes that tool call.
 *
 * Extracts:
 *   - packageName & appLabel (which app is active)
 *   - visibleText (all readable text, deduplicated, capped at 600 chars)
 *   - buttonLabels (clickable interactive elements)
 *   - inputFields (EditText placeholders and content)
 */
class AVAScreenInspectorModule(private val reactContext: ReactApplicationContext)
    : ReactContextBaseJavaModule(reactContext) {

    override fun getName(): String = "AVAScreenInspector"

    @ReactMethod
    fun getScreenContext(promise: Promise) {
        try {
            if (!AVAAccessibilityService.isEnabled) {
                promise.resolve(null)
                return
            }

            val root = AVAAccessibilityService.getRootNode()
            if (root == null) {
                promise.resolve(null)
                return
            }

            val packageName = root.packageName?.toString() ?: ""
            val appLabel = getAppLabel(packageName)

            val visibleTextSet = LinkedHashSet<String>()
            val buttonLabels = mutableListOf<String>()
            val inputFields = mutableListOf<String>()

            extractNodes(root, visibleTextSet, buttonLabels, inputFields)
            root.recycle()

            // Compress to 600-char budget for token efficiency
            val rawText = visibleTextSet.joinToString(" • ")
            val visibleText = if (rawText.length > 600) rawText.substring(0, 600) + "…" else rawText

            val result: WritableMap = WritableNativeMap()
            result.putString("packageName", packageName)
            result.putString("appLabel", appLabel)
            result.putString("visibleText", visibleText)
            result.putLong("capturedAt", System.currentTimeMillis())

            val btnArray: WritableArray = WritableNativeArray()
            buttonLabels.take(8).forEach { btnArray.pushString(it) }
            result.putArray("buttonLabels", btnArray)

            val inputArray: WritableArray = WritableNativeArray()
            inputFields.take(4).forEach { inputArray.pushString(it) }
            result.putArray("inputFields", inputArray)

            promise.resolve(result)
        } catch (e: Exception) {
            promise.reject("SCREEN_INSPECT_ERROR", e.message ?: "Unknown error", e)
        }
    }

    private fun extractNodes(
        node: AccessibilityNodeInfo,
        texts: LinkedHashSet<String>,
        buttons: MutableList<String>,
        inputs: MutableList<String>,
        depth: Int = 0
    ) {
        // Depth guard — avoid traversing deep irrelevant sub-trees
        if (depth > 12) return

        val text = node.text?.toString()?.trim()
        val desc = node.contentDescription?.toString()?.trim()
        val cn = node.className?.toString() ?: ""

        val isButton = node.isClickable && (
            cn.contains("Button") || cn.contains("ImageView") || cn.contains("MenuItem")
        )
        val isInput = cn.contains("EditText") || cn.contains("AutoComplete")

        if (!text.isNullOrEmpty() && text.length > 1) {
            texts.add(text)
            if (isButton) buttons.add(text)
            if (isInput) inputs.add(text)
        }
        if (!desc.isNullOrEmpty() && desc.length > 1 && desc != text) {
            texts.add(desc)
            if (isButton) buttons.add(desc)
        }

        for (i in 0 until node.childCount) {
            node.getChild(i)?.let { child ->
                extractNodes(child, texts, buttons, inputs, depth + 1)
                child.recycle()
            }
        }
    }

    private fun getAppLabel(packageName: String): String {
        return try {
            val pm: PackageManager = reactContext.packageManager
            val info = pm.getApplicationInfo(packageName, 0)
            pm.getApplicationLabel(info).toString()
        } catch (_: Exception) {
            packageName.substringAfterLast(".")
        }
    }
}
