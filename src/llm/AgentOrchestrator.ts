/**
 * AVA — Autonomous Agent Orchestrator (ReAct Loop)
 *
 * Implements the multi-step autonomous agent lifecycle:
 *   [IDLE] -> [PLANNING] -> [EXECUTING_STEP] -> [OBSERVING] -> [VERIFYING] -> [COMPLETED] / [FAILED] / [ABORTED]
 *
 * Capabilities:
 *   - Sequential execution of planned DAG steps
 *   - Closed-loop post-execution state observation and verification
 *   - Safety guardrails (6-step limit, 90s timeout, loop detection)
 *   - Live state subscription & progress events
 *   - Instant cancellation token (abortWorkflow)
 */

import { LocalLLMService } from "./LocalLLMService";
import { executeToolCall, ToolExecutionOutput, ToolExecutionOptions } from "./toolExecutor";
import { ParsedToolCall, parseToolCalls } from "./parseToolCall";
import { buildQwenChatPrompt } from "./toolCallingPrompt";
import {
  captureDeviceBaseline,
  useWorkingMemoryStore,
  rollbackWorkflow,
  RollbackResult,
} from "./WorkingMemoryStore";
import { logger } from "../utils/logger";

const TAG = "AgentOrchestrator";

export type AgentState =
  | "idle"
  | "planning"
  | "executing_step"
  | "observing"
  | "verifying"
  | "completed"
  | "failed"
  | "aborted";

export interface AgentStep {
  stepIndex: number;
  totalSteps: number;
  tool: string;
  args: Record<string, any>;
  thought?: string;
  status: "pending" | "executing" | "verified" | "failed" | "skipped";
  previousState?: any;
  observedState?: any;
  executionTimeMs?: number;
  message?: string;
  discrepancy?: string;
}

export interface WorkflowOptions {
  /** Run against in-memory mock hardware for tests and simulations */
  dryRun?: boolean;
  /** Max steps permitted per workflow (guardrail, default: 6) */
  maxSteps?: number;
  /** Delay between consecutive steps allowing hardware to settle (ms, default: 100) */
  stepSettleDelayMs?: number;
  /** Max total workflow timeout (ms, default: 90000) */
  timeoutMs?: number;
  /** Pre-planned tool calls (bypasses LLM planner if provided, ideal for testing) */
  prePlannedCalls?: ParsedToolCall[];
}

export interface AgentWorkflowResult {
  sessionId: string;
  userGoal: string;
  status: "completed" | "failed" | "aborted";
  steps: AgentStep[];
  totalDurationMs: number;
  summary: string;
  toolCalls?: ParsedToolCall[];
  rawLlmOutput?: string;
  metrics?: {
    ttftMs: number;
    totalDurationMs: number;
    tokensPerSecond: number;
    totalTokens: number;
    contextReused?: boolean;
  };
  error?: string;
}

export type StateChangeListener = (state: AgentState, currentStep?: AgentStep) => void;
export type StepProgressListener = (step: AgentStep, allSteps: AgentStep[]) => void;

export class AgentOrchestrator {
  private static instance: AgentOrchestrator;

  private state: AgentState = "idle";
  private currentGoal: string = "";
  private currentSteps: AgentStep[] = [];
  private currentStepIndex: number = 0;
  private isAborted: boolean = false;
  private sessionIdCounter: number = 0;

  private stateListeners: Set<StateChangeListener> = new Set();
  private stepListeners: Set<StepProgressListener> = new Set();

  private constructor() {}

  public static getInstance(): AgentOrchestrator {
    if (!AgentOrchestrator.instance) {
      AgentOrchestrator.instance = new AgentOrchestrator();
    }
    return AgentOrchestrator.instance;
  }

  // ── State Subscriptions ───────────────────────────────────────────────────

  public subscribeState(listener: StateChangeListener): () => void {
    this.stateListeners.add(listener);
    listener(this.state, this.currentSteps[this.currentStepIndex]);
    return () => this.stateListeners.delete(listener);
  }

  public subscribeStepProgress(listener: StepProgressListener): () => void {
    this.stepListeners.add(listener);
    return () => this.stepListeners.delete(listener);
  }

