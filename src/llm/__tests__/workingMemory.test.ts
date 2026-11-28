/**
 * AVA — Working Memory & State Rollback Tests (Phase 2 Step 4)
 */

import {
  captureDeviceBaseline,
  useWorkingMemoryStore,
  rollbackWorkflow,
  WorkflowMemorySession,
} from "../WorkingMemoryStore";
import { AgentOrchestrator } from "../AgentOrchestrator";
import { resetSimulatedState, getSimulatedState } from "../toolExecutor";
import { matchRules } from "../../nlp/patterns";
import { dispatch } from "../../actions/ActionDispatcher";

describe("Phase 2 Step 4 — Working Memory & State Snapshotting", () => {
  beforeEach(() => {
    useWorkingMemoryStore.getState().clearMemory();
    resetSimulatedState({
      wifi: false,
      bluetooth: false,
      do_not_disturb: false,
      volume: 40,
      brightness: 70,
    });
  });

  it("captures baseline hardware state in dry-run mode", async () => {
    const baseline = await captureDeviceBaseline(true);
    expect(baseline.timestamp).toBeGreaterThan(0);
    expect(baseline.wifi).toBe(false);
    expect(baseline.bluetooth).toBe(false);
    expect(baseline.volume).toBe(40);
    expect(baseline.brightness).toBe(70);
  });

  it("starts a memory session with planned calls and baseline", async () => {
    const store = useWorkingMemoryStore.getState();
    const baseline = await captureDeviceBaseline(true);
    const plannedCalls = [
      { tool: "bluetooth", args: { enabled: true } },
      { tool: "set_volume", args: { level: 80 } },
    ];

    const session = store.startSession("wf_test_1", "Turn on bluetooth and volume 80", baseline, plannedCalls);

    expect(session.sessionId).toBe("wf_test_1");
    expect(session.status).toBe("planning");
    expect(session.plannedCalls.length).toBe(2);
    expect(session.canRollback).toBe(false);
  });

  it("records step progress and accurately extracts revertible actions", () => {
    const store = useWorkingMemoryStore.getState();
    const baseline = { timestamp: Date.now(), bluetooth: false, volume: 40 };
    store.startSession("wf_test_2", "Turn on bluetooth", baseline, []);

    // Step 1: Bluetooth changed from false to true
    store.recordStepProgress(
      "wf_test_2",
      {
        stepIndex: 1,
        totalSteps: 1,
        tool: "bluetooth",
        args: { enabled: true },
        status: "verified",
        previousState: false,
        observedState: true,
      },
      "Bluetooth enabled"
    );

    const active = useWorkingMemoryStore.getState().sessions.find((s) => s.sessionId === "wf_test_2");
    expect(active).toBeDefined();
    expect(active!.steps.length).toBe(1);
    expect(active!.revertibleActions.length).toBe(1);
    expect(active!.revertibleActions[0].tool).toBe("bluetooth");
    expect(active!.revertibleActions[0].previousValue).toBe(false);
    expect(active!.revertibleActions[0].appliedValue).toBe(true);
    expect(active!.canRollback).toBe(true);
  });

  it("finalizes a session and marks rollback availability", () => {
    const store = useWorkingMemoryStore.getState();
    store.startSession("wf_test_3", "Goal", { timestamp: Date.now() }, []);
    store.recordStepProgress("wf_test_3", {
      stepIndex: 1,
      totalSteps: 1,
      tool: "wifi",
      args: { enabled: true },
      status: "verified",
      previousState: false,
      observedState: true,
    });

    store.finalizeSession("wf_test_3", "completed");

    const session = useWorkingMemoryStore.getState().getLastRollbackSession();
    expect(session).toBeDefined();
    expect(session!.sessionId).toBe("wf_test_3");
    expect(session!.canRollback).toBe(true);
  });
});

