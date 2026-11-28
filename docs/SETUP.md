# AVA — Development Setup Guide

## Prerequisites

| Tool | Version | Notes |
|------|---------|-------|
| Node.js | ≥18 | v22 confirmed working |
| JDK | bundled with Android Studio | No separate install needed |
| Android Studio | Installed | SDK at `%LOCALAPPDATA%\Android\Sdk` |
| Android SDK | API 34 | Build tools 34.0.0 |
| React Native CLI | 0.75 | `npm install -g @react-native-community/cli` |

---

## Step 1: Set Up Environment Variables (one-time)

Run these in PowerShell — they persist permanently:

```powershell
# Android Studio's JDK 21 (bundled or in .jdks) — JDK 21 is required for Gradle 8.11 / AGP 8.6
[System.Environment]::SetEnvironmentVariable("JAVA_HOME", "$env:USERPROFILE\.jdks\jbr-21.0.11", "User")

# Android SDK
[System.Environment]::SetEnvironmentVariable("ANDROID_HOME", "$env:LOCALAPPDATA\Android\Sdk", "User")

# Apply to current session immediately
$env:JAVA_HOME   = "$env:USERPROFILE\.jdks\jbr-21.0.11"
$env:ANDROID_HOME = "$env:LOCALAPPDATA\Android\Sdk"
$env:PATH = "$env:JAVA_HOME\bin;$env:ANDROID_HOME\platform-tools;$env:PATH"
```

Verify:
```powershell
java -version    # → openjdk version "21.x.x"
adb --version    # → Android Debug Bridge version x.x.x
```

---

## Step 2: Install Android Studio + SDK

1. Download Android Studio: https://developer.android.com/studio
2. During setup, install:
   - Android SDK (API 35)
   - Android SDK Build-Tools 35.0.0
   - Android SDK Command-line Tools
   - Android Emulator (optional — you'll use real device)

Set `ANDROID_HOME`:
```powershell
$env:ANDROID_HOME = "C:\Users\dilip\AppData\Local\Android\Sdk"
$env:PATH = "$env:ANDROID_HOME\platform-tools;$env:PATH"
```

---

## Step 3: Enable Developer Options on vivo Y36

1. Go to **Settings → About phone**
2. Tap **Build number** 7 times rapidly
3. Go to **Settings → Developer options**
4. Enable:
   - **USB debugging**
   - **Install via USB**
   - Disable **USB debugging security alerts** (optional)

---

## Step 4: Connect Device

```powershell
# Verify device is detected
adb devices
# Expected output:
# List of devices attached
# XXXXXXXXXX    device
```

If it shows `unauthorized`, check the phone for an RSA key prompt and tap **Allow**.

---

## Step 5: Install Dependencies

```powershell
cd C:\Users\dilip\Desktop\AVA
npm install
```

> **About the vulnerability warnings:** `npm audit` reports 20+ issues but they are all inside React Native's own CLI and Metro toolchain dependencies — not AVA's code. Running `npm audit fix --force` would break things. Safe to ignore for development.

---

## Step 6: Run AVA on Device

```powershell
# Start Metro bundler (in a separate terminal)
npx react-native start

# In another terminal
npx react-native run-android
```

---

## Step 7: Grant Permissions on vivo Y36 / FuntouchOS

After first launch, the setup wizard guides you through each permission. FuntouchOS-specific paths:

### Overlay (Display over other apps)
```
Settings → More Settings → Floating windows → AVA → Allow
```

### Accessibility Service
```
Settings → Accessibility → Downloaded apps → AVA → Toggle ON
```

### Microphone, Contacts, Phone, SMS
Granted via in-app prompts on first use.

---

## Step 8: Run NLP Tests (No device needed)

```powershell
npx jest src/nlp/__tests__/intentEngine.test.ts --no-coverage
```

---

## Project Structure

```
AVA/
├── App.tsx                          # Root component
├── index.js                         # RN entry point
├── src/
│   ├── types/index.ts               # All TypeScript types
│   ├── utils/store.ts               # Zustand state
│   ├── utils/logger.ts              # Structured logger
│   ├── voice/
│   │   ├── STTProvider.ts           # STT interface
│   │   ├── AndroidSTTProvider.ts    # Android RecognitionService
│   │   ├── WhisperSTTProvider.ts    # Whisper stub (future)
│   │   ├── STTManager.ts            # Factory + fallback
│   │   ├── TTSProvider.ts           # TTS interface
│   │   ├── AndroidTTSProvider.ts    # Android TTS
│   │   └── TTSManager.ts            # TTS singleton
│   ├── nlp/
│   │   ├── patterns.ts              # Rule-based regex patterns
│   │   ├── nlpClassifier.ts         # compromise.js NLP layer
│   │   └── intentEngine.ts          # Two-layer engine + follow-ups
│   ├── bridge/
│   │   ├── SettingsBridge.ts        # Settings control JS bridge
│   │   ├── AppLauncherBridge.ts     # App launcher + fuzzy match
│   │   └── CommunicationBridge.ts   # Call + SMS + contacts
│   ├── actions/
│   │   └── ActionDispatcher.ts      # Central action router
│   ├── bubble/
│   │   ├── BubbleOrb.tsx            # Animated orb component
│   │   ├── BubblePanel.tsx          # Expanded panel UI
│   │   ├── BubbleOverlay.tsx        # Main overlay screen
│   │   └── useBubbleController.ts   # Pipeline orchestration hook
│   └── screens/
│       └── SetupScreen.tsx          # First-launch permissions wizard
│
└── android/
    └── app/src/main/java/com/ava/
        ├── MainApplication.kt       # RN app + package registration
        ├── MainActivity.kt          # Entry activity
        ├── bubble/
        │   ├── FloatingBubbleService.kt  # WindowManager overlay service
        │   └── BubbleModule.kt           # RN bridge for bubble
        ├── stt/AVAVoiceModule.kt    # SpeechRecognizer bridge
        ├── tts/AVATTSModule.kt      # TextToSpeech bridge
        ├── settings/AVASettingsModule.kt # Settings control
        ├── accessibility/AVAAccessibilityService.kt
        ├── launcher/AVALauncherModule.kt
        ├── communication/
        │   ├── AVACallModule.kt
        │   ├── AVASMSModule.kt
        │   └── AVAContactsModule.kt
        └── bridge/
            ├── AVAPackage.kt        # Registers all modules
            └── AVAPermissionsModule.kt
```

---

## Try These Commands (Phase 1)

Once running on device:

| Command | Action |
|---------|--------|
| "Turn on WiFi" | Toggles WiFi via AccessibilityService |
| "Turn on flashlight" | Camera torch on |
| "Set volume to 50%" | Media volume to 50% |
| "Increase brightness" | Brightness up |
| "Open WhatsApp" | Launches WhatsApp |
| "Open camera" | Launches camera |
| "Call mom" | Calls contact named Mom (asks confirmation) |
| "Turn it off" | Follow-up to last setting command |
