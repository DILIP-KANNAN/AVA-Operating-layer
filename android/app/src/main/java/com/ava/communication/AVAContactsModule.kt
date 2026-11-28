package com.ava.communication

import android.provider.ContactsContract
import com.facebook.react.bridge.*

/**
 * AVA Contacts Module
 * Reads device contacts (name + phone number).
 * Requires READ_CONTACTS permission.
 */
class AVAContactsModule(private val reactContext: ReactApplicationContext) :
    ReactContextBaseJavaModule(reactContext) {

    override fun getName(): String = "AVAContactsModule"

    @ReactMethod
    fun getContacts(promise: Promise) {
        try {
            val contacts = Arguments.createArray()
            val cursor = reactContext.contentResolver.query(
                ContactsContract.CommonDataKinds.Phone.CONTENT_URI,
                arrayOf(
                    ContactsContract.CommonDataKinds.Phone.DISPLAY_NAME,
                    ContactsContract.CommonDataKinds.Phone.NUMBER,
                    ContactsContract.CommonDataKinds.Phone.TYPE
                ),
                null, null,
                ContactsContract.CommonDataKinds.Phone.DISPLAY_NAME + " ASC"
            )

            cursor?.use {
                val nameIndex = it.getColumnIndex(ContactsContract.CommonDataKinds.Phone.DISPLAY_NAME)
                val numberIndex = it.getColumnIndex(ContactsContract.CommonDataKinds.Phone.NUMBER)
                val typeIndex = it.getColumnIndex(ContactsContract.CommonDataKinds.Phone.TYPE)

                while (it.moveToNext()) {
                    val name = it.getString(nameIndex) ?: continue
                    val number = it.getString(numberIndex) ?: continue
                    val type = ContactsContract.CommonDataKinds.Phone.getTypeLabel(
                        reactContext.resources,
                        it.getInt(typeIndex),
                        "mobile"
                    ).toString()

                    val map = Arguments.createMap().apply {
                        putString("name", name)
                        putString("phoneNumber", number)
                        putString("type", type)
                    }
                    contacts.pushMap(map)
                }
            }

            promise.resolve(contacts)
        } catch (e: Exception) {
            promise.reject("CONTACTS_FAILED", e.message, e)
        }
    }
}
