# AVA Phase 2 — Local Agentic Execution Prototype: 5-Step Implementation Plan

> **Document Version:** 1.0.0  
> **Target Platform:** Android (React Native 0.75 + Kotlin Native Modules + Hermes)  
> **Target Device Benchmark:** vivo Y36 (Qualcomm Snapdragon 680, 8-Core, 8 GB RAM, Android 15)  
> **Model Engine:** Qwen3-4B-Instruct-2507 (4-bit Q4_K_M GGUF, ~2.49 GB) via `llama.rn`  

---

## 1. Executive Summary & North Star Vision

The end goal of **Phase 2** is to elevate AVA from a single-command reactive voice assistant into a **fully autonomous, on-device agentic system**. 

When a user speaks or types a multi-intent goal (e.g., *"Prepare my phone for sleep: turn off bluetooth and wifi, set brightness to 10%, turn on DND, and set volume to 0"*), AVA must:
1. **Understand & Deconstruct** the goal into an ordered, executable plan without hallucination.
2. **Execute** individual tool actions sequentially across native Android subsystems.
3. **Observe** the system state after each step using native hardware sensors and bridge state getters.
4. **Verify** that the desired condition was achieved before progressing.
5. **Replan or Recover** dynamically if an intermediate tool call encounters an error or requires permission.
6. **Maintain Complete Working Memory** of prior steps, observations, and context across the interaction.

---

## 2. The 5-Step Architecture Overview

```mermaid
flowchart TD
    UserGoal([User Goal: Natural Language]) --> S1[Step 1: Goal Ingestion & Plan Generation\nLocal Qwen3-4B + GBNF Grammar]
    S1 --> S4[Step 4: Initialize Working Memory\nGoal, Plan DAG, System Snapshot]
    
    subgraph AgenticLoop [Autonomous ReAct Execution Loop]
        S4 --> S3A[Orchestrator: Next Step Dispatch]
        S3A --> S2[Step 2: Tool Registry Execution\nAndroid Hardware Bridges]
        S2 --> S3B[Step 3: Observe & Verify\nHardware State Verification]
        S3B -->|Success| S4A[Update Working Memory\nStep Result & State Change]
        S4A -->|Has More Steps| S3A
        S3B -->|Failure / Discrepancy| S3C{Replan Allowed?}
        S3C -->|Yes, replan| S1
        S3C -->|Exhausted| S5A[Graceful Fallback / Notify]
    end
    
    S4A -->|All Steps Verified| S5[Step 5: Completion & Observability UI\nSummary Speech, Token Metrics, Audit Logs]
```

---

## 3. Detailed 5-Step Plan & Checklists

---

### Step 1: Goal Ingestion & Local LLM Plan Generation

#### Objective
Convert unconstrained natural language instructions into a strictly structured, multi-step execution plan or single tool call using on-device Qwen3-4B running on Snapdragon 680 CPU, achieving **zero hallucination**, **deterministic JSON formatting**, and **predictable sub-30s inference**.

#### Key Architectural Components
1. **Clean Context Lifecycle (`ensureFreshContext`)**:
   - Destroy and re-allocate `LlamaContext` per request to guarantee `n_past = 0` (zero KV cache contamination across turns).
   - Leverage `mmap = true` so context reconstruction takes <2.8 seconds without reloading model weights into physical memory.
2. **GBNF Grammar Constraints (`AVA_GBNF_GRAMMAR`)**:
   - Enforce exact JSON syntax with bound tool definitions at the tokenizer/sampler layer.
   - Eliminate whitespace and token looping (`ws ::= [ ]?`).
   - Define both single-tool and sequential multi-step plan schemas (`{"plan": [{"tool": "...", "args": {...}}]}`).
3. **Sampling Optimization**:
   - `temperature: 0` (greedy decoding for deterministic tool extraction).
   - `penalty_repeat: 1.0` (disable repetition penalties so entities present in the user prompt are not penalized).
   - Compact prompt formatting (~100 tokens) minimizing prompt evaluation latency on CPU.

