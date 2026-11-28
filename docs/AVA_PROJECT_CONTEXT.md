# AVA — Project Context Document
> Last updated: October 2026  
> Purpose: Complete continuation reference if this chat session is lost.  
> Read this document first before any new session on this project.

---

## 1. What AVA Is

AVA (Autonomous Voice Assistant for Android) is a fully offline, privacy-first Android voice assistant and autonomous on-device agent built as a React Native application with Kotlin/Java native modules and a local LLM inference engine. It runs 100% on-device with no cloud, no internet dependency, and no external telemetry or APIs.

**Target device:** vivo Y36, Android 15 (FuntouchOS)  
**Device ID (adb):** `10BD7Q1K98000DH`  
**CPU / RAM:** Snapdragon 680 (4x Kryo 265 Gold 2.4 GHz + 4x Kryo 265 Silver 1.9 GHz), 8 GB RAM  

**Core concept:** 
- **Voice / Tap Entry:** User taps a persistent floating purple bubble or uses the single-screen dashboard mic button.
- **Hybrid Intelligence:** 
  1. *Fast-Path (Rule & NLP Classifier):* Regex and POS tagging for sub-50ms deterministic device commands.
  2. *Deep-Path (On-Device LLM):* Qwen3-4B-Instruct-2507 GGUF via `llama.rn` with strictly constrained GBNF grammar for complex instructions, unstructured intent parsing, and autonomous tool calling.
- **Native Execution:** Dispatches actions to Kotlin native bridges (Settings, App Launcher, Telephony, Accessibility, Audio Manager).
- **Voice Feedback:** Synthesizes response via native Android TTS with strict audio interlocks.

**Project location:** `C:\Users\dilip\Desktop\AVA`

---

## 2. Architecture Overview

```
                          ┌──────────────────────────┐
                          │   Floating Bubble UI     │
                          │   (Canvas 72dp ImageView)│
                          └─────────────┬────────────┘
                                        │ (AVA_BUBBLE_TAP)
                                        ▼
 ┌───────────────────────────────────────────────────────────────────────────┐
 │                       MainDashboardScreen (React Native)                  │
 │  [ 🌟 All ]        [ 💬 Voice ]        [ 🧠 Local LLM ]     [ ⚡ Metrics ] │
 └──────────────────────────────────────┬────────────────────────────────────┘
                                        │
                                        ▼
                             useBubbleController.ts
                 (Orchestrates STT, Intelligence, Execution, TTS)
                                        │
         ┌──────────────────────────────┼──────────────────────────────┐
         ▼                              ▼                              ▼
    STTManager                     TTSManager                    MetricsStore
   (Android STT)                  (Android TTS)             (Latency Ring Buffer)
         │                              │
         ▼                              │
┌──────────────────────────────┐        │
│      Intelligence Engine     │        │
├──────────────────────────────┤        │
│ 1. Fast Path:                │        │
│    - Regex (patterns.ts)     │        │
│    - NLP (compromise.js)     │        │
│                              │        │
│ 2. Deep Path (Local LLM):    │        │
│    - Qwen3-4B / Qwen2.5-0.5B │        │
│    - llama.rn (GGUF Engine)  │        │
│    - GBNF Grammar Sampler    │        │
│    - parseToolCall.ts        │        │
└──────────────┬───────────────┘        │
               │ (ToolCall / Intent)    │
               ▼                        │
       toolExecutor.ts /                │
      ActionDispatcher.ts               │
               │                        │
  ┌────────────┼────────────┬───────────┼────────────┐
  ▼            ▼            ▼           ▼            ▼
Settings    Launcher      Comms     Accessibility  Media
(Kotlin)    (Kotlin)     (Kotlin)      (Kotlin)   (Kotlin)
```

---

## 3. Tech Stack