  private setState(newState: AgentState, currentStep?: AgentStep) {
    this.state = newState;
    this.stateListeners.forEach((fn) => {
      try {
        fn(newState, currentStep);
      } catch (e) {
        logger.warn(TAG, `State listener error: ${e}`);
      }
    });
  }

  private notifyStepProgress(step: AgentStep) {
    this.stepListeners.forEach((fn) => {
      try {
        fn(step, [...this.currentSteps]);
      } catch (e) {
        logger.warn(TAG, `Step progress listener error: ${e}`);
      }
    });
  }

  public getState(): AgentState {
    return this.state;
  }

  public getCurrentSteps(): AgentStep[] {
    return [...this.currentSteps];
  }

  // ── Cancellation Token ────────────────────────────────────────────────────

  public abortWorkflow(): void {
    if (this.state === "idle" || this.state === "completed" || this.state === "failed" || this.state === "aborted") {
      return;
    }
    logger.info(TAG, "Workflow aborted by user");
    this.isAborted = true;
    this.setState("aborted");
  }

  // ── Main ReAct Autonomous Workflow ────────────────────────────────────────

  public async executeWorkflow(
    userGoal: string,
    options: WorkflowOptions = {}
  ): Promise<AgentWorkflowResult> {
    const sessionId = `wf_${Date.now()}_${++this.sessionIdCounter}`;
    const startTime = Date.now();
    const {
      dryRun = false,
      maxSteps = 6,
      stepSettleDelayMs = 100,
      timeoutMs = 90000,
      prePlannedCalls,
    } = options;

    this.currentGoal = userGoal;
    this.isAborted = false;
    this.currentSteps = [];
    this.currentStepIndex = 0;

    logger.info(TAG, `[${sessionId}] Starting Agentic Workflow for goal: "${userGoal}" (dryRun=${dryRun})`);

    // 1. Planning Phase
    this.setState("planning");

    let plannedCalls: ParsedToolCall[] = [];
    let rawLlmOutput: string | undefined;
    let metrics: any | undefined;

    if (prePlannedCalls && prePlannedCalls.length > 0) {
      plannedCalls = prePlannedCalls;
      logger.info(TAG, `Using ${plannedCalls.length} pre-planned tool calls`);
    } else {
      try {
        const llmService = LocalLLMService.getInstance();
        const planResult = await llmService.generateToolCall(userGoal);
        rawLlmOutput = planResult.rawText;
        metrics = planResult.metrics;

        if (!planResult.success || planResult.toolCalls.length === 0) {
          const errMsg = planResult.error || "Model failed to produce an executable plan";
          this.setState("failed");
          return {
            sessionId,
            userGoal,
            status: "failed",
            steps: [],
            totalDurationMs: Date.now() - startTime,
            summary: `Failed to plan workflow: ${errMsg}`,
            rawLlmOutput,
            metrics,
            error: errMsg,
          };
        }
        plannedCalls = planResult.toolCalls;
      } catch (err: any) {
        const errMsg = err?.message || String(err);
        this.setState("failed");
        return {
          sessionId,
          userGoal,
          status: "failed",
          steps: [],
          totalDurationMs: Date.now() - startTime,
          summary: `Planning error: ${errMsg}`,
          error: errMsg,
        };
      }
    }

    // Apply safety guardrail: Cap maximum plan steps
    if (plannedCalls.length > maxSteps) {
      logger.warn(TAG, `Planned calls (${plannedCalls.length}) exceeded max budget (${maxSteps}). Capping.`);
      plannedCalls = plannedCalls.slice(0, maxSteps);
    }

    // Build Step Data Structures
    this.currentSteps = plannedCalls.map((call, idx) => ({
      stepIndex: idx + 1,
      totalSteps: plannedCalls.length,
      tool: call.tool,
      args: call.args,
      thought: call.thought,
      status: "pending",
    }));

    // Capture baseline hardware state snapshot before Step 1 for Working Memory
    const baselineState = await captureDeviceBaseline(dryRun);
    useWorkingMemoryStore.getState().startSession(sessionId, userGoal, baselineState, plannedCalls, dryRun);

    // 2. Sequential Execution & Closed-Loop Verification Loop
    for (let i = 0; i < this.currentSteps.length; i++) {
      if (this.isAborted) {
        logger.info(TAG, `Workflow aborted before step ${i + 1}`);
        for (let j = i; j < this.currentSteps.length; j++) {
          this.currentSteps[j].status = "skipped";
        }
        this.setState("aborted");
        return {
          sessionId,
          userGoal,
          status: "aborted",
          steps: this.currentSteps,
          totalDurationMs: Date.now() - startTime,
          summary: "Workflow was cancelled by user.",
        };
      }

      // Check timeout guardrail
      if (Date.now() - startTime > timeoutMs) {
        logger.warn(TAG, `Workflow exceeded timeout limit of ${timeoutMs}ms`);
        for (let j = i; j < this.currentSteps.length; j++) {
          this.currentSteps[j].status = "skipped";
        }
        this.setState("failed");
        return {
          sessionId,
          userGoal,
          status: "failed",
          steps: this.currentSteps,
          totalDurationMs: Date.now() - startTime,
          summary: "Workflow timed out.",
          error: "Workflow timed out before all steps completed",
        };
      }

      this.currentStepIndex = i;
      const step = this.currentSteps[i];
      step.status = "executing";
      this.setState("executing_step", step);
      this.notifyStepProgress(step);

      const stepStart = Date.now();

      // ── Fast-path for __reply__: LLM answered directly, no hardware needed ───────
      if (step.tool === "__reply__") {
        const replyText = String(step.args.text || "");
        step.status = "verified";
        step.message = replyText;
        step.executionTimeMs = 0;
        this.setState("completed", step);
        this.notifyStepProgress(step);
        useWorkingMemoryStore.getState().finalizeSession(sessionId, "completed");
        const totalDurationMs = Date.now() - startTime;
        logger.info(TAG, `[${sessionId}] Reply workflow COMPLETED in ${totalDurationMs}ms: "${replyText}"`);
        return {
          sessionId,
          userGoal,
          status: "completed",
          steps: this.currentSteps,
          totalDurationMs,
          summary: replyText,
          toolCalls: plannedCalls,
          rawLlmOutput,
          metrics,
        };
      }

      // Execute tool with observation enabled
      const toolCall: ParsedToolCall = {
        tool: step.tool,
        args: step.args,
        thought: step.thought,
      };

      const toolOptions: ToolExecutionOptions = {
        dryRun,
        verifyOutcome: true,
        settleDelayMs: stepSettleDelayMs,
      };

      this.setState("observing", step);
      const executionResult: ToolExecutionOutput = await executeToolCall(toolCall, toolOptions);

      // ── Two-Turn ReAct: inject observation back to LLM for synthesis ──────────
      // Triggered when tool is read_screen or web_search. The LLM sees the result
      // and autonomously decides the next action or produces a final reply.
      const isObservationTool = step.tool === "read_screen" || step.tool === "web_search";

      if (isObservationTool && executionResult.success && executionResult.observedState) {
        logger.info(TAG, `[Turn 2] Injecting ${step.tool} observation back to LLM for synthesis`);
        this.setState("planning", step);

        try {
          const observation = String(executionResult.observedState);
          // Build Turn 2 prompt: observation + original goal
          const turn2Goal = `${observation}\n\nOriginal user request: "${userGoal}"\nBased on the above, produce your response now.`;
          const turn2Prompt = buildQwenChatPrompt(turn2Goal);

          const llmService = LocalLLMService.getInstance();
          const turn2Result = await llmService.generateFromPrompt(turn2Prompt);

          if (turn2Result.success && turn2Result.toolCalls.length > 0) {
            const nextCall = turn2Result.toolCalls[0];

            if (nextCall.tool === "__reply__") {
              // LLM synthesized a spoken answer from the observation
              const replyText = String(nextCall.args.text || "");
              step.status = "verified";
              step.message = replyText;
              step.executionTimeMs = Date.now() - stepStart;
              step.observedState = observation;
              this.notifyStepProgress(step);
              useWorkingMemoryStore.getState().recordStepProgress(sessionId, step as any, step.message);
              useWorkingMemoryStore.getState().finalizeSession(sessionId, "completed");
              const totalDurationMs = Date.now() - startTime;
              this.setState("completed");
              logger.info(TAG, `[${sessionId}] Two-turn ReAct COMPLETED: "${replyText}"`);
              return {
                sessionId,
                userGoal,
                status: "completed",
                steps: this.currentSteps,
                totalDurationMs,
                summary: replyText,
                toolCalls: plannedCalls,
                rawLlmOutput: turn2Result.rawText,
                metrics,
              };
            } else {
              // LLM chose another tool after seeing the observation — append to plan
              logger.info(TAG, `[Turn 2] LLM chose follow-up tool: ${nextCall.tool}`);
              const followUpStep: AgentStep = {
                stepIndex: this.currentSteps.length + 1,
                totalSteps: this.currentSteps.length + 1,
                tool: nextCall.tool,
                args: nextCall.args,
                thought: nextCall.thought,
                status: "pending",
              };
              this.currentSteps.push(followUpStep);
              // Update totalSteps on all existing steps
              this.currentSteps.forEach(s => { s.totalSteps = this.currentSteps.length; });
            }
          }
        } catch (turn2Err: any) {
          logger.warn(TAG, `Turn 2 LLM failed: ${turn2Err.message}. Proceeding with observation as summary.`);
        }
      }

      this.setState("verifying", step);
      step.executionTimeMs = Date.now() - stepStart;
      step.previousState = executionResult.previousState;
      step.observedState = executionResult.observedState;
      step.message = executionResult.message;
      step.discrepancy = executionResult.discrepancy;

      if (executionResult.verified) {
        step.status = "verified";
        logger.info(TAG, `Step ${step.stepIndex}/${step.totalSteps} [${step.tool}] VERIFIED in ${step.executionTimeMs}ms`);
      } else {
        step.status = "failed";
        logger.warn(TAG, `Step ${step.stepIndex}/${step.totalSteps} [${step.tool}] FAILED verification: ${executionResult.discrepancy || executionResult.message}`);
      }

      this.notifyStepProgress(step);

      // Record in Working Memory for trajectory tracking & rollback
      useWorkingMemoryStore.getState().recordStepProgress(
        sessionId,
        step as any,
        step.message
      );

      // Brief inter-step delay for Android UI stability
      if (i < this.currentSteps.length - 1 && stepSettleDelayMs > 0) {
        await new Promise<void>((resolve) => setTimeout(() => resolve(), stepSettleDelayMs));
      }
    }

    // 3. Final Evaluation & Summary Synthesis
    const allVerified = this.currentSteps.every((s) => s.status === "verified");
    const anyFailed = this.currentSteps.some((s) => s.status === "failed");

    const finalStatus = allVerified ? "completed" : anyFailed ? "failed" : "completed";
    this.setState(finalStatus === "completed" ? "completed" : "failed");

    // Finalize session in Working Memory
    useWorkingMemoryStore.getState().finalizeSession(sessionId, finalStatus as any);

    const summary = this.generateSummary(userGoal, this.currentSteps, allVerified);
    const totalDurationMs = Date.now() - startTime;

    logger.info(TAG, `[${sessionId}] Workflow ${finalStatus.toUpperCase()} in ${totalDurationMs}ms. Summary: "${summary}"`);

    return {
      sessionId,
      userGoal,
      status: finalStatus,
      steps: this.currentSteps,
      totalDurationMs,
      summary,
      toolCalls: plannedCalls,
      rawLlmOutput,
      metrics,
    };
  }

  // ── Rollback Service ──────────────────────────────────────────────────────

  /**
   * Reverts all hardware settings changed during the last completed workflow.
   */
  public async rollbackLastWorkflow(options: WorkflowOptions = {}): Promise<RollbackResult> {
    return rollbackWorkflow(undefined, {
      dryRun: options.dryRun,
      verifyOutcome: true,
      settleDelayMs: options.stepSettleDelayMs ?? 60,
    });
  }

  // ── Voice Summary Generator ───────────────────────────────────────────────

  private generateSummary(goal: string, steps: AgentStep[], allVerified: boolean): string {
    const verifiedCount = steps.filter((s) => s.status === "verified").length;
    const total = steps.length;

    if (allVerified) {
      if (total === 1) {
        return steps[0].message || `Successfully completed: ${steps[0].tool}.`;
      }
      const actions = steps.map((s) => s.message || s.tool).join(", ");
      return `Done. Executed ${total} actions: ${actions}.`;
    }

    return `Completed ${verifiedCount} of ${total} actions. Some steps could not be verified.`;
  }
}
