/**
 * AVA — Local LLM Service (TTFT Optimised)
 *
 * TTFT Optimisation changes:
 *
 *  1. CONTEXT IS REUSED across requests — the single biggest fix.
 *     Previously ensureFreshContext() was called on every request,
 *     which called initLlama() each time (8-15s model reload on Snapdragon 680).
 *     Now the context is initialised once and kept alive.
 *     KV cache contamination is prevented by n_past being implicitly reset
 *     when the full messages[] prompt is re-evaluated from scratch each call
 *     (llama.cpp evaluates the whole prompt when n_past < prompt_tokens).
 *     ensureFreshContext() is now only called on explicit reset (error recovery).
 *
 *  2. use_mlock: true — pins model weights in RAM.
 *     Without this the OS can evict pages between requests (30s+ gaps).
 *     On vivo Y36 (8GB RAM, ~2.5GB model) this is safe and eliminates
 *     page-fault latency at the start of the next inference.
 *  3. n_threads: 4 — pinned to Snapdragon 680's 4 Kryo 265 Gold (Cortex-A73) performance cores.
 *     SD680 has 4 big (A73 @ 2.4GHz) + 4 little (A53 @ 1.9GHz) cores.
 *     Using 4 threads avoids the big.LITTLE barrier synchronization penalty where fast
 *     cores sit idle waiting for slow in-order A53 cores to complete their layer slice.
 *     Prevents thermal throttling and reduces memory bus contention.
 *
 *  4. Warm-up on app start — a zero-output prefill call on init so the
 *     first real user request hits a warm JIT and warm memory bus.
 */

import { initLlama, LlamaContext } from "llama.rn";
import { buildSystemPrompt, AVA_GBNF_GRAMMAR } from "./toolCallingPrompt";
import { parseToolCalls, ParseResult } from "./parseToolCall";
import { useModelStore } from "./ModelManager";

export interface LLMMetrics {
  ttftMs: number;
  totalDurationMs: number;
  tokensPerSecond: number;
  totalTokens: number;
  contextReused: boolean;
}

export interface ToolCallExecutionResult extends ParseResult {
  metrics?: LLMMetrics;
}

export class LocalLLMService {
  private static instance: LocalLLMService;
  private context: LlamaContext | null = null;
  private isInitializing: boolean = false;
  private currentLoadedPath: string | null = null;
  private isGenerating: boolean = false;
  private _warmUpPromise: Promise<void> | null = null;
  private requestCount: number = 0;

  private constructor() {}

  public static getInstance(): LocalLLMService {
    if (!LocalLLMService.instance) {
      LocalLLMService.instance = new LocalLLMService();
    }
    return LocalLLMService.instance;
  }

  /**
   * Initialises the LlamaContext once and reuses it for all subsequent requests.
   * This is the primary TTFT optimisation — model weights stay in RAM.
   */
  public async ensureContext(): Promise<LlamaContext> {
    // Fast path: context already loaded — return immediately
    if (this.context && this.currentLoadedPath) {
      return this.context;
    }

    // Guard against concurrent init calls
    if (this.isInitializing) {
      let attempts = 0;
      while (this.isInitializing && attempts < 40) {
        await new Promise<void>(r => setTimeout(r, 200));
        attempts++;
      }
      if (this.context) return this.context;
      throw new Error("Context initialisation timed out");
    }

    this.isInitializing = true;
    const initStart = Date.now();

    try {
      const store = useModelStore.getState();
      let filePath = store.localFilePath;

      if (!filePath) {
        const ready = await store.checkStatus();
        filePath = useModelStore.getState().localFilePath;
        if (!ready || !filePath) {
          throw new Error("Model not downloaded. Please download the model first.");
        }
      }

      console.log(`[LocalLLMService] Loading model from: ${filePath}`);
      const modelUri = filePath.startsWith("file://") ? filePath : `file://${filePath}`;

      const llamaCtx = await initLlama({
        model: modelUri,
        // n_ctx raised from 512 → 2048: the expanded system prompt with new tools,
        // decision rules and examples is ~350 tokens, leaving no room in 512.
        // 2048 gives headroom for: system prompt (~350t) + user goal (~30t) +
        // Turn 2 observation (~300t) + output (~200t). KV cache ~134MB on 8GB device.
        n_ctx: 2048,
        n_threads: 4,     // 4 threads pinned to Kryo 265 Gold (A73) performance cores
        n_batch: 256,     // Reduced from 512 — lower peak memory on Snapdragon 680
        use_mlock: true,  // Pin model pages in RAM — no eviction between requests
        flash_attn: false,
        flash_attn_type: "off",
      });

      this.context = llamaCtx;
      this.currentLoadedPath = filePath;
      this.requestCount = 0;

      console.log(`[LocalLLMService] Context ready in ${Date.now() - initStart}ms (threads=4, mlock=true)`);

      // Warm-up: tiny prefill to prime JIT and memory bus.
      // Store the promise so generateToolCall can await it before proceeding.
      // This prevents "context busy" when a real request fires before warm-up finishes.
      this._warmUpPromise = this._warmUp(llamaCtx);

      return llamaCtx;
    } finally {
      this.isInitializing = false;
    }
  }