| Layer | Technology | Version | Purpose |
|-------|-----------|---------|---------|
| UI + Application | React Native | 0.75.4 | Cross-platform UI shell |
| Language (JS/TS) | TypeScript | 5.6.3 | Type-safe business & pipeline logic |
| Language (Android) | Kotlin | 1.9.25 | Native bridges & background services |
| State Management | Zustand | 5.0.2 | Global reactive stores (Bubble, Voice, Metrics, LLM) |
| Local LLM Runtime | `llama.rn` | 0.1.x | On-device GGUF inference via llama.cpp v3 |
| Local LLM Models | Qwen3-4B-Instruct-2507 / Qwen2.5-0.5B | GGUF Q4_K_M | On-device tool calling & agent planning |
| Structured Decoding | GBNF Grammar | Custom | Constrains LLM outputs strictly to valid tool JSON |
| Fast NLP (Layer 1) | Rule-based regex | custom | Sub-50ms common hardware commands |
| Fast NLP (Layer 2) | compromise.js | 14.14.3 | POS tagging & entity scoring for ambiguous text |
| Fuzzy Search | Fuse.js | 7.0.0 | App launcher package & contact name matching |
| Bundler | Metro | 0.80.x | JS packaging |
| Build System | Gradle | 8.11.1 | Android build tool |
| AGP | Android Gradle Plugin | 8.6.1 | Android compilation |
| Android SDKs | Min API 24, Target/Compile API 34 | Android 7.0 to 14 | Target OS support |

---

## 4. Environment Setup (Windows)

### Required Environment Variables
```powershell
$env:JAVA_HOME    = "$env:USERPROFILE\.jdks\jbr-21.0.11"   # JDK 21 bundled with Android Studio
$env:ANDROID_HOME = "C:\Users\dilip\AppData\Local\Android\Sdk"
$env:PATH         = "$env:JAVA_HOME\bin;$env:ANDROID_HOME\platform-tools;$env:PATH"
```

### Permanently Configured:
```powershell
[System.Environment]::SetEnvironmentVariable("JAVA_HOME", "$env:USERPROFILE\.jdks\jbr-21.0.11", "User")
[System.Environment]::SetEnvironmentVariable("ANDROID_HOME", "$env:LOCALAPPDATA\Android\Sdk", "User")
```

### Gradle Project Cache (Windows Path Fix):
The project uses `C:\ava-build\project-cache` as the Gradle project cache dir.  
This is set in `android/gradle.properties` via `org.gradle.projectcachedir=C\:/ava-build/project-cache`.  
**Do not remove this** — without it, Gradle fails on Windows due to `$` characters in class filenames inside `node_modules`.

---

## 5. Running the App

### Every Development Session:

**Terminal 1 — Metro bundler:**
```powershell
cd C:\Users\dilip\Desktop\AVA
npx react-native start
```

**Terminal 2 — Port forward + Launch:**
```powershell
$env:ANDROID_HOME = "C:\Users\dilip\AppData\Local\Android\Sdk"
$env:PATH = "$env:ANDROID_HOME\platform-tools;$env:PATH"
adb reverse tcp:8081 tcp:8081
adb shell am start -n com.ava/.MainActivity
```

### Build and Install Debug APK:
```powershell
$env:JAVA_HOME    = "$env:USERPROFILE\.jdks\jbr-21.0.11"
$env:ANDROID_HOME = "C:\Users\dilip\AppData\Local\Android\Sdk"
$env:PATH         = "$env:JAVA_HOME\bin;$env:ANDROID_HOME\platform-tools;$env:PATH"
cd C:\Users\dilip\Desktop\AVA\android
.\gradlew.bat app:installDebug
```

### Build Self-Contained Release APK:
```powershell
# Step 1: Bundle JS
cd C:\Users\dilip\Desktop\AVA
node node_modules/.bin/react-native bundle --platform android --dev false --entry-file index.js --bundle-output android/app/src/main/assets/index.android.bundle --assets-dest android/app/src/main/res

# Step 2: Build APK
cd android
.\gradlew.bat app:assembleRelease
# Output: android\app\build\outputs\apk\release\app-release.apk (~58MB)
```

### Run Tests (No Device Needed):
```powershell
cd C:\Users\dilip\Desktop\AVA
npx jest --no-coverage --silent
# Current state: 56/56 tests passing across 3 suites (toolCalling, intentEngine, pipeline)
```

---

## 6. Project File Map

