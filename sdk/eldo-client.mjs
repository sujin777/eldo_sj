/**
 * ELDO Open-Source Local Control Plane SDK (Zero dependencies · Node 20+).
 *
 * Lets any external AI agent, orchestrator, or CONNECT AI HQ discover and probe
 * a running ELDO desktop browser daemon on 127.0.0.1, inspect live agent spaces,
 * manage routines/approvals with policy guardrails, and subscribe to resilient
 * real-time SSE events (CRLF-safe + Last-Event-ID auto-reconnect).
 *
 * Download ELDO Browser: https://eldobrowser.com
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { homedir } from "node:os";

const RETRYABLE_STATUSES = new Set([408, 429, 502, 503, 504]);

/** Structured error thrown by the ELDO Control Plane SDK. */
export class EldoError extends Error {
  constructor(message, { code = "ELDO_ERROR", status = null, cause = undefined } = {}) {
    super(message, cause !== undefined ? { cause } : undefined);
    this.name = "EldoError";
    this.code = code;
    if (status !== null) this.status = status;
  }
}

function isAlive(pid) {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

function readJsonSafe(file, fallback = null) {
  try {
    return JSON.parse(readFileSync(file, "utf8"));
  } catch {
    return fallback;
  }
}

function readTokenSafe(dir) {
  try {
    return readFileSync(join(dir, "token"), "utf8").trim();
  } catch {
    return "";
  }
}

function sleep(ms, signal) {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(signal.reason || Object.assign(new Error("Aborted"), { name: "AbortError" }));
      return;
    }
    const t = setTimeout(() => {
      signal?.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(t);
      reject(signal.reason || Object.assign(new Error("Aborted"), { name: "AbortError" }));
    };
    signal?.addEventListener("abort", onAbort, { once: true });
  });
}

/** Resolve the ELDO local runtime directory (respects ELDO_HOME / CAB_HOME). */
export function resolveEldoHome(home) {
  return home || process.env.ELDO_HOME || process.env.CAB_HOME || join(homedir(), ".connect-ai", "browser");
}

/** Auto-discover a running local ELDO daemon synchronously without starting anything. */
export function discoverEldo({ home } = {}) {
  const dir = resolveEldoHome(home);
  const run = readJsonSafe(join(dir, "run.json"), null);
  if (!run || !isAlive(run.daemonPid) || !Number.isInteger(run.proxyPort) || run.proxyPort <= 0) {
    return { running: false, home: dir, downloadUrl: "https://eldobrowser.com" };
  }
  const token = readTokenSafe(dir);
  return {
    running: true,
    home: dir,
    port: run.proxyPort,
    mode: run.mode,
    headless: Boolean(run.headless),
    daemonPid: run.daemonPid,
    chromePid: run.chromePid,
    startedAt: run.startedAt,
    baseUrl: `http://127.0.0.1:${run.proxyPort}`,
    hasToken: Boolean(token),
  };
}

/**
 * Verify a local ELDO daemon is actually reachable via HTTP /api/health.
 * Prevents false positives caused by OS PID reuse after an unclean shutdown.
 */
export async function probeEldo({ home, timeout = 3000, token: tokenOverride } = {}) {
  const info = discoverEldo({ home });
  if (!info.running) {
    return { ...info, reachable: false, reason: "NOT_RUNNING" };
  }
  const token = tokenOverride ?? readTokenSafe(info.home);
  if (!token) {
    return { ...info, running: false, reachable: false, hasToken: false, reason: "TOKEN_MISSING" };
  }
  const started = Date.now();
  try {
    const res = await fetch(`${info.baseUrl}/api/health`, {
      method: "GET",
      headers: { "x-cab-token": token, accept: "application/json" },
      signal: AbortSignal.timeout(timeout),
    });
    const latencyMs = Date.now() - started;
    const health = await res.json().catch(() => null);
    if (!res.ok) {
      return {
        ...info,
        running: false,
        reachable: false,
        status: res.status,
        latencyMs,
        reason: res.status === 401 || res.status === 403 ? "UNAUTHORIZED" : "HTTP_ERROR",
      };
    }
    return { ...info, reachable: true, latencyMs, health };
  } catch (err) {
    return {
      ...info,
      running: false,
      reachable: false,
      latencyMs: Date.now() - started,
      reason: err?.name === "TimeoutError" ? "TIMEOUT" : "UNREACHABLE",
    };
  }
}

