/**
 * AVA — Global State Store (Zustand)
 * Lightweight reactive store shared across bubble UI and action pipeline.
 */
import {create} from 'zustand';
import type {
  BubbleMode,
  BubbleState,
  CommandHistoryEntry,
  STTState,
  TTSState,
  ParsedIntent,
} from '../types';
import type {PipelineRun} from './pipelineMetrics';

// ── Bubble store ──────────────────────────────────────────────────────────────

interface BubbleStore extends BubbleState {
  setBubbleMode: (mode: BubbleMode) => void;
  setLastTranscript: (text: string) => void;
  setLastResponse: (text: string) => void;
  setAgentPhase: (phase: string | undefined) => void;
  setDispatchRoute: (route: 'rule_engine' | 'agent_orchestrator' | undefined) => void;
  setAgentExecutionData: (data: Partial<Pick<BubbleState, 'lastAgentSteps' | 'lastToolCalls' | 'lastRawLlmOutput' | 'lastThought' | 'lastMetrics'>>) => void;
  clearAgentExecutionData: () => void;
  addToHistory: (entry: CommandHistoryEntry) => void;
  clearHistory: () => void;
}

export const useBubbleStore = create<BubbleStore>(set => ({
  mode: 'idle',
  lastTranscript: '',
  lastResponse: '',
  commandHistory: [],
  lastAgentSteps: undefined,
  lastToolCalls: undefined,
  lastRawLlmOutput: undefined,
  lastThought: undefined,
  lastMetrics: undefined,
  agentPhase: undefined,
  dispatchRoute: undefined,

  setBubbleMode: mode => set({mode}),
  setLastTranscript: text => set({lastTranscript: text}),
  setLastResponse: text => set({lastResponse: text}),
  setAgentPhase: phase => set({agentPhase: phase}),
  setDispatchRoute: route => set({dispatchRoute: route}),
  setAgentExecutionData: data => set(state => ({...state, ...data})),
  clearAgentExecutionData: () => set({
    lastAgentSteps: undefined,
    lastToolCalls: undefined,
    lastRawLlmOutput: undefined,
    lastThought: undefined,
    lastMetrics: undefined,
    agentPhase: undefined,
    dispatchRoute: undefined,
  }),
  addToHistory: entry =>
    set(state => ({
      commandHistory: [entry, ...state.commandHistory].slice(0, 50),
    })),
  clearHistory: () => set({commandHistory: []}),
}));

// ── Voice pipeline store ──────────────────────────────────────────────────────

export interface PendingConfirmation {
  prompt: string;
  onConfirm: () => void;
  onCancel: () => void;
}

interface VoiceStore {
  sttState: STTState;
  ttsState: TTSState;
  lastIntent: ParsedIntent | null;
  pendingConfirmation: PendingConfirmation | null;
  setSttState: (s: STTState) => void;
  setTtsState: (s: TTSState) => void;
  setLastIntent: (i: ParsedIntent | null) => void;
  setPendingConfirmation: (c: PendingConfirmation | null) => void;
  clearPendingConfirmation: () => void;
}

export const useVoiceStore = create<VoiceStore>(set => ({
  sttState: 'idle',
  ttsState: 'idle',
  lastIntent: null,
  pendingConfirmation: null,

  setSttState: sttState => set({sttState}),
  setTtsState: ttsState => set({ttsState}),
  setLastIntent: lastIntent => set({lastIntent}),
  setPendingConfirmation: pendingConfirmation => set({pendingConfirmation}),
  clearPendingConfirmation: () => set({pendingConfirmation: null}),
}));

// ── Metrics store ─────────────────────────────────────────────────────────────

interface MetricsStore {
  runs: PipelineRun[];
  addRun: (run: PipelineRun) => void;
  clearRuns: () => void;
}

export const useMetricsStore = create<MetricsStore>(set => ({
  runs: [],
  addRun: run =>
    set(state => ({
      runs: [run, ...state.runs].slice(0, 100),
    })),
  clearRuns: () => set({runs: []}),
}));