```
AVA/
├── App.tsx                          Root entry. Handles permissions, background
│                                    floating bubble initialization, and main view.
├── index.js                         React Native entry point.
├── package.json                     Key deps: llama.rn, compromise, fuse.js, zustand.
├── babel.config.js                  Minimal @react-native/babel-preset.
├── metro.config.js                  Metro bundler config.
├── jest.config.js                   ts-jest test configuration.
│
├── docs/
│   ├── ARCHITECTURE.md              *** COMPLETE SYSTEM ARCHITECTURE & USER GUIDE ***
│   ├── AVA_PROJECT_CONTEXT.md       *** THIS DOCUMENT ***
│   ├── PHASE_2_AGENTIC_PLAN.md      *** DETAILED 5-STEP AGENTIC IMPLEMENTATION PLAN ***
│   └── SETUP.md                     Environment and build setup instructions.
│
├── src/
│   ├── types/index.ts               Type definitions (ParsedIntent, ToolCall,
│   │                                BubbleMode, LLMConfig, ModelStatus).
│   │
│   ├── utils/
│   │   ├── store.ts                 Zustand stores: BubbleStore, VoiceStore,
│   │   │                            MetricsStore.
│   │   ├── logger.ts                Structured logger [AVA][TAG][LEVEL].
│   │   └── pipelineMetrics.ts       Per-stage latency tracking (STT/NLP/LLM/
│   │                                Dispatch/TTS) with 100-run ring buffer.
│   │
│   ├── llm/
│   │   ├── ModelCatalog.ts          Registry of on-device models (Qwen3-4B,
│   │   │                            Qwen2.5-0.5B, Smollm2) with URLs and SHA256.
│   │   ├── ModelManager.ts          Download manager, download progress store,
│   │   │                            file system path resolver.
│   │   ├── LocalLLMService.ts       *** CORE INFERENCE ENGINE ***
│   │   │                            Wraps llama.rn. Handles ensureFreshContext(),
│   │   │                            GBNF grammar binding, greedy sampling,
│   │   │                            and native Jinja role templating.
│   │   ├── toolCallingPrompt.ts     System prompt for Android tool calling &
│   │   │                            complete AVA_GBNF_GRAMMAR specification.
│   │   ├── parseToolCall.ts         Deterministic parser converting raw GBNF JSON
│   │   │                            output into typed ToolCall objects.
│   │   ├── toolExecutor.ts          Executes ToolCalls directly against native bridges.
│   │   └── __tests__/
│   │       └── toolCalling.test.ts  16 unit tests for prompt formatting & parsing.
│   │
│   ├── voice/
│   │   ├── STTProvider.ts           Interface for speech recognizers.
│   │   ├── STTManager.ts            Singleton STT manager with error 5/8/11 retries.
│   │   ├── AndroidSTTProvider.ts    Bridges to AVAVoiceModule Kotlin.
│   │   ├── TTSProvider.ts           Interface for speech synthesis.
│   │   ├── TTSManager.ts            TTS manager with stopNow() audio interlock.
│   │   └── AndroidTTSProvider.ts    Bridges to AVATTSModule Kotlin.
│   │
│   ├── nlp/
│   │   ├── patterns.ts              Layer 1: 20+ regex patterns for instant commands.
│   │   ├── nlpClassifier.ts         Layer 2: compromise.js entity & POS scoring.
│   │   ├── intentEngine.ts          Two-layer fast-path intent engine.
│   │   └── __tests__/
│   │       └── intentEngine.test.ts 22 tests for regex & classifier parsing.
│   │
│   ├── actions/
│   │   ├── ActionDispatcher.ts      Routes intent to native bridge calls.
│   │   └── __tests__/
│   │       └── pipeline.test.ts     18 end-to-end pipeline tests.
│   │
│   ├── bridge/
│   │   ├── SettingsBridge.ts        WiFi, Bluetooth, Flashlight, Volume, Brightness.
│   │   ├── AppLauncherBridge.ts     Installed app cache + Fuse.js fuzzy launcher.
│   │   └── CommunicationBridge.ts   Phone calls, SMS, and contacts resolver.
│   │
│   ├── bubble/
│   │   ├── BubbleOrb.tsx            Animated purple orb with state pulses.
│   │   ├── BubbleOverlay.tsx        Overlay UI for floating bubble interaction.
│   │   ├── BubblePanel.tsx          Slide-up sheet with transcript, response, text input.
│   │   └── useBubbleController.ts   *** CENTRAL PIPELINE CONTROLLER ***
│   │                                Orchestrates STT → Intent/LLM → Bridge → TTS.
│   │
│   ├── components/
│   │   ├── ConfirmationCard.tsx     Interactive confirmation for sensitive actions.
│   │   ├── LLMPlaygroundCard.tsx    Interactive prompt tester & tool calling inspector.
│   │   ├── ModelManagementCard.tsx  Model download, progress, & storage controls.
│   │   ├── MetricsPanel.tsx         Latency diagnostics visualization.
│   │   └── SettingsPanel.tsx        Permission toggles & engine configuration.
│   │
│   └── screens/
│       ├── MainDashboardScreen.tsx  Unified single-screen multi-tab dashboard.
│       └── SetupScreen.tsx          Permissions onboarding screen.
│
└── android/
    ├── app/build.gradle             compileSdk=34, buildTools=34.0.0
    ├── build.gradle                 AGP 8.6.1, Kotlin 1.9.25
    ├── gradle.properties            org.gradle.projectcachedir=C:/ava-build/...
    └── app/src/main/
        ├── AndroidManifest.xml      QUERY_ALL_PACKAGES, overlay & accessibility services.
        └── java/com/ava/
            ├── MainActivity.kt
            ├── MainApplication.kt   Registers AVAPackage.
            ├── bridge/
            │   ├── AVAPackage.kt    Registers all 9 native modules.
            │   └── AVAPermissionsModule.kt
            ├── bubble/
            │   ├── FloatingBubbleService.kt  72dp purple Canvas circle overlay.
            │   └── BubbleModule.kt           Bridge to start/stop bubble service.
            ├── stt/
            │   └── AVAVoiceModule.kt         Android SpeechRecognizer with Error 11 fix.
            ├── tts/
            │   └── AVATTSModule.kt           Android TextToSpeech bridge.
            ├── settings/
            │   └── AVASettingsModule.kt      Settings.System, AudioManager, QuickSettings.
            ├── accessibility/
            │   └── AVAAccessibilityService.kt Traverses FuntouchOS accessibility tree.
            ├── launcher/
            │   └── AVALauncherModule.kt      PackageManager launcher with MATCH_ALL.
            └── communication/
                ├── AVACallModule.kt
                ├── AVASMSModule.kt
                └── AVAContactsModule.kt
```

