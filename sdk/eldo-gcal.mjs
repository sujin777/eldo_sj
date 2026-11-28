/**
 * ELDO Bidirectional Google Calendar API v3 Client & Local Sync
 * Zero external npm dependencies · Node.js 20+
 *
 * Connects directly to Google Calendar REST API v3 using OAuth 2.0 tokens stored locally
 * at `~/.connect-ai/assistant/google-calendar-auth.json` (0600, preserved across reinstalls)
 * or `GOOGLE_CALENDAR_ACCESS_TOKEN` env var.
 *
 * Supports:
 *   - 1-command local loopback OAuth 2.0 flow (`startGoogleCalendarOAuthFlow`)
 *   - Automatic access_token refresh via refresh_token
 *   - Bidirectional CRUD: list / create / update / delete Google Calendar events
 *   - Two-way sync between Google Calendar (`primary`) and ELDO local `calendar.json`
 */
import http from "node:http";
import { existsSync, readFileSync, writeFileSync, chmodSync, unlinkSync } from "node:fs";
import { join } from "node:path";
import { randomBytes } from "node:crypto";
import { ensureAssistantWorkspace } from "./eldo-assistant.mjs";

const GCAL_API_BASE = "https://www.googleapis.com/calendar/v3";
const GOOGLE_OAUTH_AUTH_URL = "https://accounts.google.com/o/oauth2/v2/auth";
const GOOGLE_OAUTH_TOKEN_URL = "https://oauth2.googleapis.com/token";
const GCAL_SCOPE = "https://www.googleapis.com/auth/calendar.events";

function readJsonSafe(file, fallback = null) {
  try {
    return JSON.parse(readFileSync(file, "utf8"));
  } catch {
    return fallback;
  }
}

export function resolveGoogleCalendarAuthFile(opts = {}) {
  const ws = ensureAssistantWorkspace(opts);
  return join(ws.dir, "google-calendar-auth.json");
}

export function loadGoogleCalendarAuth(opts = {}) {
  const file = resolveGoogleCalendarAuthFile(opts);
  const saved = readJsonSafe(file, {}) || {};
  const envAccessToken = process.env.GOOGLE_CALENDAR_ACCESS_TOKEN || "";
  const clientId = saved.clientId || process.env.GOOGLE_CLIENT_ID || process.env.GOOGLE_OAUTH_CLIENT_ID || "";
  const clientSecret = saved.clientSecret || process.env.GOOGLE_CLIENT_SECRET || process.env.GOOGLE_OAUTH_CLIENT_SECRET || "";
  return {
    file,
    clientId,
    clientSecret,
    accessToken: saved.accessToken || envAccessToken || "",
    refreshToken: saved.refreshToken || process.env.GOOGLE_CALENDAR_REFRESH_TOKEN || "",
    expiresAt: saved.expiresAt || 0,
    calendarId: saved.calendarId || process.env.GOOGLE_CALENDAR_ID || "primary",
    email: saved.email || "",
    connectedAt: saved.connectedAt || null,
  };
}

export function saveGoogleCalendarAuth(patch = {}, opts = {}) {
  const file = resolveGoogleCalendarAuthFile(opts);
  const current = readJsonSafe(file, {}) || {};
  const next = { ...current, ...patch, updatedAt: new Date().toISOString() };
  writeFileSync(file, JSON.stringify(next, null, 2) + "\n", "utf8");
  try {
    chmodSync(file, 0o600);
  } catch {}
  return next;
}

export function disconnectGoogleCalendar(opts = {}) {
  const file = resolveGoogleCalendarAuthFile(opts);
  if (existsSync(file)) unlinkSync(file);
  return { ok: true, connected: false };
}

export function getGoogleCalendarStatus(opts = {}) {
  const auth = loadGoogleCalendarAuth(opts);
  const connected = Boolean(auth.accessToken || auth.refreshToken);
  return {
    ok: true,
    connected,
    hasOAuthClient: Boolean(auth.clientId && auth.clientSecret),
    calendarId: auth.calendarId,
    email: auth.email || null,
    expiresAt: auth.expiresAt || null,
    connectedAt: auth.connectedAt || null,
    authFile: auth.file,
  };
}

