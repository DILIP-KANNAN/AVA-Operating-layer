# AVA Source Code (`src/`)

This directory contains the React Native and TypeScript application logic for AVA.

## Directory Structure

- **`actions/`**: Action execution pipeline and tool dispatchers.
  - `ActionDispatcher.ts`: Dispatches fast-path NLP and deep-path intents to device native bridges.
  - `__tests__/`: Integration pipeline test suites.
- **`bridge/`**: TypeScript interfaces that bind React Native JavaScript to native Android Kotlin modules.
  - `SettingsBridge.ts`: Hardware toggles (WiFi, Bluetooth, Volume, Brightness, DND).
  - `AppLauncherBridge.ts`: Installed app discovery and intent execution via fuzzy matching.
  - `CommunicationBridge.ts`: Telephony, SMS, and contacts integration.
  - `ScreenBridge.ts`: Interface to accessibility screen perception.
  - `SearchBridge.ts`: Web search fallback fetcher.
- **`bubble/`**: System-wide floating UI management.
  - `useBubbleController.ts`: Central state machine coordinating speech input, intent routing, tool execution, and voice output.
  - `BubbleOrb.tsx`, `BubbleOverlay.tsx`, `BubblePanel.tsx`: Overlay rendering components.
- **`components/`**: Reusable dashboard UI components.
  - `LLMPlaygroundCard.tsx`: Interactive testbed for on-device prompt and tool-call evaluation.
  - `MetricsPanel.tsx`: Real-time pipeline latency display (STT, LLM, TTS, Execution).
  - `ModelManagementCard.tsx`: GGUF model download and switching controls.
  - `SettingsPanel.tsx`: Speech engine and hardware configuration.
  - `ConfirmationCard.tsx`: Safety confirmation card for sensitive actions.
- **`llm/`**: On-device language model runtime.
  - `LocalLLMService.ts`: `llama.rn` context lifecycle manager, thread pinning, and inference loop.
  - `AgentOrchestrator.ts`: Two-turn ReAct workflow orchestrator with perception injection.
  - `toolCallingPrompt.ts`: System prompt and GBNF grammar definition for structured decoding.
  - `parseToolCall.ts`: Validates and parses raw model output into typed tool invocations.
  - `toolExecutor.ts`: Executes tool definitions against device bridges.
  - `ModelManager.ts` & `ModelCatalog.ts`: Catalog and storage management for GGUF weights.
  - `WorkingMemoryStore.ts`: Working memory buffer for multi-turn sessions.
- **`nlp/`**: Fast-path deterministic intent processing.
  - `intentEngine.ts`: Hybrid router deciding between fast regex rules and deep LLM reasoning.
  - `patterns.ts`: Compiled regular expressions for sub-50ms common commands.
  - `nlpClassifier.ts`: Part-of-speech classification using `compromise.js`.
  - `complexityClassifier.ts`: Query complexity analyzer.
- **`screens/`**: Primary application views.
  - `MainDashboardScreen.tsx`: Tabbed control center (Voice, Local LLM, Metrics).
  - `SetupScreen.tsx`: First-time setup and permission granting workflow.
- **`types/`**: TypeScript interface definitions for intents, tools, metrics, and models.
- **`utils/`**: Shared utilities (logging, Zustand stores, latency tracking).
- **`voice/`**: Audio ingestion and speech synthesis.
  - `STTManager.ts`: Speech-to-text coordinator.
  - `WhisperSTTProvider.ts`: Offline neural STT using `whisper.rn`.
  - `AndroidSTTProvider.ts`: Android system STT fallback.
  - `TTSManager.ts` & `AndroidTTSProvider.ts`: Speech synthesis with audio interlocks.
  - `WakeWordManager.ts`: Local wake-word trigger handler.
