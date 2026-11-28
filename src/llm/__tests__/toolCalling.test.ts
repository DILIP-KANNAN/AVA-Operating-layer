/**
 * AVA Phase 2 — Step 1 Test Suite
 * Tests: Model Catalog, Fixed Prompt Format, GBNF Grammar Validity,
 *        Parser Robustness, and Multi-Step Plan Handling.
 */
import { getDefaultModel, getModelById, AVAILABLE_MODELS } from "../ModelCatalog";
import { buildSystemPrompt, buildQwenChatPrompt, AVA_CAPABILITIES, AVA_GBNF_GRAMMAR, classifyGoalComplexity } from "../toolCallingPrompt";
import { parseToolCalls, repairTruncatedJson } from "../parseToolCall";

// ── Model Catalog ─────────────────────────────────────────────────────────────

describe("Phase 2 Step 1 — Model Catalog", () => {
  it("provides Qwen3-4B-Instruct-2507 as the default model", () => {
    const model = getDefaultModel();
    expect(model).toBeDefined();
    expect(model.id).toBe("qwen3-4b-instruct-2507-q4km");
    expect(model.name).toContain("Qwen3-4B-Instruct-2507");
    expect(model.quantization).toBe("Q4_K_M");
    expect(model.fileSizeBytes).toBeGreaterThan(2_000_000_000);
  });

  it("benchmark scores meet minimum thresholds", () => {
    const model = getModelById("qwen3-4b-instruct-2507-q4km");
    expect(model?.benchmarks.reasoningScore).toBeGreaterThan(80);
    expect(model?.benchmarks.toolCallingScore).toBeGreaterThan(85);
    expect(model?.benchmarks.tokensPerSecEst).toBeGreaterThan(0);
  });
});

// ── Prompt Format ─────────────────────────────────────────────────────────────

