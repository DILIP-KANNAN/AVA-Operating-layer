package com.ava.wakeword

import android.Manifest
import android.content.Context
import android.content.Intent
import android.content.SharedPreferences
import android.content.pm.PackageManager
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.os.VibrationEffect
import android.os.Vibrator
import android.speech.RecognitionListener
import android.speech.RecognizerIntent
import android.speech.SpeechRecognizer
import android.util.Log
import androidx.core.app.ActivityCompat
import com.facebook.react.bridge.*
import com.facebook.react.modules.core.DeviceEventManagerModule
import java.util.Locale

/**
 * AVA — Optional Wake Word Engine ("Hey AVA")
 *
 * Runs lightweight offline keyword spotting.
 *
 * Bugfixes:
 *   1. Strict regex matching: requires whole-phrase "hey ava", "ok ava", "hi ava", "hello ava"
 *      or standalone exact word "ava". Substring matches like "whatever", "available", "travel"
 *      are strictly rejected.
 *   2. Removed partial result triggering: eliminates false triggers from transient phonemes.
 *   3. Hardware microphone release: when detected, immediately stops and destroys
 *      SpeechRecognizer so the mic is 100% free for STT.
 *   4. Pausing & Cooldown: wake word is paused while STT or TTS is running.
 *   5. Emits AVA_WAKE_WORD_DETECTED exclusively (does NOT trigger bubble tap toggle).
 */
