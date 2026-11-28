# AVA Android Native Layer (`android/`)

This directory houses the Android project, Gradle configuration, and custom Kotlin native modules.

## Architecture & Native Modules

The native layer exposes device hardware and OS capabilities to the React Native runtime via `AVAPackage.kt` (`com.ava.bridge`):

- **`accessibility/`**:
  - `AVAAccessibilityService.kt`: Accessibility service for reading UI hierarchies and screen contents on Android.
  - `AVAScreenInspectorModule.kt`: Traverses the active accessibility node tree and extracts text for screen perception.
- **`bridge/`**:
  - `AVAPackage.kt`: React Native package registration.
  - `AVAPermissionsModule.kt`: Permission status verification and request dispatcher.
- **`bubble/`**:
  - `FloatingBubbleService.kt`: Android foreground service rendering a system overlay bubble using `WindowManager`.
  - `BubbleModule.kt`: React Native bridge controlling the floating bubble lifecycle and drag coordinates.
- **`communication/`**:
  - `AVACallModule.kt`: Phone call intent launcher.
  - `AVAContactsModule.kt`: Query contacts by name with fuzzy scoring.
  - `AVASMSModule.kt`: Direct SMS composition and dispatch.
- **`launcher/`**:
  - `AVALauncherModule.kt`: Enumerate installed launcher applications and trigger launch intents.
- **`model/`**:
  - `AVAModelDownloadModule.kt`: Native background file downloader for GGUF model weights.
- **`settings/`**:
  - `AVASettingsModule.kt`: Direct system control for WiFi, Bluetooth, Volume, Screen Brightness, Do Not Disturb, and Flashlight.
- **`stt/`**:
  - `AVAVoiceModule.kt`: Audio capture service recording 16kHz mono PCM WAV with real-time RMS silence detection for speech recognition.
- **`tts/`**:
  - `AVATTSModule.kt`: Android `TextToSpeech` engine integration with audio focus interlocks.
- **`wakeword/`**:
  - `AVAWakeWordModule.kt`: Low-power microphone listener for keyword triggering.

## Assets (`app/src/main/assets/`)

- **`whisper/ggml-tiny.bin`**: Bundled offline Whisper speech recognition model.
- **`ggml-hexagon/`**: Qualcomm Hexagon NPU acceleration libraries for Snapdragon architectures.
