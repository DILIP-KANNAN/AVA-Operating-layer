# AVA — Complete System Architecture & User Guide
> **Version:** 2.0 (Phase 2: Local LLM & Autonomous Agent)  
> **Last Updated:** October 2026  
> **Target Platform:** Android 15 (vivo Y36 / FuntouchOS, Snapdragon 680, 8 GB RAM)  
> **Repository Root:** [AVA Workspace](file:///c:/Users/dilip/Desktop/AVA)

---

## 1. Architectural Philosophy & Overview

AVA (**Autonomous Voice Assistant**) is built on three non-negotiable principles:
1. **100% Offline & Private:** Zero cloud dependencies, zero external network calls for inference, zero telemetry. Contacts, speech, and device operations never leave the physical handset.
2. **Hybrid Intelligence (Fast-Path vs Deep-Path):**
   - **Fast-Path (< 50ms):** Direct rule-based regex patterns and entity scoring via [patterns.ts](file:///c:/Users/dilip/Desktop/AVA/src/nlp/patterns.ts) and [nlpClassifier.ts](file:///c:/Users/dilip/Desktop/AVA/src/nlp/nlpClassifier.ts) for common hardware toggles (WiFi, Bluetooth, Flashlight, Volume).
   - **Deep-Path (Local LLM):** Quantized on-device LLMs (Qwen3-4B-Instruct-2507 / Qwen2.5-0.5B GGUF) running locally via [LocalLLMService.ts](file:///c:/Users/dilip/Desktop/AVA/src/llm/LocalLLMService.ts) through `llama.rn`. Constrained by custom GBNF grammar ([toolCallingPrompt.ts](file:///c:/Users/dilip/Desktop/AVA/src/llm/toolCallingPrompt.ts)) for complex instruction decomposition, natural language reasoning, and multi-step agentic planning.
3. **Deterministic OS Action Execution:** Model outputs are not conversational filler; they compile into strictly-typed tool calls ([parseToolCall.ts](file:///c:/Users/dilip/Desktop/AVA/src/llm/parseToolCall.ts)) executed directly against Android hardware APIs via Kotlin Native Modules.

---

## 2. Complete Architectural Diagram

```mermaid
flowchart TD
    subgraph INGRESS["1. User Ingress & Interfaces"]
        UI_Bubble["Floating Purple Bubble<br/>(FloatingBubbleService.kt)"]
        UI_Dash["Main Dashboard Screen<br/>(MainDashboardScreen.tsx)"]
        UI_Playground["LLM Playground Card<br/>(Prompt Sandbox)"]
    end

    subgraph PIPELINE["2. Pipeline Controller & Audio Interlock"]
        CTRL["useBubbleController.ts<br/>(Central Pipeline Orchestrator)"]
        STT["STTManager.ts<br/>(AndroidSTTProvider)"]
        TTS["TTSManager.ts<br/>(AndroidTTSProvider)"]
        METRICS["pipelineMetrics.ts<br/>(Latency Ring Buffer)"]
    end

    subgraph INTELLIGENCE["3. Hybrid Intelligence Engine"]
        ROUTER{"Hybrid Intent Router"}
        
        subgraph FAST_PATH["Fast Path (< 50ms)"]
            REGEX["patterns.ts<br/>(Regex Parser)"]
            COMPROMISE["nlpClassifier.ts<br/>(compromise.js POS)"]
        end
        
        subgraph DEEP_PATH["Deep Path (Local LLM Engine)"]
            JINJA["Jinja Chat Templating<br/>(Native Role Format)"]
            LLM_ENGINE["llama.rn / llama.cpp v3<br/>(Snapdragon 680 CPU/NPU)"]
            GBNF["AVA_GBNF_GRAMMAR<br/>(Constrained Decoding)"]
            PARSER["parseToolCall.ts<br/>(JSON Validator)"]
        end
    end

    subgraph EXECUTION["4. Action Dispatch & Tool Execution"]
        EXEC["toolExecutor.ts / ActionDispatcher.ts"]
    end

    subgraph BRIDGES["5. Native Kotlin Bridges (AVAPackage.kt)"]
        B_SET["AVASettingsModule.kt<br/>(WiFi, BT, Brightness, DND)"]
        B_LAUNCH["AVALauncherModule.kt<br/>(PackageManager MATCH_ALL)"]
        B_COMMS["AVACallModule / AVASMSModule<br/>(Telephony & Contacts)"]
        B_ACC["AVAAccessibilityService.kt<br/>(FuntouchOS UI Node Crawler)"]
        B_MEDIA["AudioManager Events<br/>(Play/Pause/Skip)"]
    end

    subgraph OS["6. Android 15 Subsystems"]
        OS_HW["CameraManager / Flashlight"]
        OS_AUDIO["AudioManager / Streams"]
        OS_SYS["Settings.System / Global"]
        OS_PKG["PackageManager / Intents"]
    end

    %% Wiring
    UI_Bubble -->|AVA_BUBBLE_TAP| CTRL
    UI_Dash -->|Voice / Text Command| CTRL
    UI_Playground -->|Direct Prompt Test| DEEP_PATH

    CTRL -->|1. Record Speech| STT
    STT -->|Transcript| ROUTER
    
    ROUTER -->|Known Patterns| FAST_PATH
    ROUTER -->|Complex / Unstructured| DEEP_PATH

    FAST_PATH -->|ParsedIntent| EXEC
    DEEP_PATH -->|ToolCall JSON| EXEC

    EXEC -->|Call Native Bridge| BRIDGES
    BRIDGES -->|Execute Hardware API| OS

    EXEC -->|Execution Result| CTRL
    CTRL -->|2. Synthesize Speech| TTS
    CTRL -->|Record Latencies| METRICS
```

---

## 3. How Things Work Inside (Internal Mechanics)

### 3.1 Audio Capture & The FuntouchOS Audio Interlock

Voice recognition on Android 15 (especially vivo FuntouchOS) presents specific hardware constraints:
1. **Audio Focus Conflict:** If Text-to-Speech (TTS) is speaking while Speech-to-Text (STT) initializes, the microphone buffer captures synthesized feedback or throws `SpeechRecognizer.ERROR_AUDIO` (Error 3) or `ERROR_SERVER_DISCONNECTED` (Error 11).
2. **Audio Channel Release Lag (Error 11):** FuntouchOS retains hardware audio routing for up to 1200ms after an audio stream terminates.
3. **The AVA Audio Interlock Solution:**
   - [TTSManager.stopNow()](file:///c:/Users/dilip/Desktop/AVA/src/voice/TTSManager.ts) explicitly tears down active speech synthesis before the microphone stream is opened.
   - [AVAVoiceModule.kt](file:///c:/Users/dilip/Desktop/AVA/android/app/src/main/java/com/ava/stt/AVAVoiceModule.kt) captures Error 11, destroys the underlying `SpeechRecognizer` instance, waits a mandatory **1500ms**, and then emits the error state to React Native.
   - [STTManager.ts](file:///c:/Users/dilip/Desktop/AVA/src/voice/STTManager.ts) automatically retries transient errors (errors 5, 8, and 11) up to 2 times with a 600ms exponential backoff.

```mermaid
sequenceDiagram
    participant User
    participant App as useBubbleController
    participant TTS as TTSManager
    participant STT as STTManager (Native)
    participant Engine as LocalLLMService

    User->>App: Tap Floating Bubble / Mic Button
    App->>TTS: stopNow() [Audio Interlock]
    App->>STT: startListening()
    STT-->>App: onSpeechStart (mode: 'listening')
    User->>STT: "Turn on WiFi and set volume to 50"
    STT-->>App: onSpeechResults ("Turn on WiFi and set volume to 50")
    App->>Engine: executeToolCallingPrompt()
    Note over Engine: GBNF Grammar Constrained Decoding
    Engine-->>App: ToolCall: set_volume(50) + wifi(true)
    App->>TTS: speak("Volume set to 50% and WiFi turned on")
```

---

### 3.2 The Local LLM Inference Engine (`llama.rn`)

AVA embeds a full C++ `llama.cpp` inference engine running on device via `llama.rn`.

#### Model Storage Architecture
- **Catalog:** Defined in [ModelCatalog.ts](file:///c:/Users/dilip/Desktop/AVA/src/llm/ModelCatalog.ts).
  - Default Active: `Qwen2.5-0.5B-Instruct-Q4_K_M.gguf` (398 MB) — fast, responsive.
  - Phase 2 Agentic Model: `Qwen3-4B-Instruct-2507-Q4_K_M.gguf` (2.4 GB) — advanced multi-step reasoning.
- **Physical Location on Android:** Models are downloaded to the app's sandboxed private storage:
  `/data/user/0/com.ava/files/models/<model-id>.gguf`
  *(Models survive app updates; deleted only if the user clears storage or uninstalls).*

#### Context Recreation (`ensureFreshContext`)
On mobile devices with constrained memory, reusing an open LLM context across successive turns leads to KV-cache accumulation (`n_past > 0`), causing context corruption and `"Context is busy"` errors.
- [LocalLLMService.ts](file:///c:/Users/dilip/Desktop/AVA/src/llm/LocalLLMService.ts) enforces an `ensureFreshContext()` lifecycle:
  1. If an existing context exists, it is explicitly released via `context.release()`.
  2. A clean context is instantiated with `n_ctx: 1024`, `n_threads: 4`, and `n_batch: 512`.
  3. Guarantees `n_past = 0` for deterministic zero-drift prompt evaluation.

#### GBNF Grammar Constrained Decoding
To eliminate LLM hallucinations, markdown commentary, or syntax errors, AVA passes a custom GBNF grammar ([AVA_GBNF_GRAMMAR](file:///c:/Users/dilip/Desktop/AVA/src/llm/toolCallingPrompt.ts)) to the llama engine:
```gbnf
root ::= "{" ws "\"tool\"" ws ":" ws tool_name ws "," ws "\"args\"" ws ":" ws tool_args ws "}"
tool_name ::= "\"set_volume\"" | "\"set_brightness\"" | "\"bluetooth\"" | "\"wifi\"" | "\"set_dnd\"" | "\"launch_app\"" | "\"media_control\"" | "\"communication\""
```
The sampler restricts token logits at the C++ level so that the model **can only emit tokens that satisfy valid tool JSON**.

#### Deterministic Sampling Hyperparameters
- `temperature: 0` (Greedy decoding)
- `top_p: 1.0`
- `penalty_repeat: 1.0` *(CRITICAL: Values > 1.0 penalize tokens matching words in the user prompt, causing erroneous argument inversion).*
- `n_predict: 40` (Sufficient for compact tool calls, prevents run-away token generation).

---

### 3.3 Hardware Tool Execution Engine

When a tool call is produced, [toolExecutor.ts](file:///c:/Users/dilip/Desktop/AVA/src/llm/toolExecutor.ts) routes the validated arguments to the appropriate native bridge:

```
ToolCall Object
  ├── set_volume      ──> SettingsBridge.setLevel("volume", level) ──> AudioManager
  ├── set_brightness  ──> SettingsBridge.setLevel("brightness", level) ──> Settings.System
  ├── bluetooth       ──> SettingsBridge.controlSetting("bluetooth", state)
  ├── wifi            ──> SettingsBridge.controlSetting("wifi", state)
  ├── set_dnd         ──> SettingsBridge.controlSetting("dnd", state) ──> NotificationManager
  ├── launch_app      ──> AppLauncherBridge.launchApp(name) ──> PackageManager (MATCH_ALL)
  ├── media_control   ──> SettingsBridge.controlMedia(action) ──> AudioManager MediaKeys
  └── communication   ──> CommunicationBridge.makeCall() / sendSMS()
```

---

## 4. How a User Uses AVA (The End-User Journey)

AVA is designed for seamless, friction-free operation whether the user is inside the app or using another application on Android.

### 4.1 First-Time Launch & Permissions Onboarding
1. On fresh install, AVA presents the **Setup Wizard** ([SetupScreen.tsx](file:///c:/Users/dilip/Desktop/AVA/src/screens/SetupScreen.tsx)).
2. The user grants required system capabilities:
   - **Microphone Permission:** Captures local voice input.
   - **System Alert Window (Draw Over Other Apps):** Enables the ambient floating bubble over other apps.
   - **Accessibility Service:** Grants ability to toggle system settings without root.
   - **Contacts & Telephony (Optional):** Enables voice-driven phone calls and SMS.
3. Once completed, AVA advances to the **Main Dashboard** and automatically initializes the background bubble service.

---

### 4.2 Mode 1: The Ambient Floating Bubble (Everyday Use)
The floating bubble is AVA's primary quick-action interface. It floats on top of all Android apps.

```
[ Anywhere on Phone Screen ]
          │
          ▼
    Purple Orb (72dp)
          │  (Tap)
          ├─► Orb pulses Blue ("Listening...")
          ├─► User speaks: "Turn on WiFi"
          ├─► Orb turns Yellow ("Processing...")
          ├─► WiFi turns on instantly
          └─► Orb turns Green & AVA speaks: "WiFi enabled"
```

- **Interactive State Indication:**
  - **Idle (Purple):** Ready and awaiting interaction.
  - **Listening (Pulsing Indigo):** Microphone active, capturing speech.
  - **Processing (Pulsing Gold):** Running NLP / Local LLM inference.
  - **Speaking (Teal Glow):** TTS output active.
- **Auto-Confirmation Cards:** When requesting sensitive actions (e.g., "Call John"), a confirmation card appears allowing spoken or tapped "Yes" or "No".

---

### 4.3 Mode 2: The Main Dashboard Interface

When the user opens the AVA app, they are presented with a unified single-screen dashboard with four view filters:

```
┌────────────────────────────────────────────────────────┐
│  AVA                          [ 🎙 Mic Toggle ]  [🟢 Ready]│
├────────────────────────────────────────────────────────┤
│  [ 🌟 All ]   [ 💬 Voice ]   [ 🧠 Local LLM ]   [ ⚡ Metrics ] │
├────────────────────────────────────────────────────────┤
│                                                        │
│  ┌──────────────────────────────────────────────────┐  │
│  │ 💬 Live Voice Assistant Card                     │  │
│  │ Last Heard: "Set volume to 80%"                  │  │
│  │ AVA: "Media volume set to 80%"                   │  │
│  └──────────────────────────────────────────────────┘  │
│                                                        │
│  Quick Commands:                                       │
│  [ 📶 Turn on WiFi ] [ 🔇 Turn on DND ] [ 🎵 Pause Music ] │
│                                                        │
│  [ Type a command...                          ] [ Send ]│
│                                                        │
│  ┌──────────────────────────────────────────────────┐  │
│  │ 🧠 Local LLM Model Status: Qwen2.5-0.5B (Active) │  │
│  │ [ Download Qwen3-4B ] [ Test in Playground ]     │  │
│  └──────────────────────────────────────────────────┘  │
│                                                        │
│  ┌──────────────────────────────────────────────────┐  │
│  │ ⚡ Performance Latency Ring Buffer                │  │
│  │ Total Pipeline: 312ms | STT: 180ms | NLP: 12ms   │  │
│  └──────────────────────────────────────────────────┘  │
└────────────────────────────────────────────────────────┘
```

#### The 4 Navigation Tabs:
1. **🌟 All (Master View):** Displays the complete assistant ecosystem: live voice status, quick suggestion chips, manual text command bar, LLM model manager, and latency counters in one scrollable page.
2. **💬 Voice:** Focused hands-free view. Large live transcript box, recent command history, and instant tap chips for fast testing.
3. **🧠 Local LLM:**
   - **Model Downloader:** Check download progress for `Qwen3-4B` and `Qwen2.5-0.5B`, manage on-device disk space.
   - **LLM Playground:** Interactive developer sandbox where users can type raw prompts, adjust temperature, test custom system prompts, and inspect the raw JSON tool calls emitted by the model alongside inference latency.
4. **⚡ Metrics:** High-resolution per-stage latency breakdown (Speech Recognition latency, NLP/LLM inference time, Hardware execution time, and TTS latency) tracked across the last 100 executions.

---

## 5. State Management & Data Flow

AVA utilizes [Zustand](file:///c:/Users/dilip/Desktop/AVA/src/utils/store.ts) for reactive, performant, and zero-boilerplate state management:

```
┌───────────────────────────────────────────────────────────────────────────┐
│                               ZUSTAND STORES                              │
├────────────────────┬────────────────────┬─────────────────┬───────────────┤
│    useBubbleStore  │    useVoiceStore   │ useMetricsStore │ useModelStore │
├────────────────────┼────────────────────┼─────────────────┼───────────────┤
│ - mode: BubbleMode │ - pendingConfirm   │ - runs: Metric[]│ - activeModel │
│ - isPanelOpen      │ - isListening      │ - avgLatency    │ - downloads[] │
│ - lastTranscript   │ - isSpeaking       │ - successRate   │ - isLoaded    │
│ - lastResponse     │ - availableEngines │ - ringBuffer100 │ - statusMap   │
│ - commandHistory[] │                    │                 │               │
└────────────────────┴────────────────────┴─────────────────┴───────────────┘
```

---

## 6. Security, Privacy & Storage Architecture

1. **Sandboxed Local Storage:**
   All model weights (`*.gguf`) are saved directly in Android's application-private directory:
   `context.getFilesDir() + "/models/"`
   Other applications cannot read or access the downloaded weights.
2. **Zero Telemetry:**
   No analytics SDKs (no Firebase, no Sentry, no Google Analytics). The application contains no outbound networking code other than the model file downloader in [ModelManager.ts](file:///c:/Users/dilip/Desktop/AVA/src/llm/ModelManager.ts).
3. **Permission Scoping:**
   - Microphone is accessed exclusively during an explicit user interaction (tap on orb or dashboard).
   - Telephony actions (calls, SMS) require interactive user confirmation before execution.

---

## 7. Key Engineering Invariants (Rules for Contributors)

1. **Never use non-zero repetition penalty for GBNF Tool Calling:**  
   Always keep `penalty_repeat: 1.0` in [LocalLLMService.ts](file:///c:/Users/dilip/Desktop/AVA/src/llm/LocalLLMService.ts). Values above 1.0 penalize tokens found in the user prompt, distorting tool arguments.
2. **Always call `ensureFreshContext()` before generation:**  
   Do not allow KV cache accumulation across independent user requests.
3. **Preserve Audio Interlocks:**  
   Never trigger `STTManager.startListening()` without verifying `TTSManager.stopNow()` has run.
4. **Maintain Windows Gradle Project Cache:**  
   Keep `org.gradle.projectcachedir=C\:/ava-build/project-cache` in `android/gradle.properties`.
5. **Always verify tests before APK builds:**  
   Run `npx jest --no-coverage --silent` (56/56 tests must pass).
