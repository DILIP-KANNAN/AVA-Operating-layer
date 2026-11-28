package com.ava.model

import android.app.NotificationChannel
import android.app.NotificationManager
import android.content.Context
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.os.StatFs
import android.util.Log
import androidx.core.app.NotificationCompat
import com.facebook.react.bridge.*
import com.facebook.react.modules.core.DeviceEventManagerModule
import okhttp3.OkHttpClient
import okhttp3.Request
import java.io.File
import java.io.FileOutputStream
import java.io.RandomAccessFile
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicBoolean

/**
 * AVA — Resilient Model Downloader Module
 *
 * Implements resumable, streaming background downloads with:
 *   - Direct storage in app internal filesDir (bypasses Android 14/15 Scoped Storage blocks)
 *   - HTTP Range header support: resumes from existing bytes instead of restarting from 0!
 *   - Real-time speed (MB/s), downloaded bytes, and percentage progress emitted to React Native
 *   - Native Android status bar notification with live progress tracking
 *   - Cancellation and pause controls
 */
class AVAModelDownloadModule(
    private val reactContext: ReactApplicationContext
) : ReactContextBaseJavaModule(reactContext) {

    companion object {
        const val TAG = "AVAModelDownload"
        const val EVENT_PROGRESS = "AVA_MODEL_DOWNLOAD_PROGRESS"
        const val MIN_FREE_SPACE_BYTES = 3_000_000_000L // 3.0 GB
        const val NOTIFICATION_CHANNEL_ID = "ava_model_download_channel"
        const val NOTIFICATION_ID = 4001
    }

    private val isCancelled = AtomicBoolean(false)
    private var downloadThread: Thread? = null
    private val handler = Handler(Looper.getMainLooper())
    private val notificationManager =
        reactContext.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager

    private val httpClient = OkHttpClient.Builder()
        .connectTimeout(30, TimeUnit.SECONDS)
        .readTimeout(60, TimeUnit.SECONDS)
        .followRedirects(true)
        .followSslRedirects(true)
        .build()

    init {
        createNotificationChannel()
    }

    override fun getName(): String = "AVAModelDownloadModule"

    private fun getInternalModelsDir(): File {
        val dir = File(reactContext.filesDir, "models")
        if (!dir.exists()) {
            dir.mkdirs()
        }
        return dir
    }

    private fun getExternalModelsDir(): File {
        val dir = File(reactContext.getExternalFilesDir(null), "models")
        if (!dir.exists()) {
            dir.mkdirs()
        }
        return dir
    }

    private fun findModelFile(fileName: String): File? {
        val internalFile = File(getInternalModelsDir(), fileName)
        if (internalFile.exists() && internalFile.length() > 50_000_000L) {
            return internalFile
        }
        val externalFile = File(getExternalModelsDir(), fileName)
        if (externalFile.exists() && externalFile.length() > 50_000_000L) {
            return externalFile
        }
        return null
    }

    @ReactMethod
    fun getAvailableStorage(promise: Promise) {
        try {
            val dir = getInternalModelsDir()
            val stat = StatFs(dir.path)
            val available = stat.availableBytes
            val total = stat.totalBytes

            val map = Arguments.createMap().apply {
                putDouble("availableBytes", available.toDouble())
                putDouble("totalBytes", total.toDouble())
                putBoolean("isSufficient", available >= MIN_FREE_SPACE_BYTES)
            }
            promise.resolve(map)
        } catch (e: Exception) {
            promise.reject("STORAGE_ERROR", e.message, e)
        }
    }

    @ReactMethod
    fun checkModelStatus(fileName: String, promise: Promise) {
        try {
            val existing = findModelFile(fileName)
            val exists = existing != null

            val map = Arguments.createMap().apply {
                putBoolean("exists", exists)
                putString("filePath", existing?.absolutePath ?: "")
                putDouble("sizeBytes", existing?.length()?.toDouble() ?: 0.0)
            }
            promise.resolve(map)
        } catch (e: Exception) {
            promise.reject("STATUS_ERROR", e.message, e)
        }
    }

    @ReactMethod
    fun startDownload(url: String, fileName: String, title: String, promise: Promise) {
        try {
            val destDir = getInternalModelsDir()
            val stat = StatFs(destDir.path)

            val destFile = File(destDir, fileName)
            val existingLength = if (destFile.exists()) destFile.length() else 0L

            if (stat.availableBytes < MIN_FREE_SPACE_BYTES && existingLength == 0L) {
                promise.reject(
                    "INSUFFICIENT_STORAGE",
                    "Need at least 3.0 GB free storage. Available: ${stat.availableBytes / (1024 * 1024)} MB"
                )
                return
            }

            isCancelled.set(false)

            downloadThread = Thread {
                runDownload(url, destFile, fileName, title, existingLength)
            }.apply {
                isDaemon = true
                name = "AVAModelDownloader-$fileName"
                start()
            }

            val map = Arguments.createMap().apply {
                putDouble("downloadId", 1.0)
                putString("filePath", destFile.absolutePath)
                putBoolean("resumed", existingLength > 0L)
            }
            promise.resolve(map)
        } catch (e: Exception) {
            Log.e(TAG, "Failed to initiate download", e)
            promise.reject("DOWNLOAD_ERROR", e.message, e)
        }
    }

    private fun runDownload(
        url: String,
        destFile: File,
        fileName: String,
        title: String,
        existingLength: Long
    ) {
        var totalBytes = existingLength
        var bytesDownloaded = existingLength
        var lastEmitTime = System.currentTimeMillis()
        var bytesAtLastEmit = existingLength
        var currentSpeedMBs = 0.0

        try {
            val requestBuilder = Request.Builder().url(url)
            if (existingLength > 0L) {
                requestBuilder.header("Range", "bytes=$existingLength-")
                Log.i(TAG, "Resuming download from byte $existingLength")
            }

            val response = httpClient.newCall(requestBuilder.build()).execute()
            if (!response.isSuccessful && response.code != 206) {
                emitProgress("failed", bytesDownloaded, totalBytes, 0, 0.0, destFile.absolutePath, "HTTP ${response.code}")
                updateNotification("Download Failed", "Server returned HTTP ${response.code}", 0, 0, true)
                return
            }

            val body = response.body
            if (body == null) {
                emitProgress("failed", bytesDownloaded, totalBytes, 0, 0.0, destFile.absolutePath, "Empty response body")
                return
            }

            val contentLength = body.contentLength()
            totalBytes = if (response.code == 206) {
                existingLength + contentLength
            } else {
                contentLength
            }

            // If starting fresh (server doesn't support Range), overwrite
            val raf = RandomAccessFile(destFile, "rw")
            if (response.code == 206) {
                raf.seek(existingLength)
            } else {
                raf.setLength(0)
                bytesDownloaded = 0L
            }

            val buffer = ByteArray(64 * 1024) // 64KB buffer
            val inputStream = body.byteStream()
            var read: Int

            while (inputStream.read(buffer).also { read = it } != -1) {
                if (isCancelled.get()) {
                    raf.close()
                    inputStream.close()
                    emitProgress("cancelled", bytesDownloaded, totalBytes, 0, 0.0, destFile.absolutePath)
                    updateNotification("Download Paused", "Download cancelled by user", 0, 0, true)
                    return
                }

                raf.write(buffer, 0, read)
                bytesDownloaded += read

                val now = System.currentTimeMillis()
                val elapsed = now - lastEmitTime
                if (elapsed >= 500) {
                    val bytesDelta = bytesDownloaded - bytesAtLastEmit
                    currentSpeedMBs = (bytesDelta.toDouble() / (1024 * 1024)) / (elapsed.toDouble() / 1000.0)
                    val percent = if (totalBytes > 0) ((bytesDownloaded * 100L) / totalBytes).toInt() else 0

                    emitProgress("running", bytesDownloaded, totalBytes, percent, currentSpeedMBs, destFile.absolutePath)
                    updateNotification("Downloading $title", "$percent% • ${String.format("%.1f", currentSpeedMBs)} MB/s", percent, 100, false)

                    lastEmitTime = now
                    bytesAtLastEmit = bytesDownloaded
                }
            }

            raf.close()
            inputStream.close()

            emitProgress("successful", bytesDownloaded, totalBytes, 100, 0.0, destFile.absolutePath)
            updateNotification("Model Downloaded", "$fileName is ready for on-device reasoning", 100, 100, true)
            Log.i(TAG, "Download finished successfully: ${destFile.absolutePath} ($bytesDownloaded bytes)")
        } catch (e: Exception) {
            Log.e(TAG, "Download encountered an error", e)
            emitProgress("failed", bytesDownloaded, totalBytes, 0, 0.0, destFile.absolutePath, e.message)
            updateNotification("Download Paused", "Tap to retry or resume in app", 0, 0, true)
        }
    }

    private fun emitProgress(
        status: String,
        bytesDownloaded: Long,
        totalBytes: Long,
        percent: Int,
        speedMBs: Double,
        filePath: String,
        error: String? = null
    ) {
        handler.post {
            val event = Arguments.createMap().apply {
                putString("status", status)
                putDouble("bytesDownloaded", bytesDownloaded.toDouble())
                putDouble("totalBytes", totalBytes.toDouble())
                putInt("percent", percent)
                putDouble("speedMBs", speedMBs)
                putString("filePath", filePath)
                putString("error", error ?: "")
            }
            try {
                reactContext
                    .getJSModule(DeviceEventManagerModule.RCTDeviceEventEmitter::class.java)
                    .emit(EVENT_PROGRESS, event)
            } catch (e: Exception) {
                // Ignore if JS destroyed
            }
        }
    }

    @ReactMethod
    fun addListener(eventName: String) {
        // Required for React Native NativeEventEmitter
    }

    @ReactMethod
    fun removeListeners(count: Int) {
        // Required for React Native NativeEventEmitter
    }

    @ReactMethod
    fun cancelDownload(promise: Promise) {
        isCancelled.set(true)
        downloadThread?.interrupt()
        promise.resolve(true)
    }

    @ReactMethod
    fun deleteModel(fileName: String, promise: Promise) {
        try {
            var deleted = false
            val internalFile = File(getInternalModelsDir(), fileName)
            if (internalFile.exists()) {
                deleted = internalFile.delete() || deleted
            }
            val externalFile = File(getExternalModelsDir(), fileName)
            if (externalFile.exists()) {
                deleted = externalFile.delete() || deleted
            }
            promise.resolve(deleted)
        } catch (e: Exception) {
            promise.reject("DELETE_ERROR", e.message, e)
        }
    }

    private fun createNotificationChannel() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val channel = NotificationChannel(
                NOTIFICATION_CHANNEL_ID,
                "AVA AI Model Downloads",
                NotificationManager.IMPORTANCE_LOW
            ).apply {
                description = "Shows live download progress for on-device AI models"
                setShowBadge(false)
            }
            notificationManager.createNotificationChannel(channel)
        }
    }

    private fun updateNotification(
        title: String,
        text: String,
        progress: Int,
        max: Int,
        isCompleted: Boolean
    ) {
        try {
            val builder = NotificationCompat.Builder(reactContext, NOTIFICATION_CHANNEL_ID)
                .setContentTitle(title)
                .setContentText(text)
                .setSmallIcon(android.R.drawable.stat_sys_download)
                .setOngoing(!isCompleted)
                .setOnlyAlertOnce(true)

            if (!isCompleted && max > 0) {
                builder.setProgress(max, progress, false)
            } else {
                builder.setProgress(0, 0, false)
            }

            notificationManager.notify(NOTIFICATION_ID, builder.build())
        } catch (e: Exception) {
            // Notification error
        }
    }
}