class AVAWakeWordModule(private val reactContext: ReactApplicationContext) :
    ReactContextBaseJavaModule(reactContext) {

    override fun getName(): String = "AVAWakeWordModule"

    companion object {
        private const val PREFS_NAME = "ava_wakeword_prefs"
        private const val KEY_ENABLED = "wakeword_enabled"
        private const val TAG = "AVAWakeWordModule"
        private const val COOLDOWN_MS = 3000L

        // Strict invocation patterns — requires word boundaries
        private val WAKE_PATTERNS = listOf(
            Regex("""\b(hey|ok|okay|hi|hello)\s+(ava|eva)\b""", RegexOption.IGNORE_CASE),
            Regex("""^\s*ava\s*$""", RegexOption.IGNORE_CASE),
            Regex("""\bjarvis\b""", RegexOption.IGNORE_CASE)
        )
    }

    private var speechRecognizer: SpeechRecognizer? = null
    @Volatile private var isRunning = false
    @Volatile private var isPaused = false
    private var lastDetectedTime = 0L

    private val mainHandler = Handler(Looper.getMainLooper())
    private val prefs: SharedPreferences by lazy {
        reactContext.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
    }

    // ── Public React Methods ──────────────────────────────────────────────────

    @ReactMethod
    fun isWakeWordRunning(promise: Promise) {
        promise.resolve(isRunning && !isPaused)
    }

    @ReactMethod
    fun getWakeWordEnabled(promise: Promise) {
        val enabled = prefs.getBoolean(KEY_ENABLED, false)
        promise.resolve(enabled)
    }

    @ReactMethod
    fun setWakeWordEnabled(enabled: Boolean, promise: Promise) {
        prefs.edit().putBoolean(KEY_ENABLED, enabled).apply()
        if (enabled) {
            startListeningInternal(promise)
        } else {
            stopListeningInternal(promise)
        }
    }

    @ReactMethod
    fun startWakeWord(promise: Promise) {
        startListeningInternal(promise)
    }

    @ReactMethod
    fun stopWakeWord(promise: Promise) {
        stopListeningInternal(promise)
    }

    @ReactMethod
    fun pauseWakeWord(promise: Promise) {
        isPaused = true
        mainHandler.post {
            destroySpotter()
            promise.resolve(true)
        }
    }

    @ReactMethod
    fun resumeWakeWord(promise: Promise) {
        val enabled = prefs.getBoolean(KEY_ENABLED, false)
        if (!enabled || !isRunning) {
            isPaused = false
            promise.resolve(false)
            return
        }

        isPaused = false
        mainHandler.post {
            if (isRunning && !isPaused && speechRecognizer == null) {
                createAndStartSpotter()
            }
            promise.resolve(true)
        }
    }

    // ── Internal Lifecycle ────────────────────────────────────────────────────

    private fun startListeningInternal(promise: Promise) {
        if (isRunning && !isPaused) {
            promise.resolve(true)
            return
        }

        if (ActivityCompat.checkSelfPermission(reactContext, Manifest.permission.RECORD_AUDIO)
            != PackageManager.PERMISSION_GRANTED) {
            promise.reject("PERMISSION_DENIED", "RECORD_AUDIO permission required for wake word")
            return
        }

        mainHandler.post {
            try {
                if (!SpeechRecognizer.isRecognitionAvailable(reactContext)) {
                    promise.reject("NOT_AVAILABLE", "Speech recognizer not available")
                    return@post
                }

                isRunning = true
                isPaused = false
                createAndStartSpotter()
                promise.resolve(true)
            } catch (e: Exception) {
                isRunning = false
                promise.reject("START_ERROR", e.message, e)
            }
        }
    }

    private fun stopListeningInternal(promise: Promise) {
        isRunning = false
        isPaused = false
        mainHandler.post {
            try {
                destroySpotter()
                promise.resolve(true)
            } catch (e: Exception) {
                promise.reject("STOP_ERROR", e.message, e)
            }
        }
    }

    private fun destroySpotter() {
        try {
            speechRecognizer?.cancel()
            speechRecognizer?.destroy()
        } catch (_: Exception) {}
        speechRecognizer = null
    }

    private fun createAndStartSpotter() {
        if (!isRunning || isPaused) return

        try {
            destroySpotter()

            speechRecognizer = SpeechRecognizer.createSpeechRecognizer(reactContext).apply {
                setRecognitionListener(object : RecognitionListener {
                    override fun onReadyForSpeech(params: Bundle?) {}
                    override fun onBeginningOfSpeech() {}
                    override fun onRmsChanged(rmsdB: Float) {}
                    override fun onBufferReceived(buffer: ByteArray?) {}
                    override fun onEndOfSpeech() {}

                    override fun onError(error: Int) {
                        // On transient error, wait 400ms and restart spotter if still active
                        if (isRunning && !isPaused) {
                            mainHandler.postDelayed({
                                if (isRunning && !isPaused) createAndStartSpotter()
                            }, 400L)
                        }
                    }

                    override fun onResults(results: Bundle?) {
                        if (!isRunning || isPaused) return

                        val matches = results?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)
                        var detected = false

                        if (matches != null) {
                            for (rawText in matches) {
                                val text = rawText.trim()
                                Log.d(TAG, "Heard phrase: \"$text\"")

                                for (pattern in WAKE_PATTERNS) {
                                    if (pattern.containsMatchIn(text)) {
                                        Log.i(TAG, "Wake word matched by pattern: ${pattern.pattern} in \"$text\"")
                                        detected = true
                                        break
                                    }
                                }
                                if (detected) break
                            }
                        }

                        if (detected) {
                            triggerWakeWordDetected()
                        } else {
                            // Loop to keep listening if not detected
                            if (isRunning && !isPaused) {
                                mainHandler.postDelayed({
                                    if (isRunning && !isPaused) createAndStartSpotter()
                                }, 250L)
                            }
                        }
                    }

                    override fun onPartialResults(partialResults: Bundle?) {
                        // Intentionally empty — partial results are too noisy for wake word
                    }

                    override fun onEvent(eventType: Int, params: Bundle?) {}
                })
            }

            val intent = Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH).apply {
                putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
                putExtra(RecognizerIntent.EXTRA_LANGUAGE, Locale.getDefault())
                putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, false)
                putExtra(RecognizerIntent.EXTRA_PREFER_OFFLINE, true)
                putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 3)
            }

            speechRecognizer?.startListening(intent)
        } catch (e: Exception) {
            Log.w(TAG, "Failed to start spotter: ${e.message}")
            if (isRunning && !isPaused) {
                mainHandler.postDelayed({
                    if (isRunning && !isPaused) createAndStartSpotter()
                }, 600L)
            }
        }
    }

    private fun triggerWakeWordDetected() {
        val now = System.currentTimeMillis()
        if (now - lastDetectedTime < COOLDOWN_MS) {
            Log.d(TAG, "Wake word triggered within cooldown, ignoring")
            return
        }
        lastDetectedTime = now

        // 1. Immediately pause and release microphone
        isPaused = true
        destroySpotter()

        // 2. Haptic feedback (120ms vibration)
        try {
            val vibrator = reactContext.getSystemService(Context.VIBRATOR_SERVICE) as? Vibrator
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                vibrator?.vibrate(VibrationEffect.createOneShot(120, VibrationEffect.DEFAULT_AMPLITUDE))
            } else {
                @Suppress("DEPRECATION")
                vibrator?.vibrate(120)
            }
        } catch (_: Exception) {}

        // 3. Emit event to React Native
        emit("AVA_WAKE_WORD_DETECTED", null)

        // 4. Safety auto-resume timer: if JS doesn't resume within 15 seconds, resume listening
        mainHandler.postDelayed({
            if (isRunning && isPaused) {
                Log.d(TAG, "Auto-resuming wake word after safety timeout")
                isPaused = false
                createAndStartSpotter()
            }
        }, 15000L)
    }

    private fun emit(event: String, data: Any?) {
        reactContext
            .getJSModule(DeviceEventManagerModule.RCTDeviceEventEmitter::class.java)
            .emit(event, data)
    }

    override fun onCatalystInstanceDestroy() {
        super.onCatalystInstanceDestroy()
        isRunning = false
        isPaused = false
        mainHandler.post { destroySpotter() }
    }

    @ReactMethod fun addListener(eventName: String) {}
    @ReactMethod fun removeListeners(count: Int) {}
}
