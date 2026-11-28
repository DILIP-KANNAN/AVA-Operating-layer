/**
 * AVA — Universal Tool Call Parser
 *
 * Robustly parses and normalizes tool call structures produced by local LLMs (Qwen3).
 * Supports:
 *   - Native AVA schema: {"tool": "...", "args": {...}}
 *   - Multiple back-to-back objects: {"tool": "..."}{"tool": "..."}
 *   - Array of tool calls: [{"tool": "..."}, {"tool": "..."}]
 *   - Multi-step plan schema: {"plan": [{"step": 1, "tool": "...", "args": {...}}]}
 *   - Standard OpenAI / Qwen function schema: {"name": "...", "arguments": {...}}
 *   - Flattened JSON: {"tool": "set_volume", "level": 50}
 *   - <tool_call> tags and <think>...</think> reasoning blocks
 *   - Markdown code fences (```json ... ```)
 *   - Auto-repair for early cut-off / truncated outputs
 */

export interface ParsedToolCall {
  thought?: string;
  tool: string;
  args: Record<string, any>;
}

export interface ParseResult {
  success: boolean;
  toolCalls: ParsedToolCall[];
  error?: string;
  rawText: string;
}

export function parseToolCalls(raw: string): ParseResult {
  if (!raw || !raw.trim()) {
    return {
      success: false,
      toolCalls: [],
      error: "Empty model output",
      rawText: raw,
    };
  }

  let cleaned = raw.trim();

  // 1. Strip <think>...</think> reasoning tags
  cleaned = cleaned.replace(/<think>[\s\S]*?<\/think>/gi, "").trim();

  // 2. Strip <tool_call>...</tool_call> wrapping tags if present
  cleaned = cleaned.replace(/<\/?tool_call>/gi, "").trim();

  // 3. Strip markdown code block fences (```json ... ``` or ``` ...)
  cleaned = cleaned.replace(/```(?:json)?/gi, "").replace(/```/g, "").trim();

  // 4. Extract all valid JSON structures (handles single objects, arrays, and back-to-back objects)
  const parsedObjects = extractAllJsonEntities(cleaned);

  if (parsedObjects.length === 0) {
    // Attempt fallback repair on raw string
    try {
      const repaired = JSON.parse(repairTruncatedJson(cleaned));
      parsedObjects.push(repaired);
    } catch (err: any) {
      return {
        success: false,
        toolCalls: [],
        error: `JSON parse failure: ${err.message || String(err)}`,
        rawText: raw,
      };
    }
  }

  const validCalls: ParsedToolCall[] = [];

  for (const obj of parsedObjects) {
    // ── Conversational reply root: {"reply": "...", "thought"?: "..."} ──────
    // The LLM autonomously chose to answer rather than call a tool.
    // Convert to a __reply__ pseudo-tool so the orchestrator can fast-path to TTS.
    if (
      obj &&
      typeof obj === 'object' &&
      !Array.isArray(obj) &&
      typeof obj.reply === 'string' &&
      obj.reply.trim().length > 0
    ) {
      validCalls.push({
        thought: obj.thought,
        tool: '__reply__',
        args: { text: obj.reply.trim() },
      });
      continue;
    }

    // Check if object is a multi-step plan: {"plan": [{step, tool, args}, ...]}
    if (obj && typeof obj === "object" && !Array.isArray(obj) && Array.isArray(obj.plan)) {
      for (const step of obj.plan) {
        const call = extractToolCall(step);
        if (call) validCalls.push(call);
      }
      continue;
    }

    // Check if object is an array of tool calls: [{tool, args}, ...]
    if (Array.isArray(obj)) {
      for (const item of obj) {
        const call = extractToolCall(item);
        if (call) validCalls.push(call);
      }
      continue;
    }

    // Check if object is a single tool call: {tool, args}
    const call = extractToolCall(obj);
    if (call) {
      validCalls.push(call);
    }
  }

  if (validCalls.length === 0) {
    return {
      success: false,
      toolCalls: [],
      error: "JSON structure missing required 'tool' or 'name' field",
      rawText: raw,
    };
  }

  return {
    success: true,
    toolCalls: validCalls,
    rawText: raw,
  };
}

/**
 * Extracts all top-level JSON objects and arrays from a string.
 * Accurately parses back-to-back concatenated JSON objects (e.g. `{...}{...}`)
 * which occur when LLMs generate multiple tool calls without an enclosing array.
 */
