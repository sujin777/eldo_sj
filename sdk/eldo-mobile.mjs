/**
 * ELDO Mobile Web Workbench & Smartphone Remote Control Server (HTTP / HTTPS PWA)
 * Inspired by HKUDS/nanobot Mobile WebUI + Remote Pairing · Zero npm dependencies · Node.js 20+
 *
 * Modularized static UI (`assets/mobile-ui/`), optional HTTPS (`--https`) for smartphone
 * Wi-Fi microphone (`getUserMedia`) & PWA support, and optional auto-managed SpeechBrain
 * (ECAPA-TDNN) FastAPI microservice lifecycle.
 */
import http from "node:http";
import https from "node:https";
import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { randomBytes, timingSafeEqual } from "node:crypto";
import { networkInterfaces } from "node:os";
import { probeEldo, createEldoClient } from "./eldo-client.mjs";
import { startBrowser, stopBrowser } from "./eldo-browser.mjs";
import { checkAuthStatus, loginService, listProfiles, useProfile, detectLiveGoogleAccount } from "./eldo-auth.mjs";
import {
  ensureAssistantWorkspace,
  loadAssistantConfig,
  saveAssistantConfig,
  appendMemory,
  searchMemory,
  listTopics,
  readSession,
  listSchedules,
  addSchedule,
  searchEldoBookmarks,
  loadAssistantTools,
  runAssistantTurn,
} from "./eldo-assistant.mjs";
import {
  getVoiceGuardStatus,
  saveVoiceGuardConfig,
  enrollOwnerVoice,
  resetOwnerVoice,
  verifyAndExecuteVoiceCommand,
  issueVoiceChallenge,
  startVoiceGuardService,
  listCalendarEvents,
  addCalendarEvent,
  updateCalendarEvent,
  deleteCalendarEvent,
  exportCalendarIcs,
  syncCalendarWithGoogle,
} from "./eldo-voice.mjs";
import { getGoogleCalendarStatus, disconnectGoogleCalendar, updateGoogleCalendarEvent } from "./eldo-gcal.mjs";
import { ensureLocalTlsCert } from "./eldo-tls.mjs";
import { startTailscaleServe, startCloudflareTunnel } from "./eldo-tunnel.mjs";

const __dirname = dirname(fileURLToPath(import.meta.url));
const MOBILE_UI_DIR = resolve(__dirname, "..", "assets", "mobile-ui");

const STATIC_ASSETS = {
  "/assets/styles.css": { file: "styles.css", type: "text/css; charset=utf-8" },
  "/assets/app.js": { file: "app.js", type: "application/javascript; charset=utf-8" },
  "/assets/pcm-worklet.js": { file: "pcm-worklet.js", type: "application/javascript; charset=utf-8" },
};

const staticAssetCache = new Map();
function readStaticAsset(file) {
  let buf = staticAssetCache.get(file);
  if (!buf) {
    buf = readFileSync(join(MOBILE_UI_DIR, file));
    staticAssetCache.set(file, buf);
  }
  return buf;
}

function safeEq(a, b) {
  if (!a || !b) return false;
  const x = Buffer.from(String(a));
  const y = Buffer.from(String(b));
  return x.length === y.length && timingSafeEqual(x, y);
}

/** Return non-internal IPv4 addresses on this machine for smartphone LAN pairing. */
export function getLanAddresses() {
  const out = [];
  const ifaces = networkInterfaces();
  for (const [name, entries] of Object.entries(ifaces)) {
    for (const info of entries || []) {
      if (info.family === "IPv4" && !info.internal) {
        out.push({ interface: name, address: info.address });
      }
    }
  }
  return out;
}

function parseCookies(header = "") {
  const map = {};
  for (const part of String(header).split(";")) {
    const idx = part.indexOf("=");
    if (idx > 0) {
      map[part.slice(0, idx).trim()] = decodeURIComponent(part.slice(idx + 1).trim());
    }
  }
  return map;
}

