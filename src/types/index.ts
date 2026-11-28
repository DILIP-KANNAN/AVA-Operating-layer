// ─────────────────────────────────────────────────────────────────────────────
// AVA — Core Type Definitions
// ─────────────────────────────────────────────────────────────────────────────

// ── Intent types ─────────────────────────────────────────────────────────────

export type IntentName =
  | 'SETTINGS_CONTROL'
  | 'ADJUST_LEVEL'
  | 'LAUNCH_APP'
  | 'MAKE_CALL'
  | 'SEND_SMS'
  | 'SEARCH'
  | 'MEDIA_CONTROL'
  | 'FOLLOW_UP'
  | 'CONVERSATIONAL'
  | 'ROLLBACK'
  | 'UNKNOWN';

export type SettingTarget =
  | 'wifi'
  | 'bluetooth'
  | 'flashlight'
  | 'airplane_mode'
  | 'hotspot'
  | 'do_not_disturb'
  | 'auto_rotate'
  | 'location';

export type SettingAction = 'on' | 'off' | 'toggle';

export type LevelTarget = 'volume' | 'brightness' | 'media_volume' | 'ring_volume' | 'alarm_volume';

export type MediaAction = 'play' | 'pause' | 'next' | 'previous' | 'stop';

export interface ParsedEntity {
  setting?: SettingTarget;
  settingAction?: SettingAction;
  levelTarget?: LevelTarget;
  levelValue?: number;        // 0–100
  levelDirection?: 'up' | 'down';
  appName?: string;
  contactName?: string;
  phoneNumber?: string;
  messageBody?: string;
  searchQuery?: string;
  mediaAction?: MediaAction;
  reply?: string;
}

export interface ParsedIntent {
  intent: IntentName;
  entities: ParsedEntity;
  confidence: number;         // 0–1
  rawText: string;
  source: 'rule' | 'nlp' | 'hybrid' | 'llm';
}

// ── STT / TTS ─────────────────────────────────────────────────────────────────

export type STTState = 'idle' | 'listening' | 'processing' | 'error';
export type TTSState = 'idle' | 'speaking';

export interface STTResult {
  transcript: string;
  confidence: number;
  isFinal: boolean;
}

export interface STTError {
  code: number;
  message: string;
}

// ── Bubble UI state ───────────────────────────────────────────────────────────

export type BubbleMode = 'idle' | 'listening' | 'processing' | 'responding' | 'expanded';

export interface AgentStepInfo {
  stepIndex: number;
  totalSteps: number;
  tool: string;
  args: Record<string, any>;
  thought?: string;
  status: 'pending' | 'executing' | 'verified' | 'failed' | 'skipped';
  previousState?: any;
  observedState?: any;
  executionTimeMs?: number;
  message?: string;
  discrepancy?: string;
}

export interface LLMExecutionMetrics {
  ttftMs: number;
  totalDurationMs: number;
  tokensPerSecond: number;
  totalTokens: number;
  contextReused?: boolean;
}

export interface BubbleState {
  mode: BubbleMode;
  lastTranscript: string;
  lastResponse: string;
  commandHistory: CommandHistoryEntry[];
  lastAgentSteps?: AgentStepInfo[];
  lastToolCalls?: Array<{ tool: string; args: Record<string, any>; thought?: string }>;
  lastRawLlmOutput?: string;
  lastThought?: string;
  lastMetrics?: LLMExecutionMetrics;
  /** Live streaming thought — updated during planning & execution phases */
  agentPhase?: string;
  /** Which dispatch route was chosen for the current command */
  dispatchRoute?: 'rule_engine' | 'agent_orchestrator';
}

export interface CommandHistoryEntry {
  id: string;
  timestamp: number;
  rawText: string;
  intent: IntentName;
  response: string;
  success: boolean;
  steps?: AgentStepInfo[];
  toolCalls?: Array<{ tool: string; args: Record<string, any>; thought?: string }>;
  rawLlmOutput?: string;
  thought?: string;
  metrics?: LLMExecutionMetrics;
}

// ── Action results ────────────────────────────────────────────────────────────

export interface ActionResult {
  success: boolean;
  message: string;
  requiresConfirmation?: boolean;
  confirmationPrompt?: string;
  observedState?: boolean | number | string;
  previousState?: boolean | number | string;
  data?: Record<string, unknown>;
}

// ── Permissions ───────────────────────────────────────────────────────────────

export type PermissionKey =
  | 'overlay'
  | 'accessibility'
  | 'microphone'
  | 'contacts'
  | 'phone'
  | 'sms'
  | 'camera'
  | 'storage';

export interface PermissionStatus {
  key: PermissionKey;
  label: string;
  description: string;
  granted: boolean;
  required: boolean;
}

// ── Pipeline metrics (re-exported from pipelineMetrics for convenience) ───────

export type {PipelineRun} from '../utils/pipelineMetrics';
