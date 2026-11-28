/**
 * AVA — Screen Context Bridge (Phase 3 Step 1)
 *
 * JS-side API for the AVAScreenInspectorModule native module.
 * Called ONLY when the LLM autonomously decides to invoke read_screen().
 *
 * The LLM reasons: "I need to see the screen to answer this" and emits:
 *   {"tool":"read_screen","args":{}}
 * The toolExecutor calls getScreenContext() here, feeds the result
 * back as an observation, and the LLM produces its next action or reply.
 */
import { NativeModules } from 'react-native';

const { AVAScreenInspector } = NativeModules;

export interface ScreenContext {
  packageName: string;
  appLabel: string;
  visibleText: string;
  buttonLabels: string[];
  inputFields: string[];
  capturedAt: number;
}

/**
 * Captures a snapshot of the currently visible screen content via the
 * accessibility tree. Returns null if accessibility service is not enabled.
 * Runs in < 15ms on Snapdragon 680.
 */
export async function getScreenContext(): Promise<ScreenContext | null> {
  if (!AVAScreenInspector) {
    return null;
  }
  try {
    const ctx = await AVAScreenInspector.getScreenContext();
    return ctx as ScreenContext | null;
  } catch (_) {
    return null;
  }
}

/**
 * Formats a ScreenContext as a compact markdown-style string suitable
 * for injection into the LLM observation context.
 *
 * Example output:
 *   [Active App: WhatsApp]
 *   [Visible: Alex: "Hey, can you send me the address?" • We are at 7 PM]
 *   [Buttons: Send, Attach, Emoji]
 */
export function formatScreenContextForLLM(ctx: ScreenContext): string {
  const lines: string[] = [];
  lines.push(`[Active App: ${ctx.appLabel}]`);
  if (ctx.visibleText) {
    lines.push(`[Visible: ${ctx.visibleText}]`);
  }
  if (ctx.buttonLabels.length > 0) {
    lines.push(`[Buttons: ${ctx.buttonLabels.slice(0, 6).join(', ')}]`);
  }
  if (ctx.inputFields.length > 0) {
    lines.push(`[Input fields: ${ctx.inputFields.join(', ')}]`);
  }
  return lines.join('\n');
}
