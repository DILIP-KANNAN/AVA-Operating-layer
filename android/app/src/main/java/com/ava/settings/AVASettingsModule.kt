package com.ava.settings

import android.bluetooth.BluetoothAdapter
import android.bluetooth.BluetoothManager
import android.content.Context
import android.hardware.camera2.CameraManager
import android.location.LocationManager
import android.media.AudioManager
import android.net.wifi.WifiManager
import android.os.Build
import android.provider.Settings
import android.view.KeyEvent
import com.facebook.react.bridge.*

class AVASettingsModule(private val reactContext: ReactApplicationContext) :
    ReactContextBaseJavaModule(reactContext) {

    override fun getName(): String = "AVASettingsModule"

    private val audioManager by lazy {
        reactContext.getSystemService(Context.AUDIO_SERVICE) as AudioManager
    }

    private var _flashlightOn = false

    // ── Observable State Reading Helpers ─────────────────────────────────────

    fun readSettingState(target: String): Boolean {
        return when (target) {
            "flashlight" -> _flashlightOn
            "do_not_disturb" -> {
                val notificationManager = reactContext.getSystemService(Context.NOTIFICATION_SERVICE) as? android.app.NotificationManager
                if (notificationManager != null && Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                    notificationManager.currentInterruptionFilter != android.app.NotificationManager.INTERRUPTION_FILTER_ALL
                } else false
            }
            "auto_rotate" -> {
                Settings.System.getInt(reactContext.contentResolver, Settings.System.ACCELEROMETER_ROTATION, 0) == 1
            }
            "wifi" -> {
                val wifiManager = reactContext.applicationContext.getSystemService(Context.WIFI_SERVICE) as? WifiManager
                wifiManager?.isWifiEnabled ?: false
            }
            "bluetooth" -> {
                val bluetoothManager = reactContext.getSystemService(Context.BLUETOOTH_SERVICE) as? BluetoothManager
                val adapter = bluetoothManager?.adapter ?: BluetoothAdapter.getDefaultAdapter()
                adapter?.isEnabled ?: false
            }
            "airplane_mode" -> {
                Settings.Global.getInt(reactContext.contentResolver, Settings.Global.AIRPLANE_MODE_ON, 0) != 0
            }
            "location" -> {
                val locationManager = reactContext.getSystemService(Context.LOCATION_SERVICE) as? LocationManager
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
                    locationManager?.isLocationEnabled ?: false
                } else {
                    val mode = Settings.Secure.getInt(reactContext.contentResolver, Settings.Secure.LOCATION_MODE, Settings.Secure.LOCATION_MODE_OFF)
                    mode != Settings.Secure.LOCATION_MODE_OFF
                }
            }
            else -> false
        }
    }

    fun readLevel(target: String): Int {
        return when (target) {
            "volume", "media_volume" -> {
                val max = audioManager.getStreamMaxVolume(AudioManager.STREAM_MUSIC)
                val curr = audioManager.getStreamVolume(AudioManager.STREAM_MUSIC)
                if (max > 0) Math.round(curr * 100.0 / max).toInt() else 0
            }
            "ring_volume" -> {
                val max = audioManager.getStreamMaxVolume(AudioManager.STREAM_RING)
                val curr = audioManager.getStreamVolume(AudioManager.STREAM_RING)
                if (max > 0) Math.round(curr * 100.0 / max).toInt() else 0
            }
            "alarm_volume" -> {
                val max = audioManager.getStreamMaxVolume(AudioManager.STREAM_ALARM)
                val curr = audioManager.getStreamVolume(AudioManager.STREAM_ALARM)
                if (max > 0) Math.round(curr * 100.0 / max).toInt() else 0
            }
            "brightness" -> {
                val curr = Settings.System.getInt(reactContext.contentResolver, Settings.System.SCREEN_BRIGHTNESS, 128)
                Math.round(curr * 100.0 / 255.0).toInt().coerceIn(0, 100)
            }
            else -> 0
        }
    }

    // ── ReactMethods: Observable Query Getters ───────────────────────────────

    @ReactMethod
    fun getSettingState(target: String, promise: Promise) {
        try {
            val state = readSettingState(target)
            promise.resolve(state)
        } catch (e: Exception) {
            promise.reject("GET_SETTING_ERROR", e.message, e)
        }
    }

    @ReactMethod
    fun getLevel(target: String, promise: Promise) {
        try {
            val level = readLevel(target)
            promise.resolve(level)
        } catch (e: Exception) {
            promise.reject("GET_LEVEL_ERROR", e.message, e)
        }
    }

    // ── controlSetting ────────────────────────────────────────────────────────

    @ReactMethod
    fun controlSetting(target: String, action: String, promise: Promise) {
        try {
            val previousState = readSettingState(target)
            val success = when (target) {
                "flashlight" -> controlFlashlight(action)
                "do_not_disturb" -> controlDnd(action)
                "auto_rotate" -> controlAutoRotate(action)
                "wifi", "bluetooth", "airplane_mode", "hotspot", "location" ->
                    delegateToAccessibility(target, action)
                else -> { promise.reject("UNKNOWN_SETTING", "Unknown setting: $target"); return }
            }
            val observedState = readSettingState(target)
            val result = Arguments.createMap().apply {
                putBoolean("success", success)
                putString("target", target)
                putString("action", action)
                putBoolean("previousState", previousState)
                putBoolean("observedState", observedState)
            }
            promise.resolve(result)
        } catch (e: Exception) {
            promise.reject("SETTINGS_ERROR", e.message, e)
        }
    }

    // ── Fix 2: Real media control via AudioManager key events ─────────────────

    @ReactMethod
    fun controlMedia(action: String, promise: Promise) {
        try {
            val keyCode = when (action) {
                "play", "pause" -> KeyEvent.KEYCODE_MEDIA_PLAY_PAUSE
                "next"          -> KeyEvent.KEYCODE_MEDIA_NEXT
                "previous"      -> KeyEvent.KEYCODE_MEDIA_PREVIOUS
                "stop"          -> KeyEvent.KEYCODE_MEDIA_STOP
                else            -> KeyEvent.KEYCODE_MEDIA_PLAY_PAUSE
            }
            audioManager.dispatchMediaKeyEvent(KeyEvent(KeyEvent.ACTION_DOWN, keyCode))
            audioManager.dispatchMediaKeyEvent(KeyEvent(KeyEvent.ACTION_UP, keyCode))
            promise.resolve(true)
        } catch (e: Exception) {
            promise.reject("MEDIA_ERROR", e.message, e)
        }
    }

    // ── Flashlight ────────────────────────────────────────────────────────────

    private fun controlFlashlight(action: String): Boolean {
        val cameraManager = reactContext.getSystemService(Context.CAMERA_SERVICE) as CameraManager
        val cameraId = cameraManager.cameraIdList.firstOrNull() ?: return false
        val enable = when (action) {
            "on"  -> true
            "off" -> false
            else  -> !_flashlightOn
        }
        cameraManager.setTorchMode(cameraId, enable)
        _flashlightOn = enable
        return true
    }

    // ── Do Not Disturb ────────────────────────────────────────────────────────

    private fun controlDnd(action: String): Boolean {
        val notificationManager = reactContext.getSystemService(Context.NOTIFICATION_SERVICE)
                as android.app.NotificationManager
        if (!notificationManager.isNotificationPolicyAccessGranted) return false
        return when (action) {
            "on"  -> { notificationManager.setInterruptionFilter(android.app.NotificationManager.INTERRUPTION_FILTER_NONE); true }
            "off" -> { notificationManager.setInterruptionFilter(android.app.NotificationManager.INTERRUPTION_FILTER_ALL); true }
            else  -> false
        }
    }

    // ── Auto Rotate ───────────────────────────────────────────────────────────

    private fun controlAutoRotate(action: String): Boolean {
        val current = Settings.System.getInt(reactContext.contentResolver, Settings.System.ACCELEROMETER_ROTATION, 0)
        val newVal = when (action) { "on" -> 1; "off" -> 0; else -> if (current == 1) 0 else 1 }
        return Settings.System.putInt(reactContext.contentResolver, Settings.System.ACCELEROMETER_ROTATION, newVal)
    }

    // ── Delegate to Accessibility ─────────────────────────────────────────────

    private fun delegateToAccessibility(target: String, action: String): Boolean {
        return com.ava.accessibility.AVAAccessibilityService.performSettingAction(target, action)
    }

    // ── setLevelValue ─────────────────────────────────────────────────────────

    @ReactMethod
    fun setLevelValue(target: String, value: Int, promise: Promise) {
        try {
            val clamped = value.coerceIn(0, 100)
            val previousLevel = readLevel(target)
            val success = when (target) {
                "volume" -> {
                    setVolumePercent(AudioManager.STREAM_MUSIC, clamped, AudioManager.FLAG_SHOW_UI)
                    try { setVolumePercent(AudioManager.STREAM_RING, clamped, 0) } catch (_: Exception) {}
                    try { setVolumePercent(AudioManager.STREAM_NOTIFICATION, clamped, 0) } catch (_: Exception) {}
                    true
                }
                "media_volume" -> setVolumePercent(AudioManager.STREAM_MUSIC, clamped, AudioManager.FLAG_SHOW_UI)
                "ring_volume"  -> setVolumePercent(AudioManager.STREAM_RING, clamped, AudioManager.FLAG_SHOW_UI)
                "alarm_volume" -> setVolumePercent(AudioManager.STREAM_ALARM, clamped, AudioManager.FLAG_SHOW_UI)
                "brightness"   -> setBrightnessPercent(clamped)
                else -> { promise.reject("UNKNOWN_LEVEL", "Unknown level: $target"); return }
            }
            val observedLevel = readLevel(target)
            val result = Arguments.createMap().apply {
                putBoolean("success", success)
                putString("target", target)
                putInt("requestedLevel", clamped)
                putInt("previousLevel", previousLevel)
                putInt("observedLevel", observedLevel)
            }
            promise.resolve(result)
        } catch (e: Exception) { promise.reject("LEVEL_ERROR", e.message, e) }
    }

    // ── adjustLevel ───────────────────────────────────────────────────────────

    @ReactMethod
    fun adjustLevel(target: String, direction: String, promise: Promise) {
        try {
            val previousLevel = readLevel(target)
            val success = when (target) {
                "volume" -> {
                    adjustVolume(AudioManager.STREAM_MUSIC, direction, AudioManager.FLAG_SHOW_UI)
                    try { adjustVolume(AudioManager.STREAM_RING, direction, 0) } catch (_: Exception) {}
                    true
                }
                "media_volume" -> adjustVolume(AudioManager.STREAM_MUSIC, direction, AudioManager.FLAG_SHOW_UI)
                "ring_volume"  -> adjustVolume(AudioManager.STREAM_RING, direction, AudioManager.FLAG_SHOW_UI)
                "brightness"   -> adjustBrightness(direction)
                else -> { promise.reject("UNKNOWN_LEVEL", "Unknown: $target"); return }
            }
            val observedLevel = readLevel(target)
            val result = Arguments.createMap().apply {
                putBoolean("success", success)
                putString("target", target)
                putString("direction", direction)
                putInt("previousLevel", previousLevel)
                putInt("observedLevel", observedLevel)
            }
            promise.resolve(result)
        } catch (e: Exception) { promise.reject("ADJUST_ERROR", e.message, e) }
    }

    private fun setVolumePercent(stream: Int, percent: Int, flags: Int = AudioManager.FLAG_SHOW_UI): Boolean {
        val max = audioManager.getStreamMaxVolume(stream)
        val targetVal = Math.round(max * percent / 100.0).toInt().coerceIn(0, max)
        audioManager.setStreamVolume(stream, targetVal, flags)
        return true
    }

    private fun adjustVolume(stream: Int, direction: String, flags: Int = AudioManager.FLAG_SHOW_UI): Boolean {
        val dir = if (direction == "up") AudioManager.ADJUST_RAISE else AudioManager.ADJUST_LOWER
        audioManager.adjustStreamVolume(stream, dir, flags)
        return true
    }

    private fun setBrightnessPercent(percent: Int): Boolean {
        if (!Settings.System.canWrite(reactContext)) return false
        val value = (255 * percent / 100.0).toInt().coerceIn(1, 255)
        Settings.System.putInt(reactContext.contentResolver, Settings.System.SCREEN_BRIGHTNESS_MODE, Settings.System.SCREEN_BRIGHTNESS_MODE_MANUAL)
        return Settings.System.putInt(reactContext.contentResolver, Settings.System.SCREEN_BRIGHTNESS, value)
    }

    private fun adjustBrightness(direction: String): Boolean {
        if (!Settings.System.canWrite(reactContext)) return false
        val current = Settings.System.getInt(reactContext.contentResolver, Settings.System.SCREEN_BRIGHTNESS, 128)
        val step = 30
        val newVal = if (direction == "up") (current + step).coerceAtMost(255) else (current - step).coerceAtLeast(10)
        return Settings.System.putInt(reactContext.contentResolver, Settings.System.SCREEN_BRIGHTNESS, newVal)
    }
}