# AVA Intelligence & Multimodal Extension Plan
**Phase 2 & Phase 3 Roadmap: Deep Search, Screen-Watching, Natural Conversational Voice, & State Rollback**

---

## 1. Executive Summary & Vision

AVA's foundation currently features:
- **Phase 1 Fast Rule Engine (< 10ms):** Regex-driven deterministic Android setting toggles, app launches, and phone/SMS calls.
- **Phase 2 Agentic Engine:** On-device Qwen3-4B-Instruct-2507 reasoning via GBNF grammar, parsing multi-step goals into DAG tool calls, with observable closed-loop hardware verification on Snapdragon 680.

However, AVA is currently constrained to 8 device-control tools. When a user asks an informational question (*"Who won the cricket match?"*), asks for screen analysis (*"Summarize what's on my screen"*), or engages in open dialogue, AVA lacks the perceptual and information retrieval capabilities to answer naturally.

This document outlines the detailed architectural blueprint and implementation plan for the **four major vectors of intelligence**:
1. **Part A: Real-Time Web & Information Search Activities**
2. **Part B: Screen Perception (Accessibility Node Extraction & On-Device OCR)**
3. **Part C: Dual-Mode Conversational Voice Generation (LLM Natural Voice Synthesis)**
4. **Part D: Working Memory & One-Tap State Rollback (Milestone M2.5 / Phase 2 Step 4)**

---

## 2. Part A: Real-Time Information & Web Search Activities

### 2.1 The Two-Turn ReAct Search Architecture
Currently, AVA operates in a single-turn `Goal → JSON Plan → Execute → TTS Summary` loop. Information retrieval requires a **two-turn iterative ReAct loop**:

```mermaid
sequenceDiagram
    autonumber
    actor User as User (Voice / Bubble)
    participant Orch as AgentOrchestrator
    participant Qwen as LocalLLMService (Qwen3-4B)
    participant Search as SearchBridge / DuckDuckGo
    participant TTS as AndroidTTS

    User->>Orch: "Who won the cricket match yesterday?"
    Orch->>Qwen: System Prompt + Capabilities + User Query
    Qwen-->>Orch: {"tool":"web_search","args":{"query":"cricket match result yesterday"}}
    Orch->>Search: executeSearch("cricket match result yesterday")
    Search-->>Orch: Returns top 3 text snippets (title, snippet, date)
    Note over Orch,Qwen: Two-Turn Injection
    Orch->>Qwen: Feed snippets as Observation Context + "Synthesize a concise 1-2 sentence spoken answer"
    Qwen-->>Orch: "India defeated Bangladesh by 5 wickets in yesterday's match."
    Orch->>TTS: speak("India defeated Bangladesh by 5 wickets in yesterday's match.")
    Orch->>User: Spoken Answer + Dashboard Snippet Card
```

### 2.2 Tool Specification & GBNF Extension
Add `web_search` to `AVA_CAPABILITIES` in `src/llm/toolCallingPrompt.ts`:
```ts
{
  name: "web_search",
  description: "Search the web for real-time information, news, weather, facts, or sports scores.",
  parameters: {
    query: {
      type: "string",
      description: "Search query keywords",
      required: true,
    },
  },
}
```

### 2.3 Lightweight On-Device Search Fetcher (`src/bridge/SearchBridge.ts`)
- **API Choice:** Headless DuckDuckGo Lite API or Wikipedia REST API / SearXNG.
- **Privacy & Performance:** Zero user tracking, payload < 15KB, parse response in < 350ms over cellular or Wi-Fi.
- **Offline Fallback:** If device is offline (detected via `ConnectivityManager`), LLM falls back to on-device knowledge with a disclaimer: *"I'm currently offline, but based on stored information..."*.

---

## 3. Part B: Screen-Watching & Multimodal Perception

How AVA can "see" what is on the user's screen without bogging down the phone's CPU/RAM:

### 3.1 Vector 1: Accessibility Tree Node Extraction (Recommended Primary)
AVA already includes an Android `AccessibilityService`. Android's Accessibility framework exposes the full visual tree of whatever app is currently rendered on screen.

#### Technical Pipeline:
1. **Native Kotlin Module (`android/app/src/main/java/com/ava/accessibility/AVAScreenInspectorModule.kt`):**
   - Call `service.rootInActiveWindow`.
   - Recursively traverse child nodes (`AccessibilityNodeInfo`).
   - Extract:
     - `packageName` (e.g. `com.whatsapp`, `com.instagram.android`, `com.google.android.apps.maps`)
     - `text` & `contentDescription` of visible nodes
     - Form fields, buttons, and titles
   - Performance: **Runs in < 15ms with 0MB additional memory overhead**.
2. **Context Compression:** Filter out duplicate labels, empty containers, and system status bar text. Produce a clean Markdown representation:
   ```markdown
   [Active App]: WhatsApp (Chat with Alex)
   [Visible Messages]:
   - Alex: "Hey, can you send me the address of the restaurant?"
   - Alex: "We are waiting here at 7 PM."
   ```
3. **LLM Grounding:**
   When the user triggers AVA while viewing this screen and says: *"Reply to Alex saying I will reach in 10 minutes"*, AVA extracts the sender ("Alex") and app ("WhatsApp") directly from the screen context without asking clarifying questions!