  /**
   * Zero-output warm-up prefill. Evaluates the system prompt tokens so they
   * are already in the KV cache — first real request only needs to evaluate
   * the user turn, cutting TTFT by 40-60% on the first use.
   */
  private async _warmUp(ctx: LlamaContext): Promise<void> {
    try {
      await ctx.completion(
        {
          messages: [{ role: "system", content: buildSystemPrompt() }],
          n_predict: 1,
          temperature: 0,
          grammar: "",    // No grammar on warm-up — just evaluate tokens
          stop: ["<|im_end|>"],
        },
        () => {}
      );
      console.log("[LocalLLMService] Warm-up prefill complete — KV cache primed");
    } catch (_) {
      // Non-fatal: warm-up failure just means first real request is slightly slower
    }
  }

  /**
   * Only called for error recovery. Normal requests reuse the existing context.
   */
  public async ensureFreshContext(): Promise<LlamaContext> {
    await this.releaseContext().catch(() => {});
    return this.ensureContext();
  }

  /**
   * Executes a natural language goal through Qwen3-4B and returns parsed tool calls.
   * Reuses the warm context — no model reload between requests.
   */
  public async generateToolCall(
    userGoal: string,
    onProgressText?: (text: string) => void
  ): Promise<ToolCallExecutionResult> {
    const startTime = Date.now();
    let firstTokenTime: number | null = null;
    let tokenCount = 0;

    if (this.isGenerating) {
      return {
        success: false,
        toolCalls: [],
        error: "Model is busy. Please wait a moment.",
        rawText: "",
      };
    }

    this.isGenerating = true;
    const contextWasLoaded = this.context !== null;

    try {
      // Reuse context — no reload unless first call or after error recovery
      const ctx = await this.ensureContext();

      // Wait for warm-up to finish before using the context.
      // Warm-up runs ctx.completion() which makes the context busy.
      // Without this await, a fast user tap would race the warm-up and get "context busy".
      if (this._warmUpPromise) {
        await this._warmUpPromise;
        this._warmUpPromise = null;
      }

      this.requestCount++;

      console.log(`[LocalLLMService] Request #${this.requestCount} | context_reused=${contextWasLoaded} | goal="${userGoal}"`);

      let accumulated = "";

      const completion = await ctx.completion(
        {
          messages: [
            { role: "system", content: buildSystemPrompt() },
            { role: "user",   content: userGoal.trim() },
          ],
          grammar: AVA_GBNF_GRAMMAR,
          temperature: 0,
          top_p: 1.0,
          penalty_repeat: 1.0,
          // Raised from 120 → 200: conversational replies can be longer than tool calls
          n_predict: 200,
          stop: ["<|im_end|>", "<|endoftext|>", "<|im_start|>"],
        },
        (data) => {
          if (!firstTokenTime) {
            firstTokenTime = Date.now();
          }
          tokenCount++;
          if (data.token) {
            accumulated += data.token;
            onProgressText?.(accumulated);
          }
        }
      );

      const endTime = Date.now();
      const totalDurationMs = endTime - startTime;
      const ttftMs = firstTokenTime ? firstTokenTime - startTime : totalDurationMs;
      const tokensPerSecond = totalDurationMs > 0 ? (tokenCount / totalDurationMs) * 1000 : 0;

      const rawText = completion.text || accumulated;
      console.log(
        `[LocalLLMService] Done | TTFT=${ttftMs}ms | Total=${totalDurationMs}ms | ` +
        `${tokenCount} tokens @ ${(tokensPerSecond).toFixed(1)} tok/s | context_reused=${contextWasLoaded}`
      );

      const parseResult = parseToolCalls(rawText);

      return {
        ...parseResult,
        metrics: {
          ttftMs,
          totalDurationMs,
          tokensPerSecond: Math.round(tokensPerSecond * 10) / 10,
          totalTokens: tokenCount,
          contextReused: contextWasLoaded,
        },
      };
    } catch (err: any) {
      const errMsg = err?.message || err?.toString() || String(err);
      console.error(`[LocalLLMService] Generation failed (${errMsg}):`, err);

      // Only release context for hard failures (not transient "busy" errors).
      // Releasing and reinitialising on every busy error costs 8-15s on next call.
      const isBusyError = errMsg.toLowerCase().includes("busy");
      const isContextGone = errMsg.toLowerCase().includes("null") ||
                            errMsg.toLowerCase().includes("released") ||
                            errMsg.toLowerCase().includes("destroyed");
      if (!isBusyError && isContextGone) {
        await this.releaseContext().catch(() => {});
      }

      return {
        success: false,
        toolCalls: [],
        error: errMsg,
        rawText: "",
        metrics: {
          ttftMs: 0,
          totalDurationMs: Date.now() - startTime,
          tokensPerSecond: 0,
          totalTokens: 0,
          contextReused: contextWasLoaded,
        },
      };
    } finally {
      this.isGenerating = false;
    }
  }

