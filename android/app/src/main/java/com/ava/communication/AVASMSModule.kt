package com.ava.communication

import android.telephony.SmsManager
import com.facebook.react.bridge.*

/**
 * AVA SMS Module
 * Sends SMS via SmsManager.
 * Requires SEND_SMS permission.
 */
class AVASMSModule(private val reactContext: ReactApplicationContext) :
    ReactContextBaseJavaModule(reactContext) {

    override fun getName(): String = "AVASMSModule"

    @ReactMethod
    fun sendSMS(phoneNumber: String, message: String, promise: Promise) {
        try {
            val cleanNumber = phoneNumber.replace(Regex("[^+\\d]"), "")

            @Suppress("DEPRECATION")
            val smsManager: SmsManager = if (android.os.Build.VERSION.SDK_INT >= android.os.Build.VERSION_CODES.S) {
                reactContext.getSystemService(SmsManager::class.java)
            } else {
                SmsManager.getDefault()
            }

            // Split if message is long
            val parts = smsManager.divideMessage(message)
            if (parts.size == 1) {
                smsManager.sendTextMessage(cleanNumber, null, message, null, null)
            } else {
                smsManager.sendMultipartTextMessage(cleanNumber, null, parts, null, null)
            }

            promise.resolve(true)
        } catch (e: Exception) {
            promise.reject("SMS_FAILED", e.message, e)
        }
    }
}
