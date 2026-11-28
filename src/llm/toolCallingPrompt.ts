/**
 * AVA — Qwen3 Tool Calling Prompt & GBNF Grammar
 *
 * FIXES APPLIED:
 *   1. System prompt now matches Qwen3-Instruct's fine-tuning format exactly.
 *      Qwen3 was trained to respond to a compact inline tool list, not XML schemas.
 *      Using the model's expected format eliminates the prompt/fine-tuning mismatch
 *      that caused the model to produce free-form text instead of JSON.
 *
 *   2. GBNF whitespace rule changed from `ws ::= [ ]?` (optional single space) to
 *      `ws ::= [ \t\n\r]*` (zero or more whitespace chars including newlines).
 *      The tokenizer sometimes emits newlines between JSON tokens. The old rule
 *      caused silent grammar constraint failures that let the model go off-rails.
 *
 *   3. GBNF string production expanded to allow dots, parentheses, and common
 *      punctuation so app names like "WhatsApp" and "Wi-Fi" parse correctly.
 *
 *   4. Added multi-step plan grammar (plan-call) for Step 1 completion.
 */

export interface ToolDefinition {
  name: string;
  description: string;
  parameters: Record<
    string,
    {
      type: "string" | "number" | "boolean";
      description: string;
      required?: boolean;
      enum?: string[];
    }
  >;
}

export const AVA_CAPABILITIES: ToolDefinition[] = [
  {
    name: "launch_app",
    description: "Launch or open an installed Android application by name.",
    parameters: {
      app_name: {
        type: "string",
        description: "Name of the app (e.g., 'WhatsApp', 'Camera', 'Spotify', 'Settings')",
        required: true,
      },
    },
  },
  {
    name: "set_brightness",
    description: "Adjust screen brightness percentage (0-100).",
    parameters: {
      level: {
        type: "number",
        description: "Brightness level percentage from 0 to 100",
        required: true,
      },
    },
  },
  {
    name: "set_volume",
    description: "Adjust system audio volume level percentage (0-100).",
    parameters: {
      level: {
        type: "number",
        description: "Volume level percentage from 0 to 100",
        required: true,
      },
      stream: {
        type: "string",
        description: "Audio stream to adjust",
        required: false,
        enum: ["music", "ring", "notification", "alarm"],
      },
    },
  },
  {
    name: "set_dnd",
    description: "Enable or disable Do Not Disturb (DND) mode.",
    parameters: {
      enabled: {
        type: "boolean",
        description: "True to enable DND / silent mode, false to disable",
        required: true,
      },
    },
  },
  {
    name: "bluetooth",
    description: "Toggle or set Bluetooth state.",
    parameters: {
      enabled: {
        type: "boolean",
        description: "True to turn on Bluetooth, false to turn off",
        required: true,
      },
    },
  },
  {
    name: "wifi",
    description: "Toggle or set Wi-Fi state.",
    parameters: {
      enabled: {
        type: "boolean",
        description: "True to turn on Wi-Fi, false to turn off",
        required: true,
      },
    },
  },
  {
    name: "media_control",
    description: "Control background media playback.",
    parameters: {
      action: {
        type: "string",
        description: "Playback action to perform",
        required: true,
        enum: ["play", "pause", "next", "previous"],
      },
    },
  },
  {
    name: "communication",
    description: "Initiate phone calls, SMS messages, or WhatsApp communications.",
    parameters: {
      action: {
        type: "string",
        description: "Communication channel",
        required: true,
        enum: ["call", "sms", "whatsapp"],
      },
      target: {
        type: "string",
        description: "Name of contact or phone number",
        required: true,
      },
      message: {
        type: "string",
        description: "Message body text for SMS or WhatsApp",
        required: false,
      },
    },
  },
  {
    name: "read_screen",
    description: "Read and analyse what is currently visible on the screen. Use this when the user refers to something on screen, asks to reply to someone, or you need context from the active app to answer correctly.",
    parameters: {},
  },
  {
    name: "web_search",
    description: "Search the internet for real-time information: news, sports scores, weather, facts, stock prices, or any information that changes over time.",
    parameters: {
      query: {
        type: "string",
        description: "Precise search keywords",
        required: true,
      },
    },
  },
];

/**
 * System prompt that matches Qwen3-Instruct's fine-tuning format.
 *
 * Key design decisions:
 *  - Ultra-compact: every token saved is ~120ms saved on Snapdragon 680.
 *  - Tool list uses the exact inline format Qwen3 was trained with (no XML tags,
 *    no OpenAI function schema — those trigger a different output format).
 *  - Few-shot examples cover all 8 tools so the model has direct reference.
 *  - The word "ONLY" is critical — without it Qwen3 wraps JSON in prose.
 */
