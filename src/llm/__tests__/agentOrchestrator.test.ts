/**
 * AVA — Agent Orchestrator ReAct Loop Unit Tests
 */

import { AgentOrchestrator, AgentState, AgentStep } from "../AgentOrchestrator";
import { resetSimulatedState, getSimulatedState } from "../toolExecutor";
import { ParsedToolCall } from "../parseToolCall";

describe("AgentOrchestrator (Autonomous ReAct Loop)", () => {
  let orchestrator: AgentOrchestrator;

  beforeEach(() => {
    orchestrator = AgentOrchestrator.getInstance();
    resetSimulatedState({
      wifi: false,
      bluetooth: false,
      do_not_disturb: false,
      flashlight: false,
      volume: 50,
      brightness: 50,
    });
  });

  it("should execute a multi-step workflow sequentially and verify all steps", async () => {
    const prePlannedCalls: ParsedToolCall[] = [
      { tool: "wifi", args: { enabled: true } },
      { tool: "set_volume", args: { level: 25 } },
      { tool: "bluetooth", args: { enabled: true } },
    ];

    const observedStates: AgentState[] = [];
    const unsubscribe = orchestrator.subscribeState((state) => {
      observedStates.push(state);
    });

    const result = await orchestrator.executeWorkflow("Prepare morning desk", {
      dryRun: true,
      prePlannedCalls,
      stepSettleDelayMs: 10,
    });

    unsubscribe();

    expect(result.status).toBe("completed");
    expect(result.steps).toHaveLength(3);
    expect(result.steps.every((s) => s.status === "verified")).toBe(true);

    // Verify simulated device state reflects changes
    const finalState = getSimulatedState();
    expect(finalState.wifi).toBe(true);
    expect(finalState.volume).toBe(25);
    expect(finalState.bluetooth).toBe(true);

    // Verify state machine transitions
    expect(observedStates).toContain("planning");
    expect(observedStates).toContain("executing_step");
    expect(observedStates).toContain("observing");
    expect(observedStates).toContain("verifying");
    expect(observedStates).toContain("completed");

    // Verify summary contains details
    expect(result.summary).toContain("Executed 3 actions");
  });

  it("should enforce the maxSteps safety guardrail", async () => {
    const prePlannedCalls: ParsedToolCall[] = [
      { tool: "wifi", args: { enabled: true } },
      { tool: "bluetooth", args: { enabled: true } },
      { tool: "set_volume", args: { level: 10 } },
      { tool: "set_brightness", args: { level: 10 } },
      { tool: "set_dnd", args: { enabled: true } },
      { tool: "media_control", args: { action: "pause" } },
      { tool: "set_volume", args: { level: 90 } }, // 7th step
      { tool: "set_brightness", args: { level: 90 } }, // 8th step
    ];

    const result = await orchestrator.executeWorkflow("Massive routine", {
      dryRun: true,
      maxSteps: 4,
      prePlannedCalls,
      stepSettleDelayMs: 5,
    });

    expect(result.status).toBe("completed");
    expect(result.steps).toHaveLength(4); // Strictly capped at 4
  });

  it("should respect abortWorkflow and skip remaining steps", async () => {
    const prePlannedCalls: ParsedToolCall[] = [
      { tool: "wifi", args: { enabled: true } },
      { tool: "set_volume", args: { level: 35 } },
      { tool: "bluetooth", args: { enabled: true } },
    ];

    let stepCount = 0;
    const unsubProgress = orchestrator.subscribeStepProgress((step) => {
      stepCount++;
      if (stepCount === 1) {
        // Abort right after first step notification
        orchestrator.abortWorkflow();
      }
    });

    const result = await orchestrator.executeWorkflow("Aborted routine", {
      dryRun: true,
      prePlannedCalls,
      stepSettleDelayMs: 20,
    });

    unsubProgress();

    expect(result.status).toBe("aborted");
    expect(result.summary).toContain("cancelled by user");
    expect(result.steps[0].status).toBe("verified");
    expect(result.steps[1].status).toBe("skipped");
    expect(result.steps[2].status).toBe("skipped");
  });

  it("should record failed step status if tool fails verification", async () => {
    const prePlannedCalls: ParsedToolCall[] = [
      { tool: "wifi", args: { enabled: true } },
      { tool: "launch_app", args: {} }, // Will fail because no app name provided
    ];

    const result = await orchestrator.executeWorkflow("Partial failure routine", {
      dryRun: true,
      prePlannedCalls,
      stepSettleDelayMs: 10,
    });

    expect(result.status).toBe("failed");
    expect(result.steps[0].status).toBe("verified");
    expect(result.steps[1].status).toBe("failed");
    expect(result.summary).toContain("Completed 1 of 2 actions");
  });
});