async function getValidAccessToken(opts = {}) {
  const auth = loadGoogleCalendarAuth(opts);
  if (!auth.accessToken && !auth.refreshToken) {
    throw new Error("Google Calendar is not connected. Run `eldo calendar connect` or set GOOGLE_CALENDAR_ACCESS_TOKEN.");
  }
  const now = Date.now();
  const stillValid = auth.accessToken && (!auth.expiresAt || now < auth.expiresAt - 60000);
  if (stillValid) return { token: auth.accessToken, calendarId: auth.calendarId };

  if (!auth.refreshToken || !auth.clientId || !auth.clientSecret) {
    if (auth.accessToken) return { token: auth.accessToken, calendarId: auth.calendarId };
    throw new Error("Google Calendar token expired and refresh_token/client credentials are missing.");
  }

  const fetchImpl = opts.fetchImpl || fetch;
  const body = new URLSearchParams({
    client_id: auth.clientId,
    client_secret: auth.clientSecret,
    refresh_token: auth.refreshToken,
    grant_type: "refresh_token",
  });
  const res = await fetchImpl(GOOGLE_OAUTH_TOKEN_URL, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: body.toString(),
    signal: AbortSignal.timeout(15000),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.access_token) {
    throw new Error(data.error_description || data.error || `Google token refresh failed (${res.status})`);
  }
  const expiresAt = Date.now() + Number(data.expires_in || 3600) * 1000;
  saveGoogleCalendarAuth({ accessToken: data.access_token, expiresAt }, opts);
  return { token: data.access_token, calendarId: auth.calendarId };
}

async function gcalRequest(path, { method = "GET", body = null, query = null, ...opts } = {}) {
  const { token, calendarId } = await getValidAccessToken(opts);
  const apiBase = opts.apiBase || GCAL_API_BASE;
  const fetchImpl = opts.fetchImpl || fetch;
  const url = new URL(`${apiBase}${path.replace("{calendarId}", encodeURIComponent(calendarId))}`);
  if (query) {
    for (const [k, v] of Object.entries(query)) {
      if (v !== undefined && v !== null && v !== "") url.searchParams.set(k, String(v));
    }
  }
  const headers = { authorization: `Bearer ${token}` };
  if (body) headers["content-type"] = "application/json";
  const res = await fetchImpl(url.toString(), {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(20000),
  });
  if (res.status === 204) return { ok: true };
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data?.error?.message || `Google Calendar API HTTP ${res.status}`);
  }
  return data;
}

function pad2(n) {
  return String(n).padStart(2, "0");
}

function toGoogleEventPayload(ev, timeZone = "Asia/Seoul") {
  const payload = {
    summary: ev.title || "ELDO 일정",
    location: ev.location || undefined,
    description: ev.notes || undefined,
  };
  if (ev.startTime && /^\d{2}:\d{2}$/.test(ev.startTime)) {
    const startIso = `${ev.date}T${ev.startTime}:00+09:00`;
    let endTime = ev.endTime;
    if (!endTime || !/^\d{2}:\d{2}$/.test(endTime)) {
      const [h, m] = ev.startTime.split(":").map(Number);
      endTime = `${pad2((h + 1) % 24)}:${pad2(m)}`;
    }
    const endIso = `${ev.date}T${endTime}:00+09:00`;
    payload.start = { dateTime: startIso, timeZone };
    payload.end = { dateTime: endIso, timeZone };
  } else {
    payload.start = { date: ev.date };
    payload.end = { date: ev.date };
  }
  return payload;
}

function fromGoogleEvent(item) {
  const startRaw = item?.start?.dateTime || item?.start?.date || "";
  const endRaw = item?.end?.dateTime || item?.end?.date || "";
  const date = startRaw.slice(0, 10);
  const startTime = startRaw.includes("T") ? startRaw.slice(11, 16) : "";
  const endTime = endRaw.includes("T") ? endRaw.slice(11, 16) : "";
  return {
    googleEventId: item.id,
    title: item.summary || "(제목 없음)",
    date,
    startTime,
    endTime,
    location: item.location || "",
    notes: item.description || "",
    htmlLink: item.htmlLink || "",
    source: "google-calendar",
  };
}

export async function listGoogleCalendarEvents({ timeMin, timeMax, q, maxResults = 50, ...opts } = {}) {
  const minIso = timeMin || new Date(Date.now() - 24 * 3600 * 1000).toISOString();
  const data = await gcalRequest("/calendars/{calendarId}/events", {
    query: {
      singleEvents: "true",
      orderBy: "startTime",
      timeMin: minIso,
      timeMax,
      q,
      maxResults,
    },
    ...opts,
  });
  const items = Array.isArray(data.items) ? data.items : [];
  return {
    ok: true,
    count: items.length,
    events: items.map(fromGoogleEvent),
  };
}

