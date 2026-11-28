package com.ava.bubble

import android.content.Intent
import android.net.Uri
import android.os.Build
import android.provider.Settings
import com.facebook.react.bridge.*
import com.facebook.react.modules.core.DeviceEventManagerModule

/**
 * AVA BubbleModule — React Native Native Module
 *
 * Exposes FloatingBubbleService start/stop and overlay permission
 * check/request to JavaScript.
 */
class BubbleModule(private val reactContext: ReactApplicationContext) :
    ReactContextBaseJavaModule(reactContext) {

    override fun getName(): String = "AVABubbleModule"

    // ── Start / Stop bubble service ───────────────────────────────────────────

    @ReactMethod
    fun startBubble(promise: Promise) {
        try {
            if (!hasOverlayPermission()) {
                promise.reject("PERMISSION_DENIED", "Overlay permission not granted")
                return
            }

            val intent = Intent(reactContext, FloatingBubbleService::class.java)
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                reactContext.startForegroundService(intent)
            } else {
                reactContext.startService(intent)
            }
            promise.resolve(true)
        } catch (e: Exception) {
            promise.reject("START_FAILED", e.message, e)
        }
    }

    @ReactMethod
    fun stopBubble(promise: Promise) {
        try {
            val intent = Intent(reactContext, FloatingBubbleService::class.java)
            reactContext.stopService(intent)
            promise.resolve(true)
        } catch (e: Exception) {
            promise.reject("STOP_FAILED", e.message, e)
        }
    }

    @ReactMethod
    fun isBubbleRunning(promise: Promise) {
        promise.resolve(FloatingBubbleService.isRunning)
    }

    // ── Overlay permission ────────────────────────────────────────────────────

    @ReactMethod
    fun hasOverlayPermission(promise: Promise) {
        promise.resolve(hasOverlayPermission())
    }

    @ReactMethod
    fun requestOverlayPermission(promise: Promise) {
        if (hasOverlayPermission()) {
            promise.resolve(true)
            return
        }

        try {
            val intent = Intent(
                Settings.ACTION_MANAGE_OVERLAY_PERMISSION,
                Uri.parse("package:${reactContext.packageName}")
            ).apply {
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            }
            reactContext.startActivity(intent)
            promise.resolve(false) // User still needs to grant manually
        } catch (e: Exception) {
            promise.reject("REQUEST_FAILED", e.message, e)
        }
    }

    private fun hasOverlayPermission(): Boolean {
        return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            Settings.canDrawOverlays(reactContext)
        } else {
            true
        }
    }

    // ── Event: Bubble tapped ──────────────────────────────────────────────────

    companion object {
        fun sendBubbleTapEvent(reactContext: ReactContext) {
            reactContext
                .getJSModule(DeviceEventManagerModule.RCTDeviceEventEmitter::class.java)
                .emit("AVA_BUBBLE_TAP", null)
        }
    }

    // Required for NativeEventEmitter support
    @ReactMethod
    fun addListener(eventName: String) {}

    @ReactMethod
    fun removeListeners(count: Int) {}
}