function normalizeMethod(method) {
  return String(method || "GET").toUpperCase();
}

function assertPolicy(policy, method, path, body) {
  if (!policy) return;
  const upper = normalizeMethod(method);
  if (policy.readOnly && upper !== "GET" && upper !== "HEAD") {
    throw new EldoError(`ELDO_POLICY_DENIED: readOnly policy blocks ${upper} ${path}`, {
      code: "ELDO_POLICY_DENIED",
    });
  }
  if (Array.isArray(policy.blockedPaths) && policy.blockedPaths.some((p) => path.startsWith(p))) {
    throw new EldoError(`ELDO_POLICY_DENIED: path "${path}" is blocked by client policy`, {
      code: "ELDO_POLICY_DENIED",
    });
  }
  if (typeof policy.onBeforeRequest === "function") {
    const decision = policy.onBeforeRequest({ method: upper, path, body });
    if (decision === false) {
      throw new EldoError(`ELDO_POLICY_DENIED: request ${upper} ${path} rejected by policy hook`, {
        code: "ELDO_POLICY_DENIED",
      });
    }
  }
}

/**
 * Create a lightweight, automation-grade HTTP + SSE client bound to the local ELDO daemon.
 *
 * Options:
 * - home: custom ELDO_HOME directory
 * - timeout: per-request timeout in ms (default 8000)
 * - token: optional scoped token override instead of reading <home>/token
 * - retries: max retry attempts for transient GET errors (default 2)
 * - retryDelayMs: base backoff delay in ms (default 250)
 * - policy: { readOnly?: boolean, blockedPaths?: string[], onBeforeRequest?: fn }
 * - onTrace: optional callback receiving sanitized timing/status telemetry per request
 */