---

## 7. Supported Tools & Actions

The system exposes 8 deterministic tools executable by both the fast-path NLP and deep-path Local LLM:

| Tool Name | Parameters | Target Native Bridge | Example Command |
|-----------|------------|----------------------|-----------------|
| `set_volume` | `level` (0-100), `stream` (media/call/ring/alarm) | `SettingsBridge.setLevel()` | "Set media volume to 80%" |
| `set_brightness` | `level` (0-100) | `SettingsBridge.setLevel()` | "Dim the screen to 20%" |
| `bluetooth` | `enabled` (boolean) | `SettingsBridge.controlSetting()` | "Turn off Bluetooth" |
| `wifi` | `enabled` (boolean) | `SettingsBridge.controlSetting()` | "Enable WiFi" |
| `set_dnd` | `enabled` (boolean) | `SettingsBridge.controlSetting()` | "Turn on Do Not Disturb" |
| `launch_app` | `appName` (string) | `AppLauncherBridge.launchApp()` | "Open WhatsApp" |
| `media_control` | `action` (play/pause/next/previous/stop) | `SettingsBridge.controlMedia()` | "Pause the music" |
| `communication` | `type` (call/sms), `contactName`, `message` | `CommunicationBridge` | "Call Mom", "Text John on my way" |

---

## 8. Bug History & Engineering Learnings