export async function createGoogleCalendarEvent(event, opts = {}) {
  const created = await gcalRequest("/calendars/{calendarId}/events", {
    method: "POST",
    body: toGoogleEventPayload(event),
    ...opts,
  });
  return { ok: true, googleEventId: created.id, htmlLink: created.htmlLink || "", event: fromGoogleEvent(created) };
}

export async function updateGoogleCalendarEvent(googleEventId, patch, opts = {}) {
  const updated = await gcalRequest(`/calendars/{calendarId}/events/${encodeURIComponent(googleEventId)}`, {
    method: "PATCH",
    body: toGoogleEventPayload(patch),
    ...opts,
  });
  return { ok: true, googleEventId: updated.id, event: fromGoogleEvent(updated) };
}

export async function deleteGoogleCalendarEvent(googleEventId, opts = {}) {
  await gcalRequest(`/calendars/{calendarId}/events/${encodeURIComponent(googleEventId)}`, {
    method: "DELETE",
    ...opts,
  });
  return { ok: true, deleted: googleEventId };
}

/**
 * Start a local loopback OAuth 2.0 flow to authorize Google Calendar access once.
 * Returns `{ authUrl, waitForCode() }` so CLI or browser UI can open `authUrl` in ELDO.
 */
export async function startGoogleCalendarOAuthFlow({ clientId, clientSecret, port = 0, ...opts } = {}) {
  const auth = loadGoogleCalendarAuth(opts);
  const cid = clientId || auth.clientId;
  const csec = clientSecret || auth.clientSecret;
  if (!cid || !csec) {
    throw new Error("GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET are required for Google Calendar OAuth.");
  }

  const state = randomBytes(16).toString("hex");
  let resolveFlow;
  let rejectFlow;
  const donePromise = new Promise((res, rej) => {
    resolveFlow = res;
    rejectFlow = rej;
  });

  const server = http.createServer(async (req, res) => {
    try {
      const u = new URL(req.url || "/", "http://127.0.0.1");
      if (u.pathname !== "/oauth2callback") {
        res.writeHead(404);
        res.end("Not found");
        return;
      }
      if (u.searchParams.get("state") !== state) {
        res.writeHead(400);
        res.end("State mismatch");
        return;
      }
      const code = u.searchParams.get("code");
      if (!code) {
        const err = u.searchParams.get("error") || "missing_code";
        res.writeHead(400, { "content-type": "text/html; charset=utf-8" });
        res.end(`<h3>Google Calendar 연결 취소됨 (${err})</h3>`);
        server.close();
        rejectFlow(new Error(`Google OAuth error: ${err}`));
        return;
      }

      const redirectUri = `http://127.0.0.1:${server.address().port}/oauth2callback`;
      const tokenRes = await fetch(GOOGLE_OAUTH_TOKEN_URL, {
        method: "POST",
        headers: { "content-type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({
          code,
          client_id: cid,
          client_secret: csec,
          redirect_uri: redirectUri,
          grant_type: "authorization_code",
        }).toString(),
      });
      const tokenData = await tokenRes.json().catch(() => ({}));
      if (!tokenRes.ok || !tokenData.access_token) {
        throw new Error(tokenData.error_description || tokenData.error || "Token exchange failed");
      }

      const saved = saveGoogleCalendarAuth(
        {
          clientId: cid,
          clientSecret: csec,
          accessToken: tokenData.access_token,
          refreshToken: tokenData.refresh_token || auth.refreshToken || "",
          expiresAt: Date.now() + Number(tokenData.expires_in || 3600) * 1000,
          connectedAt: new Date().toISOString(),
        },
        opts,
      );

      res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
      res.end("<h2>✅ ELDO Google 캘린더 양방향 연동이 완료되었습니다! 이 창을 닫아도 됩니다.</h2>");
      server.close();
      resolveFlow({ ok: true, connected: true, auth: saved });
    } catch (err) {
      res.writeHead(500, { "content-type": "text/plain; charset=utf-8" });
      res.end(err.message);
      server.close();
      rejectFlow(err);
    }
  });

  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, "127.0.0.1", () => {
      server.removeListener("error", reject);
      resolve();
    });
  });

  const actualPort = server.address().port;
  const redirectUri = `http://127.0.0.1:${actualPort}/oauth2callback`;
  const params = new URLSearchParams({
    client_id: cid,
    redirect_uri: redirectUri,
    response_type: "code",
    scope: GCAL_SCOPE,
    access_type: "offline",
    prompt: "consent",
    state,
  });

  return {
    authUrl: `${GOOGLE_OAUTH_AUTH_URL}?${params.toString()}`,
    redirectUri,
    waitForCompletion: () => donePromise,
    close: () => server.close(),
  };
}