export function extractAllJsonEntities(str: string): any[] {
  const results: any[] = [];
  let inString = false;
  let escape = false;
  let depth = 0;
  let startIndex = -1;

  for (let i = 0; i < str.length; i++) {
    const char = str[i];

    if (escape) {
      escape = false;
      continue;
    }
    if (char === "\\") {
      escape = true;
      continue;
    }
    if (char === '"') {
      inString = !inString;
      continue;
    }

    if (!inString) {
      if (char === "{" || char === "[") {
        if (depth === 0) {
          startIndex = i;
        }
        depth++;
      } else if (char === "}" || char === "]") {
        depth--;
        if (depth === 0 && startIndex !== -1) {
          const candidate = str.slice(startIndex, i + 1);
          try {
            const parsed = JSON.parse(candidate);
            results.push(parsed);
          } catch (_) {
            try {
              const repaired = JSON.parse(repairTruncatedJson(candidate));
              results.push(repaired);
            } catch (_) {}
          }
          startIndex = -1;
        }
      }
    }
  }

  // Handle truncated JSON where output was cut off before closing outer bracket
  if (depth > 0 && startIndex !== -1) {
    const candidate = str.slice(startIndex);
    try {
      const repaired = JSON.parse(repairTruncatedJson(candidate));
      results.push(repaired);
    } catch (_) {}
  }

  return results;
}

function extractToolCall(item: any): ParsedToolCall | null {
  if (typeof item !== "object" || item === null) return null;

  // Check possible tool name fields
  const toolName = item.tool || item.name || item.action || item.function;
  if (typeof toolName !== "string" || !toolName.trim()) return null;

  let args = item.args || item.arguments || item.parameters;

  // Handle stringified arguments (e.g. OpenAI function call format)
  if (typeof args === "string") {
    try {
      args = JSON.parse(args);
    } catch (_) {}
  }

  // Handle flattened arguments where parameters are at root level
  if (typeof args !== "object" || args === null) {
    const fallbackArgs: Record<string, any> = {};
    for (const [k, v] of Object.entries(item)) {
      if (!["tool", "name", "action", "function", "thought", "reasoning", "step"].includes(k)) {
        fallbackArgs[k] = v;
      }
    }
    args = fallbackArgs;
  }

  return {
    thought: item.thought || item.reasoning,
    tool: String(toolName).toLowerCase().trim(),
    args,
  };
}

export function repairTruncatedJson(str: string): string {
  let s = str.trim();

  // Find first { or [
  const firstBrace = s.indexOf("{");
  const firstBracket = s.indexOf("[");

  if (firstBrace === -1 && firstBracket === -1) {
    return s;
  }

  if (firstBracket !== -1 && (firstBrace === -1 || firstBracket < firstBrace)) {
    s = s.slice(firstBracket);
  } else if (firstBrace !== -1) {
    s = s.slice(firstBrace);
  }

  // Close unescaped quote if needed
  let inString = false;
  let escape = false;
  for (let i = 0; i < s.length; i++) {
    const char = s[i];
    if (escape) {
      escape = false;
    } else if (char === "\\") {
      escape = true;
    } else if (char === '"') {
      inString = !inString;
    }
  }

  if (inString) {
    s += '"';
  }

  // Complete trailing unclosed values
  if (/:\s*"?$/i.test(s)) {
    s = s.replace(/:\s*"?$/i, ': ""');
  } else if (/:\s*(?:fa|fal|fals)$/i.test(s)) {
    s = s.replace(/:\s*(?:fa|fal|fals)$/i, ': false');
  } else if (/:\s*(?:tr|tru)$/i.test(s)) {
    s = s.replace(/:\s*(?:tr|tru)$/i, ': true');
  }

  // Remove trailing commas before closing
  s = s.replace(/,\s*$/, "");

  // Balance brackets
  let openBraces = 0;
  let openBrackets = 0;
  inString = false;
  escape = false;

  for (let i = 0; i < s.length; i++) {
    const char = s[i];
    if (escape) {
      escape = false;
    } else if (char === "\\") {
      escape = true;
    } else if (char === '"') {
      inString = !inString;
    } else if (!inString) {
      if (char === "{") openBraces++;
      else if (char === "}") openBraces = Math.max(0, openBraces - 1);
      else if (char === "[") openBrackets++;
      else if (char === "]") openBrackets = Math.max(0, openBrackets - 1);
    }
  }

  while (openBraces > 0) {
    s += "}";
    openBraces--;
  }
  while (openBrackets > 0) {
    s += "]";
    openBrackets--;
  }

  return s;
}