### 1. Repeat Penalty Disables Structured Keyword Extraction (Local LLM)
- **Symptom:** Asking `turn on bluetooth` generated `{"tool": "wifi", "args": {"enabled": false}}`.
- **Root Cause:** In `LocalLLMService`, `penalty_repeat: 1.15` penalized tokens (`"bluetooth"`, `true`) that were present in the user prompt immediately preceding completion. The model shifted to unpenalized alternatives.
- **Fix:** Set `penalty_repeat: 1.0` and `temperature: 0` (greedy decoding) for tool calling.

### 2. Context Window Drift (`n_past > 0` context memory leak)
- **Symptom:** Second command yielded `"Context is busy"` or stale responses.
- **Root Cause:** KV cache retained previous query tokens in the same `LlamaContext`.
- **Fix:** Implemented `ensureFreshContext()` in `LocalLLMService.ts` to release and re-initialize the context with clean KV cache (`n_past = 0`) before each generation.

### 3. Logcat ADB Line Truncation (False Prompt Truncation)
- **Symptom:** `RNLlama: loadPrompt: prompt_tokens: ...` appeared cut off in logcat.
- **Root Cause:** ADB buffers truncate individual log lines at 1024 bytes. The engine actually received the full 300+ token prompt into `embd`.
- **Validation:** Confirmed via total prompt evaluation time (~4.5s) and successful tool generation.

### 4. Native Jinja Chat Templating vs Raw String Concatenation
- **Symptom:** Inconsistent role parsing across different quantization models.
- **Fix:** Pass structured `messages: [{ role: 'system', ... }, { role: 'user', ... }]` to `llama.rn`, letting the native Jinja template render exact `<|im_start|>` / `<|im_end|>` tags.

### 5. FuntouchOS Error 11 (Audio Channel Conflict)
- **Symptom:** "I didn't catch that" on every second tap.
- **Fix:** `AVAVoiceModule.kt` waits 1500ms before emitting error 11. `STTManager.ts` retries up to 2x with 600ms backoff.

### 6. Android Background CPU Throttling
- **Symptom:** Inference pauses when the screen turns off or app loses visibility.
- **Root Cause:** Android OS suspends thread pools when visibility switches to false.
- **Remedy:** Keep app in foreground or run as an active foreground service during heavy inference tasks.

---

## 9. Current Status & Phase 2 Checklist

| Milestone | Description | Status | Verification |
|-----------|-------------|--------|--------------|
| **M2.1** | Local Model Catalog & Downloader | ✅ Complete | Catalog with Qwen3-4B & Qwen2.5-0.5B; progress store working. |
| **M2.2** | On-Device LLM Runtime (`llama.rn`) | ✅ Complete | GGUF inference running locally on Snapdragon 680 with greedy sampling. |
| **M2.3** | GBNF Grammar & Tool Parsing | ✅ Complete | `AVA_GBNF_GRAMMAR` guarantees valid tool JSON; 16 test suite passing. |
| **M2.4** | Multi-Step Agentic Planning Loop | ⏳ Next | Autonomous 5-step loop (Goal → Plan → Execute → Observe → Verify). |
| **M2.5** | Device Observation & Feedback Loop | ⏳ In Progress | Reading system state (volume, WiFi, battery) to inform planner. |
| **M2.6** | User Experience & Single-Screen UI | ✅ Complete | `MainDashboardScreen` unified tab dashboard with Assistant, LLM, Metrics. |

*Refer to [`docs/PHASE_2_AGENTIC_PLAN.md`](file:///c:/Users/dilip/Desktop/AVA/docs/PHASE_2_AGENTIC_PLAN.md) for the active milestone roadmap.*

---

## 10. Documentation Index

- [`docs/ARCHITECTURE.md`](file:///c:/Users/dilip/Desktop/AVA/docs/ARCHITECTURE.md) — Comprehensive technical architecture, internal workflows, data flows, and end-user guides.
- [`docs/PHASE_2_AGENTIC_PLAN.md`](file:///c:/Users/dilip/Desktop/AVA/docs/PHASE_2_AGENTIC_PLAN.md) — Multi-step autonomous agent implementation plan.
- [`docs/SETUP.md`](file:///c:/Users/dilip/Desktop/AVA/docs/SETUP.md) — Android development and build environment setup guide.