async function readJsonBody(req, maxBytes = 256 * 1024) {
  const chunks = [];
  let total = 0;
  for await (const chunk of req) {
    total += chunk.length;
    if (total > maxBytes) throw new Error("Request body too large");
    chunks.push(chunk);
  }
  if (!chunks.length) return {};
  return JSON.parse(Buffer.concat(chunks).toString("utf8"));
}

const MANIFEST_JSON = JSON.stringify(
  {
    name: "ELDO AI Assistant & Voice Guard",
    short_name: "ELDO AI",
    start_url: "/",
    display: "standalone",
    background_color: "#0b0a09",
    theme_color: "#d6892a",
    orientation: "portrait-primary",
    icons: [],
  },
  null,
  2,
);

/**
 * Start the ELDO Mobile Web Workbench & Smartphone Remote Server (HTTP or HTTPS).
 */
export async function startMobileServer({
  host = "0.0.0.0",
  port = 8765,
  https: enableHttps = false,
  tlsCert = null,
  tlsKey = null,
  tunnel = null,
  autoVoiceService = false,
  voicePort = 8766,
  home,
  connectAiHome,
  assistantHome,
  voiceDir,
  voiceVerifierOverride = null,
  voiceGeminiOverride = null,
  token: customToken = null,
  pin: customPin = null,
} = {}) {
  const ws = ensureAssistantWorkspace({ assistantHome, connectAiHome });
  const token = customToken || randomBytes(24).toString("hex");
  const pin = customPin || String(100000 + (randomBytes(4).readUInt32BE(0) % 900000));
  const lanIps = getLanAddresses();

  let tlsInfo = null;
  if (enableHttps) {
    tlsInfo = ensureLocalTlsCert({
      certPath: tlsCert,
      keyPath: tlsKey,
      lanIps,
      assistantHome: ws.dir,
      connectAiHome,
    });
  }

  let voiceServiceHandle = null;
  if (autoVoiceService) {
    try {
      voiceServiceHandle = await startVoiceGuardService({
        host: "127.0.0.1",
        port: voicePort,
        voiceDir,
        assistantHome: ws.dir,
        connectAiHome,
        readyTimeoutMs: 12000,
      });
    } catch {}
  }

  function isLocalExtensionOrigin(req) {
    const origin = String(req.headers.origin || "");
    const addr = String(req.socket?.remoteAddress || "");
    const isLoopback = addr === "127.0.0.1" || addr === "::1" || addr === "::ffff:127.0.0.1";
    return isLoopback && origin.startsWith("chrome-extension://");
  }

  function corsHeadersFor(req) {
    if (isLocalExtensionOrigin(req)) {
      return {
        "access-control-allow-origin": req.headers.origin,
        "access-control-allow-methods": "GET, POST, PUT, DELETE, OPTIONS",
        "access-control-allow-headers": "content-type, x-eldo-mobile-token, x-eldo-extension",
      };
    }
    return {};
  }

  function isAuthed(req) {
    const hdr = req.headers["x-eldo-mobile-token"];
    if (hdr && safeEq(hdr, token)) return true;
    // Allow ELDO's own local Chrome extension on 127.0.0.1 loopback seamlessly
    if (isLocalExtensionOrigin(req) && req.headers["x-eldo-extension"] === "eldo-command-panel") {
      return true;
    }
    const cookies = parseCookies(req.headers.cookie || "");
    if (cookies.eldo_pair && safeEq(cookies.eldo_pair, token)) return true;
    return false;
  }

  function writeJson(res, status, data, extraHeaders = {}, req = null) {
    res.writeHead(status, {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
      ...(req ? corsHeadersFor(req) : {}),
      ...extraHeaders,
    });
    res.end(JSON.stringify(data));
  }

  const requestHandler = async (req, res) => {
    const sendJson = (r, status, data, extraHeaders = {}) => writeJson(r, status, data, extraHeaders, req);
    try {
      if (req.method === "OPTIONS" && isLocalExtensionOrigin(req)) {
        res.writeHead(204, corsHeadersFor(req));
        res.end();
        return;
      }
      const urlObj = new URL(req.url || "/", `${enableHttps ? "https" : "http"}://127.0.0.1`);
      const pathname = urlObj.pathname;

      if (pathname === "/manifest.json") {
        res.writeHead(200, { "content-type": "application/manifest+json; charset=utf-8" });
        res.end(MANIFEST_JSON);
        return;
      }
      if (pathname === "/" || pathname === "/index.html") {
        res.writeHead(200, { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" });
        res.end(readStaticAsset("index.html"));
        return;
      }
      if (STATIC_ASSETS[pathname]) {
        const asset = STATIC_ASSETS[pathname];
        res.writeHead(200, { "content-type": asset.type, "cache-control": "no-store" });
        res.end(readStaticAsset(asset.file));
        return;
      }
      if (pathname === "/api/health") {
        sendJson(res, 200, {
          ok: true,
          service: "eldo-mobile-assistant",
          protocol: enableHttps ? "https" : "http",
          voiceService: voiceServiceHandle ? { ok: voiceServiceHandle.ok, url: voiceServiceHandle.url } : null,
        });
        return;
      }
      if (pathname === "/api/pair" && req.method === "POST") {
        const body = await readJsonBody(req);
        const code = String(body.code || "").trim();
        if (safeEq(code, token) || safeEq(code, pin)) {
          const secureFlag = enableHttps ? "; Secure" : "";
          sendJson(
            res,
            200,
            { ok: true, paired: true },
            {
              "set-cookie": `eldo_pair=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=2592000${secureFlag}`,
            },
          );
          return;
        }
        sendJson(res, 401, { ok: false, error: "Invalid PIN or pairing token" });
        return;
      }

      if (!isAuthed(req)) {
        sendJson(res, 401, { ok: false, error: "PAIR_REQUIRED" });
        return;
      }

      if (pathname === "/api/status" && req.method === "GET") {
        const browser = await probeEldo({ home, timeout: 1500 });
        let approvals = [];
        if (browser.reachable) {
          try {
            const client = createEldoClient({ home, timeout: 2000 });
            const ap = await client.approvals();
            approvals = Array.isArray(ap) ? ap : ap.approvals || [];
          } catch {}
        }
        sendJson(res, 200, { ok: true, browser, approvals });
        return;
      }

      if (pathname === "/api/topics" && req.method === "GET") {
        sendJson(res, 200, { ok: true, topics: listTopics({ assistantHome: ws.dir }) });
        return;
      }

      if (pathname === "/api/session" && req.method === "GET") {
        const topic = urlObj.searchParams.get("topic") || "general";
        sendJson(res, 200, { ok: true, topic, messages: readSession(topic, { assistantHome: ws.dir }) });
        return;
      }

      if (pathname === "/api/chat" && req.method === "POST") {
        const body = await readJsonBody(req);
        const result = await runAssistantTurn(body.message || "", {
          topic: body.topic || "general",
          home,
          connectAiHome,
          assistantHome: ws.dir,
        });
        sendJson(res, 200, result);
        return;
      }

      if (pathname === "/api/browser/open" && req.method === "POST") {
        const body = await readJsonBody(req);
        sendJson(
          res,
          200,
          await startBrowser({ home, connectAiHome, url: body.url, mobile: Boolean(body.mobile), silent: true }),
        );
        return;
      }

      if (pathname === "/api/browser/stop" && req.method === "POST") {
        sendJson(res, 200, await stopBrowser({ home, connectAiHome }));
        return;
      }

      if (pathname === "/api/bookmarks" && req.method === "GET") {
        const q = urlObj.searchParams.get("q") || "";
        const limit = Number(urlObj.searchParams.get("limit")) || 30;
        sendJson(res, 200, searchEldoBookmarks(q, { home, limit }));
        return;
      }

      if (pathname === "/api/auth" && req.method === "GET") {
        sendJson(res, 200, checkAuthStatus({ home }));
        return;
      }

      if (pathname === "/api/google/refresh" && req.method === "POST") {
        sendJson(res, 200, await detectLiveGoogleAccount({ home, connectAiHome }));
        return;
      }

      if (pathname === "/api/login" && req.method === "POST") {
        const body = await readJsonBody(req);
        sendJson(res, 200, await loginService(body.service, { home, connectAiHome, silent: true }));
        return;
      }

      if (pathname === "/api/profiles" && req.method === "GET") {
        sendJson(res, 200, listProfiles({ home }));
        return;
      }

      if (pathname === "/api/profiles/use" && req.method === "POST") {
        const body = await readJsonBody(req);
        sendJson(res, 200, useProfile(body.name, { home, connectAiHome }));
        return;
      }

      if (pathname === "/api/memory" && req.method === "GET") {
        sendJson(res, 200, searchMemory(urlObj.searchParams.get("q") || "", { assistantHome: ws.dir }));
        return;
      }

      if (pathname === "/api/memory" && req.method === "POST") {
        const body = await readJsonBody(req);
        sendJson(res, 200, appendMemory(body.note || "", { tag: body.tag || "mobile", assistantHome: ws.dir }));
        return;
      }

      if (pathname === "/api/config" && req.method === "GET") {
        sendJson(res, 200, loadAssistantConfig({ assistantHome: ws.dir }));
        return;
      }

      if (pathname === "/api/config" && req.method === "POST") {
        const body = await readJsonBody(req);
        sendJson(res, 200, saveAssistantConfig(body, { assistantHome: ws.dir }));
        return;
      }

      if (pathname === "/api/schedules" && req.method === "GET") {
        sendJson(res, 200, { schedules: listSchedules({ assistantHome: ws.dir }) });
        return;
      }

      if (pathname === "/api/schedules" && req.method === "POST") {
        const body = await readJsonBody(req);
        sendJson(res, 200, addSchedule(body, { assistantHome: ws.dir }));
        return;
      }

      if (pathname === "/api/tools" && req.method === "GET") {
        const { tools, pluginErrors, pluginsDir } = await loadAssistantTools({ home, connectAiHome, assistantHome: ws.dir });
        sendJson(res, 200, {
          pluginsDir,
          pluginErrors,
          tools: [...tools.values()].map(({ name, source, description }) => ({ name, source, description })),
        });
        return;
      }

      if (pathname === "/api/approvals" && req.method === "POST") {
        const body = await readJsonBody(req);
        const client = createEldoClient({ home, timeout: 4000 });
        sendJson(res, 200, await client.answerApproval(body.id, Boolean(body.ok)));
        return;
      }

      /* ---------------- SpeechBrain (ECAPA-TDNN) Voice Guard & Calendar APIs ---------------- */

      if (pathname === "/api/voice/status" && req.method === "GET") {
        sendJson(res, 200, await getVoiceGuardStatus({ assistantHome: ws.dir, connectAiHome, voiceDir }));
        return;
      }

      if (pathname === "/api/voice/challenge" && req.method === "GET") {
        sendJson(res, 200, issueVoiceChallenge());
        return;
      }

      if (pathname === "/api/voice/config" && req.method === "POST") {
        const body = await readJsonBody(req);
        sendJson(res, 200, { ok: true, config: saveVoiceGuardConfig(body, { assistantHome: ws.dir, connectAiHome, voiceDir }) });
        return;
      }

      if (pathname === "/api/voice/enroll" && req.method === "POST") {
        const body = await readJsonBody(req, 16 * 1024 * 1024);
        const audioBuffer = Buffer.from(String(body.audioBase64 || ""), "base64");
        const result = await enrollOwnerVoice(
          { audioBuffer, filename: body.filename || "owner.wav", label: body.label || "owner", append: Boolean(body.append) },
          { assistantHome: ws.dir, connectAiHome, voiceDir },
        );
        sendJson(res, result.ok ? 200 : 400, result);
        return;
      }

      if (pathname === "/api/voice/reset" && req.method === "POST") {
        sendJson(res, 200, await resetOwnerVoice({ assistantHome: ws.dir, connectAiHome, voiceDir }));
        return;
      }

      if (pathname === "/api/voice/command" && req.method === "POST") {
        const body = await readJsonBody(req, 16 * 1024 * 1024);
        const audioBuffer = Buffer.from(String(body.audioBase64 || ""), "base64");
        const result = await verifyAndExecuteVoiceCommand({
          audioBuffer,
          filename: body.filename || "command.wav",
          mimeType: body.mimeType || "audio/wav",
          transcriptHint: body.transcriptHint || "",
          challengeId: body.challengeId || "",
          topic: body.topic || "general",
          threshold: body.threshold,
          home,
          connectAiHome,
          assistantHome: ws.dir,
          voiceDir,
          verifierOverride: voiceVerifierOverride,
          geminiOverride: voiceGeminiOverride,
        });
        sendJson(res, result.statusCode || (result.blocked ? 403 : 200), result);
        return;
      }

      if (pathname === "/api/voice/pc-command" && req.method === "POST") {
        const body = await readJsonBody(req, 16 * 1024 * 1024);
        const audioBuffer = Buffer.from(String(body.audioBase64 || ""), "base64");
        const requireSpeakerVerify = Boolean(body.requireSpeakerVerify);
        const result = await verifyAndExecuteVoiceCommand({
          audioBuffer,
          filename: body.filename || "pc-command.wav",
          mimeType: body.mimeType || "audio/wav",
          transcriptHint: body.transcriptHint || "",
          challengeId: body.challengeId || "",
          skipWakeWord: !requireSpeakerVerify,
          topic: body.topic || "general",
          threshold: body.threshold,
          home,
          connectAiHome,
          assistantHome: ws.dir,
          voiceDir,
          verifierOverride: requireSpeakerVerify
            ? voiceVerifierOverride
            : async () => ({
                ok: true,
                verified: true,
                score: 1.0,
                threshold: 0,
                engine: "pc-direct-mic",
                reason: "PC_DIRECT_MODE",
                message: "PC 빠른 음성 지시 모드",
              }),
          geminiOverride: voiceGeminiOverride,
        });
        sendJson(res, result.statusCode || (result.blocked ? 403 : 200), result);
        return;
      }

      if (pathname === "/api/calendar" && req.method === "GET") {
        const date = urlObj.searchParams.get("date") || "";
        const query = urlObj.searchParams.get("q") || "";
        sendJson(res, 200, listCalendarEvents({ date, query, assistantHome: ws.dir }));
        return;
      }

      if (pathname === "/api/calendar" && req.method === "POST") {
        const body = await readJsonBody(req);
        sendJson(res, 200, addCalendarEvent(body, { assistantHome: ws.dir }));
        return;
      }

      if ((pathname === "/api/calendar/update" && req.method === "POST") || (pathname === "/api/calendar" && req.method === "PUT")) {
        const body = await readJsonBody(req);
        const id = String(body.id || "").trim();
        const patch = {};
        for (const k of ["title", "date", "startTime", "endTime", "location", "notes"]) {
          if (body[k] !== undefined) patch[k] = String(body[k]).trim();
        }
        const updated = updateCalendarEvent(id, patch, { assistantHome: ws.dir });
        if (updated.ok && updated.event?.googleEventId && getGoogleCalendarStatus({ assistantHome: ws.dir, connectAiHome }).connected) {
          try {
            await updateGoogleCalendarEvent(updated.event.googleEventId, updated.event, { assistantHome: ws.dir, connectAiHome });
            updated.googleSynced = true;
          } catch (err) {
            updated.googleSyncError = err?.message || String(err);
          }
        }
        sendJson(res, updated.ok ? 200 : 404, updated);
        return;
      }

      if ((pathname === "/api/calendar/delete" && req.method === "POST") || (pathname === "/api/calendar" && req.method === "DELETE")) {
        const body = await readJsonBody(req);
        sendJson(res, 200, deleteCalendarEvent(body.id || body.query || "", { date: body.date || "", assistantHome: ws.dir }));
        return;
      }

      if (pathname === "/api/calendar/sync" && req.method === "POST") {
        sendJson(res, 200, await syncCalendarWithGoogle({ assistantHome: ws.dir, connectAiHome }));
        return;
      }

      if (pathname === "/api/calendar/google/status" && req.method === "GET") {
        sendJson(res, 200, getGoogleCalendarStatus({ assistantHome: ws.dir, connectAiHome }));
        return;
      }

      if (pathname === "/api/calendar/google/disconnect" && req.method === "POST") {
        sendJson(res, 200, disconnectGoogleCalendar({ assistantHome: ws.dir, connectAiHome }));
        return;
      }

      if (pathname === "/api/calendar.ics" && req.method === "GET") {
        const ics = exportCalendarIcs({ assistantHome: ws.dir });
        res.writeHead(200, {
          "content-type": "text/calendar; charset=utf-8",
          "content-disposition": 'attachment; filename="eldo-calendar.ics"',
        });
        res.end(ics);
        return;
      }

      sendJson(res, 404, { ok: false, error: "Not found" });
    } catch (err) {
      sendJson(res, 500, { ok: false, error: err?.message || String(err) });
    }
  };

  const server = enableHttps
    ? https.createServer({ key: tlsInfo.key, cert: tlsInfo.cert }, requestHandler)
    : http.createServer(requestHandler);

  await new Promise((resolveListen, reject) => {
    server.once("error", reject);
    server.listen(port, host, () => {
      server.removeListener("error", reject);
      resolveListen();
    });
  });

  const addr = server.address();
  const actualPort = typeof addr === "object" && addr ? addr.port : port;
  const protocol = enableHttps ? "https" : "http";
  const localUrl = `${protocol}://127.0.0.1:${actualPort}/?pair=${token}`;
  const lanUrls = lanIps.map((i) => ({
    interface: i.interface,
    url: `${protocol}://${i.address}:${actualPort}`,
    pairUrl: `${protocol}://${i.address}:${actualPort}/?pair=${token}`,
  }));

  let tunnelHandle = null;
  if (tunnel === "tailscale" || tunnel === true) {
    tunnelHandle = startTailscaleServe({ port: actualPort, targetProtocol: protocol, token });
  } else if (tunnel === "cloudflare") {
    tunnelHandle = await startCloudflareTunnel({ port: actualPort, targetProtocol: protocol, token });
  }

  return {
    protocol,
    port: actualPort,
    host,
    token,
    pin,
    localUrl,
    lanUrls,
    tls: tlsInfo ? { certPath: tlsInfo.certPath, keyPath: tlsInfo.keyPath, generator: tlsInfo.generator } : null,
    tunnel: tunnelHandle
      ? {
          ok: Boolean(tunnelHandle.ok),
          provider: tunnelHandle.provider,
          serveActive: Boolean(tunnelHandle.serveActive),
          url: tunnelHandle.url || null,
          pairUrl: tunnelHandle.pairUrl || null,
          httpsUrl: tunnelHandle.httpsUrl || null,
          directIpUrl: tunnelHandle.directIpUrl || null,
          adminEnableUrl: tunnelHandle.adminEnableUrl || null,
          reason: tunnelHandle.reason || null,
          message: tunnelHandle.message || null,
        }
      : null,
    voiceService: voiceServiceHandle,
    workspace: ws.dir,
    close: async () => {
      if (tunnelHandle?.stop) {
        try {
          await tunnelHandle.stop();
        } catch {}
      }
      if (voiceServiceHandle) {
        try {
          await voiceServiceHandle.stop();
        } catch {}
      }
      await new Promise((resolveClose) => server.close(resolveClose));
    },
  };
}
