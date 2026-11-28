/**
 * AVA — Pipeline Metrics
 * Tracks per-stage latency for the full voice pipeline:
 *   STT → NLP parse → Action dispatch → TTS
 *
 * All data stays on-device. Used for future analytics and debugging.
 */

export interface PipelineRun {
  id: string;
  timestamp: number;
  rawText: string;
  intent: string;
  success: boolean;
  latency: {
    sttMs: number;       // time from tap to transcript arrival
    parseMs: number;     // time to parse intent from transcript
    dispatchMs: number;  // time to execute the action
    ttsMs: number;       // time until TTS finishes speaking
    totalMs: number;     // end-to-end wall time
  };
}

// In-memory ring buffer — last 100 runs
const _runs: PipelineRun[] = [];
const MAX_RUNS = 100;

export function recordRun(run: PipelineRun): void {
  _runs.unshift(run);
  if (_runs.length > MAX_RUNS) _runs.pop();
}

export function getRecentRuns(count = 10): PipelineRun[] {
  return _runs.slice(0, count);
}

export function getAverageLatency(): PipelineRun['latency'] | null {
  if (_runs.length === 0) return null;

  const sum = _runs.reduce(
    (acc, r) => ({
      sttMs: acc.sttMs + r.latency.sttMs,
      parseMs: acc.parseMs + r.latency.parseMs,
      dispatchMs: acc.dispatchMs + r.latency.dispatchMs,
      ttsMs: acc.ttsMs + r.latency.ttsMs,
      totalMs: acc.totalMs + r.latency.totalMs,
    }),
    {sttMs: 0, parseMs: 0, dispatchMs: 0, ttsMs: 0, totalMs: 0},
  );

  const n = _runs.length;
  return {
    sttMs: Math.round(sum.sttMs / n),
    parseMs: Math.round(sum.parseMs / n),
    dispatchMs: Math.round(sum.dispatchMs / n),
    ttsMs: Math.round(sum.ttsMs / n),
    totalMs: Math.round(sum.totalMs / n),
  };
}

export function clearMetrics(): void {
  _runs.length = 0;
}

export interface PipelineSummary {
  avgLatency: PipelineRun['latency'];
  totalRuns: number;
  successRuns: number;
  failedRuns: number;
  successRate: number; // percentage e.g. 95
}

export function getPipelineSummary(): PipelineSummary | null {
  if (_runs.length === 0) return null;
  const avg = getAverageLatency()!;
  const totalRuns = _runs.length;
  const successRuns = _runs.filter(r => r.success).length;
  const failedRuns = totalRuns - successRuns;
  const successRate = Math.round((successRuns / totalRuns) * 100);
  return {
    avgLatency: avg,
    totalRuns,
    successRuns,
    failedRuns,
    successRate,
  };
}

// ── Stopwatch helper ─────────────────────────────────────────────────────────

export function createStopwatch() {
  const checkpoints: Record<string, number> = {};
  const start = Date.now();

  return {
    mark(label: string) {
      checkpoints[label] = Date.now();
    },
    elapsed(from?: string): number {
      const base = from ? checkpoints[from] ?? start : start;
      return Date.now() - base;
    },
    since(from: string, to: string): number {
      return (checkpoints[to] ?? Date.now()) - (checkpoints[from] ?? start);
    },
    totalMs(): number {
      return Date.now() - start;
    },
  };
}
