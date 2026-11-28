package com.ava.stt

import android.content.Intent
import android.content.pm.PackageManager
import android.media.AudioFormat
import android.media.AudioRecord
import android.media.MediaRecorder
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.speech.RecognitionListener
import android.speech.RecognizerIntent
import android.speech.SpeechRecognizer
import androidx.core.app.ActivityCompat
import com.facebook.react.bridge.*
import com.facebook.react.modules.core.DeviceEventManagerModule
import java.io.File
import java.io.FileOutputStream
import java.io.RandomAccessFile
import java.util.Locale

/**
 * AVA Voice Module — Speech-to-Text
 *
 * FuntouchOS error 11 fix:
 *   Error 11 means the system audio channel hasn't been released yet from
 *   the previous session. On FuntouchOS this takes ~1-1.5 seconds.
 *   We destroy the old recognizer, wait 1500ms, then emit the error so
 *   the JS retry in STTManager gets a fresh audio channel.
 *
 *   isListening is set TRUE before startListening(intent) so a racing
 *   second call is rejected before the first callback fires.
 *   isListening is only reset in terminal callbacks (onResults / onError),
 *   never in onEndOfSpeech (which fires BEFORE onResults).
 */
class AVAVoiceModule(private val reactContext: ReactApplicationContext) :
    ReactContextBaseJavaModule(reactContext) {

    override fun getName(): String = "AVAVoiceModule"

    private var speechRecognizer: SpeechRecognizer? = null
    private var isListening = false
    private val mainHandler = Handler(Looper.getMainLooper())

    // ── startListening ────────────────────────────────────────────────────────

    @ReactMethod
    fun startListening(promise: Promise) {
        if (isListening) {
            stopAndReset()
        }

        currentActivity?.runOnUiThread {
            try {
                if (!SpeechRecognizer.isRecognitionAvailable(reactContext)) {
                    promise.reject("NOT_AVAILABLE", "Speech recognition not available")
                    return@runOnUiThread
                }

                if (speechRecognizer == null) {
                    speechRecognizer = SpeechRecognizer.createSpeechRecognizer(reactContext).apply {
                        setRecognitionListener(buildListener())
                    }
                } else {
                    try { speechRecognizer?.cancel() } catch (_: Exception) {}
                }

                val intent = Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH).apply {
                    putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
                    putExtra(RecognizerIntent.EXTRA_LANGUAGE, Locale.getDefault())
                    putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, true)
                    putExtra(RecognizerIntent.EXTRA_PREFER_OFFLINE, true)
                    putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 1)
                    putExtra(RecognizerIntent.EXTRA_SPEECH_INPUT_COMPLETE_SILENCE_LENGTH_MILLIS, 2500L)
                    putExtra(RecognizerIntent.EXTRA_SPEECH_INPUT_POSSIBLY_COMPLETE_SILENCE_LENGTH_MILLIS, 2000L)
                }

                isListening = true
                speechRecognizer?.startListening(intent)
                promise.resolve(true)

            } catch (e: Exception) {
                isListening = false
                destroyRecognizer()
                promise.reject("START_FAILED", e.message, e)
            }
        } ?: promise.reject("NO_ACTIVITY", "No active activity")
    }

    // ── stopListening ─────────────────────────────────────────────────────────

    @ReactMethod
    fun stopListening(promise: Promise) {
        currentActivity?.runOnUiThread {
            try {
                speechRecognizer?.stopListening()
                promise.resolve(true)
            } catch (e: Exception) {
                promise.reject("STOP_FAILED", e.message, e)
            }
        } ?: promise.resolve(false)
    }

    // ── cancelListening ───────────────────────────────────────────────────────

    @ReactMethod
    fun cancelListening(promise: Promise) {
        currentActivity?.runOnUiThread {
            stopAndReset()
            promise.resolve(true)
        } ?: promise.resolve(false)
    }

    // ── isOfflineAvailable ────────────────────────────────────────────────────

    @ReactMethod
    fun isOfflineAvailable(promise: Promise) {
        val intent = Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH).apply {
            putExtra(RecognizerIntent.EXTRA_PREFER_OFFLINE, true)
        }
        val activities = reactContext.packageManager.queryIntentActivities(intent, 0)
        promise.resolve(activities.isNotEmpty())
    }

    // ── Internal ──────────────────────────────────────────────────────────────

    private fun stopAndReset() {
        try { speechRecognizer?.cancel() } catch (_: Exception) {}
        isListening = false
    }

    private fun destroyRecognizer() {
        try {
            speechRecognizer?.cancel()
            speechRecognizer?.destroy()
        } catch (_: Exception) {}
        speechRecognizer = null
    }

    // ── RecognitionListener ───────────────────────────────────────────────────

    private fun buildListener() = object : RecognitionListener {

        override fun onReadyForSpeech(params: Bundle?) {
            emit("AVA_STT_START", null)
        }

        override fun onBeginningOfSpeech() {}
        override fun onRmsChanged(rmsdB: Float) {}
        override fun onBufferReceived(buffer: ByteArray?) {}

        override fun onEndOfSpeech() {
            // Do NOT reset isListening — onEndOfSpeech fires before onResults
            emit("AVA_STT_END", null)
        }

        override fun onError(error: Int) {
            val message = getErrorMessage(error)

            if (error == 11 || error == SpeechRecognizer.ERROR_RECOGNIZER_BUSY) {
                // FuntouchOS audio channel release delay:
                // Fast cancel, quick 200ms recovery delay, then notify JS retry
                isListening = false
                destroyRecognizer()
                mainHandler.postDelayed({
                    val err = Arguments.createMap().apply {
                        putInt("code", error)
                        putString("message", message)
                    }
                    emit("AVA_STT_ERROR", err)
                }, 200L)
            } else {
                // Non-transient error — emit immediately
                isListening = false
                val err = Arguments.createMap().apply {
                    putInt("code", error)
                    putString("message", message)
                }
                emit("AVA_STT_ERROR", err)
            }
        }

        override fun onResults(results: Bundle?) {
            isListening = false
            val matches = results?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)
            val scores  = results?.getFloatArray(SpeechRecognizer.CONFIDENCE_SCORES)

            if (!matches.isNullOrEmpty()) {
                val result = Arguments.createMap().apply {
                    putString("transcript", matches[0])
                    putDouble("confidence", (scores?.getOrNull(0) ?: 0.9f).toDouble())
                    putBoolean("isFinal", true)
                }
                emit("AVA_STT_RESULT", result)
            } else {
                val err = Arguments.createMap().apply {
                    putInt("code", SpeechRecognizer.ERROR_NO_MATCH)
                    putString("message", "No speech recognized")
                }
                emit("AVA_STT_ERROR", err)
            }
        }

        override fun onPartialResults(partialResults: Bundle?) {
            val matches = partialResults?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)
            if (!matches.isNullOrEmpty()) emit("AVA_STT_PARTIAL", matches[0])
        }

        override fun onEvent(eventType: Int, params: Bundle?) {}
    }

    // ── Helpers ───────────────────────────────────────────────────────────────

    private fun emit(event: String, data: Any?) {
        reactContext
            .getJSModule(DeviceEventManagerModule.RCTDeviceEventEmitter::class.java)
            .emit(event, data)
    }

    private fun getErrorMessage(code: Int): String = when (code) {
        SpeechRecognizer.ERROR_AUDIO                  -> "Audio recording error"
        SpeechRecognizer.ERROR_CLIENT                 -> "Client side error"
        SpeechRecognizer.ERROR_INSUFFICIENT_PERMISSIONS -> "Insufficient permissions"
        SpeechRecognizer.ERROR_NETWORK                -> "Network error"
        SpeechRecognizer.ERROR_NETWORK_TIMEOUT        -> "Network timeout"
        SpeechRecognizer.ERROR_NO_MATCH               -> "No speech recognized"
        SpeechRecognizer.ERROR_RECOGNIZER_BUSY        -> "Recognition service busy"
        SpeechRecognizer.ERROR_SERVER                 -> "Server error"
        SpeechRecognizer.ERROR_SPEECH_TIMEOUT         -> "Speech input timeout"
        11                                            -> "Recognition service unavailable (try again)"
        else                                          -> "Unknown error ($code)"
    }

    override fun onCatalystInstanceDestroy() {
        super.onCatalystInstanceDestroy()
        currentActivity?.runOnUiThread { destroyRecognizer() }
        stopPcmRecording()
    }

    // ── Audio Recording for Local Whisper STT ─────────────────────────────────

    private var audioRecord: AudioRecord? = null
    private var recordingThread: Thread? = null
    @Volatile private var isAudioRecording = false
    private var audioWavFile: File? = null

    @ReactMethod
    fun startAudioRecording(promise: Promise) {
        if (isAudioRecording) {
            promise.resolve(audioWavFile?.absolutePath ?: "")
            return
        }

        try {
            if (ActivityCompat.checkSelfPermission(reactContext, android.Manifest.permission.RECORD_AUDIO)
                != PackageManager.PERMISSION_GRANTED) {
                promise.reject("PERMISSION_DENIED", "RECORD_AUDIO permission not granted")
                return
            }

            val sampleRate = 16000
            val channelConfig = AudioFormat.CHANNEL_IN_MONO
            val audioFormat = AudioFormat.ENCODING_PCM_16BIT
            val minBuf = AudioRecord.getMinBufferSize(sampleRate, channelConfig, audioFormat)
            val bufferSize = minBuf.coerceAtLeast(4096)

            val record = AudioRecord(
                MediaRecorder.AudioSource.MIC,
                sampleRate,
                channelConfig,
                audioFormat,
                bufferSize
            )

            audioRecord = if (record.state == AudioRecord.STATE_INITIALIZED) {
                record
            } else {
                record.release()
                AudioRecord(
                    MediaRecorder.AudioSource.VOICE_RECOGNITION,
                    sampleRate,
                    channelConfig,
                    audioFormat,
                    bufferSize
                )
            }

            val targetFile = File(reactContext.cacheDir, "ava_whisper_input.wav")
            if (targetFile.exists()) {
                targetFile.delete()
            }
            audioWavFile = targetFile

            audioRecord?.startRecording()
            isAudioRecording = true

            recordingThread = Thread({
                writePcmToWav(targetFile, audioRecord, bufferSize, sampleRate)
            }, "AVA-AudioRecorder").apply { start() }

            emit("AVA_AUDIO_RECORD_START", null)
            promise.resolve(targetFile.absolutePath)
        } catch (e: Exception) {
            isAudioRecording = false
            stopPcmRecording()
            promise.reject("RECORD_FAILED", e.message, e)
        }
    }

    @ReactMethod
    fun stopAudioRecording(promise: Promise) {
        try {
            stopPcmRecording()
            val file = audioWavFile
            if (file != null && file.exists() && file.length() > 44) {
                emit("AVA_AUDIO_RECORD_STOP", file.absolutePath)
                promise.resolve(file.absolutePath)
            } else {
                promise.reject("EMPTY_RECORDING", "No audio captured")
            }
        } catch (e: Exception) {
            promise.reject("STOP_RECORD_FAILED", e.message, e)
        }
    }

    @ReactMethod
    fun isAudioRecording(promise: Promise) {
        promise.resolve(isAudioRecording)
    }

    private fun stopPcmRecording() {
        isAudioRecording = false
        try {
            audioRecord?.stop()
        } catch (_: Exception) {}
        try {
            audioRecord?.release()
        } catch (_: Exception) {}
        audioRecord = null

        try {
            recordingThread?.join(1000)
        } catch (_: Exception) {}
        recordingThread = null
    }

    private fun writePcmToWav(
        file: File,
        record: AudioRecord?,
        bufferSize: Int,
        sampleRate: Int
    ) {
        if (record == null) return
        val channels = 1
        val bitsPerSample = 16
        val byteRate = sampleRate * channels * bitsPerSample / 8
        val buffer = ByteArray(bufferSize)

        try {
            FileOutputStream(file).use { out ->
                // Write 44 blank bytes as header placeholder
                out.write(ByteArray(44))
                var totalAudioLen = 0L
                var hasDetectedSpeech = false
                var silenceByteCount = 0
                // 16000 samples/sec * 2 bytes/sample * 1.2 sec = 38400 bytes of silence
                val silenceThresholdBytes = (sampleRate * 2 * 1.2).toInt()

                while (isAudioRecording) {
                    val read = record.read(buffer, 0, buffer.size)
                    if (read > 0) {
                        out.write(buffer, 0, read)
                        totalAudioLen += read

                        // Compute RMS for basic silence detection
                        var sum = 0.0
                        val numSamples = read / 2
                        for (i in 0 until read step 2) {
                            val sample = (buffer[i].toInt() and 0xff) or (buffer[i + 1].toInt() shl 8)
                            sum += (sample.toShort() * sample.toShort())
                        }
                        val rms = Math.sqrt(sum / numSamples.coerceAtLeast(1))

                        if (rms > 700) {
                            hasDetectedSpeech = true
                            silenceByteCount = 0
                        } else if (hasDetectedSpeech) {
                            silenceByteCount += read
                            if (silenceByteCount >= silenceThresholdBytes) {
                                android.util.Log.i("AVAVoiceModule", "Auto-stopping: silence detected after speech ($totalAudioLen bytes)")
                                isAudioRecording = false
                                emit("AVA_AUDIO_SILENCE_DETECTED", null)
                                break
                            }
                        }
                    } else if (read < 0) {
                        android.util.Log.w("AVAVoiceModule", "AudioRecord read error: $read")
                    }
                }
                out.flush()

                // Overwrite the placeholder with real WAV header
                RandomAccessFile(file, "rw").use { raf ->
                    raf.seek(0)
                    writeWavHeader(raf, totalAudioLen, totalAudioLen + 36, sampleRate, channels, byteRate)
                }
                android.util.Log.i("AVAVoiceModule", "WAV written successfully: $totalAudioLen bytes, duration=${totalAudioLen / (sampleRate * 2.0)}s")
            }
        } catch (e: Exception) {
            android.util.Log.e("AVAVoiceModule", "writePcmToWav error: ${e.message}", e)
        }
    }

    private fun writeWavHeader(
        out: RandomAccessFile,
        totalAudioLen: Long,
        totalDataLen: Long,
        longSampleRate: Int,
        channels: Int,
        byteRate: Int
    ) {
        val header = ByteArray(44)
        header[0] = 'R'.code.toByte()
        header[1] = 'I'.code.toByte()
        header[2] = 'F'.code.toByte()
        header[3] = 'F'.code.toByte()
        header[4] = (totalDataLen and 0xffL).toByte()
        header[5] = ((totalDataLen shr 8) and 0xffL).toByte()
        header[6] = ((totalDataLen shr 16) and 0xffL).toByte()
        header[7] = ((totalDataLen shr 24) and 0xffL).toByte()
        header[8] = 'W'.code.toByte()
        header[9] = 'A'.code.toByte()
        header[10] = 'V'.code.toByte()
        header[11] = 'E'.code.toByte()
        header[12] = 'f'.code.toByte()
        header[13] = 'm'.code.toByte()
        header[14] = 't'.code.toByte()
        header[15] = ' '.code.toByte()
        header[16] = 16
        header[17] = 0
        header[18] = 0
        header[19] = 0
        header[20] = 1 // PCM
        header[21] = 0
        header[22] = channels.toByte()
        header[23] = 0
        header[24] = (longSampleRate and 0xff).toByte()
        header[25] = ((longSampleRate shr 8) and 0xff).toByte()
        header[26] = ((longSampleRate shr 16) and 0xff).toByte()
        header[27] = ((longSampleRate shr 24) and 0xff).toByte()
        header[28] = (byteRate and 0xff).toByte()
        header[29] = ((byteRate shr 8) and 0xff).toByte()
        header[30] = ((byteRate shr 16) and 0xff).toByte()
        header[31] = ((byteRate shr 24) and 0xff).toByte()
        header[32] = (channels * 16 / 8).toByte()
        header[33] = 0
        header[34] = 16
        header[35] = 0
        header[36] = 'd'.code.toByte()
        header[37] = 'a'.code.toByte()
        header[38] = 't'.code.toByte()
        header[39] = 'a'.code.toByte()
        header[40] = (totalAudioLen and 0xffL).toByte()
        header[41] = ((totalAudioLen shr 8) and 0xffL).toByte()
        header[42] = ((totalAudioLen shr 16) and 0xffL).toByte()
        header[43] = ((totalAudioLen shr 24) and 0xffL).toByte()
        out.write(header, 0, 44)
    }

    @ReactMethod fun addListener(eventName: String) {}
    @ReactMethod fun removeListeners(count: Int) {}
}