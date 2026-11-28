/**
 * AVA — Local LLM Model Catalog
 *
 * Provides an extensible registry of on-device LLMs.
 * Designed to support future benchmark-based selection while initially
 * offering Qwen3-4B-Instruct-2507 (4-bit Q4_K_M) as the primary option.
 */

export interface ModelBenchmarks {
  /** 0-100 benchmark score for complex instruction and multi-step reasoning */
  reasoningScore: number;
  /** 0-100 benchmark score for structured tool call accuracy & JSON compliance */
  toolCallingScore: number;
  /** Subjective latency tier: Fast (<1s TTFT), Moderate (1-2s TTFT), Heavy (>2s TTFT) */
  latencyTier: "Fast" | "Moderate" | "Heavy";
  /** Estimated generation speed on mid-tier mobile SoC (tokens/sec) */
  tokensPerSecEst: number;
}

export interface ModelMetadata {
  id: string;
  name: string;
  family: string;
  description: string;
  parameterSize: string;
  quantization: string;
  fileSizeBytes: number;
  fileSizeDisplay: string;
  recommendedRamGb: number;
  downloadUrl: string;
  fileName: string;
  benchmarks: ModelBenchmarks;
  isDefault: boolean;
  isActive: boolean;
}

export const AVAILABLE_MODELS: ModelMetadata[] = [
  {
    id: "qwen3-4b-instruct-2507-q4km",
    name: "Qwen3-4B-Instruct-2507",
    family: "Qwen3",
    description:
      "Flagship 4.0B instruction-tuned model by Qwen, 4-bit medium quantized (Q4_K_M). Exceptional tool-calling precision and multi-turn workflow generation.",
    parameterSize: "4.0B",
    quantization: "Q4_K_M",
    fileSizeBytes: 2_621_440_000, // ~2.45 GB
    fileSizeDisplay: "2.45 GB",
    recommendedRamGb: 4,
    downloadUrl:
      "https://huggingface.co/bartowski/Qwen_Qwen3-4B-Instruct-2507-GGUF/resolve/main/Qwen_Qwen3-4B-Instruct-2507-Q4_K_M.gguf",
    fileName: "qwen3-4b-instruct-2507-q4_k_m.gguf",
    benchmarks: {
      reasoningScore: 89,
      toolCallingScore: 92,
      latencyTier: "Moderate",
      tokensPerSecEst: 8.5,
    },
    isDefault: true,
    isActive: true,
  },
];

export function getDefaultModel(): ModelMetadata {
  return AVAILABLE_MODELS.find((m) => m.isDefault) || AVAILABLE_MODELS[0];
}

export function getModelById(id: string): ModelMetadata | undefined {
  return AVAILABLE_MODELS.find((m) => m.id === id);
}
