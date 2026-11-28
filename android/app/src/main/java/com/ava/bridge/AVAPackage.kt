package com.ava.bridge

import com.ava.bubble.BubbleModule
import com.ava.stt.AVAVoiceModule
import com.ava.tts.AVATTSModule
import com.ava.settings.AVASettingsModule
import com.ava.launcher.AVALauncherModule
import com.ava.communication.AVACallModule
import com.ava.communication.AVASMSModule
import com.ava.communication.AVAContactsModule
import com.ava.wakeword.AVAWakeWordModule
import com.ava.model.AVAModelDownloadModule
import com.ava.accessibility.AVAScreenInspectorModule
import com.facebook.react.ReactPackage
import com.facebook.react.bridge.NativeModule
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.uimanager.ViewManager

/**
 * AVA React Native Package
 * Registers all native modules with the React Native bridge.
 * Add this to MainApplication.kt in getPackages().
 */
class AVAPackage : ReactPackage {

    override fun createNativeModules(
        reactContext: ReactApplicationContext
    ): List<NativeModule> = listOf(
        BubbleModule(reactContext),
        AVAVoiceModule(reactContext),
        AVATTSModule(reactContext),
        AVASettingsModule(reactContext),
        AVALauncherModule(reactContext),
        AVACallModule(reactContext),
        AVASMSModule(reactContext),
        AVAContactsModule(reactContext),
        AVAPermissionsModule(reactContext),
        AVAWakeWordModule(reactContext),
        AVAModelDownloadModule(reactContext),
        AVAScreenInspectorModule(reactContext),
    )

    override fun createViewManagers(
        reactContext: ReactApplicationContext
    ): List<ViewManager<*, *>> = emptyList()
}
