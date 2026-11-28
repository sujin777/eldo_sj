/** TypeScript declarations for eldo-ai Control Plane SDK */

export type EldoErrorCode =
  | "ELDO_ERROR"
  | "ELDO_NOT_RUNNING"
  | "ELDO_TOKEN_MISSING"
  | "ELDO_UNAUTHORIZED"
  | "ELDO_HTTP_ERROR"
  | "ELDO_TIMEOUT"
  | "ELDO_NETWORK_ERROR"
  | "ELDO_POLICY_DENIED"
  | "ELDO_SSE_ERROR";

export class EldoError extends Error {
  code: EldoErrorCode;
  status?: number;
  constructor(message: string, opts?: { code?: EldoErrorCode; status?: number | null; cause?: unknown });
}

export interface EldoDiscoveryRunning {
  running: true;
  home: string;
  port: number;
  mode?: string;
  headless: boolean;
  daemonPid: number;
  chromePid?: number;
  startedAt?: string;
  baseUrl: string;
  hasToken: boolean;
}

export interface EldoDiscoveryStopped {
  running: false;
  home: string;
  downloadUrl: string;
}

export type EldoDiscoveryResult = EldoDiscoveryRunning | EldoDiscoveryStopped;

export interface EldoProbeResult {
  running: boolean;
  reachable: boolean;
  home: string;
  port?: number;
  mode?: string;
  headless?: boolean;
  daemonPid?: number;
  chromePid?: number;
  startedAt?: string;
  baseUrl?: string;
  hasToken?: boolean;
  downloadUrl?: string;
  latencyMs?: number;
  status?: number;
  health?: Record<string, unknown> | null;
  reason?: "NOT_RUNNING" | "TOKEN_MISSING" | "UNAUTHORIZED" | "HTTP_ERROR" | "TIMEOUT" | "UNREACHABLE";
}

export interface EldoClientPolicy {
  readOnly?: boolean;
  blockedPaths?: string[];
  onBeforeRequest?: (ctx: { method: string; path: string; body?: unknown }) => boolean | void;
}

export interface EldoTraceEvent {
  method: string;
  path: string;
  status: number | null;
  ok: boolean;
  latencyMs: number;
  attempt: number;
  error?: string;
}

export interface EldoClientOptions {
  home?: string;
  timeout?: number;
  token?: string;
  retries?: number;
  retryDelayMs?: number;
  policy?: EldoClientPolicy | null;
  onTrace?: ((event: EldoTraceEvent) => void) | null;
}

export interface EldoSseEvent<T = unknown> {
  event: string;
  data: T;
  id?: string;
}

export interface EldoSubscribeOptions {
  signal?: AbortSignal;
  onError?: (err: unknown) => void;
  reconnect?: boolean;
  retryDelayMs?: number;
  maxRetries?: number;
  lastEventId?: string;
}

export interface EldoSubscription {
  close: () => Promise<void>;
  getLastEventId: () => string;
  done: Promise<void>;
}

export interface EldoApprovalWaitResult {
  id: string;
  resolved: boolean;
  status?: string;
  approval: Record<string, unknown> | null;
}

export interface EldoClient {
  discover(): EldoDiscoveryResult;
  probe(opts?: { timeout?: number }): Promise<EldoProbeResult>;
  waitForReady(opts?: { timeoutMs?: number; intervalMs?: number; signal?: AbortSignal }): Promise<EldoProbeResult>;
  waitForApproval(
    id: string | number,
    opts?: { timeoutMs?: number; pollIntervalMs?: number; signal?: AbortSignal },
  ): Promise<EldoApprovalWaitResult>;
  health(): Promise<Record<string, unknown>>;
  crew(): Promise<Record<string, unknown>>;
  spaces(): Promise<Record<string, unknown>>;
  frontSpace(id: number | string): Promise<Record<string, unknown>>;
  forgetSpace(id: number | string): Promise<Record<string, unknown>>;
  routines(): Promise<Record<string, unknown>>;
  createRoutine(spec: Record<string, unknown>): Promise<Record<string, unknown>>;
  runRoutine(id: string): Promise<Record<string, unknown>>;
  pauseRoutine(id: string): Promise<Record<string, unknown>>;
  resumeRoutine(id: string): Promise<Record<string, unknown>>;
  deleteRoutine(id: string): Promise<Record<string, unknown>>;
  approvals(): Promise<Record<string, unknown>>;
  answerApproval(id: string, ok: boolean): Promise<Record<string, unknown>>;
  audit(limit?: number): Promise<Record<string, unknown>>;
  subscribe(onEvent: (ev: EldoSseEvent) => void, opts?: EldoSubscribeOptions): Promise<EldoSubscription>;
}

export function resolveEldoHome(home?: string): string;
export function discoverEldo(opts?: { home?: string }): EldoDiscoveryResult;
export function probeEldo(opts?: { home?: string; timeout?: number; token?: string }): Promise<EldoProbeResult>;
export function createEldoClient(opts?: EldoClientOptions): EldoClient;