#### Step 1 Checklist
- [x] Integrate `llama.rn` with Qwen3-4B-Instruct-2507 Q4_K_M GGUF runtime.
- [x] Implement on-device background model downloader with notification progress & storage check.
- [x] Create `ensureFreshContext()` lifecycle resetting `n_past` to 0 on every inference.
- [x] Formulate initial GBNF grammar constraining output to the 8 AVA tool schemas.
- [x] Implement JSON auto-repair parser (`repairTruncatedJson`) for early cutoff resilience.
- [x] Implement multi-step sequential plan grammar supporting 1 to 4 chained tool calls:
  ```json
  {
    "thought": "Prepare sleep routine",
    "plan": [
      { "step": 1, "tool": "set_dnd", "args": { "enabled": true } },
      { "step": 2, "tool": "set_brightness", "args": { "level": 10 } },
      { "step": 3, "tool": "bluetooth", "args": { "enabled": false } }
    ]
  }
  ```
- [x] Add intent complexity classifier: route simple single-intent queries directly to Phase 1 Rule Engine (<5ms) and multi-step complex goals to Local LLM Planner.

#### End Goals of Step 1
- **Latency**: Prompt eval < 15s, token generation < 10s (total TTFT + generation < 25s on Snapdragon 680).
- **Format Guarantee**: 100% parseable, valid JSON matching the registered tool schemas with 0 syntax errors.

---

### Step 2: Unified Tool Registry & Android Hardware Execution

#### Objective
Expose core Android OS capabilities as deterministic, type-safe tools that execute real hardware changes with bidirectional status reporting.

#### Registered Tool Capabilities
| Tool Identifier | Parameters | Android Implementation / Bridge | Verification Method |
|---|---|---|---|
| `launch_app` | `app_name: string` | `AppLauncherModule.kt` (PackageManager intent) | `ActivityManager.getRunningAppProcesses` / foreground check |
| `set_brightness` | `level: number (0-100)` | `AVASettingsModule.kt` (`Settings.System.SCREEN_BRIGHTNESS`) | Read `Settings.System.getInt(SCREEN_BRIGHTNESS)` |
| `set_volume` | `level: number (0-100)`, `stream?: string` | `AVASettingsModule.kt` (`AudioManager.setStreamVolume`) | Read `AudioManager.getStreamVolume` |
| `set_dnd` | `enabled: boolean` | `AVASettingsModule.kt` (`NotificationManager.setInterruptionFilter`) | Read `NotificationManager.getCurrentInterruptionFilter` |
| `bluetooth` | `enabled: boolean` | `AVASettingsModule.kt` (`BluetoothAdapter.enable/disable`) | Read `BluetoothAdapter.isEnabled` |
| `wifi` | `enabled: boolean` | `AVASettingsModule.kt` (`WifiManager` / Settings panel intent) | Read `WifiManager.isWifiEnabled` |
| `media_control` | `action: "play" \| "pause" \| "next" \| "previous"` | `AVASettingsModule.kt` (`AudioManager.dispatchMediaKeyEvent`) | Audio focus / playback state check |
| `communication` | `action: "call" \| "sms" \| "whatsapp"`, `target: string`, `message?: string` | `AVASettingsModule.kt` + `TelephonyBridge.kt` | Intent dispatch confirmation |

#### Step 2 Checklist
- [x] Implement `toolExecutor.ts` mapping tool calls to `SettingsBridge` and `AppLauncherBridge`.
- [x] Expose hardware controls for volume, brightness, bluetooth, wifi, dnd, app launching.
- [x] Add permission pre-flight checks (e.g., `WRITE_SETTINGS`, `ACCESS_NOTIFICATION_POLICY`).
- [x] Update `AVASettingsModule.kt` to return **observable current state** in every execution response:
  ```kotlin
  // Return current state after executing change
  val result = WritableNativeMap()
  result.putBoolean("success", true)
  result.putInt("observedLevel", currentLevel)
  promise.resolve(result)
  ```