### 3.2 Vector 2: On-Device OCR (`MediaProjection` + ML Kit)
For graphical apps (Instagram images, PDF documents, games, custom graphics) where text is drawn on a canvas and not represented as accessibility text nodes:
1. **Screenshot Capture:** `MediaProjection` virtual display captures a 1080p frame buffer in < 25ms.
2. **Google ML Kit Text Recognition (On-Device):**
   - 5MB native bundle.
   - Extracts OCR text blocks, lines, and bounding boxes in ~40ms on Snapdragon 680 CPU.
3. **Tool Call Integration:**
   `read_screen()` tool allows Qwen3 to inspect the screen on demand when user requests visual analysis.

---

## 4. Part C: Dual-Mode Conversational Voice Generation

### 4.1 The Current Problem
AVA's grammar forces every output to be a JSON device tool call (`launch_app`, `wifi`, etc.). If a user asks a general question, the grammar either fails or forces an awkward tool call.

### 4.2 Dual-Mode GBNF Grammar
Update `AVA_GBNF_GRAMMAR` in `src/llm/toolCallingPrompt.ts` to support dual modes:
```gbnf
root ::= tool-call-root | conversational-root
tool-call-root ::= array-call | multi-call | plan-call | single-call
conversational-root ::= "{" ws "\"reply\"" ws ":" ws string (ws "," ws "\"thought\"" ws ":" ws string)? ws "}"
```

### 4.3 Synthesizing Voice Output
- When `parsed.reply` exists, AVA routes `parsed.reply` directly to `AndroidTTS.speak()`.
- The user hears intelligent, context-aware speech generated by Qwen3 rather than static boilerplate strings like *"Executed 2 steps"*.

---

## 5. Part D: Working Memory Store & State Rollback (Milestone M2.5)

### 5.1 The Need for Rollback
When an autonomous agent modifies hardware settings or executes multi-step actions, the user needs trust and safety. If AVA turns off Wi-Fi, mutes volume, and enables DND, the user should be able to say: *"Undo that"* or tap **[Rollback]** on the dashboard.

### 5.2 Working Memory Architecture (`src/llm/WorkingMemoryStore.ts`)
```ts
export interface DeviceStateSnapshot {
  timestamp: number;
  wifiEnabled?: boolean;
  bluetoothEnabled?: boolean;
  dndEnabled?: boolean;
  volumeLevel?: number;
  brightnessLevel?: number;
  activeAppPackage?: string;
}

export interface WorkflowMemorySession {
  sessionId: string;
  goal: string;
  baselineState: DeviceStateSnapshot;
  executedSteps: AgentStepInfo[];
  canRollback: boolean;
}
```

### 5.3 Rollback Execution Loop
1. **Pre-Execution Baseline:** Before Step 1 executes, query native getters:
   - `getSettingState("wifi")`, `getSettingState("bluetooth")`, `getLevel("volume")`, etc.
2. **Snapshot Storage:** Store baseline in `WorkingMemoryStore` (retaining last 5 sessions).
3. **Rollback Trigger:**
   - **Voice:** *"Undo last action"* or *"Restore previous settings"*.
   - **UI:** A glowing "↩ Undo Actions" button on the Dashboard Agent Execution Card.
4. **Restoration:** Invert each executed step sequentially to return the phone to its exact baseline state.

---

## 6. Implementation Checklist & Phased Milestones

### Phase 2 Step 4: Working Memory & Rollback (Current Milestone)
- [ ] Create `src/llm/WorkingMemoryStore.ts` with Zustand persistence
- [ ] Capture baseline hardware snapshots before executing any workflow in `AgentOrchestrator.ts`
- [ ] Implement `rollbackLastWorkflow()` in `AgentOrchestrator.ts`
- [ ] Add "Undo / Rollback" voice command trigger to `intentEngine.ts`
- [ ] Add one-tap "↩ Undo" button to `MainDashboardScreen.tsx` Agent Execution Card
- [ ] Write unit tests in `src/llm/__tests__/workingMemory.test.ts`

### Phase 2 Step 5: Screen Perception & UI Inspection
- [ ] Implement `AVAScreenInspectorModule.kt` to traverse `AccessibilityNodeInfo` tree
- [ ] Expose `getVisibleScreenContext(): Promise<ScreenContext>` to React Native bridge
- [ ] Update `LocalLLMService.generateToolCall(goal, screenContext)` to pass screen text
- [ ] Test context-grounded commands: *"Read this message"*, *"Who is texting me?"*

### Phase 3 Step 1: Real-Time Web Search & Two-Turn ReAct
- [ ] Implement `SearchBridge.ts` with lightweight headless query fetcher
- [ ] Add `web_search` tool definition and GBNF production rule
- [ ] Implement Two-Turn ReAct loop in `AgentOrchestrator.ts`:
  - Turn 1: Search query generation
  - Turn 2: Answer synthesis with injected snippets
- [ ] Test real-time factual queries with live voice synthesis

### Phase 3 Step 2: Dual-Mode Conversational Voice Generation
- [ ] Extend GBNF grammar to support `{"reply": "..."}` conversational root
- [ ] Route conversational replies directly to TTS for natural, intelligent dialogue
- [ ] Implement voice tone & length guardrail (limit spoken sentences to 1-2 concise phrases)
