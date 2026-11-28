/**
 * AVA — Working Memory & State Rollback Store (Phase 2 Step 4)
 *
 * Maintains structured working memory sessions across agentic workflows:
 *   - Pre-execution baseline hardware state snapshots
 *   - Step execution trajectories & observations
 *   - Invertible hardware delta tracking
 *   - One-tap / voice-triggered atomic rollback
 */

import { create } from "zustand";
import { getSettingState, getLevel, controlSetting, setLevel } from "../bridge/SettingsBridge";
import { executeToolCall, getSimulatedState, ToolExecutionOptions } from "./toolExecutor";
import { ParsedToolCall } from "./parseToolCall";
import { AgentStepInfo } from "../types";
import { logger } from "../utils/logger";

const TAG = "WorkingMemory";

export interface DeviceStateSnapshot {
  timestamp: number;
  wifi?: boolean;
  bluetooth?: boolean;
  dnd?: boolean;
  flashlight?: boolean;
  auto_rotate?: boolean;
  volume?: number;
  brightness?: number;
}

export interface RevertibleAction {
  tool: string;
  previousValue: any;
  appliedValue: any;
  verified: boolean;
}

export interface WorkflowMemorySession {
  sessionId: string;
  userGoal: string;
  timestamp: number;
  status: "planning" | "executing" | "completed" | "failed" | "aborted" | "rolled_back";
  baselineState: DeviceStateSnapshot;
  finalState?: DeviceStateSnapshot;
  plannedCalls: ParsedToolCall[];
  steps: AgentStepInfo[];
  observations: string[];
  revertibleActions: RevertibleAction[];
  canRollback: boolean;
  dryRun?: boolean;
}

export interface RollbackResult {
  success: boolean;
  sessionId: string;
  revertedCount: number;
  skippedCount: number;
  message: string;
  revertedActions: Array<{ tool: string; restoredTo: any }>;
}

// ── Baseline Hardware Snapshot Capture ────────────────────────────────────────

export async function captureDeviceBaseline(dryRun = false): Promise<DeviceStateSnapshot> {
  const timestamp = Date.now();

  if (dryRun) {
    const sim = getSimulatedState();
    return {
      timestamp,
      wifi: sim.wifi,
      bluetooth: sim.bluetooth,
      dnd: sim.do_not_disturb,
      flashlight: sim.flashlight,
      volume: sim.volume,
      brightness: sim.brightness,
    };
  }

  try {
    const [wifi, bluetooth, dnd, volume, brightness] = await Promise.all([
      getSettingState("wifi").catch(() => false),
      getSettingState("bluetooth").catch(() => false),
      getSettingState("do_not_disturb").catch(() => false),
      getLevel("volume").catch(() => 50),
      getLevel("brightness").catch(() => 50),
    ]);

    return {
      timestamp,
      wifi,
      bluetooth,
      dnd,
      volume,
      brightness,
    };
  } catch (err) {
    logger.warn(TAG, `Baseline capture error: ${err}`);
    return { timestamp };
  }
}

// ── Working Memory Store (Zustand) ───────────────────────────────────────────

interface WorkingMemoryState {
  sessions: WorkflowMemorySession[];
  activeSession: WorkflowMemorySession | null;
  lastRollbackSessionId: string | null;

  startSession: (
    sessionId: string,
    userGoal: string,
    baselineState: DeviceStateSnapshot,
    plannedCalls: ParsedToolCall[],
    dryRun?: boolean
  ) => WorkflowMemorySession;

  recordStepProgress: (
    sessionId: string,
    step: AgentStepInfo,
    observation?: string
  ) => void;

  finalizeSession: (
    sessionId: string,
    status: WorkflowMemorySession["status"],
    finalState?: DeviceStateSnapshot
  ) => void;

  markRolledBack: (sessionId: string) => void;
  getLastRollbackSession: () => WorkflowMemorySession | null;
  clearMemory: () => void;
}