- [x] Add explicit state query methods for all 8 tools (`getBluetoothState()`, `getWifiState()`, `getVolume()`, etc.) for zero-latency post-execution verification.
- [x] Implement dry-run mode for test harness and mock testing without physical device changes.

#### End Goals of Step 2
- Hardware tools execute deterministically with mean execution time < 50ms per tool.
- Every tool returns a structured `ToolExecutionResult` containing `success`, `message`, and `observedState`.

---

### Step 3: Agent Orchestrator State Machine (ReAct Loop)

#### Objective
Implement an autonomous orchestrator that executes generated plans sequentially, verifies that each action actually took effect on the phone, and dynamically handles replanning or graceful termination without user intervention.

#### Orchestrator State Flow
```text
[IDLE] 
  │  (User Goal Received)
  ▼
[PLANNING] ───(LLM generates Plan DAG)
  │
  ▼
[EXECUTING_STEP] ───(Dispatch tool to Android Bridge)
  │
  ▼
[OBSERVING] ───(Query actual Android hardware state)
  │
  ▼
[VERIFYING] 
  ├──> State Verified OK ───> [HAS_MORE_STEPS?] ──Yes──> [EXECUTING_STEP]
  │                                           └──No───> [COMPLETED]
  └──> Discrepancy / Error
        ├──> Retries < Max ───> [RETRY_STEP]
        ├──> Can Replan    ───> [REPLANNING] ───> [PLANNING]
        └──> Unrecoverable ───> [GRACEFUL_DEGRADATION / NOTIFY]
```

#### Step 3 Checklist
- [x] Create `AgentOrchestrator.ts` managing the lifecycle state machine.
- [x] Implement sequential step execution with configurable inter-step delays (e.g., 200ms settling time for hardware).
- [x] Implement `observeStepOutcome(step, toolResult)` comparing expected vs actual hardware state.
- [x] Add loop protection guardrails:
  - Max step budget per goal: 6 steps.
  - Max replan attempts: 1 per goal.
  - Overall timeout per workflow: 90 seconds.
- [x] Implement user cancellation token (`abortWorkflow()`) allowing instant user cancellation at any point.

#### End Goals of Step 3
- Full execution of a 3-step goal (e.g., "Mute volume, turn on DND, open Camera") executes to completion without manual clicks between steps.
- Automatic detection and reporting if a step fails or is blocked by an Android system permission.

---

### Step 4: Working Memory & Context State Store

#### Objective
Maintain structured, inspectable state during multi-step execution so that both the LLM and the user can track what has been accomplished, what failed, and the cumulative changes made to the device.

#### Working Memory Schema
```typescript
export interface WorkingMemory {
  sessionId: string;
  userGoal: string;
  timestamp: number;
  
  // Plan Status
  status: "idle" | "planning" | "executing" | "completed" | "failed" | "aborted";
  currentStepIndex: number;
  plan: PlannedStep[];
  
  // Step History
  completedSteps: StepExecutionRecord[];
  failedSteps: StepExecutionRecord[];
  
  // Hardware Snapshots
  initialDeviceState: DeviceStateSnapshot;
  currentDeviceState: DeviceStateSnapshot;
  
  // Observations
  observations: string[];
  errorScratchpad?: string;
}
```

#### Step 4 Checklist
- [x] Create `WorkingMemoryStore.ts` (Zustand store with optional MMKV persistence).
- [x] Capture `initialDeviceState` snapshot before step 1 (baseline volume, brightness, connection states).
- [x] Record timing, input arguments, raw bridge outputs, and verification status for every executed step.
- [x] Expose an atomic "Undo Workflow" / "Rollback" method using `initialDeviceState` to revert settings changed during the workflow if requested.
- [x] Feed `completedSteps` and `observations` back into prompt context if a replan turn is required.