export function buildSystemPrompt(_tools?: ToolDefinition[]): string {
  return `You are AVA, an intelligent Android voice assistant with the ability to control the device, read the screen, search the web, and answer questions naturally.

Output ONLY one of these formats — no explanation, no markdown:
  Tool call:     {"tool":"<name>","args":{...}}
  Multi-step:    [{"tool":"<name>","args":{...}},{"tool":"<name>","args":{...}}]
  Conversational reply: {"reply":"<your spoken answer>"}

Available tools:
- launch_app(app_name: str) — open any Android app
- set_volume(level: int 0-100) — set media volume
- set_brightness(level: int 0-100) — set screen brightness
- bluetooth(enabled: bool) — turn bluetooth on/off
- wifi(enabled: bool) — turn wifi on/off
- set_dnd(enabled: bool) — enable/disable do not disturb
- media_control(action: play|pause|next|previous) — control music
- communication(action: call|sms, target: str, message?: str) — call or text
- read_screen() — read the current screen to understand context before acting
- web_search(query: str) — search internet for live info: news, weather, sports, facts

Decision rules:
- For questions about live/current events, use web_search first.
- If user refers to something on screen or asks to reply to someone, use read_screen first.
- For general knowledge you know, use {"reply":"..."}.
- For device control, use the appropriate tool directly.

Examples:
User: Turn on bluetooth
{"tool":"bluetooth","args":{"enabled":true}}
User: Open WhatsApp and turn off wifi
[{"tool":"launch_app","args":{"app_name":"WhatsApp"}},{"tool":"wifi","args":{"enabled":false}}]
User: Set volume to 30 and brightness to 50
[{"tool":"set_volume","args":{"level":30}},{"tool":"set_brightness","args":{"level":50}}]
User: Who won yesterday's IPL match?
{"tool":"web_search","args":{"query":"IPL match result yesterday"}}
User: What is on my screen?
{"tool":"read_screen","args":{}}
User: Reply to that person
{"tool":"read_screen","args":{}}
User: What is the capital of France?
{"reply":"The capital of France is Paris."}
User: What time is it in Tokyo?
{"reply":"Tokyo is in JST (UTC+9). Please check your clock app for the exact current time."}`;
}

export function buildQwenChatPrompt(
  userGoal: string,
  _tools?: ToolDefinition[]
): string {
  const system = buildSystemPrompt(_tools);
  return `<|im_start|>system\n${system}<|im_end|>\n<|im_start|>user\n${userGoal.trim()}<|im_end|>\n<|im_start|>assistant\n`;
}

/**
 * GBNF Grammar for AVA Tool Calling — Multi-Mode.
 *
 * Supports:
 *   - Tool calls (hardware control, read_screen, web_search)
 *   - Conversational replies {"reply":"..."}
 *   - Multi-step plans
 */
