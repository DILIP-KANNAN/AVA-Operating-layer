package com.ava.bubble

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Intent
import android.graphics.*
import android.os.Build
import android.os.IBinder
import android.view.Gravity
import android.view.MotionEvent
import android.view.View
import android.view.WindowManager
import android.widget.ImageView
import androidx.core.app.NotificationCompat
import com.facebook.react.ReactApplication

/**
 * AVA Floating Bubble Service (Fixed)
 *
 * Fix 5: Replaced empty FrameLayout with a real visible ImageView (purple circle
 * with "AVA" text drawn via Canvas). The view now has a defined 72dp size so
 * the touch target is non-zero. Tapping it fires AVA_BUBBLE_TAP to React Native.
 */
class FloatingBubbleService : Service() {

    companion object {
        const val CHANNEL_ID = "ava_bubble_channel"
        const val NOTIFICATION_ID = 1001
        const val ACTION_STOP = "com.ava.bubble.STOP"
        var isRunning = false
            private set
    }

    private lateinit var windowManager: WindowManager
    private var bubbleView: View? = null
    private var layoutParams: WindowManager.LayoutParams? = null

    private var initialX = 0
    private var initialY = 0
    private var initialTouchX = 0f
    private var initialTouchY = 0f

    override fun onCreate() {
        super.onCreate()
        isRunning = true
        windowManager = getSystemService(WINDOW_SERVICE) as WindowManager
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        if (intent?.action == ACTION_STOP) { stopSelf(); return START_NOT_STICKY }
        startForeground(NOTIFICATION_ID, buildNotification())
        showBubble()
        return START_STICKY
    }

    override fun onDestroy() {
        super.onDestroy()
        isRunning = false
        removeBubble()
    }

    override fun onBind(intent: Intent?): IBinder? = null

    // ── Bubble rendering ──────────────────────────────────────────────────────

    private fun showBubble() {
        if (bubbleView != null) return

        val overlayType = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O)
            WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY
        else
            @Suppress("DEPRECATION") WindowManager.LayoutParams.TYPE_PHONE

        // Fix 5: Use dp → px for a non-zero touch target
        val sizePx = (72 * resources.displayMetrics.density).toInt()

        val params = WindowManager.LayoutParams(
            sizePx, sizePx,
            overlayType,
            WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE or
                    WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN,
            PixelFormat.TRANSLUCENT
        ).apply {
            gravity = Gravity.BOTTOM or Gravity.END
            x = 24
            y = 120
        }
        layoutParams = params

        // Fix 5: Draw a real purple circle with "AVA" label
        val bitmap = Bitmap.createBitmap(sizePx, sizePx, Bitmap.Config.ARGB_8888)
        val canvas = Canvas(bitmap)

        val circlePaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            color = Color.parseColor("#6C63FF")
            style = Paint.Style.FILL
        }
        val shadowPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            color = Color.parseColor("#446C63FF")
            style = Paint.Style.FILL
        }
        // Shadow
        canvas.drawCircle(sizePx / 2f, sizePx / 2f + 6f, sizePx / 2f - 2f, shadowPaint)
        // Circle
        canvas.drawCircle(sizePx / 2f, sizePx / 2f, sizePx / 2f - 4f, circlePaint)

        // Text "AVA"
        val textPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            color = Color.WHITE
            textSize = sizePx * 0.28f
            typeface = Typeface.create(Typeface.DEFAULT, Typeface.BOLD)
            textAlign = Paint.Align.CENTER
        }
        val textY = sizePx / 2f - (textPaint.descent() + textPaint.ascent()) / 2f
        canvas.drawText("AVA", sizePx / 2f, textY, textPaint)

        val imageView = ImageView(this).apply {
            setImageBitmap(bitmap)
            setOnTouchListener(::onBubbleTouch)
        }

        bubbleView = imageView
        windowManager.addView(imageView, params)
    }

    private fun removeBubble() {
        bubbleView?.let { try { windowManager.removeView(it) } catch (_: Exception) {} }
        bubbleView = null
    }

    // ── Drag + tap ────────────────────────────────────────────────────────────

    private fun onBubbleTouch(view: View, event: MotionEvent): Boolean {
        val params = layoutParams ?: return false
        when (event.action) {
            MotionEvent.ACTION_DOWN -> {
                initialX = params.x; initialY = params.y
                initialTouchX = event.rawX; initialTouchY = event.rawY
                return true
            }
            MotionEvent.ACTION_MOVE -> {
                params.x = initialX - (event.rawX - initialTouchX).toInt()
                params.y = initialY - (event.rawY - initialTouchY).toInt()
                windowManager.updateViewLayout(view, params)
                return true
            }
            MotionEvent.ACTION_UP -> {
                val dx = Math.abs(event.rawX - initialTouchX)
                val dy = Math.abs(event.rawY - initialTouchY)
                if (dx < 12 && dy < 12) notifyBubbleTap()
                return true
            }
        }
        return false
    }

    private fun notifyBubbleTap() {
        val reactApp = application as? ReactApplication ?: return
        val ctx = reactApp.reactNativeHost.reactInstanceManager.currentReactContext
        ctx?.let { BubbleModule.sendBubbleTapEvent(it) }
    }

    // ── Notification ──────────────────────────────────────────────────────────

    private fun buildNotification(): Notification {
        createNotificationChannel()
        val stopIntent = Intent(this, FloatingBubbleService::class.java).apply { action = ACTION_STOP }
        val stopPending = PendingIntent.getService(
            this, 0, stopIntent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )
        return NotificationCompat.Builder(this, CHANNEL_ID)
            .setContentTitle("AVA is running")
            .setContentText("Tap the purple bubble to speak a command")
            .setSmallIcon(android.R.drawable.ic_btn_speak_now)
            .setOngoing(true)
            .setPriority(NotificationCompat.PRIORITY_LOW)
            .addAction(android.R.drawable.ic_menu_close_clear_cancel, "Stop AVA", stopPending)
            .build()
    }

    private fun createNotificationChannel() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val ch = NotificationChannel(CHANNEL_ID, "AVA Assistant", NotificationManager.IMPORTANCE_LOW).apply {
                description = "AVA floating assistant"
            }
            getSystemService(NotificationManager::class.java).createNotificationChannel(ch)
        }
    }
}
