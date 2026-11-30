# AVA — Autonomous Voice Assistant for Android

<p align="center">
  <img src="https://img.shields.io/badge/Platform-Android%2015-brightgreen.svg" alt="Platform" />
  <img src="https://img.shields.io/badge/Runtime-React%20Native%200.75-blue.svg" alt="React Native" />
  <img src="https://img.shields.io/badge/Engine-llama.rn%20%7C%20whisper.rn-orange.svg" alt="Local Engine" />
  <img src="https://img.shields.io/badge/Model-Qwen3--4B%20%2F%20Qwen2.5--0.5B-purple.svg" alt="Local LLM" />
  <img src="https://img.shields.io/badge/Privacy-100%25%20Offline-success.svg" alt="100% Offline" />
  <img src="https://img.shields.io/badge/License-MIT-lightgrey.svg" alt="License" />
</p>

---

## 🌟 Overview

**AVA (Autonomous Voice Assistant)** is a privacy-first, 100% offline autonomous voice assistant and on-device agent for Android. Built with a high-performance **React Native (TypeScript)** frontend, native **Kotlin/Java** Android bridges, and an on-device **GGUF LLM inference runtime** (`llama.rn` via llama.cpp v3), AVA delivers instantaneous speech recognition, hybrid intent parsing, and autonomous multi-step hardware orchestration—**completely without cloud servers or telemetry**.

### Key Highlights

- **🔒 100% Offline & Private:** Contacts, microphone audio, screen layout data, and reasoning never leave your handset.
- **⚡ Hybrid Dual-Path Intelligence:**
  - **Fast-Path (<50ms):** Rule-based regex and POS NLP classifier (`compromise.js`) for instant hardware toggles (Volume, Brightness, WiFi, Bluetooth, Flashlight).
  - **Deep-Path (Local LLM):** Quantized on-device LLM (Qwen3-4B-Instruct-2507 / Qwen2.5-0.5B GGUF) with strict GBNF grammar for complex instructions, unstructured intent reasoning, and multi-step tool calling.
- **👁️ Perception & Real-Time Context:**
  - **Screen Perception:** Deep UI traversal via `AVAAccessibilityService` and `AVAScreenInspectorModule` to read on-screen elements before acting.
  - **Web Search Fallback:** Real-time web intelligence bridge for live queries (news, weather, facts).
- **🛠️ Deterministic Tool Calling:** Model outputs are compiled into strictly-typed GBNF-constrained JSON tool calls executed directly against native Android APIs.
- **🫧 System-Wide Floating Bubble UI:** Persistent floating overlay bubble (`FloatingBubbleService`) for one-tap voice interaction from any screen.
- **🎙️ On-Device Neural Speech Pipeline:** Bundled local `whisper.rn` (`ggml-tiny.bin`) speech-to-text with native 16kHz PCM WAV recording and silence detection, backed by native Android TTS with strict audio interlocks.

---

## 🏗️ System Architecture

```
                                ┌──────────────────────────┐
                                │   System Floating Bubble │
                                │   (Canvas 72dp Overlay)  │
                                └─────────────┬────────────┘
                                              │
                                              ▼
 ┌────────────────────────────────────────────────────────────────────────────────────────┐
 │                              MainDashboardScreen (React Native)                        │
 │        [ 🌟 All ]        [ 💬 Voice ]        [ 🧠 Local LLM ]     [ ⚡ Metrics ]        │
 └────────────────────────────────────────────┬───────────────────────────────────────────┘
                                              │
                                              ▼
                                   useBubbleController.ts
                   (Pipeline Orchestrator: STT → Intelligence → Tool → TTS)
                                              │
               ┌──────────────────────────────┼──────────────────────────────┐
               ▼                              ▼                              ▼
          STTManager                     TTSManager                    MetricsStore
         (Whisper / STT)                (Android TTS)             (Latency Ring Buffer)
               │                              │
               ▼                              │
 ┌────────────────────────────────────┐       │
 │        Intelligence Engine         │       │
 ├────────────────────────────────────┤       │
 │ 1. Fast Path (<50ms):              │       │
 │    - Regex Patterns (patterns.ts)  │       │
 │    - POS Classifier (compromise.js)│       │
 │                                    │       │
 │ 2. Deep Path (Local LLM):          │       │
 │    - Qwen3-4B / Qwen2.5-0.5B GGUF  │       │
 │    - llama.rn (llama.cpp v3)       │       │
 │    - GBNF Grammar Sampler          │       │
 │    - parseToolCall.ts              │       │
 └─────────────────┬──────────────────┘       │
                   │ (ToolCall JSON / Intent) │
                   ▼                          │
            toolExecutor.ts /                 │
           ActionDispatcher.ts                │
                   │                          │
   ┌───────────────┼──────────────┬───────────┼──────────────┐
   ▼               ▼              ▼           ▼              ▼
Settings        Launcher       Comms     Accessibility     Search
(Kotlin)        (Kotlin)      (Kotlin)     (Kotlin)       (Bridge)
```