#### End Goals of Step 4
- Complete audit trail of every agent action stored in memory.
- Ability to reconstruct the full reasoning and execution trajectory for any goal.

---

### Step 5: Observability, Guardrails & Hybrid Execution UI

#### Objective
Provide a unified, responsive interface on the main screen that displays live agent thinking, real-time token metrics, step progress pills, confirmation guardrails for high-risk actions, and seamless fallback to the Phase 1 rule engine for simple tasks.

#### Step 5 Checklist
- [x] Unified single-screen dashboard layout (`MainDashboardScreen.tsx`) eliminating nested page barriers.
- [x] Interactive LLM Playground card for testing individual prompts.
- [x] Model management card with live download status and benchmark indicators.
- [x] Add **Agentic Workflow Execution Card** in `MainDashboardScreen.tsx`:
  - Pill-style Step Progress Tracker (Step 1/3: set_brightness ✓ → Step 2/3: set_dnd ⚡ → Step 3/3: launch_app ○).
  - Real-time streaming thought box (`agentPhase` — "🧠 Analyzing goal with Qwen3...", "⚡ Step 2/3: Executing set_volume...").
  - Live Performance Pill row (TTFT, Total Execution Time, Tokens/sec, Token count).
  - Dispatch Route Badge (⚡ Rule Engine vs 🧠 LLM) shown on every command.
- [x] Implement High-Risk Action Guardrails:
  - Require user confirmation before executing destructive communications (sending SMS, making call, deleting data).
  - Low-risk settings changes (brightness, volume, bluetooth, wifi) execute autonomously.
- [x] Hybrid Dispatch Engine (`complexityClassifier.ts`):
  - Multi-signal classifier routes in <1ms: conjunction detection, natural language mode phrases, conditional markers, intent confidence.
  - Simple single-intent goals → Phase 1 Rule Engine (<10ms, no LLM invoked).
  - Multi-step / ambiguous / natural language goals → Local Agent Orchestrator.

#### End Goals of Step 5
- User enjoys instantaneous execution for simple tasks (<10ms) and clear, transparent progress for multi-step agentic workflows.
- Zero unexplained freezes: user is always informed of the current agent phase, step, and status.

---

## 4. Phase 2 Deliverables & Milestones Summary

| Milestone | Deliverable | Target Verification | Status |
|---|---|---|---|
| **M2.1** | Local Qwen3-4B runtime & downloader | Download 2.49 GB GGUF, init context on Snapdragon 680 | **COMPLETED** |
| **M2.2** | Clean Context & GBNF Grammar Engine | Zero dirty KV cache (`n_past=0`), valid JSON tool output | **COMPLETED** |
| **M2.3** | Hardware Tool Registry & Bridges | 8 Android capabilities callable via structured JSON | **COMPLETED** |
| **M2.4** | Multi-Step Agent Orchestrator (ReAct) | Autonomous Goal → Plan → Execute → Verify loop | **COMPLETED** |
| **M2.5** | Working Memory & Rollback Store | Comprehensive step history, device snapshots, undo | **COMPLETED** |
| **M2.6** | Live Agentic Workflow UI & Guardrails | Pill tracker, thought box, perf pills, classifier, safety gates | **COMPLETED** |

---

## 5. Verification & Testing Matrix

1. **Unit Testing (`npm test` / `jest`)**:
   - GBNF grammar parser and JSON repair logic.
   - Orchestrator state transitions across success, error, and timeout paths.
   - Working memory mutations and rollback calculation.
2. **Device Hardware Verification (vivo Y36, Android 15)**:
   - Single-step test: *"Turn on bluetooth"* -> verifies Bluetooth hardware toggles on.
   - Multi-step test: *"Set volume to 30% and set brightness to 70%"* -> verifies both systems update sequentially without UI blocking.
   - App launch test: *"Open Settings app"* -> verifies target package is launched into foreground.
   - Error recovery test: Trigger a tool with missing permission -> verifies orchestrator reports error gracefully and continues remaining steps.
