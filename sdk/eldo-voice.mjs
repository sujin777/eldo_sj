/**
 * ELDO Owner-Only Voice Guard (SpeechBrain ECAPA-TDNN) + Gemini Direct Audio + Calendar SDK
 * Zero external npm dependencies · Node.js 20+
 *
 * 3-Stage Security & Action Pipeline:
 *   1. Enrollment   : Browser captures 5~10s WAV -> SpeechBrain ECAPA-TDNN stores owner voiceprint.
 *   2. Gate 1       : Incoming WAV verified via SpeechBrain (`speechbrain/spkrec-ecapa-voxceleb`) cosine similarity.
 *                     Rejected immediately (HTTP 403) if score < threshold.
 *   3. Gate 2 & 3   : Verified WAV sent directly to Gemini Audio (or local Korean intent parser fallback)
 *                     with Replay-Attack wake-word verification -> executes Calendar CRUD or ELDO Assistant commands.
 */
import {
  existsSync,
  mkdirSync,
  readFileSync,
  writeFileSync,
  appendFileSync,
  unlinkSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { randomBytes } from "node:crypto";
import { spawn, spawnSync } from "node:child_process";
import { ensureAssistantWorkspace } from "./eldo-assistant.mjs";
import { resolveConnectAiHome } from "./eldo-browser.mjs";
import {
  getGoogleCalendarStatus,
  listGoogleCalendarEvents,
  createGoogleCalendarEvent,
  deleteGoogleCalendarEvent,
} from "./eldo-gcal.mjs";

const __dirname = dirname(fileURLToPath(import.meta.url));
export const VOICE_BACKEND_SCRIPT = resolve(__dirname, "..", "voice", "speaker_guard.py");
export const VOICE_REQUIREMENTS_FILE = resolve(__dirname, "..", "voice", "requirements.txt");

const DEFAULT_VOICE_CONFIG = {
  engine: "speechbrain-ecapa-tdnn",
  model: "speechbrain/spkrec-ecapa-voxceleb",
  threshold: 0.35,
  requireWakeWord: true,
  requireDynamicChallenge: false,
  wakeWords: ["엘도", "eldo", "오늘"],
  serviceUrl: "http://127.0.0.1:8766",
  geminiModel: "gemini-2.5-flash",
  geminiApiKeyEnv: "GEMINI_API_KEY",
  pythonBin: null,
  openGoogleCalendarOnAdd: false,
};

// In-memory single-use dynamic anti-replay challenges (120s TTL)
const activeChallenges = new Map();

function readJsonSafe(file, fallback = null) {
  try {
    return JSON.parse(readFileSync(file, "utf8"));
  } catch {
    return fallback;
  }
}

export function resolveVoiceDir(opts = {}) {
  const ws = ensureAssistantWorkspace(opts);
  const dir = opts.voiceDir || process.env.ELDO_VOICE_DIR || join(ws.dir, "voice");
  mkdirSync(dir, { recursive: true });
  return dir;
}

export function resolveVoiceVenvDir(opts = {}) {
  if (opts.venvDir) return opts.venvDir;
  if (process.env.ELDO_VOICE_VENV) return process.env.ELDO_VOICE_VENV;
  return join(resolveConnectAiHome(opts.connectAiHome), "voice-venv");
}

export function getVenvPythonPath(venvDir) {
  return process.platform === "win32"
    ? join(venvDir, "Scripts", "python.exe")
    : join(venvDir, "bin", "python");
}

export function resolveCalendarFile(opts = {}) {
  const ws = ensureAssistantWorkspace(opts);
  return join(ws.dir, "calendar.json");
}

/* ---------------- Voice Guard Config & Audit Log ---------------- */

export function loadVoiceGuardConfig(opts = {}) {
  const dir = resolveVoiceDir(opts);
  const cfgFile = join(dir, "config.json");
  const saved = readJsonSafe(cfgFile, {}) || {};
  return {
    ...DEFAULT_VOICE_CONFIG,
    ...saved,
    wakeWords: Array.isArray(saved.wakeWords) && saved.wakeWords.length
      ? saved.wakeWords
      : DEFAULT_VOICE_CONFIG.wakeWords,
  };
}

export function saveVoiceGuardConfig(patch = {}, opts = {}) {
  const dir = resolveVoiceDir(opts);
  const cfgFile = join(dir, "config.json");
  const current = loadVoiceGuardConfig(opts);
  const next = { ...current, ...patch };
  if (typeof next.threshold === "string") next.threshold = Number(next.threshold);
  if (!Number.isFinite(next.threshold) || next.threshold < 0.1 || next.threshold > 0.95) {
    next.threshold = DEFAULT_VOICE_CONFIG.threshold;
  }
  if (typeof next.wakeWords === "string") {
    next.wakeWords = next.wakeWords
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
  }
  writeFileSync(cfgFile, JSON.stringify(next, null, 2) + "\n", "utf8");
  return next;
}

export function appendVoiceAudit(entry, opts = {}) {
  const dir = resolveVoiceDir(opts);
  const auditFile = join(dir, "audit.jsonl");
  const record = { ts: new Date().toISOString(), ...entry };
  appendFileSync(auditFile, JSON.stringify(record) + "\n", "utf8");
  return record;
}

export function readVoiceAuditLog({ limit = 20, ...opts } = {}) {
  const dir = resolveVoiceDir(opts);
  const auditFile = join(dir, "audit.jsonl");
  if (!existsSync(auditFile)) return [];
  try {
    return readFileSync(auditFile, "utf8")
      .split(/\r?\n/)
      .filter(Boolean)
      .map((line) => {
        try {
          return JSON.parse(line);
        } catch {
          return null;
        }
      })
      .filter(Boolean)
      .slice(-limit)
      .reverse();
  } catch {
    return [];
  }
}

/* ---------------- Persistent Personal Calendar Store ---------------- */

function pad2(n) {
  return String(n).padStart(2, "0");
}

export function formatLocalDate(d = new Date()) {
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

function loadCalendarDb(opts = {}) {
  const file = resolveCalendarFile(opts);
  const db = readJsonSafe(file, { events: [] }) || { events: [] };
  return { file, events: Array.isArray(db.events) ? db.events : [] };
}

function saveCalendarDb(file, events) {
  const sorted = [...events].sort((a, b) => {
    const ka = `${a.date || "9999-99-99"} ${a.startTime || "99:99"}`;
    const kb = `${b.date || "9999-99-99"} ${b.startTime || "99:99"}`;
    return ka.localeCompare(kb);
  });
  writeFileSync(file, JSON.stringify({ events: sorted }, null, 2) + "\n", "utf8");
  return sorted;
}

/** Generate a 1-click Google Calendar creation URL pre-filled with the event details. */
export function buildGoogleCalendarLink(event) {
  const title = event?.title || "ELDO 일정";
  const dateCompact = String(event?.date || formatLocalDate()).replace(/-/g, "");
  let datesParam;
  if (event?.startTime && /^\d{2}:\d{2}$/.test(event.startTime)) {
    const startCompact = `${dateCompact}T${event.startTime.replace(":", "")}00`;
    let endTime = event.endTime;
    if (!endTime || !/^\d{2}:\d{2}$/.test(endTime)) {
      const [h, m] = event.startTime.split(":").map(Number);
      const endH = (h + 1) % 24;
      endTime = `${pad2(endH)}:${pad2(m)}`;
    }
    const endCompact = `${dateCompact}T${endTime.replace(":", "")}00`;
    datesParam = `${startCompact}/${endCompact}`;
  } else {
    datesParam = `${dateCompact}/${dateCompact}`;
  }
  const params = new URLSearchParams({
    action: "TEMPLATE",
    text: title,
    dates: datesParam,
  });
  if (event?.location) params.set("location", event.location);
  if (event?.notes) params.set("details", event.notes);
  return `https://calendar.google.com/calendar/render?${params.toString()}`;
}

export function listCalendarEvents({ date, from, to, query, ...opts } = {}) {
  const { file, events } = loadCalendarDb(opts);
  let out = events;
  if (date) out = out.filter((e) => e.date === date);
  if (from) out = out.filter((e) => (e.date || "") >= from);
  if (to) out = out.filter((e) => (e.date || "") <= to);
  if (query) {
    const q = String(query).trim().toLowerCase();
    out = out.filter((e) =>
      `${e.title || ""} ${e.location || ""} ${e.notes || ""} ${e.date || ""}`.toLowerCase().includes(q),
    );
  }
  return {
    ok: true,
    total: events.length,
    count: out.length,
    file,
    events: out.map((e) => ({ ...e, googleCalendarUrl: buildGoogleCalendarLink(e) })),
  };
}

export function addCalendarEvent(
  { title, date, startTime = "", endTime = "", location = "", notes = "", source = "manual" } = {},
  opts = {},
) {
  const cleanTitle = String(title || "").trim();
  if (!cleanTitle) throw new Error("일정 제목(title)이 필요합니다.");
  const { file, events } = loadCalendarDb(opts);
  const event = {
    id: `cal-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    title: cleanTitle.slice(0, 120),
    date: /^\d{4}-\d{2}-\d{2}$/.test(String(date || "")) ? String(date) : formatLocalDate(),
    startTime: /^\d{2}:\d{2}$/.test(String(startTime || "")) ? String(startTime) : "",
    endTime: /^\d{2}:\d{2}$/.test(String(endTime || "")) ? String(endTime) : "",
    location: String(location || "").trim().slice(0, 120),
    notes: String(notes || "").trim().slice(0, 400),
    source: String(source || "manual"),
    createdAt: new Date().toISOString(),
  };
  events.push(event);
  saveCalendarDb(file, events);
  return { ok: true, event: { ...event, googleCalendarUrl: buildGoogleCalendarLink(event) }, file };
}

export function updateCalendarEvent(id, patch = {}, opts = {}) {
  const { file, events } = loadCalendarDb(opts);
  const idx = events.findIndex((e) => e.id === id);
  if (idx === -1) return { ok: false, error: `일정을 찾을 수 없습니다: ${id}` };
  const updated = {
    ...events[idx],
    ...patch,
    id: events[idx].id,
    updatedAt: new Date().toISOString(),
  };
  events[idx] = updated;
  saveCalendarDb(file, events);
  return { ok: true, event: { ...updated, googleCalendarUrl: buildGoogleCalendarLink(updated) }, file };
}

export function deleteCalendarEvent(idOrQuery, { date = "", ...opts } = {}) {
  const { file, events } = loadCalendarDb(opts);
  const key = String(idOrQuery || "").trim();
  if (!key && !date) return { ok: false, deleted: [], error: "삭제할 일정 ID 또는 검색어가 필요합니다." };

  const byId = events.find((e) => e.id === key);
  let removed = [];
  let remaining = events;
  if (byId) {
    removed = [byId];
    remaining = events.filter((e) => e.id !== key);
  } else {
    const q = key.toLowerCase();
    removed = events.filter((e) => {
      const dateOk = !date || e.date === date;
      const textOk = !q || `${e.title} ${e.location} ${e.notes}`.toLowerCase().includes(q);
      return dateOk && textOk;
    });
    const removedIds = new Set(removed.map((r) => r.id));
    remaining = events.filter((e) => !removedIds.has(e.id));
  }

  if (removed.length) saveCalendarDb(file, remaining);
  return { ok: removed.length > 0, deletedCount: removed.length, deleted: removed, file };
}

export function exportCalendarIcs(opts = {}) {
  const { events } = loadCalendarDb(opts);
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//ELDO AI//Voice Calendar//KO",
  ];
  for (const e of events) {
    const d = String(e.date || formatLocalDate()).replace(/-/g, "");
    const dtStart = e.startTime ? `${d}T${e.startTime.replace(":", "")}00` : d;
    lines.push("BEGIN:VEVENT");
    lines.push(`UID:${e.id}@eldo.local`);
    lines.push(e.startTime ? `DTSTART:${dtStart}` : `DTSTART;VALUE=DATE:${d}`);
    lines.push(`SUMMARY:${String(e.title || "").replace(/\r?\n/g, " ")}`);
    if (e.location) lines.push(`LOCATION:${String(e.location).replace(/\r?\n/g, " ")}`);
    if (e.notes) lines.push(`DESCRIPTION:${String(e.notes).replace(/\r?\n/g, "\\n")}`);
    lines.push("END:VEVENT");
  }
  lines.push("END:VCALENDAR");
  return lines.join("\r\n") + "\r\n";
}

/* ---------------- Dynamic One-Time Anti-Replay Challenge (2-digit spoken nonce) ---------------- */

const KO_DIGITS = ["공", "일", "이", "삼", "사", "오", "육", "칠", "팔", "구"];
const KO_DIGITS_ALT = ["영", "일", "이", "삼", "사", "오", "륙", "칠", "팔", "구"];

function koreanPronunciationsForTwoDigit(code) {
  const tens = Number(code[0]);
  const ones = Number(code[1]);
  const forms = new Set([code, `${code[0]} ${code[1]}`]);
  forms.add(`${KO_DIGITS[tens]}${KO_DIGITS[ones]}`);
  forms.add(`${KO_DIGITS[tens]} ${KO_DIGITS[ones]}`);
  forms.add(`${KO_DIGITS_ALT[tens]}${KO_DIGITS_ALT[ones]}`);
  const tensWord = tens === 1 ? "십" : `${KO_DIGITS[tens]}십`;
  const onesWord = ones === 0 ? "" : KO_DIGITS[ones];
  forms.add(`${tensWord}${onesWord}`);
  if (ones > 0) forms.add(`${tensWord} ${onesWord}`);
  return [...forms];
}

export function issueVoiceChallenge({ ttlMs = 120000 } = {}) {
  const now = Date.now();
  for (const [id, entry] of activeChallenges.entries()) {
    if (entry.expiresAt <= now) activeChallenges.delete(id);
  }
  const num = 10 + (randomBytes(2).readUInt16BE(0) % 90);
  const code = String(num);
  const challengeId = randomBytes(10).toString("hex");
  const expiresAt = now + ttlMs;
  activeChallenges.set(challengeId, { code, expiresAt });
  return {
    ok: true,
    challengeId,
    code,
    promptHint: `명령에 숫자 "${code}"를 함께 말해 주세요 (예: "엘도 ${code}, 내일 일정 알려줘")`,
    expiresAt: new Date(expiresAt).toISOString(),
  };
}

export function matchesDynamicChallenge(transcript = "", code = "") {
  const norm = String(transcript || "").toLowerCase().replace(/\s+/g, " ");
  const compact = norm.replace(/\s+/g, "");
  for (const form of koreanPronunciationsForTwoDigit(String(code))) {
    const f = form.toLowerCase();
    if (norm.includes(f) || compact.includes(f.replace(/\s+/g, ""))) return true;
  }
  return false;
}

export function consumeVoiceChallenge(challengeId, transcript = "") {
  if (!challengeId || !activeChallenges.has(challengeId)) {
    return { ok: false, reason: "CHALLENGE_MISSING_OR_EXPIRED" };
  }
  const entry = activeChallenges.get(challengeId);
  activeChallenges.delete(challengeId); // Single-use: always burn on attempt
  if (Date.now() > entry.expiresAt) {
    return { ok: false, reason: "CHALLENGE_EXPIRED", code: entry.code };
  }
  const matched = matchesDynamicChallenge(transcript, entry.code);
  return { ok: matched, code: entry.code, reason: matched ? "CHALLENGE_MATCHED" : "CHALLENGE_MISMATCH" };
}

/* ---------------- Bidirectional Google Calendar Sync ---------------- */

/**
 * Sync local `calendar.json` with Google Calendar (`primary`) in both directions:
 *   1. Pulls upcoming Google Calendar events into local store (deduped by `googleEventId`).
 *   2. Pushes unsynced local events up to Google Calendar and stores their `googleEventId`.
 */
export async function syncCalendarWithGoogle(opts = {}) {
  const status = getGoogleCalendarStatus(opts);
  if (!status.connected) {
    return { ok: false, connected: false, error: "Google Calendar가 연결되지 않았습니다. (`eldo calendar connect`)" };
  }

  const { file, events } = loadCalendarDb(opts);
  const remote = await listGoogleCalendarEvents(opts);
  const byGoogleId = new Map(events.filter((e) => e.googleEventId).map((e) => [e.googleEventId, e]));

  let pulled = 0;
  let updated = 0;
  for (const gEv of remote.events || []) {
    if (!gEv.googleEventId) continue;
    const existing = byGoogleId.get(gEv.googleEventId);
    if (existing) {
      existing.title = gEv.title;
      existing.date = gEv.date;
      existing.startTime = gEv.startTime;
      existing.endTime = gEv.endTime;
      existing.location = gEv.location;
      existing.notes = gEv.notes;
      existing.googleHtmlLink = gEv.htmlLink || existing.googleHtmlLink || "";
      updated++;
    } else {
      const localItem = {
        id: `cal-g-${gEv.googleEventId.slice(0, 12)}`,
        googleEventId: gEv.googleEventId,
        googleHtmlLink: gEv.htmlLink || "",
        title: gEv.title,
        date: gEv.date,
        startTime: gEv.startTime,
        endTime: gEv.endTime,
        location: gEv.location,
        notes: gEv.notes,
        source: "google-calendar",
        createdAt: new Date().toISOString(),
      };
      events.push(localItem);
      byGoogleId.set(gEv.googleEventId, localItem);
      pulled++;
    }
  }

  let pushed = 0;
  const pushErrors = [];
  for (const ev of events) {
    if (ev.googleEventId) continue;
    try {
      const created = await createGoogleCalendarEvent(ev, opts);
      ev.googleEventId = created.googleEventId;
      ev.googleHtmlLink = created.htmlLink || "";
      pushed++;
    } catch (err) {
      pushErrors.push({ id: ev.id, title: ev.title, error: err?.message || String(err) });
    }
  }

  const saved = saveCalendarDb(file, events);
  return {
    ok: true,
    connected: true,
    pulled,
    updated,
    pushed,
    pushErrors,
    total: saved.length,
    events: saved.map((e) => ({ ...e, googleCalendarUrl: e.googleHtmlLink || buildGoogleCalendarLink(e) })),
  };
}

/* ---------------- Replay-Attack Wake-Word & Korean Calendar Intent Parser ---------------- */

export function checkWakeWord(transcript = "", wakeWords = DEFAULT_VOICE_CONFIG.wakeWords, now = new Date()) {
  const text = String(transcript || "").trim().toLowerCase();
  if (!text) return { matched: false, matchedWord: null };
  const candidates = [
    ...(Array.isArray(wakeWords) ? wakeWords : []),
    `${now.getMonth() + 1}월 ${now.getDate()}일`,
    `${now.getMonth() + 1}월${now.getDate()}일`,
    `${now.getDate()}일`,
  ]
    .map((w) => String(w || "").trim().toLowerCase())
    .filter(Boolean);

  for (const w of candidates) {
    if (text.includes(w)) return { matched: true, matchedWord: w };
  }
  return { matched: false, matchedWord: null };
}

/**
 * Parse natural Korean calendar commands locally (works 100% offline or as fallback if Gemini API key is absent).
 */
export function parseKoreanCalendarIntent(rawText, now = new Date()) {
  const text = String(rawText || "").trim();
  const baseDate = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  let date = "";
  let explicitDate = false;

  if (/오늘/.test(text)) {
    date = formatLocalDate(baseDate);
    explicitDate = true;
  } else if (/내일/.test(text)) {
    const d = new Date(baseDate);
    d.setDate(d.getDate() + 1);
    date = formatLocalDate(d);
    explicitDate = true;
  } else if (/모레/.test(text)) {
    const d = new Date(baseDate);
    d.setDate(d.getDate() + 2);
    date = formatLocalDate(d);
    explicitDate = true;
  } else {
    const ymd = /(\d{4})[-./년\s]+(\d{1,2})[-./월\s]+(\d{1,2})일?/.exec(text);
    const md = /(\d{1,2})\s*월\s*(\d{1,2})\s*일/.exec(text);
    if (ymd) {
      date = `${ymd[1]}-${pad2(Number(ymd[2]))}-${pad2(Number(ymd[3]))}`;
      explicitDate = true;
    } else if (md) {
      date = `${baseDate.getFullYear()}-${pad2(Number(md[1]))}-${pad2(Number(md[2]))}`;
      explicitDate = true;
    }
  }

  let startTime = "";
  const timeKo = /(오전|오후|아침|저녁|밤)?\s*(\d{1,2})\s*시(?:\s*(\d{1,2})\s*분|(\s*반))?/.exec(text);
  const timeColon = /\b(\d{1,2}):(\d{2})\b/.exec(text);
  if (timeKo) {
    let h = Number(timeKo[2]);
    const period = timeKo[1] || "";
    const min = timeKo[4] ? 30 : Number(timeKo[3] || 0);
    if ((period === "오후" || period === "저녁" || period === "밤") && h < 12) h += 12;
    if (period === "오전" && h === 12) h = 0;
    if (h >= 0 && h <= 23 && min >= 0 && min <= 59) startTime = `${pad2(h)}:${pad2(min)}`;
  } else if (timeColon) {
    const h = Number(timeColon[1]);
    const min = Number(timeColon[2]);
    if (h >= 0 && h <= 23 && min >= 0 && min <= 59) startTime = `${pad2(h)}:${pad2(min)}`;
  }

  const isCalendarMention = /일정|캘린더|스케줄|약속|예약|미팅|회의|calendar|schedule|event/i.test(text);
  const isDelete = /지워|삭제|취소|없애|제거|delete|remove|cancel/i.test(text);
  const isAdd = /추가|등록|잡아|넣어|만들어|기록|예약해|add|create|book/i.test(text);
  const isList = /보여|알려|확인|조회|목록|뭐\s*있|무슨|list|show|check/i.test(text);

  // Strip wake-word prefix & date/time/verb boilerplate to isolate title/query
  const extractSubject = () =>
    text
      .replace(/^(?:엘도|eldo)[,，!\s]*/i, "")
      .replace(/(\d{4})[-./년\s]+(\d{1,2})[-./월\s]+(\d{1,2})일?/g, "")
      .replace(/(\d{1,2})\s*월\s*(\d{1,2})\s*일/g, "")
      .replace(/(오늘|내일|모레)(?:의)?/g, "")
      .replace(/(오전|오후|아침|저녁|밤)?\s*\d{1,2}\s*시(?:\s*\d{1,2}\s*분|\s*반)?(?:에|부터)?/g, "")
      .replace(/\b\d{1,2}:\d{2}\b(?:에|부터)?/g, "")
      .replace(/(?:일정|캘린더|스케줄)(?:을|를|에|에서|의)?/g, "")
      .replace(/(?:추가|등록|삭제|취소|제거|조회|확인|보여|알려|잡아|넣어|만들어|지워|없애)(?:해\s*줘|해줘|해주세요|줘|해|하라)?/g, "")
      .replace(/\s+/g, " ")
      .trim();

  if (isCalendarMention && isDelete) {
    return {
      intent: "calendar_delete",
      calendar: {
        title: "",
        date: explicitDate ? date : "",
        startTime,
        query: extractSubject(),
      },
      command: "",
    };
  }

  if ((isCalendarMention && isAdd) || (explicitDate && startTime && isAdd)) {
    const title = extractSubject() || "새 일정";
    return {
      intent: "calendar_add",
      calendar: {
        title,
        date: date || formatLocalDate(baseDate),
        startTime,
        endTime: "",
        location: "",
        notes: text,
      },
      command: "",
    };
  }

  if (isCalendarMention && (isList || !isAdd)) {
    return {
      intent: "calendar_list",
      calendar: {
        date: explicitDate ? date : "",
        query: extractSubject(),
      },
      command: "",
    };
  }

  const cleanedCmd = text.replace(/^(?:엘도|eldo)[,，!\s]*/i, "").trim();
  return {
    intent: "assistant_command",
    calendar: {},
    command: cleanedCmd || text,
  };
}

/* ---------------- Python SpeechBrain (ECAPA-TDNN) Bridge & Isolated venv ---------------- */

export function resolveVoicePythonBin(preferred = null, opts = {}) {
  const venvDir = resolveVoiceVenvDir(opts);
  const venvPy = getVenvPythonPath(venvDir);
  const candidates = [
    preferred,
    process.env.ELDO_PYTHON,
    existsSync(venvPy) ? venvPy : null,
    "python",
    "python3",
    "py",
  ].filter(Boolean);
  for (const bin of candidates) {
    const res = spawnSync(bin, ["--version"], { encoding: "utf8", timeout: 5000, windowsHide: true });
    if (res.status === 0) return bin;
  }
  return "python";
}

/**
 * Create an isolated Python virtual environment (`~/.connect-ai/voice-venv`),
 * install SpeechBrain + dependencies without touching host Python packages, and warm up ECAPA-TDNN.
 */
export function setupVoiceVenv({ venvDir, connectAiHome, assistantHome, voiceDir, skipWarmup = false } = {}) {
  const targetVenv = resolveVoiceVenvDir({ venvDir, connectAiHome });
  const venvPy = getVenvPythonPath(targetVenv);
  const basePy = resolveVoicePythonBin(null, { venvDir: join(tmpdir(), "__eldo_nonexistent_venv__") });

  let created = false;
  if (!existsSync(venvPy)) {
    const mk = spawnSync(basePy, ["-m", "venv", targetVenv], { stdio: "inherit", windowsHide: true });
    if (mk.status !== 0) {
      throw new Error(`Failed to create Python venv at ${targetVenv} (exit ${mk.status})`);
    }
    created = true;
  }

  const pip = spawnSync(venvPy, ["-m", "pip", "install", "--no-input", "-r", VOICE_REQUIREMENTS_FILE], {
    stdio: "inherit",
    windowsHide: true,
  });
  if (pip.status !== 0) {
    throw new Error(`Failed to install voice requirements in venv (exit ${pip.status})`);
  }

  const dir = resolveVoiceDir({ assistantHome, connectAiHome, voiceDir });
  saveVoiceGuardConfig({ pythonBin: venvPy }, { assistantHome, connectAiHome, voiceDir: dir });

  let warmup = null;
  if (!skipWarmup) {
    warmup = runPythonVoiceCli(["warmup"], { voiceDir: dir, pythonBin: venvPy, timeout: 240000 });
  }
  return { ok: true, created, venvDir: targetVenv, pythonBin: venvPy, warmup };
}

/**
 * Start the hot SpeechBrain ECAPA-TDNN FastAPI microservice automatically (skips if already reachable).
 * Returns `{ ok, startedByUs, pid, url, stop() }`.
 */
export async function startVoiceGuardService({
  host = "127.0.0.1",
  port = 8766,
  voiceDir,
  assistantHome,
  connectAiHome,
  pythonBin = null,
  readyTimeoutMs = 20000,
} = {}) {
  const dir = resolveVoiceDir({ assistantHome, connectAiHome, voiceDir });
  const config = loadVoiceGuardConfig({ assistantHome, connectAiHome, voiceDir: dir });
  const url = `http://${host}:${port}`;

  const existing = await tryServiceFetch(url, "/health", { method: "GET" }, 1000);
  if (existing?.ok) {
    return { ok: true, startedByUs: false, pid: null, url, stop: async () => {} };
  }

  const bin = resolveVoicePythonBin(pythonBin || config.pythonBin, { connectAiHome });
  const child = spawn(
    bin,
    [VOICE_BACKEND_SCRIPT, "--voice-dir", dir, "serve", "--host", host, "--port", String(port)],
    {
      stdio: "ignore",
      windowsHide: true,
      env: { ...process.env, PYTHONIOENCODING: "utf-8" },
    },
  );

  const deadline = Date.now() + readyTimeoutMs;
  let ready = false;
  while (Date.now() < deadline) {
    if (child.exitCode !== null) break;
    const h = await tryServiceFetch(url, "/health", { method: "GET" }, 800);
    if (h?.ok) {
      ready = true;
      break;
    }
    await new Promise((r) => setTimeout(r, 400));
  }

  const stop = async () => {
    try {
      if (child && child.exitCode === null) child.kill();
    } catch {}
  };

  return { ok: ready, startedByUs: true, pid: child.pid || null, url, stop };
}

function runPythonVoiceCli(args, { voiceDir, pythonBin, connectAiHome, timeout = 120000 } = {}) {
  const bin = resolveVoicePythonBin(pythonBin, { connectAiHome });
  const fullArgs = [VOICE_BACKEND_SCRIPT];
  if (voiceDir) fullArgs.push("--voice-dir", voiceDir);
  fullArgs.push(...args);

  const res = spawnSync(bin, fullArgs, {
    encoding: "utf8",
    timeout,
    windowsHide: true,
    env: { ...process.env, PYTHONIOENCODING: "utf-8" },
  });

  const stdout = String(res.stdout || "").trim();
  const stderr = String(res.stderr || "").trim();
  const lastJsonLine = stdout
    .split(/\r?\n/)
    .reverse()
    .find((l) => l.trim().startsWith("{"));

  if (lastJsonLine) {
    try {
      return JSON.parse(lastJsonLine);
    } catch {}
  }

  return {
    ok: false,
    error: stderr || stdout || `Python SpeechBrain backend exited with code ${res.status}`,
  };
}

async function tryServiceFetch(serviceUrl, path, init = {}, timeoutMs = 4000) {
  if (!serviceUrl) return null;
  try {
    const res = await fetch(`${String(serviceUrl).replace(/\/$/, "")}${path}`, {
      ...init,
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
}

function writeTempWav(buffer, prefix = "eldo-voice") {
  const file = join(tmpdir(), `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}.wav`);
  writeFileSync(file, buffer);
  return file;
}

/** Check SpeechBrain (ECAPA-TDNN) availability, service reachability, and owner voice enrollment. */
export async function getVoiceGuardStatus(opts = {}) {
  const dir = resolveVoiceDir(opts);
  const config = loadVoiceGuardConfig({ ...opts, voiceDir: dir });

  const liveHealth = await tryServiceFetch(config.serviceUrl, "/health", { method: "GET" }, 1200);
  let backendStatus = liveHealth;
  let serviceRunning = Boolean(liveHealth?.ok);

  if (!backendStatus) {
    backendStatus = runPythonVoiceCli(["status"], {
      voiceDir: dir,
      pythonBin: config.pythonBin,
      timeout: 15000,
    });
  }

  return {
    ok: Boolean(backendStatus?.ok),
    serviceRunning,
    serviceUrl: config.serviceUrl,
    venvDir: resolveVoiceVenvDir(opts),
    venvInstalled: existsSync(getVenvPythonPath(resolveVoiceVenvDir(opts))),
    googleCalendar: getGoogleCalendarStatus(opts),
    config,
    backend: backendStatus,
    enrolled: Boolean(backendStatus?.enrolled),
    speechbrainInstalled: Boolean(backendStatus?.speechbrainInstalled),
    geminiReady: Boolean(
      process.env[config.geminiApiKeyEnv || "GEMINI_API_KEY"] ||
      process.env.GEMINI_API_KEY ||
      process.env.GOOGLE_API_KEY,
    ),
    recentAudit: readVoiceAuditLog({ limit: 8, ...opts, voiceDir: dir }),
  };
}

/** Enroll (or append) owner's voice sample using SpeechBrain ECAPA-TDNN. */
export async function enrollOwnerVoice(
  { audioBuffer, filename = "owner.wav", label = "owner", append = false } = {},
  opts = {},
) {
  if (!audioBuffer || !audioBuffer.length) {
    throw new Error("음성 오디오 데이터가 비어 있습니다.");
  }
  const dir = resolveVoiceDir(opts);
  const config = loadVoiceGuardConfig({ ...opts, voiceDir: dir });

  // Try hot FastAPI service first
  if (config.serviceUrl) {
    try {
      const form = new FormData();
      form.append("audio", new Blob([audioBuffer], { type: "audio/wav" }), filename);
      form.append("label", label);
      form.append("append", String(Boolean(append)));
      const live = await tryServiceFetch(
        config.serviceUrl,
        "/enroll",
        { method: "POST", body: form },
        60000,
      );
      if (live) {
        appendVoiceAudit({ action: "enroll", ok: Boolean(live.ok), label, sampleCount: live.sampleCount }, { ...opts, voiceDir: dir });
        return live;
      }
    } catch {}
  }

  // Fallback to one-shot Python CLI
  const tmpFile = writeTempWav(audioBuffer, "eldo-enroll");
  try {
    const cliArgs = ["enroll", tmpFile, "--label", label];
    if (append) cliArgs.push("--append");
    const result = runPythonVoiceCli(cliArgs, {
      voiceDir: dir,
      pythonBin: config.pythonBin,
      timeout: 180000,
    });
    appendVoiceAudit(
      { action: "enroll", ok: Boolean(result.ok), label, sampleCount: result.sampleCount, error: result.error },
      { ...opts, voiceDir: dir },
    );
    return result;
  } finally {
    try {
      unlinkSync(tmpFile);
    } catch {}
  }
}

export async function resetOwnerVoice(opts = {}) {
  const dir = resolveVoiceDir(opts);
  const config = loadVoiceGuardConfig({ ...opts, voiceDir: dir });
  const live = await tryServiceFetch(config.serviceUrl, "/reset", { method: "POST" }, 5000);
  const result = live || runPythonVoiceCli(["reset"], { voiceDir: dir, pythonBin: config.pythonBin, timeout: 15000 });
  appendVoiceAudit({ action: "reset", ok: Boolean(result.ok) }, { ...opts, voiceDir: dir });
  return result;
}

/** Verify incoming WAV audio against enrolled owner voiceprint using SpeechBrain ECAPA-TDNN. */
export async function verifySpeakerVoice({ audioBuffer, filename = "command.wav", threshold } = {}, opts = {}) {
  if (!audioBuffer || !audioBuffer.length) {
    throw new Error("검증할 오디오 데이터가 비어 있습니다.");
  }
  const dir = resolveVoiceDir(opts);
  const config = loadVoiceGuardConfig({ ...opts, voiceDir: dir });
  const effThreshold = Number.isFinite(Number(threshold)) ? Number(threshold) : config.threshold;

  if (config.serviceUrl) {
    try {
      const form = new FormData();
      form.append("audio", new Blob([audioBuffer], { type: "audio/wav" }), filename);
      form.append("threshold", String(effThreshold));
      form.append("run_gemini", "false");
      const live = await tryServiceFetch(
        config.serviceUrl,
        "/verify",
        { method: "POST", body: form },
        60000,
      );
      if (live?.verification) return live.verification;
    } catch {}
  }

  const tmpFile = writeTempWav(audioBuffer, "eldo-verify");
  try {
    const res = runPythonVoiceCli(["verify", tmpFile, "--threshold", String(effThreshold)], {
      voiceDir: dir,
      pythonBin: config.pythonBin,
      timeout: 180000,
    });
    return res?.verification || res;
  } finally {
    try {
      unlinkSync(tmpFile);
    } catch {}
  }
}

/**
 * Gate 2: Send verified WAV audio directly to Gemini (`inline_data` audio/wav) with zero npm deps.
 */
export async function analyzeAudioWithGeminiDirect({
  audioBuffer,
  mimeType = "audio/wav",
  model = "gemini-2.5-flash",
  apiKey,
  wakeWords = DEFAULT_VOICE_CONFIG.wakeWords,
  requireWakeWord = true,
  now = new Date(),
} = {}) {
  const key = apiKey || process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY || "";
  if (!key) return { ok: false, skipped: true, reason: "NO_GEMINI_API_KEY" };

  const today = formatLocalDate(now);
  const weekday = ["일", "월", "화", "수", "목", "금", "토"][now.getDay()];
  const prompt = [
    "너는 ELDO 브라우저의 본인 음성 인증 비서야. 첨부된 오디오를 받아쓰고 의도를 JSON 객체 1개로만 반환해.",
    `- 오늘 날짜: ${today} (${weekday}요일, Asia/Seoul)`,
    `- 리플레이 공격 방지 호출어: ${(wakeWords || []).join(", ")}`,
    `- 호출어 필수 여부: ${requireWakeWord ? "필수" : "선택"}`,
    "반드시 순수 JSON만 출력해:",
    "{",
    '  "transcript": "받아쓴 원문",',
    '  "wakeWordMatched": true,',
    '  "intent": "calendar_add | calendar_list | calendar_delete | calendar_update | assistant_command",',
    '  "calendar": { "title": "", "date": "YYYY-MM-DD", "startTime": "HH:MM", "endTime": "HH:MM", "location": "", "notes": "", "query": "" },',
    '  "command": "일정이 아닌 일반 ELDO 브라우저/비서 지시",',
    '  "reply": "사용자에게 보여줄 간결한 한국어 안내"',
    "}",
  ].join("\n");

  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(key)}`;
  const body = {
    contents: [
      {
        role: "user",
        parts: [
          { text: prompt },
          {
            inline_data: {
              mime_type: mimeType || "audio/wav",
              data: Buffer.from(audioBuffer).toString("base64"),
            },
          },
        ],
      },
    ],
    generationConfig: {
      temperature: 0.1,
      responseMimeType: "application/json",
    },
  };

  const res = await fetch(endpoint, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(45000),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    return { ok: false, error: data?.error?.message || `Gemini HTTP ${res.status}` };
  }
  let raw = data?.candidates?.[0]?.content?.parts?.map((p) => p.text || "").join("") || "";
  raw = raw.trim();
  if (raw.startsWith("```")) raw = raw.replace(/^```(?:json)?\s*/i, "").replace(/```$/, "").trim();
  try {
    return { ok: true, model, parsed: JSON.parse(raw) };
  } catch (err) {
    return { ok: false, error: `Gemini JSON parse error: ${err.message}`, raw };
  }
}

/**
 * Full 3-Stage End-to-End Owner Voice Command Pipeline:
 *   Gate 1: SpeechBrain (ECAPA-TDNN) Speaker Verification -> BLOCK (403) on mismatch
 *   Gate 2: Gemini Direct Audio (or transcriptHint + Korean parser) + Replay-Attack wake-word guard
 *   Gate 3: Calendar CRUD (with Google Calendar 1-click link) OR ELDO AI Assistant command execution
 */
export async function verifyAndExecuteVoiceCommand(
  {
    audioBuffer,
    filename = "command.wav",
    mimeType = "audio/wav",
    transcriptHint = "",
    challengeId = "",
    skipWakeWord = false,
    topic = "general",
    threshold,
    home,
    connectAiHome,
    assistantHome,
    voiceDir,
    verifierOverride = null,
    geminiOverride = null,
    assistantRunner = null,
  } = {},
) {
  const opts = { assistantHome, connectAiHome, voiceDir };
  const dir = resolveVoiceDir(opts);
  const config = loadVoiceGuardConfig({ ...opts, voiceDir: dir });

  // Gate 1: SpeechBrain ECAPA-TDNN Speaker Verification
  const verification = verifierOverride
    ? await verifierOverride({ audioBuffer, filename, threshold: threshold ?? config.threshold })
    : await verifySpeakerVoice({ audioBuffer, filename, threshold: threshold ?? config.threshold }, { ...opts, voiceDir: dir });

  if (!verification?.verified) {
    appendVoiceAudit(
      {
        action: "verify",
        allowed: false,
        stage: "speaker_verification",
        score: verification?.score ?? 0,
        threshold: verification?.threshold ?? config.threshold,
        reason: verification?.reason || "SPEAKER_MISMATCH",
      },
      { ...opts, voiceDir: dir },
    );
    return {
      ok: false,
      blocked: true,
      statusCode: 403,
      stage: "speaker_verification",
      verification,
      reply:
        verification?.message ||
        `🚫 본인 목소리 인증 실패 (유사도 ${verification?.score ?? 0} < ${verification?.threshold ?? config.threshold}). 명령 실행이 차단되었습니다.`,
    };
  }

  // Gate 2: Gemini Direct Audio OR Transcript Fallback
  const apiKey = process.env[config.geminiApiKeyEnv || "GEMINI_API_KEY"] || process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY || "";
  let geminiResult = null;
  if (geminiOverride) {
    geminiResult = await geminiOverride({ audioBuffer, mimeType, config });
  } else if (apiKey && audioBuffer?.length) {
    geminiResult = await analyzeAudioWithGeminiDirect({
      audioBuffer,
      mimeType,
      model: config.geminiModel || "gemini-2.5-flash",
      apiKey,
      wakeWords: config.wakeWords,
      requireWakeWord: config.requireWakeWord,
    });
  }

  let parsed = geminiResult?.ok ? geminiResult.parsed : null;
  let transcript = parsed?.transcript || String(transcriptHint || "").trim();

  if (!parsed) {
    if (!transcript) {
      appendVoiceAudit(
        {
          action: "verify",
          allowed: true,
          stage: "stt_missing",
          score: verification.score,
        },
        { ...opts, voiceDir: dir },
      );
      return {
        ok: true,
        blocked: false,
        statusCode: 200,
        stage: "stt_missing",
        verification,
        gemini: geminiResult,
        transcript: "",
        reply:
          `✅ 본인 목소리 인증 통과 (유사도 ${verification.score})! 하지만 GEMINI_API_KEY가 설정되지 않았고 브라우저 음성 텍스트도 비어 있습니다.\n` +
          `환경변수 GEMINI_API_KEY를 설정하면 오디오 파일이 Gemini로 바로 전달되어 자동 실행됩니다.`,
      };
    }
    const localIntent = parseKoreanCalendarIntent(transcript);
    const wakeCheck = checkWakeWord(transcript, config.wakeWords);
    parsed = {
      transcript,
      wakeWordMatched: wakeCheck.matched,
      ...localIntent,
    };
  }

  // Replay-Attack Guard 1: Wake Word / Today Date check
  const wakeCheck = checkWakeWord(transcript, config.wakeWords);
  const wakePassed = skipWakeWord || !config.requireWakeWord || Boolean(parsed.wakeWordMatched) || wakeCheck.matched;
  if (!wakePassed) {
    appendVoiceAudit(
      {
        action: "verify",
        allowed: false,
        stage: "replay_guard",
        score: verification.score,
        transcript,
      },
      { ...opts, voiceDir: dir },
    );
    return {
      ok: false,
      blocked: true,
      statusCode: 403,
      stage: "replay_guard",
      verification,
      transcript,
      reply: `🛡️ 녹음 우회(Replay Attack) 방어: 호출어(${config.wakeWords.join(", ")}) 또는 오늘 날짜를 포함해 말씀해 주세요. (인식된 내용: "${transcript}")`,
    };
  }

  // Replay-Attack Guard 2: Optional Dynamic One-Time Spoken Challenge Nonce
  if (config.requireDynamicChallenge || challengeId) {
    const ch = consumeVoiceChallenge(challengeId, transcript);
    if (!ch.ok) {
      appendVoiceAudit(
        {
          action: "verify",
          allowed: false,
          stage: "dynamic_challenge",
          score: verification.score,
          reason: ch.reason,
          transcript,
        },
        { ...opts, voiceDir: dir },
      );
      return {
        ok: false,
        blocked: true,
        statusCode: 403,
        stage: "dynamic_challenge",
        verification,
        transcript,
        reply: `🛡️ 1회용 동적 챌린지 검증 실패 (${ch.reason}): 화면에 표시된 2자리 보안 숫자를 함께 말씀해 주세요.`,
      };
    }
  }

  // Gate 3: Execute Calendar Action (with optional live Google Calendar bidirectional sync) or ELDO Assistant Instruction
  const intent = parsed.intent || "assistant_command";
  const gcalConnected = getGoogleCalendarStatus(opts).connected;
  let actionResult = null;
  let reply = "";

  if (intent === "calendar_add") {
    const cal = parsed.calendar || {};
    actionResult = addCalendarEvent(
      {
        title: cal.title || "음성 일정",
        date: cal.date || formatLocalDate(),
        startTime: cal.startTime || "",
        endTime: cal.endTime || "",
        location: cal.location || "",
        notes: cal.notes || transcript,
        source: "voice-verified",
      },
      opts,
    );
    if (gcalConnected) {
      try {
        const gRes = await createGoogleCalendarEvent(actionResult.event, opts);
        updateCalendarEvent(
          actionResult.event.id,
          { googleEventId: gRes.googleEventId, googleHtmlLink: gRes.htmlLink },
          opts,
        );
        actionResult.googleSynced = true;
        actionResult.event.googleEventId = gRes.googleEventId;
        if (gRes.htmlLink) actionResult.event.googleCalendarUrl = gRes.htmlLink;
      } catch (err) {
        actionResult.googleSyncError = err?.message || String(err);
      }
    }
    const ev = actionResult.event;
    reply =
      parsed.reply ||
      `📅 본인 음성 인증 완료! 일정을 등록했어요${actionResult.googleSynced ? " (Google 캘린더 자동 동기화됨)" : ""}:\n- **${ev.title}** (${ev.date}${ev.startTime ? ` ${ev.startTime}` : ""})`;
  } else if (intent === "calendar_delete") {
    const cal = parsed.calendar || {};
    actionResult = deleteCalendarEvent(cal.query || cal.title || "", { date: cal.date || "", ...opts });
    if (gcalConnected && actionResult.deleted?.length) {
      for (const delEv of actionResult.deleted) {
        if (delEv.googleEventId) {
          try {
            await deleteGoogleCalendarEvent(delEv.googleEventId, opts);
            actionResult.googleSynced = true;
          } catch {}
        }
      }
    }
    if (actionResult.deletedCount > 0) {
      const names = actionResult.deleted.map((e) => `${e.title} (${e.date})`).join(", ");
      reply = parsed.reply || `🗑️ 본인 음성 인증 완료! 일정 ${actionResult.deletedCount}건을 삭제했어요: ${names}`;
    } else {
      reply = `일치하는 일정을 찾지 못했어요 (검색어: "${cal.query || cal.title || cal.date || ""}").`;
    }
  } else if (intent === "calendar_list") {
    const cal = parsed.calendar || {};
    actionResult = listCalendarEvents({ date: cal.date || "", query: cal.query || "", ...opts });
    if (!actionResult.events.length) {
      reply = cal.date ? `📅 ${cal.date}에 등록된 일정이 없습니다.` : "📅 등록된 일정이 아직 없습니다.";
    } else {
      const lines = actionResult.events.map(
        (e) => `- ${e.date}${e.startTime ? ` ${e.startTime}` : ""} · **${e.title}**`,
      );
      reply = `📅 일정 목록 (${actionResult.events.length}건):\n${lines.join("\n")}`;
    }
  } else {
    const commandText = parsed.command || transcript;
    if (assistantRunner) {
      actionResult = await assistantRunner(commandText, { topic, home, connectAiHome, assistantHome });
    } else {
      const { runAssistantTurn } = await import("./eldo-assistant.mjs");
      actionResult = await runAssistantTurn(commandText, { topic, home, connectAiHome, assistantHome });
    }
    reply = actionResult?.reply || parsed.reply || `✅ 명령을 실행했어요: "${commandText}"`;
  }

  appendVoiceAudit(
    {
      action: "verify",
      allowed: true,
      stage: "executed",
      score: verification.score,
      intent,
      transcript,
    },
    { ...opts, voiceDir: dir },
  );

  return {
    ok: true,
    blocked: false,
    statusCode: 200,
    stage: "executed",
    verification,
    gemini: geminiResult,
    transcript,
    intent,
    parsed,
    actionResult,
    reply,
  };
}