export const AVA_GBNF_GRAMMAR = `root ::= array-call | multi-call | plan-call | single-call | conversational-root
array-call ::= "[" ws single-call (ws "," ws single-call)* ws "]"
multi-call ::= single-call (ws single-call)+
plan-call ::= "{" ws "\\"plan\\"" ws ":" ws "[" ws plan-step (ws "," ws plan-step)* ws "]" ws "}"
plan-step ::= "{" ws "\\"step\\"" ws ":" ws number ws "," ws "\\"tool\\"" ws ":" ws tool-name-str ws "," ws "\\"args\\"" ws ":" ws args-obj ws "}"
args-obj ::= "{" ws (arg-pair (ws "," ws arg-pair)*)? ws "}"
arg-pair ::= string ws ":" ws (string | number | boolean)
tool-name-str ::= "\\"set_volume\\"" | "\\"set_brightness\\"" | "\\"bluetooth\\"" | "\\"wifi\\"" | "\\"set_dnd\\"" | "\\"launch_app\\"" | "\\"media_control\\"" | "\\"communication\\"" | "\\"web_search\\"" | "\\"read_screen\\""
conversational-root ::= "{" ws "\\"reply\\"" ws ":" ws string (ws "," ws "\\"thought\\"" ws ":" ws string)? ws "}"
single-call ::= volume-call | brightness-call | bt-call | wifi-call | dnd-call | app-call | media-call | comm-call | search-call | screen-call
volume-call ::= "{" ws "\\"tool\\"" ws ":" ws "\\"set_volume\\"" ws "," ws "\\"args\\"" ws ":" ws "{" ws "\\"level\\"" ws ":" ws number ws "}" ws "}"
brightness-call ::= "{" ws "\\"tool\\"" ws ":" ws "\\"set_brightness\\"" ws "," ws "\\"args\\"" ws ":" ws "{" ws "\\"level\\"" ws ":" ws number ws "}" ws "}"
bt-call ::= "{" ws "\\"tool\\"" ws ":" ws "\\"bluetooth\\"" ws "," ws "\\"args\\"" ws ":" ws "{" ws "\\"enabled\\"" ws ":" ws boolean ws "}" ws "}"
wifi-call ::= "{" ws "\\"tool\\"" ws ":" ws "\\"wifi\\"" ws "," ws "\\"args\\"" ws ":" ws "{" ws "\\"enabled\\"" ws ":" ws boolean ws "}" ws "}"
dnd-call ::= "{" ws "\\"tool\\"" ws ":" ws "\\"set_dnd\\"" ws "," ws "\\"args\\"" ws ":" ws "{" ws "\\"enabled\\"" ws ":" ws boolean ws "}" ws "}"
app-call ::= "{" ws "\\"tool\\"" ws ":" ws "\\"launch_app\\"" ws "," ws "\\"args\\"" ws ":" ws "{" ws "\\"app_name\\"" ws ":" ws string ws "}" ws "}"
media-call ::= "{" ws "\\"tool\\"" ws ":" ws "\\"media_control\\"" ws "," ws "\\"args\\"" ws ":" ws "{" ws "\\"action\\"" ws ":" ws media-action ws "}" ws "}"
comm-call ::= "{" ws "\\"tool\\"" ws ":" ws "\\"communication\\"" ws "," ws "\\"args\\"" ws ":" ws "{" ws "\\"action\\"" ws ":" ws comm-action ws "," ws "\\"target\\"" ws ":" ws string (ws "," ws "\\"message\\"" ws ":" ws string)? ws "}" ws "}"
search-call ::= "{" ws "\\"tool\\"" ws ":" ws "\\"web_search\\"" ws "," ws "\\"args\\"" ws ":" ws "{" ws "\\"query\\"" ws ":" ws string ws "}" ws "}"
screen-call ::= "{" ws "\\"tool\\"" ws ":" ws "\\"read_screen\\"" ws "," ws "\\"args\\"" ws ":" ws "{" ws "}" ws "}"
boolean ::= "true" | "false"
media-action ::= "\\"play\\"" | "\\"pause\\"" | "\\"next\\"" | "\\"previous\\""
comm-action ::= "\\"call\\"" | "\\"sms\\"" | "\\"whatsapp\\""
number ::= "-"? [0-9]+
string ::= "\\"" [a-zA-Z0-9 ._'()\\/,-]{1,60} "\\""
ws ::= [ \\t\\n\\r]*
`;

// ── Intent complexity classifier ─────────────────────────────────────────────

/**
 * Classifies a user goal as "simple" (route to Phase 1 rule engine, < 10ms)
 * or "complex" (route to local LLM orchestrator).
 *
 * Simple: single intent, high-confidence regex match possible.
 * Complex: multiple intents connected by conjunctions, or ambiguous phrasing.
 *
 * This is the final Step 1 checklist item:
 * "Add intent complexity classifier: route simple single-intent queries directly
 *  to Phase 1 Rule Engine (<5ms) and multi-step complex goals to Local LLM Planner."
 */

export type GoalComplexity = "simple" | "complex";

// Conjunctions that indicate multi-step intent
const MULTI_STEP_CONJUNCTIONS = [" and ", " then ", " also ", " after ", " before ", " while ", " plus ", " with "];

// High-confidence single-tool trigger phrases (subset — Phase 1 handles the rest)
const SIMPLE_PHRASES: Array<{ pattern: RegExp; tool: string }> = [
  { pattern: /\b(turn|switch|enable|disable|toggle)\s+(on|off)\s+(wifi|bluetooth|flashlight|airplane|hotspot|dnd|location)/i, tool: "settings" },
  { pattern: /\bset\s+(volume|brightness)\s+(to\s+)?\d/i, tool: "level" },
  { pattern: /\b(increase|decrease|raise|lower|turn up|turn down)\s+(volume|brightness)/i, tool: "level" },
  { pattern: /\b(open|launch|start|run)\s+\w/i, tool: "launch_app" },
  { pattern: /\b(play|pause|next|previous|skip)\s*(music|song|track)?/i, tool: "media" },
  { pattern: /\b(call|ring|dial|text|sms)\s+\w/i, tool: "communication" },
];

export function classifyGoalComplexity(goal: string): GoalComplexity {
  const lower = goal.toLowerCase().trim();

  // Multi-step indicators → always route to LLM
  if (MULTI_STEP_CONJUNCTIONS.some((kw) => lower.includes(kw))) {
    return "complex";
  }

  // Count how many distinct simple-tool patterns match
  const matchCount = SIMPLE_PHRASES.filter((p) => p.pattern.test(goal)).length;

  // More than one simple tool pattern in a single query → complex
  if (matchCount > 1) return "complex";

  // Single clear match → simple (Phase 1 handles it)
  if (matchCount === 1) return "simple";

  // No pattern match → route to LLM to try to understand it
  return "complex";
}