---

## 📂 Repository Structure

```
AVA/
├── android/                   # Native Android application & Kotlin modules
│   ├── app/
│   │   ├── src/main/java/     # Native Kotlin bridge modules & background services
│   │   │   └── com/ava/
│   │   │       ├── accessibility/ # UI tree inspection & accessibility crawler
│   │   │       ├── bridge/        # AVAPackage & permission manager
│   │   │       ├── bubble/        # System overlay floating bubble service
│   │   │       ├── communication/ # Telephony, contacts, and SMS modules
│   │   │       ├── launcher/      # Application launcher & package manager
│   │   │       ├── model/         # Background model download module
│   │   │       ├── settings/      # System settings (WiFi, BT, volume, brightness)
│   │   │       ├── stt/           # Audio recording with silence detection
│   │   │       ├── tts/           # Native text-to-speech bridge
│   │   │       └── wakeword/      # Local wake word detector
│   │   └── src/main/assets/   # Bundled assets (Whisper ggml-tiny.bin, Hexagon SOs)
│   └── build.gradle           # Root Gradle configuration
├── docs/                      # Technical architecture and design specifications
│   ├── ARCHITECTURE.md        # Comprehensive system architecture & FuntouchOS guide
│   ├── AVA_PROJECT_CONTEXT.md # Full project context & continuation reference
│   ├── PHASE_2_AGENTIC_PLAN.md# Autonomous agent & ReAct architecture roadmap
│   ├── AVA_INTELLIGENCE_EXTENSION_PLAN.md # Screen inspection, search, voice features
│   └── SETUP.md               # Detailed development environment setup guide
├── scripts/                   # Utility & automation scripts
│   ├── patch-whisper.js       # whisper.rn export patcher for React Native
│   └── run-android.js         # Automated SDK detection, adb reverse, and launch
├── src/                       # React Native TypeScript application
│   ├── actions/               # ActionDispatcher & tool execution pipelines
│   ├── bridge/                # TypeScript bindings to native Kotlin modules
│   ├── bubble/                # Floating bubble controller & state machine
│   ├── components/            # UI components, metrics cards, LLM playground
│   ├── llm/                   # llama.rn integration, GBNF prompt, orchestrator
│   ├── nlp/                   # Fast-path regex & POS classifier engine
│   ├── screens/               # MainDashboardScreen & SetupScreen
│   ├── types/                 # Shared TypeScript interfaces & schemas
│   ├── utils/                 # Zustand store, logger, pipeline metrics
│   └── voice/                 # STTManager, WhisperSTTProvider, TTSManager
├── __mocks__/                 # Jest mocks for native modules and libraries
├── App.tsx                    # Root React Native component
├── package.json               # Node.js dependencies and scripts
└── tsconfig.json              # TypeScript compiler configuration
```

---

## 📱 Hardware & Target Environment

| Parameter | Tested Baseline Specification |
|---|---|
| **Target Device** | vivo Y36 (Android 15 / FuntouchOS) |
| **SoC** | Qualcomm Snapdragon 680 (4x Kryo 265 Gold 2.4 GHz + 4x Kryo 265 Silver 1.9 GHz) |
| **Memory** | 8 GB LPDDR4X RAM |
| **Recommended Models** | `Qwen3-4B-Instruct-2507-Q4_K_M.gguf` (~2.5 GB) or `Qwen2.5-0.5B-Instruct-Q4_K_M.gguf` (~390 MB) |
| **Context Size (`n_ctx`)** | 2048 tokens (~134 MB KV cache) |
| **Thread Pinning** | 4 threads pinned to Kryo 265 Gold performance cores |

