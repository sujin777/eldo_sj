/** TypeScript declarations for ELDO 21-Platform Monetization Benchmark */

export type BenchmarkOutcome = "PASS" | "HANDOFF_LOGIN" | "BLOCKED_CHALLENGE" | "ERROR";

export interface BenchmarkPlatformSpec {
  id: string;
  category: "ecommerce" | "creator" | "b2b";
  categoryKo: string;
  name: string;
  nameKo: string;
  url: string;
  requiresLogin: boolean;
  hintKo: string;
}

export interface BenchmarkPlatformResult {
  id: string;
  category: string;
  categoryKo: string;
  name: string;
  nameKo: string;
  url: string;
  finalUrl: string | null;
  title: string;
  textLength: number;
  linkCount: number;
  ms: number | null;
  outcome: BenchmarkOutcome;
  reason: string;
}

export interface BenchmarkReport {
  ok: boolean;
  startedAt: string;
  durationMs: number;
  browserMode?: string;
  bridgeConnected: boolean;
  counts: {
    total: number;
    pass: number;
    handoffLogin: number;
    blockedChallenge: number;
    error: number;
  };
  results: BenchmarkPlatformResult[];
}

export function listBenchmarkPlatforms(opts?: { category?: string | null; ids?: string[] | null }): BenchmarkPlatformSpec[];
export function classifyBenchmarkPage(
  obs: { url?: string; title?: string; textPreview?: string; textLength?: number; linkCount?: number; error?: string | null },
  spec?: Partial<BenchmarkPlatformSpec>,
): { outcome: BenchmarkOutcome; reason: string };
export function formatBenchmarkMarkdown(report: BenchmarkReport): string;
export function runLiveBenchmark(opts?: {
  home?: string;
  connectAiHome?: string;
  category?: string | null;
  ids?: string[] | null;
  mode?: "ext" | "cdp";
  waitMs?: number;
  onProgress?: ((entry: BenchmarkPlatformResult, done: number, total: number) => void) | null;
}): Promise<BenchmarkReport>;
