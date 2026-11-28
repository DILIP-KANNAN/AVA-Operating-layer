package com.ava.communication

import android.content.Intent
import android.net.Uri
import com.facebook.react.bridge.*

/**
 * AVA Call Module
 * Places phone calls via Intent.ACTION_CALL.
 * Requires CALL_PHONE permission.
 */
class AVACallModule(private val reactContext: ReactApplicationContext) :
    ReactContextBaseJavaModule(reactContext) {

    override fun getName(): String = "AVACallModule"

    @ReactMethod
    fun makeCall(phoneNumber: String, promise: Promise) {
        try {
            val cleanNumber = phoneNumber.replace(Regex("[^+\\d]"), "")
            val callIntent = Intent(Intent.ACTION_CALL).apply {
                data = Uri.parse("tel:$cleanNumber")
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            }
            reactContext.startActivity(callIntent)
            promise.resolve(true)
        } catch (e: Exception) {
            promise.reject("CALL_FAILED", e.message, e)
        }
    }
}
