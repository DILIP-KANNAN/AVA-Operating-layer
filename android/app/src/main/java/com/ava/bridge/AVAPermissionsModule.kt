package com.ava.bridge

import android.Manifest
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.provider.Settings
import androidx.core.content.ContextCompat
import com.ava.accessibility.AVAAccessibilityService
import com.facebook.react.bridge.*

/**
 * AVA Permissions Module
 * Checks and requests all permissions AVA needs.
 * Provides FuntouchOS-aware permission deep links.
 */
class AVAPermissionsModule(private val reactContext: ReactApplicationContext) :
    ReactContextBaseJavaModule(reactContext) {

    override fun getName(): String = "AVAPermissionsModule"

    private val RUNTIME_PERMISSIONS = mapOf(
        "microphone" to Manifest.permission.RECORD_AUDIO,
        "contacts" to Manifest.permission.READ_CONTACTS,
        "phone" to Manifest.permission.CALL_PHONE,
        "sms" to Manifest.permission.SEND_SMS,
    )

    // ── Check all permissions ─────────────────────────────────────────────────

    @ReactMethod
    fun checkAllPermissions(promise: Promise) {
        val result = Arguments.createMap()

        result.putBoolean("overlay", hasOverlayPermission())
        result.putBoolean("accessibility", AVAAccessibilityService.isEnabled)
        result.putBoolean("microphone", hasPermission(Manifest.permission.RECORD_AUDIO))
        result.putBoolean("contacts", hasPermission(Manifest.permission.READ_CONTACTS))
        result.putBoolean("phone", hasPermission(Manifest.permission.CALL_PHONE))
        result.putBoolean("sms", hasPermission(Manifest.permission.SEND_SMS))
        result.putBoolean("camera", hasPermission(Manifest.permission.CAMERA))
        result.putBoolean("storage", hasPermission(Manifest.permission.READ_EXTERNAL_STORAGE))

        promise.resolve(result)
    }

    // ── Request individual permissions ────────────────────────────────────────

    @ReactMethod
    fun requestPermission(key: String, promise: Promise) {
        val androidPerm = RUNTIME_PERMISSIONS[key]

        if (androidPerm == null) {
            promise.reject("UNKNOWN_PERM", "Unknown permission key: $key")
            return
        }

        if (hasPermission(androidPerm)) {
            promise.resolve(true)
            return
        }

        // For runtime permissions we need to request via Activity
        // The Activity result callback is handled by RN's PermissionsAndroid
        // Here we open the app settings as a fallback
        openAppSettings()
        promise.resolve(false)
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
            ).apply { addFlags(Intent.FLAG_ACTIVITY_NEW_TASK) }
            reactContext.startActivity(intent)
            promise.resolve(false)
        } catch (e: Exception) {
            promise.reject("OVERLAY_FAILED", e.message, e)
        }
    }

    @ReactMethod
    fun openAccessibilitySettings(promise: Promise) {
        try {
            val intent = Intent(Settings.ACTION_ACCESSIBILITY_SETTINGS).apply {
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            }
            reactContext.startActivity(intent)
            promise.resolve(true)
        } catch (e: Exception) {
            promise.reject("ACCESSIBILITY_FAILED", e.message, e)
        }
    }

    // ── Helpers ───────────────────────────────────────────────────────────────

    private fun hasPermission(permission: String): Boolean {
        return ContextCompat.checkSelfPermission(reactContext, permission) ==
                PackageManager.PERMISSION_GRANTED
    }

    private fun hasOverlayPermission(): Boolean {
        return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            Settings.canDrawOverlays(reactContext)
        } else true
    }

    private fun openAppSettings() {
        val intent = Intent(
            Settings.ACTION_APPLICATION_DETAILS_SETTINGS,
            Uri.parse("package:${reactContext.packageName}")
        ).apply { addFlags(Intent.FLAG_ACTIVITY_NEW_TASK) }
        reactContext.startActivity(intent)
    }
}