describe("Phase 2 Step 4 — Atomic Rollback Execution", () => {
  beforeEach(() => {
    useWorkingMemoryStore.getState().clearMemory();
    resetSimulatedState({
      wifi: true,
      bluetooth: false,
      do_not_disturb: false,
      volume: 30,
    });
  });

  it("reverts modified settings in reverse execution order", async () => {
    const store = useWorkingMemoryStore.getState();
    const baseline = await captureDeviceBaseline(true);

    store.startSession("wf_test_rollback", "Turn off wifi and set volume to 90", baseline, []);

    // Step 1: wifi changed from true to false
    store.recordStepProgress("wf_test_rollback", {
      stepIndex: 1,
      totalSteps: 2,
      tool: "wifi",
      args: { enabled: false },
      status: "verified",
      previousState: true,
      observedState: false,
    });

    // Step 2: volume changed from 30 to 90
    store.recordStepProgress("wf_test_rollback", {
      stepIndex: 2,
      totalSteps: 2,
      tool: "set_volume",
      args: { level: 90 },
      status: "verified",
      previousState: 30,
      observedState: 90,
    });

    store.finalizeSession("wf_test_rollback", "completed");

    // Execute rollback
    const rollbackRes = await rollbackWorkflow("wf_test_rollback", { dryRun: true });

    expect(rollbackRes.success).toBe(true);
    expect(rollbackRes.revertedCount).toBe(2);
    expect(rollbackRes.revertedActions.map((a) => a.tool)).toEqual(["set_volume", "wifi"]);

    // Verify simulated hardware state was restored
    const sim = getSimulatedState();
    expect(sim.volume).toBe(30);
    expect(sim.wifi).toBe(true);
  });

  it("gracefully skips non-revertible actions like launch_app", async () => {
    const store = useWorkingMemoryStore.getState();
    store.startSession("wf_test_app", "Open Spotify", { timestamp: Date.now() }, []);

    store.recordStepProgress("wf_test_app", {
      stepIndex: 1,
      totalSteps: 1,
      tool: "launch_app",
      args: { app_name: "Spotify" },
      status: "verified",
    });

    store.finalizeSession("wf_test_app", "completed");

    const rollbackRes = await rollbackWorkflow("wf_test_app", { dryRun: true });
    expect(rollbackRes.success).toBe(false);
    expect(rollbackRes.revertedCount).toBe(0);
    expect(rollbackRes.message).toContain("no revertible hardware changes");
  });
});

describe("Phase 2 Step 4 — AgentOrchestrator Integration & Voice Triggers", () => {
  beforeEach(() => {
    useWorkingMemoryStore.getState().clearMemory();
    resetSimulatedState({
      wifi: true,
      bluetooth: false,
      volume: 20,
    });
  });

  it("orchestrator automatically captures baseline and enables rollback", async () => {
    const orchestrator = AgentOrchestrator.getInstance();

    const result = await orchestrator.executeWorkflow("Set volume to 75 and turn on bluetooth", {
      dryRun: true,
      prePlannedCalls: [
        { tool: "set_volume", args: { level: 75 } },
        { tool: "bluetooth", args: { enabled: true } },
      ],
    });

    expect(result.status).toBe("completed");

    // Working memory should have the session marked canRollback
    const session = useWorkingMemoryStore.getState().getLastRollbackSession();
    expect(session).toBeDefined();
    expect(session!.canRollback).toBe(true);

    // Rollback via orchestrator
    const rollbackRes = await orchestrator.rollbackLastWorkflow({ dryRun: true });
    expect(rollbackRes.success).toBe(true);
    expect(rollbackRes.revertedCount).toBe(2);

    const sim = getSimulatedState();
    expect(sim.volume).toBe(20);
    expect(sim.bluetooth).toBe(false);
  });

  it("matches voice commands for rollback/undo", () => {
    const phrases = [
      "undo that",
      "rollback",
      "undo last action",
      "revert settings",
      "restore settings",
    ];

    for (const phrase of phrases) {
      const match = matchRules(phrase);
      expect(match).not.toBeNull();
      expect(match!.intent).toBe("ROLLBACK");
    }
  });

  it("ActionDispatcher dispatches ROLLBACK intent successfully", async () => {
    const orchestrator = AgentOrchestrator.getInstance();

    // Perform an action
    await orchestrator.executeWorkflow("Turn on bluetooth", {
      dryRun: true,
      prePlannedCalls: [{ tool: "bluetooth", args: { enabled: true } }],
    });

    expect(getSimulatedState().bluetooth).toBe(true);

    // Dispatch voice command "undo that"
    const actionResult = await dispatch({
      intent: "ROLLBACK",
      entities: {},
      confidence: 1.0,
      rawText: "undo that",
      source: "rule",
    });

    expect(actionResult.success).toBe(true);
    expect(actionResult.message).toContain("Rolled back");
    expect(getSimulatedState().bluetooth).toBe(false);
  });
});
