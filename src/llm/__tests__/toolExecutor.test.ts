/**
 * AVA — Tool Executor & Hardware Observation Unit Tests
 */

import {
  executeToolCall,
  executeAllTools,
  resetSimulatedState,
  getSimulatedState,
} from "../toolExecutor";
import { ParsedToolCall } from "../parseToolCall";

describe("ToolExecutor & Closed-Loop Observation", () => {
  beforeEach(() => {
    resetSimulatedState({
      wifi: false,
      bluetooth: false,
      do_not_disturb: false,
      flashlight: false,
      volume: 50,
      brightness: 50,
    });
  });

  describe("Single Tool Closed-Loop Execution (DryRun)", () => {
    it("should set and verify volume state transition", async () => {
      const call: ParsedToolCall = {
        tool: "set_volume",
        args: { level: 80 },
      };

      const result = await executeToolCall(call, { dryRun: true });

      expect(result.success).toBe(true);
      expect(result.verified).toBe(true);
      expect(result.previousState).toBe(50);
      expect(result.observedState).toBe(80);
      expect(getSimulatedState().volume).toBe(80);
    });

    it("should set and verify brightness state transition", async () => {
      const call: ParsedToolCall = {
        tool: "set_brightness",
        args: { level: 25 },
      };

      const result = await executeToolCall(call, { dryRun: true });

      expect(result.success).toBe(true);
      expect(result.verified).toBe(true);
      expect(result.previousState).toBe(50);
      expect(result.observedState).toBe(25);
      expect(getSimulatedState().brightness).toBe(25);
    });

    it("should toggle and verify bluetooth on and off", async () => {
      const callOn: ParsedToolCall = {
        tool: "bluetooth",
        args: { enabled: true },
      };
      const resOn = await executeToolCall(callOn, { dryRun: true });
      expect(resOn.verified).toBe(true);
      expect(resOn.previousState).toBe(false);
      expect(resOn.observedState).toBe(true);
      expect(getSimulatedState().bluetooth).toBe(true);

      const callOff: ParsedToolCall = {
        tool: "bluetooth",
        args: { enabled: false },
      };
      const resOff = await executeToolCall(callOff, { dryRun: true });
      expect(resOff.verified).toBe(true);
      expect(resOff.previousState).toBe(true);
      expect(resOff.observedState).toBe(false);
      expect(getSimulatedState().bluetooth).toBe(false);
    });

    it("should toggle and verify WiFi on", async () => {
      const call: ParsedToolCall = {
        tool: "wifi",
        args: { enabled: true },
      };
      const result = await executeToolCall(call, { dryRun: true });
      expect(result.verified).toBe(true);
      expect(result.previousState).toBe(false);
      expect(result.observedState).toBe(true);
      expect(getSimulatedState().wifi).toBe(true);
    });

    it("should toggle and verify Do Not Disturb", async () => {
      const call: ParsedToolCall = {
        tool: "set_dnd",
        args: { enabled: true },
      };
      const result = await executeToolCall(call, { dryRun: true });
      expect(result.verified).toBe(true);
      expect(result.observedState).toBe(true);
      expect(getSimulatedState().do_not_disturb).toBe(true);
    });

    it("should handle launch_app and record launched package", async () => {
      const call: ParsedToolCall = {
        tool: "launch_app",
        args: { app_name: "Spotify" },
      };
      const result = await executeToolCall(call, { dryRun: true });
      expect(result.success).toBe(true);
      expect(result.verified).toBe(true);
      expect(getSimulatedState().lastAppLaunched).toBe("Spotify");
    });

    it("should fail gracefully if launch_app has no app name", async () => {
      const call: ParsedToolCall = {
        tool: "launch_app",
        args: {},
      };
      const result = await executeToolCall(call, { dryRun: true });
      expect(result.success).toBe(false);
      expect(result.verified).toBe(false);
      expect(result.message).toContain("No app name");
    });

    it("should handle unknown tools with error reporting", async () => {
      const call: ParsedToolCall = {
        tool: "unknown_hardware_action" as any,
        args: {},
      };
      const result = await executeToolCall(call, { dryRun: true });
      expect(result.success).toBe(false);
      expect(result.verified).toBe(false);
      expect(result.message).toContain("Unknown tool");
    });
  });

  describe("Multi-Tool Chained Execution (Sequential)", () => {
    it("should execute and observe chained multi-step plans", async () => {
      const calls: ParsedToolCall[] = [
        { tool: "wifi", args: { enabled: true } },
        { tool: "set_volume", args: { level: 30 } },
        { tool: "set_brightness", args: { level: 15 } },
        { tool: "bluetooth", args: { enabled: false } },
      ];

      const results = await executeAllTools(calls, { dryRun: true });

      expect(results).toHaveLength(4);
      expect(results.every((r) => r.verified)).toBe(true);

      const finalState = getSimulatedState();
      expect(finalState.wifi).toBe(true);
      expect(finalState.volume).toBe(30);
      expect(finalState.brightness).toBe(15);
      expect(finalState.bluetooth).toBe(false);
    });
  });
});
