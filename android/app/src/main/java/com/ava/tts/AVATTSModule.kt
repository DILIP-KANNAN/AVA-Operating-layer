package com.ava.tts

import android.speech.tts.TextToSpeech
import android.speech.tts.UtteranceProgressListener
import com.facebook.react.bridge.*
import com.facebook.react.modules.core.DeviceEventManagerModule
import java.util.Locale
import java.util.UUID

/**
 * AVA TTS Module — Text-to-Speech
 *
 * Wraps android.speech.tts.TextToSpeech.
 * Emits events:
 *   AVA_TTS_DONE   — speech completed
 *   AVA_TTS_ERROR  — String error message
 */
class AVATTSModule(private val reactContext: ReactApplicationContext) :
    ReactContextBaseJavaModule(reactContext), TextToSpeech.OnInitListener {

    override fun getName(): String = "AVATTSModule"

    private var tts: TextToSpeech? = null
    private var isInitialized = false
    private val speakQueue = mutableListOf<Pair<String, ReadableMap?>>()

    init {
        tts = TextToSpeech(reactContext, this)
    }

    override fun onInit(status: Int) {
        if (status == TextToSpeech.SUCCESS) {
            tts?.language = Locale.US
            tts?.setOnUtteranceProgressListener(utteranceListener)
            isInitialized = true

            // Flush queued speech
            speakQueue.forEach { (text, opts) -> _speak(text, opts) }
            speakQueue.clear()
        }
    }

    // ── speak ─────────────────────────────────────────────────────────────────

    @ReactMethod
    fun speak(text: String, options: ReadableMap?, promise: Promise) {
        if (!isInitialized) {
            speakQueue.add(Pair(text, options))
            promise.resolve(true)
            return
        }
        _speak(text, options)
        promise.resolve(true)
    }

    private fun _speak(text: String, options: ReadableMap?) {
        val pitch = options?.getDouble("pitch")?.toFloat() ?: 1.0f
        val rate = options?.getDouble("rate")?.toFloat() ?: 1.0f

        tts?.setPitch(pitch)
        tts?.setSpeechRate(rate)

        val utteranceId = UUID.randomUUID().toString()
        tts?.speak(text, TextToSpeech.QUEUE_FLUSH, null, utteranceId)
    }

    @ReactMethod
    fun stop(promise: Promise) {
        tts?.stop()
        promise.resolve(true)
    }

    @ReactMethod
    fun setLanguage(locale: String, promise: Promise) {
        val result = tts?.setLanguage(Locale.forLanguageTag(locale))
        val success = result != TextToSpeech.LANG_MISSING_DATA &&
                result != TextToSpeech.LANG_NOT_SUPPORTED
        promise.resolve(success)
    }

    @ReactMethod
    fun setPitch(pitch: Double) {
        tts?.setPitch(pitch.toFloat())
    }

    @ReactMethod
    fun setSpeechRate(rate: Double) {
        tts?.setSpeechRate(rate.toFloat())
    }

    // ── Utterance listener ────────────────────────────────────────────────────

    private val utteranceListener = object : UtteranceProgressListener() {
        override fun onStart(utteranceId: String?) {}

        override fun onDone(utteranceId: String?) {
            emit("AVA_TTS_DONE", null)
        }

        @Deprecated("Deprecated in Java")
        override fun onError(utteranceId: String?) {
            emit("AVA_TTS_ERROR", "TTS error")
        }

        override fun onError(utteranceId: String?, errorCode: Int) {
            emit("AVA_TTS_ERROR", "TTS error code: $errorCode")
        }
    }

    private fun emit(event: String, data: Any?) {
        reactContext
            .getJSModule(DeviceEventManagerModule.RCTDeviceEventEmitter::class.java)
            .emit(event, data)
    }

    override fun onCatalystInstanceDestroy() {
        super.onCatalystInstanceDestroy()
        tts?.shutdown()
        tts = null
    }

    @ReactMethod fun addListener(eventName: String) {}
    @ReactMethod fun removeListeners(count: Int) {}
}