  /**
   * Turn 2 inference: takes a pre-built prompt string (observation + original goal)
   * and runs inference reusing the warm context. Used by Two-Turn ReAct in the
   * AgentOrchestrator for web_search and read_screen observation synthesis.
   *
   * Unlike generateToolCall(), the caller assembles the full chat template
   * (system + observation + user goal) to keep Turn 2 prompts compact.
   */
  public async generateFromPrompt(
    fullPrompt: string,
  ): Promise<ToolCallExecutionResult> {
    const startTime = Date.now();
    let firstTokenTime: number | null = null;
    let tokenCount = 0;

    // Queue behind any running generation rather than failing
    if (this.isGenerating) {
      let waited = 0;
      while (this.isGenerating && waited < 60000) {
        await new Promise<void>(r => setTimeout(r, 300));
        waited += 300;
      }
      if (this.isGenerating) {
        return { success: false, toolCalls: [], error: "Model busy after 60s wait", rawText: "" };
      }
    }

    this.isGenerating = true;
    const contextWasLoaded = this.context !== null;

    try {
      const ctx = await this.ensureContext();
      if (this._warmUpPromise) {
        await this._warmUpPromise;
        this._warmUpPromise = null;
      }

      let accumulated = "";

      const completion = await ctx.completion(
        {
          // Turn 2 uses the full prompt as a single user message; the system
          // prompt is embedded inside fullPrompt by buildQwenChatPrompt.
          prompt: fullPrompt,
          grammar: AVA_GBNF_GRAMMAR,
          temperature: 0,
          top_p: 1.0,
          penalty_repeat: 1.0,
          // Turn 2 synthesis: observation → reply. 200 tokens is enough for a 1-2 sentence answer.
          n_predict: 200,
          stop: ["<|im_end|>", "<|endoftext|>", "<|im_start|>"],
        },
        (data) => {
          if (!firstTokenTime) firstTokenTime = Date.now();
          tokenCount++;
          if (data.token) accumulated += data.token;
        }
      );

      const endTime = Date.now();
      const totalDurationMs = endTime - startTime;
      const ttftMs = firstTokenTime ? firstTokenTime - startTime : totalDurationMs;
      const tokensPerSecond = totalDurationMs > 0 ? (tokenCount / totalDurationMs) * 1000 : 0;
      const rawText = completion.text || accumulated;

      console.log(`[LocalLLMService] Turn2 | TTFT=${ttftMs}ms | Total=${totalDurationMs}ms | ${tokenCount} tokens`);

      const parseResult = parseToolCalls(rawText);
      return {
        ...parseResult,
        metrics: {
          ttftMs,
          totalDurationMs,
          tokensPerSecond: Math.round(tokensPerSecond * 10) / 10,
          totalTokens: tokenCount,
          contextReused: contextWasLoaded,
        },
      };
    } catch (err: any) {
      const errMsg = err?.message || String(err);
      console.error(`[LocalLLMService] Turn2 failed: ${errMsg}`);
      return { success: false, toolCalls: [], error: errMsg, rawText: "" };
    } finally {
      this.isGenerating = false;
    }
  }

  /**
   * Pre-loads the model context eagerly so the first user request
   * doesn't pay the init cost. Call this on app startup.
   */
  public async preload(): Promise<void> {
    if (this.context) return; // Already loaded
    try {
      await this.ensureContext();
    } catch (e) {
      console.warn("[LocalLLMService] Preload failed (model may not be downloaded yet):", e);
    }
  }

  public async releaseContext(): Promise<void> {
    if (this.context) {
      try {
        await this.context.release();
        console.log("[LocalLLMService] Context released");
      } catch (e) {
        console.warn("[LocalLLMService] Release error:", e);
      } finally {
        this.context = null;
        this.currentLoadedPath = null;
        this.requestCount = 0;
        this._warmUpPromise = null;
      }
    }
  }

  public get isLoaded(): boolean {
    return this.context !== null && !this.isInitializing;
  }
}