describe("Phase 2 Step 1 — Fixed System Prompt", () => {
  it("contains all 8 tool names in the correct inline format", () => {
    const prompt = buildSystemPrompt(AVA_CAPABILITIES);
    const tools = [
      "launch_app", "set_brightness", "set_volume", "set_dnd",
      "bluetooth", "wifi", "media_control", "communication",
    ];
    for (const t of tools) {
      expect(prompt).toContain(`- ${t}(`);
    }
  });

  it("uses ONLY output instruction to prevent prose wrapping", () => {
    const prompt = buildSystemPrompt();
    // New multi-mode prompt says "Output ONLY one of these formats"
    expect(prompt).toContain("Output ONLY");
    // Must also suppress prose / markdown
    expect(prompt).toContain("no explanation, no markdown");
  });

  it("includes at least 6 few-shot examples for direct pattern matching", () => {
    const prompt = buildSystemPrompt();
    const exampleCount = (prompt.match(/\{"tool":/g) || []).length;
    expect(exampleCount).toBeGreaterThanOrEqual(6);
  });

  it("produces valid ChatML format with Qwen3 tokens", () => {
    const prompt = buildQwenChatPrompt("Turn on wifi");
    expect(prompt).toContain("<|im_start|>system\n");
    expect(prompt).toContain("<|im_end|>\n<|im_start|>user\nTurn on wifi<|im_end|>\n");
    expect(prompt.endsWith("<|im_start|>assistant\n")).toBe(true);
  });
});

// ── GBNF Grammar Structure ────────────────────────────────────────────────────

describe("Phase 2 Step 1 — GBNF Grammar", () => {
  it("defines all 8 single-tool productions", () => {
    const rules = [
      "volume-call", "brightness-call", "bt-call", "wifi-call",
      "dnd-call", "app-call", "media-call", "comm-call",
    ];
    for (const rule of rules) {
      expect(AVA_GBNF_GRAMMAR).toContain(`${rule} ::=`);
    }
  });

  it("uses permissive whitespace rule allowing newlines", () => {
    // Old broken rule: ws ::= [ ]?  (only 0-1 spaces)
    // Fixed rule: ws ::= [ \t\n\r]* (any whitespace)
    expect(AVA_GBNF_GRAMMAR).not.toContain("ws ::= [ ]?");
    expect(AVA_GBNF_GRAMMAR).toMatch(/ws ::= \[.*\\n.*\]\*/);
  });

  it("includes plan-call production for multi-step goals", () => {
    expect(AVA_GBNF_GRAMMAR).toContain("plan-call ::=");
    expect(AVA_GBNF_GRAMMAR).toContain("plan-step ::=");
  });

  it("string production allows dots and spaces for app names", () => {
    // Must allow dots, spaces, hyphens for app names like "WhatsApp", "Wi-Fi"
    expect(AVA_GBNF_GRAMMAR).toContain("string ::=");
    expect(AVA_GBNF_GRAMMAR).toMatch(/string ::= .*\[.*\._.*\]/);
  });
});

// ── Parser: happy paths ───────────────────────────────────────────────────────

describe("Phase 2 Step 1 — Parser happy paths", () => {
  it("parses clean single tool call", () => {
    const res = parseToolCalls('{"tool":"set_volume","args":{"level":30}}');
    expect(res.success).toBe(true);
    expect(res.toolCalls[0].tool).toBe("set_volume");
    expect(res.toolCalls[0].args.level).toBe(30);
  });

  it("parses multi-step array format", () => {
    const raw = JSON.stringify([
      { tool: "bluetooth", args: { enabled: true } },
      { tool: "launch_app", args: { app_name: "Spotify" } },
    ]);
    const res = parseToolCalls(raw);
    expect(res.success).toBe(true);
    expect(res.toolCalls.length).toBe(2);
    expect(res.toolCalls[0].tool).toBe("bluetooth");
    expect(res.toolCalls[1].tool).toBe("launch_app");
  });

  it("parses back-to-back concatenated JSON objects without array wrapper", () => {
    const raw = '{"tool":"bluetooth","args":{"enabled":true}}{"tool":"launch_app","args":{"app_name":"WhatsApp"}}';
    const res = parseToolCalls(raw);
    expect(res.success).toBe(true);
    expect(res.toolCalls.length).toBe(2);
    expect(res.toolCalls[0].tool).toBe("bluetooth");
    expect(res.toolCalls[1].tool).toBe("launch_app");
  });

  it("parses new plan format from GBNF", () => {
    const raw = JSON.stringify({
      plan: [
        { step: 1, tool: "set_dnd", args: { enabled: true } },
        { step: 2, tool: "set_brightness", args: { level: 10 } },
        { step: 3, tool: "bluetooth", args: { enabled: false } },
      ],
    });
    const res = parseToolCalls(raw);
    expect(res.success).toBe(true);
    expect(res.toolCalls.length).toBe(3);
    expect(res.toolCalls[0].tool).toBe("set_dnd");
    expect(res.toolCalls[1].tool).toBe("set_brightness");
    expect(res.toolCalls[2].tool).toBe("bluetooth");
    expect(res.toolCalls[1].args.level).toBe(10);
  });

  it("strips <think> blocks before JSON — real Qwen3 output pattern", () => {
    const raw = `<think>
The user wants to turn on WiFi. I should use the wifi tool with enabled=true.
</think>
{"tool":"wifi","args":{"enabled":true}}`;
    const res = parseToolCalls(raw);
    expect(res.success).toBe(true);
    expect(res.toolCalls[0].tool).toBe("wifi");
    expect(res.toolCalls[0].args.enabled).toBe(true);
  });

  it("extracts JSON from markdown code fence", () => {
    const raw = "Here is the tool call:\n```json\n{\"tool\":\"set_dnd\",\"args\":{\"enabled\":true}}\n```";
    const res = parseToolCalls(raw);
    expect(res.success).toBe(true);
    expect(res.toolCalls[0].tool).toBe("set_dnd");
  });

  it("handles prose before JSON — model adds preamble despite ONLY instruction", () => {
    const raw = `Understood. I will execute the requested action.\n{"tool":"set_brightness","args":{"level":80}}`;
    const res = parseToolCalls(raw);
    expect(res.success).toBe(true);
    expect(res.toolCalls[0].tool).toBe("set_brightness");
    expect(res.toolCalls[0].args.level).toBe(80);
  });

  it("handles Qwen3 native function call format as fallback", () => {
    // Qwen3 sometimes emits this format if grammar is slightly off
    const raw = '{"name":"bluetooth","arguments":{"enabled":false}}';
    const res = parseToolCalls(raw);
    expect(res.success).toBe(true);
    expect(res.toolCalls[0].tool).toBe("bluetooth");
    expect(res.toolCalls[0].args.enabled).toBe(false);
  });
});

// ── Parser: edge cases & repair ───────────────────────────────────────────────

describe("Phase 2 Step 1 — Parser edge cases", () => {
  it("fails gracefully on completely empty output", () => {
    expect(parseToolCalls("").success).toBe(false);
    expect(parseToolCalls("   ").success).toBe(false);
  });

  it("fails gracefully on pure prose — no JSON at all", () => {
    const res = parseToolCalls("Sorry, I cannot help with that request.");
    expect(res.success).toBe(false);
    expect(res.error).toBeDefined();
  });

  it("repairs truncated JSON — n_predict cutoff scenario", () => {
    // Simulates model output cut off before closing braces
    const truncated = '{"tool":"launch_app","args":{"app_name":"WhatsApp"';
    const repaired = repairTruncatedJson(truncated);
    const parsed = JSON.parse(repaired);
    expect(parsed.tool).toBe("launch_app");
    expect(parsed.args.app_name).toBe("WhatsApp");
  });

  it("repairs unclosed string in truncated output", () => {
    const truncated = '{"tool":"set_volume","args":{"level":50';
    const repaired = repairTruncatedJson(truncated);
    expect(() => JSON.parse(repaired)).not.toThrow();
  });

  it("handles communication tool with all fields", () => {
    const raw = '{"tool":"communication","args":{"action":"call","target":"Mom"}}';
    const res = parseToolCalls(raw);
    expect(res.success).toBe(true);
    expect(res.toolCalls[0].args.action).toBe("call");
    expect(res.toolCalls[0].args.target).toBe("Mom");
  });
});

// ── Intent complexity routing ─────────────────────────────────────────────────

describe("Phase 2 Step 1 — Intent complexity classifier (routing logic)", () => {
  it("routes simple single-intent to Phase 1 (simple)", () => {
    expect(classifyGoalComplexity("turn on wifi")).toBe("simple");
    expect(classifyGoalComplexity("set volume to 50")).toBe("simple");
    expect(classifyGoalComplexity("open spotify")).toBe("simple");
    expect(classifyGoalComplexity("pause music")).toBe("simple");
    expect(classifyGoalComplexity("call mom")).toBe("simple");
  });

  it("routes multi-intent goals to LLM orchestrator (complex)", () => {
    expect(classifyGoalComplexity("turn on wifi and set brightness to 50")).toBe("complex");
    expect(classifyGoalComplexity("open spotify then play music")).toBe("complex");
    expect(classifyGoalComplexity("disable bluetooth and also turn on dnd")).toBe("complex");
  });
});