---

## 🚀 Getting Started

### Prerequisites

- **Node.js:** `>=18` (v20 or v22 recommended)
- **JDK:** OpenJDK 17 or JDK 21 (bundled with Android Studio)
- **Android SDK:** API Level 34 / 35 with Build Tools `34.0.0` or `35.0.0`
- **Physical Device:** Android device with USB Debugging enabled

### 1. Clone & Install Dependencies

```bash
git clone https://github.com/<your-username>/AVA.git
cd AVA

# Install dependencies (runs postinstall patch-whisper automatically)
npm install
```

### 2. Configure Android SDK Environment

On Windows (PowerShell):
```powershell
$env:ANDROID_HOME = "$env:LOCALAPPDATA\Android\Sdk"
$env:PATH = "$env:ANDROID_HOME\platform-tools;$env:PATH"
```

Verify your device is detected:
```powershell
adb devices
```

### 3. Run Automated Tests

AVA includes comprehensive unit and integration test suites covering the hybrid intent engine, tool calling, working memory, and agent orchestrator:

```bash
npm test
```

Type check:
```bash
npm run type-check
```

### 4. Build and Run on Device

```bash
# Start Metro bundler
npm start

# In a separate terminal, deploy to USB connected device
npm run android
```

---

## 🛠️ Supported Tools & Actions

AVA's local LLM generates strictly structured tool calls adhering to the following schema:

| Tool | Parameters | Description |
|---|---|---|
| `launch_app` | `app_name: string` | Fuzzy-searches installed apps and opens target application |
| `set_volume` | `level: number (0-100)` | Sets system media audio volume |
| `set_brightness` | `level: number (0-100)` | Sets display brightness |
| `bluetooth` | `enabled: boolean` | Enables or disables Bluetooth adapter |
| `wifi` | `enabled: boolean` | Enables or disables WiFi adapter |
| `set_dnd` | `enabled: boolean` | Toggles Do Not Disturb mode |
| `media_control` | `action: play \| pause \| next \| previous` | Controls active audio media session |
| `communication` | `action: call \| sms, target: string, message?: string` | Initiates phone call or drafts SMS |
| `read_screen` | `{}` | Traverses accessibility tree to perceive on-screen text |
| `web_search` | `query: string` | Fetches live facts and current events via search engine |
| `__reply__` | `text: string` | Autonomous conversational voice answer |

---

## 🌐 Interactive Web Demo (Docker — Single Command)

An interactive web simulator that visually demonstrates AVA's hybrid intelligence architecture (Fast-Path NLP + Deep-Path LLM ReAct loop) with a simulated Android device UI is included. Run it with a single command:

```bash
docker-compose up --build
```

Then open **http://localhost:3000** in your browser.

> **Requirements:** [Docker](https://docs.docker.com/get-docker/) must be installed and running. No other dependencies needed.

The demo source lives at [DILIP-KANNAN/AVA-Demo](https://github.com/DILIP-KANNAN/AVA-Demo). The Dockerfile in [`demo/`](demo/) clones and builds it automatically.

To stop: `docker-compose down`

---

## 📖 In-Depth Documentation

For detailed architectural specifications, performance benchmarks, and development guides:

- [System Architecture & Internals](docs/ARCHITECTURE.md)
- [Project Context & Technical Reference](docs/AVA_PROJECT_CONTEXT.md)
- [Agentic Execution Plan & ReAct Loop](docs/PHASE_2_AGENTIC_PLAN.md)
- [Intelligence Extensions (Perception & Search)](docs/AVA_INTELLIGENCE_EXTENSION_PLAN.md)
- [Development Setup & FuntouchOS Troubleshooting](docs/SETUP.md)

---

## 📄 License

This project is open-source under the [MIT License](LICENSE).