export function createEldoClient({
  home,
  timeout = 8000,
  token: tokenOverride,
  retries = 2,
  retryDelayMs = 250,
  policy = null,
  onTrace = null,
} = {}) {
  const dir = resolveEldoHome(home);

  function conn() {
    const run = readJsonSafe(join(dir, "run.json"), null);
    if (!run || !isAlive(run.daemonPid) || !Number.isInteger(run.proxyPort) || run.proxyPort <= 0) {
      throw new EldoError("ELDO_NOT_RUNNING: Start ELDO Browser first (https://eldobrowser.com)", {
        code: "ELDO_NOT_RUNNING",
      });
    }
    const token = tokenOverride !== undefined ? String(tokenOverride).trim() : readTokenSafe(dir);
    if (!token) {
      throw new EldoError(`ELDO_TOKEN_MISSING: Auth token missing or unreadable in ${join(dir, "token")}`, {
        code: "ELDO_TOKEN_MISSING",
      });
    }
    return { baseUrl: `http://127.0.0.1:${run.proxyPort}`, token, run };
  }

  async function req(method, path, body, opts = {}) {
    const upper = normalizeMethod(method);
    assertPolicy(policy, upper, path, body);

    const reqTimeout = opts.timeout ?? timeout;
    const maxRetries = upper === "GET" ? Math.max(0, opts.retries ?? retries) : 0;

    let lastErr;
    for (let attempt = 0; attempt <= maxRetries; attempt++) {
      const { baseUrl, token } = conn();
      const headers = { "x-cab-token": token, accept: "application/json" };
      const signals = [AbortSignal.timeout(reqTimeout)];
      if (opts.signal) signals.push(opts.signal);
      const signal = signals.length > 1 && typeof AbortSignal.any === "function"
        ? AbortSignal.any(signals)
        : signals[0];

      const init = { method: upper, headers, signal };
      if (body !== undefined) {
        headers["content-type"] = "application/json";
        init.body = JSON.stringify(body);
      }

      const started = Date.now();
      try {
        const res = await fetch(`${baseUrl}${path}`, init);
        const data = await res.json().catch(() => ({ ok: false, error: `HTTP ${res.status}` }));
        const latencyMs = Date.now() - started;

        if (typeof onTrace === "function") {
          onTrace({ method: upper, path, status: res.status, ok: res.ok, latencyMs, attempt });
        }

        if (!res.ok) {
          const err = new EldoError(data.error || `HTTP ${res.status}`, {
            code: res.status === 401 || res.status === 403 ? "ELDO_UNAUTHORIZED" : "ELDO_HTTP_ERROR",
            status: res.status,
          });
          if (attempt < maxRetries && RETRYABLE_STATUSES.has(res.status)) {
            lastErr = err;
            await sleep(retryDelayMs * (2 ** attempt), opts.signal);
            continue;
          }
          throw err;
        }
        return data;
      } catch (err) {
        if (err instanceof EldoError) throw err;
        const latencyMs = Date.now() - started;
        if (typeof onTrace === "function") {
          onTrace({ method: upper, path, status: null, ok: false, latencyMs, attempt, error: err?.name || "Error" });
        }
        if (opts.signal?.aborted || err?.name === "AbortError") throw err;
        const wrapped = new EldoError(
          err?.name === "TimeoutError"
            ? `ELDO_TIMEOUT: ${upper} ${path} timed out after ${reqTimeout}ms`
            : `ELDO_NETWORK_ERROR: ${err?.message || String(err)}`,
          {
            code: err?.name === "TimeoutError" ? "ELDO_TIMEOUT" : "ELDO_NETWORK_ERROR",
            cause: err,
          },
        );
        if (attempt < maxRetries) {
          lastErr = wrapped;
          await sleep(retryDelayMs * (2 ** attempt), opts.signal);
          continue;
        }
        throw wrapped;
      }
    }
    throw lastErr;
  }

  /**
   * Subscribe to real-time SSE events (snapshot, spaces, routines, approvals, bridge).
   * Handles both LF and CRLF frames, tracks Last-Event-ID, and supports optional auto-reconnect.
   */
  async function subscribe(
    onEvent,
    { signal, onError, reconnect = false, retryDelayMs: sseRetryDelay = 500, maxRetries = 5, lastEventId: initialId = "" } = {},
  ) {
    let closed = false;
    let activeReader = null;
    let lastEventId = initialId;
    let attempt = 0;

    async function connectOnce() {
      const { baseUrl, token } = conn();
      const headers = { "x-cab-token": token, accept: "text/event-stream" };
      if (lastEventId) headers["last-event-id"] = lastEventId;

      const res = await fetch(`${baseUrl}/api/events`, { headers, signal });
      if (!res.ok || !res.body) {
        throw new EldoError(`ELDO_SSE: HTTP ${res.status}`, {
          code: res.status === 401 || res.status === 403 ? "ELDO_UNAUTHORIZED" : "ELDO_SSE_ERROR",
          status: res.status,
        });
      }
      return res.body.getReader();
    }

    function dispatchFrame(raw) {
      const normalized = raw.replace(/\r\n/g, "\n").replace(/\r/g, "\n");
      if (!normalized.trim()) return;
      let event = "message";
      let id = null;
      const dataLines = [];
      for (const line of normalized.split("\n")) {
        if (!line || line.startsWith(":")) continue;
        if (line.startsWith("event:")) event = line.slice(6).trim();
        else if (line.startsWith("id:")) id = line.slice(3).trim();
        else if (line.startsWith("data:")) {
          const val = line.slice(5);
          dataLines.push(val.startsWith(" ") ? val.slice(1) : val);
        }
      }
      if (id !== null) lastEventId = id;
      if (!dataLines.length) return;
      let data = dataLines.join("\n");
      try {
        data = JSON.parse(data);
      } catch {}
      onEvent({ event, data, id: id ?? (lastEventId || undefined) });
    }

    activeReader = await connectOnce();

    const loop = (async () => {
      const dec = new TextDecoder();
      while (!closed && !signal?.aborted) {
        let buf = "";
        try {
          for (;;) {
            const { done, value } = await activeReader.read();
            if (done) break;
            buf += dec.decode(value, { stream: true }).replace(/\r\n/g, "\n");
            let idx;
            while ((idx = buf.indexOf("\n\n")) >= 0) {
              const raw = buf.slice(0, idx);
              buf = buf.slice(idx + 2);
              dispatchFrame(raw);
            }
          }
          if (buf.trim()) dispatchFrame(buf);
          if (closed || signal?.aborted || !reconnect) break;
        } catch (err) {
          if (closed || signal?.aborted || err?.name === "AbortError") break;
          if (!reconnect || attempt >= maxRetries) {
            if (typeof onError === "function") {
              onError(err);
              break;
            }
            throw err;
          }
          if (typeof onError === "function") onError(err);
        }

        if (!reconnect || attempt >= maxRetries || closed || signal?.aborted) break;
        attempt++;
        try {
          await sleep(sseRetryDelay * (2 ** (attempt - 1)), signal);
          activeReader = await connectOnce();
          attempt = 0;
        } catch (err) {
          if (closed || signal?.aborted || err?.name === "AbortError") break;
          if (attempt >= maxRetries) {
            if (typeof onError === "function") {
              onError(err);
              break;
            }
            throw err;
          }
          if (typeof onError === "function") onError(err);
        }
      }
    })();

    // Prevent unhandled rejection if caller only listens via onError or closes early
    if (typeof onError === "function") {
      loop.catch(() => {});
    }

    return {
      close: () => {
        closed = true;
        return activeReader?.cancel().catch(() => {}) ?? Promise.resolve();
      },
      getLastEventId: () => lastEventId,
      done: loop,
    };
  }

  /** Wait until ELDO browser daemon is running and /api/health responds cleanly. */
  async function waitForReady({ timeoutMs = 15000, intervalMs = 300, signal } = {}) {
    const deadline = Date.now() + timeoutMs;
    let lastProbe = null;
    while (Date.now() <= deadline) {
      lastProbe = await probeEldo({ home: dir, timeout: Math.min(timeout, Math.max(500, deadline - Date.now())), token: tokenOverride });
      if (lastProbe.reachable) return lastProbe;
      if (Date.now() + intervalMs > deadline) break;
      await sleep(intervalMs, signal);
    }
    throw new EldoError(`ELDO_TIMEOUT: ELDO Browser did not become ready within ${timeoutMs}ms (${lastProbe?.reason || "NOT_RUNNING"})`, {
      code: "ELDO_TIMEOUT",
    });
  }

  /** Poll until a human-in-the-loop approval is resolved (approved/rejected/removed). */
  async function waitForApproval(id, { timeoutMs = 120000, pollIntervalMs = 500, signal } = {}) {
    const deadline = Date.now() + timeoutMs;
    const targetId = String(id);
    while (Date.now() <= deadline) {
      const res = await req("GET", "/api/approvals", undefined, { signal });
      const list = Array.isArray(res) ? res : (res.approvals || []);
      const found = list.find((a) => String(a.id) === targetId);
      if (!found) return { id: targetId, resolved: true, approval: null };
      if (found.status && found.status !== "pending") {
        return { id: targetId, resolved: true, status: found.status, approval: found };
      }
      if (Date.now() + pollIntervalMs > deadline) break;
      await sleep(pollIntervalMs, signal);
    }
    throw new EldoError(`ELDO_TIMEOUT: Approval "${targetId}" remained pending after ${timeoutMs}ms`, {
      code: "ELDO_TIMEOUT",
    });
  }

  return {
    discover: () => discoverEldo({ home: dir }),
    probe: (opts) => probeEldo({ home: dir, token: tokenOverride, ...opts }),
    waitForReady,
    waitForApproval,
    health: () => req("GET", "/api/health"),
    crew: () => req("GET", "/api/crew"),
    spaces: () => req("GET", "/api/spaces"),
    frontSpace: (id) => req("POST", `/api/spaces/${Number(id)}/front`),
    forgetSpace: (id) => req("POST", `/api/spaces/${Number(id)}/forget`),
    routines: () => req("GET", "/api/routines"),
    createRoutine: (spec) => req("POST", "/api/routines", spec),
    runRoutine: (id) => req("POST", `/api/routines/${encodeURIComponent(id)}/run`),
    pauseRoutine: (id) => req("POST", `/api/routines/${encodeURIComponent(id)}/pause`),
    resumeRoutine: (id) => req("POST", `/api/routines/${encodeURIComponent(id)}/resume`),
    deleteRoutine: (id) => req("DELETE", `/api/routines/${encodeURIComponent(id)}`),
    approvals: () => req("GET", "/api/approvals"),
    answerApproval: (id, ok) => req("POST", `/api/approvals/${encodeURIComponent(id)}`, { ok: Boolean(ok) }),
    audit: (limit = 30) => req("GET", `/api/audit?limit=${Number(limit) || 30}`),
    subscribe,
  };
}