export const useWorkingMemoryStore = create<WorkingMemoryState>((set, get) => ({
  sessions: [],
  activeSession: null,
  lastRollbackSessionId: null,

  startSession: (sessionId, userGoal, baselineState, plannedCalls, dryRun) => {
    const newSession: WorkflowMemorySession = {
      sessionId,
      userGoal,
      timestamp: Date.now(),
      status: "planning",
      baselineState,
      plannedCalls,
      steps: [],
      observations: [],
      revertibleActions: [],
      canRollback: false,
      dryRun,
    };

    set((state) => ({
      activeSession: newSession,
      sessions: [newSession, ...state.sessions].slice(0, 10),
    }));

    return newSession;
  },

  recordStepProgress: (sessionId, step, observation) => {
    set((state) => {
      const session = state.sessions.find((s) => s.sessionId === sessionId);
      if (!session) return state;

      // Extract revertible actions if setting changed and previousState is known
      let revertible = [...session.revertibleActions];
      if (
        step.status === "verified" &&
        step.previousState !== undefined &&
        step.observedState !== undefined &&
        step.previousState !== step.observedState
      ) {
        // Prevent duplicate tracking for same tool in single session
        revertible = revertible.filter((r) => r.tool !== step.tool);
        revertible.push({
          tool: step.tool,
          previousValue: step.previousState,
          appliedValue: step.observedState,
          verified: true,
        });
      }

      const updatedSteps = [...session.steps];
      const existingIdx = updatedSteps.findIndex((s) => s.stepIndex === step.stepIndex);
      if (existingIdx >= 0) {
        updatedSteps[existingIdx] = step;
      } else {
        updatedSteps.push(step);
      }

      const observations = observation
        ? [...session.observations, observation]
        : session.observations;

      const updatedSession: WorkflowMemorySession = {
        ...session,
        status: "executing",
        steps: updatedSteps,
        observations,
        revertibleActions: revertible,
        canRollback: revertible.length > 0,
      };

      return {
        activeSession:
          state.activeSession?.sessionId === sessionId ? updatedSession : state.activeSession,
        sessions: state.sessions.map((s) =>
          s.sessionId === sessionId ? updatedSession : s
        ),
      };
    });
  },

  finalizeSession: (sessionId, status, finalState) => {
    set((state) => {
      const updatedSessions = state.sessions.map((s) => {
        if (s.sessionId !== sessionId) return s;
        return {
          ...s,
          status,
          finalState,
          canRollback: s.revertibleActions.length > 0 && status === "completed",
        };
      });

      return {
        activeSession: null,
        sessions: updatedSessions,
      };
    });
  },

  markRolledBack: (sessionId) => {
    set((state) => ({
      lastRollbackSessionId: sessionId,
      sessions: state.sessions.map((s) =>
        s.sessionId === sessionId ? { ...s, status: "rolled_back", canRollback: false } : s
      ),
    }));
  },

  getLastRollbackSession: () => {
    const { sessions } = get();
    return sessions.find((s) => s.canRollback && s.status === "completed") || null;
  },

  clearMemory: () => {
    set({
      sessions: [],
      activeSession: null,
      lastRollbackSessionId: null,
    });
  },
}));

// ── Atomic Rollback Engine ───────────────────────────────────────────────────

/**
 * Reverts the hardware state changes made in a workflow session back to baseline.
 */
export async function rollbackWorkflow(
  sessionId?: string,
  options: ToolExecutionOptions = {}
): Promise<RollbackResult> {
  // Resolve dryRun: explicit option wins, otherwise inherit from the session that was run in dry-run mode
  const resolvedOptions = { ...options };
  const store = useWorkingMemoryStore.getState();
  const session = sessionId
    ? store.sessions.find((s) => s.sessionId === sessionId)
    : store.getLastRollbackSession();

  // Inherit dryRun from session if caller did not explicitly set it
  if (resolvedOptions.dryRun === undefined && session?.dryRun !== undefined) {
    resolvedOptions.dryRun = session.dryRun;
  }

  if (!session) {
    return {
      success: false,
      sessionId: sessionId || "none",
      revertedCount: 0,
      skippedCount: 0,
      message: "No revertible workflow found in working memory.",
      revertedActions: [],
    };
  }

  if (session.revertibleActions.length === 0) {
    return {
      success: false,
      sessionId: session.sessionId,
      revertedCount: 0,
      skippedCount: 0,
      message: "This workflow made no revertible hardware changes.",
      revertedActions: [],
    };
  }

  logger.info(TAG, `[Rollback] Reverting session: ${session.sessionId} with ${session.revertibleActions.length} actions`);

  const revertedActions: Array<{ tool: string; restoredTo: any }> = [];
  let skippedCount = 0;

  // Revert actions in reverse execution order
  for (const action of [...session.revertibleActions].reverse()) {
    const { tool, previousValue } = action;

    try {
      let invertedCall: ParsedToolCall | null = null;

      switch (tool) {
        case "wifi":
          invertedCall = {
            tool: "wifi",
            args: { enabled: Boolean(previousValue) },
          };
          break;

        case "bluetooth":
          invertedCall = {
            tool: "bluetooth",
            args: { enabled: Boolean(previousValue) },
          };
          break;

        case "set_dnd":
          invertedCall = {
            tool: "set_dnd",
            args: { enabled: Boolean(previousValue) },
          };
          break;

        case "set_volume":
          invertedCall = {
            tool: "set_volume",
            args: { level: typeof previousValue === "number" ? previousValue : 50 },
          };
          break;

        case "set_brightness":
          invertedCall = {
            tool: "set_brightness",
            args: { level: typeof previousValue === "number" ? previousValue : 50 },
          };
          break;

        default:
          logger.info(TAG, `Tool [${tool}] cannot be automatically rolled back`);
          skippedCount++;
          break;
      }

      if (invertedCall) {
        const out = await executeToolCall(invertedCall, resolvedOptions);
        if (out.success) {
          revertedActions.push({
            tool,
            restoredTo: previousValue,
          });
        } else {
          logger.warn(TAG, `Failed to revert tool [${tool}]: ${out.message}`);
          skippedCount++;
        }
      }
    } catch (err) {
      logger.error(TAG, `Error during rollback of tool [${tool}]: ${err}`);
      skippedCount++;
    }
  }

  store.markRolledBack(session.sessionId);

  const success = revertedActions.length > 0;
  const toolNames = revertedActions.map((a) => a.tool).join(", ");
  const message = success
    ? `Rolled back ${revertedActions.length} setting${revertedActions.length > 1 ? "s" : ""}: ${toolNames}.`
    : "Rollback failed to revert settings.";

  logger.info(TAG, `[Rollback] ${message}`);

  return {
    success,
    sessionId: session.sessionId,
    revertedCount: revertedActions.length,
    skippedCount,
    message,
    revertedActions,
  };
}
