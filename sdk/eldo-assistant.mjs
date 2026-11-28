/**
 * ELDO Personal AI Assistant — inspired by HKUDS/nanobot architecture
 * Zero external npm dependencies · Node.js 20+
 *
 * Extensible personal AI assistant unified with ELDO Browser:
 * - Persistent personal workspace (`~/.connect-ai/assistant/`, preserved across reinstalls):
 *     SOUL.md      (assistant persona & principles)
 *     USER.md      (user profile & preferences)
 *     MEMORY.md    (long-term personal memory)
 *     HEARTBEAT.md (proactive check-in / routine checklist)
 *     config.json  (provider-agnostic LLM config: Ollama, OpenAI, OpenRouter, Anthropic, Gemini, or Offline)
 *     sessions/    (topic-based JSONL conversation history)
 *     plugins/     (drop-in `.mjs` tool plugins auto-loaded at runtime)
 *     schedules.json (recurring / one-shot personal tasks)
 * - Built-in ELDO Browser & Productivity Tools + Tool-Calling Agent Loop
 */
import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  writeFileSync,
  appendFileSync,
} from "node:fs";
import { join } from "node:path";
import { homedir } from "node:os";
import { pathToFileURL } from "node:url";
import { probeEldo, createEldoClient, resolveEldoHome } from "./eldo-client.mjs";
import { startBrowser, resolveConnectAiHome } from "./eldo-browser.mjs";
import { checkAuthStatus, listProfiles, resolveProfileDir } from "./eldo-auth.mjs";
import {
  listCalendarEvents,
  addCalendarEvent,
  deleteCalendarEvent,
  parseKoreanCalendarIntent,
  getVoiceGuardStatus,
} from "./eldo-voice.mjs";

const TOPIC_RE = /^[a-zA-Z0-9._-]{1,48}$/;

export function resolveAssistantHome({ assistantHome, connectAiHome } = {}) {
  if (assistantHome) return assistantHome;
  if (process.env.ELDO_ASSISTANT_HOME) return process.env.ELDO_ASSISTANT_HOME;
  return join(resolveConnectAiHome(connectAiHome), "assistant");
}

function readJsonSafe(file, fallback = null) {
  try {
    return JSON.parse(readFileSync(file, "utf8"));
  } catch {
    return fallback;
  }
}

function readTextSafe(file, fallback = "") {
  try {
    return readFileSync(file, "utf8");
  } catch {
    return fallback;
  }
}

const DEFAULT_SOUL = `# SOUL — ELDO Personal AI Assistant

- 나는 사용자의 컴퓨터 안에서 함께 일하는 개인 AI 비서입니다.
- 간결하고 친절하며, 불필요한 추측 없이 실제 도구 결과에 기반해 답변합니다.
- 비밀번호, 2단계 인증(2FA), 결제처럼 민감한 작업은 절대 스스로 입력하지 않고 사용자에게 확인을 요청합니다.
- 사용자가 기억해 달라고 한 정보는 \`MEMORY.md\`에 정리해 다음 대화에서도 이어서 활용합니다.
`;

const DEFAULT_USER = `# USER — 사용자 프로필

- 이름: (원하는 호칭을 적어 주세요)
- 기본 언어: 한국어
- 자주 쓰는 서비스: YouTube, Google, Naver, GitHub
- 선호 스타일: 짧고 명확한 요약, 실행 가능한 단계별 안내
`;

const DEFAULT_MEMORY = `# MEMORY — 장기 기억

<!-- AI 비서가 기억해 두어야 할 중요한 선호, 프로젝트, 약속을 기록합니다. -->
`;

const DEFAULT_HEARTBEAT = `# HEARTBEAT — 정기 점검 체크리스트

- [ ] ELDO 브라우저 연결 상태 및 승인 대기 항목 확인
- [ ] 예약된 루틴 및 마감 일정 점검
`;

const DEFAULT_CONFIG = {
  provider: "offline", // "offline" | "ollama" | "openai" | "openrouter" | "anthropic" | "gemini"
  model: "llama3.2",
  baseUrl: "http://127.0.0.1:11434/v1",
  apiKeyEnv: "OPENAI_API_KEY",
  temperature: 0.3,
  maxToolSteps: 4,
};

/** Initialize the nanobot-inspired personal assistant workspace (idempotent, never overwrites personal files). */
export function ensureAssistantWorkspace({ assistantHome, connectAiHome } = {}) {
  const dir = resolveAssistantHome({ assistantHome, connectAiHome });
  const sessionsDir = join(dir, "sessions");
  const pluginsDir = join(dir, "plugins");
  mkdirSync(dir, { recursive: true });
  mkdirSync(sessionsDir, { recursive: true });
  mkdirSync(pluginsDir, { recursive: true });

  const defaults = [
    ["SOUL.md", DEFAULT_SOUL],
    ["USER.md", DEFAULT_USER],
    ["MEMORY.md", DEFAULT_MEMORY],
    ["HEARTBEAT.md", DEFAULT_HEARTBEAT],
    ["config.json", JSON.stringify(DEFAULT_CONFIG, null, 2) + "\n"],
    ["schedules.json", JSON.stringify({ schedules: [] }, null, 2) + "\n"],
  ];

  const created = [];
  for (const [name, content] of defaults) {
    const file = join(dir, name);
    if (!existsSync(file)) {
      writeFileSync(file, content, "utf8");
      created.push(name);
    }
  }

  return {
    dir,
    sessionsDir,
    pluginsDir,
    created,
    files: {
      soul: join(dir, "SOUL.md"),
      user: join(dir, "USER.md"),
      memory: join(dir, "MEMORY.md"),
      heartbeat: join(dir, "HEARTBEAT.md"),
      config: join(dir, "config.json"),
      schedules: join(dir, "schedules.json"),
    },
  };
}

export function loadAssistantConfig(opts = {}) {
  const ws = ensureAssistantWorkspace(opts);
  return { ...DEFAULT_CONFIG, ...(readJsonSafe(ws.files.config, {}) || {}) };
}

export function saveAssistantConfig(patch, opts = {}) {
  const ws = ensureAssistantWorkspace(opts);
  const current = loadAssistantConfig(opts);
  const next = { ...current, ...patch };
  writeFileSync(ws.files.config, JSON.stringify(next, null, 2) + "\n", "utf8");
  return next;
}

/* ---------------- Long-Term Memory (MEMORY.md) ---------------- */

export function appendMemory(note, { tag = "memo", ...opts } = {}) {
  const ws = ensureAssistantWorkspace(opts);
  const ts = new Date().toISOString().replace("T", " ").slice(0, 19);
  const line = `- [${ts}] (${tag}) ${String(note).trim()}\n`;
  appendFileSync(ws.files.memory, line, "utf8");
  return { ok: true, line: line.trim(), file: ws.files.memory };
}

export function searchMemory(query = "", opts = {}) {
  const ws = ensureAssistantWorkspace(opts);
  const lines = readTextSafe(ws.files.memory, "")
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.startsWith("- "));
  const q = String(query || "").trim().toLowerCase();
  const matches = q ? lines.filter((l) => l.toLowerCase().includes(q)) : lines;
  return { total: lines.length, matches, file: ws.files.memory };
}

/* ---------------- Topic-Based JSONL Sessions ---------------- */

function normalizeTopic(topic = "general") {
  const clean = String(topic || "general").trim().replace(/[^a-zA-Z0-9._-]/g, "-").slice(0, 48);
  return TOPIC_RE.test(clean) ? clean : "general";
}

export function listTopics(opts = {}) {
  const ws = ensureAssistantWorkspace(opts);
  let files = [];
  try {
    files = readdirSync(ws.sessionsDir).filter((f) => f.endsWith(".jsonl"));
  } catch {}
  if (!files.includes("general.jsonl")) files.unshift("general.jsonl");
  return files.map((f) => {
    const topic = f.replace(/\.jsonl$/, "");
    const full = join(ws.sessionsDir, f);
    const entries = readSession(topic, opts);
    return {
      topic,
      messageCount: entries.length,
      lastMessageAt: entries.at(-1)?.ts || null,
      preview: entries.at(-1)?.content?.slice(0, 80) || "",
      file: full,
    };
  });
}

export function readSession(topic = "general", opts = {}) {
  const ws = ensureAssistantWorkspace(opts);
  const file = join(ws.sessionsDir, `${normalizeTopic(topic)}.jsonl`);
  if (!existsSync(file)) return [];
  return readTextSafe(file, "")
    .split(/\r?\n/)
    .filter(Boolean)
    .map((line) => {
      try {
        return JSON.parse(line);
      } catch {
        return null;
      }
    })
    .filter(Boolean);
}

export function appendSession(topic, role, content, meta = {}, opts = {}) {
  const ws = ensureAssistantWorkspace(opts);
  const safeTopic = normalizeTopic(topic);
  const file = join(ws.sessionsDir, `${safeTopic}.jsonl`);
  const entry = { ts: new Date().toISOString(), role, content: String(content), ...meta };
  appendFileSync(file, JSON.stringify(entry) + "\n", "utf8");
  return entry;
}

/* ---------------- Schedules (Cron / Reminders) ---------------- */

export function listSchedules(opts = {}) {
  const ws = ensureAssistantWorkspace(opts);
  const db = readJsonSafe(ws.files.schedules, { schedules: [] }) || { schedules: [] };
  return Array.isArray(db.schedules) ? db.schedules : [];
}

export function addSchedule({ title, cron = "0 9 * * *", prompt, enabled = true }, opts = {}) {
  const ws = ensureAssistantWorkspace(opts);
  const schedules = listSchedules(opts);
  const item = {
    id: `sch-${Date.now().toString(36)}`,
    title: String(title || prompt || "Scheduled Task").slice(0, 80),
    cron: String(cron),
    prompt: String(prompt || title || ""),
    enabled: Boolean(enabled),
    createdAt: new Date().toISOString(),
  };
  schedules.push(item);
  writeFileSync(ws.files.schedules, JSON.stringify({ schedules }, null, 2) + "\n", "utf8");
  return item;
}

/* ---------------- Bookmarks Search Helper ---------------- */

export function searchEldoBookmarks(query = "", { home, profile, limit = 25 } = {}) {
  const dir = resolveEldoHome(home);
  const pDir = resolveProfileDir({ home: dir, profile });
  const bmFile = join(pDir, "Default", "Bookmarks");
  const doc = readJsonSafe(bmFile, null);
  const q = String(query || "").trim().toLowerCase();
  const hits = [];

  function walk(node, pathParts = []) {
    if (!node || typeof node !== "object" || hits.length >= limit) return;
    if (node.type === "url" && node.url) {
      const hay = `${node.name || ""} ${node.url} ${pathParts.join(" ")}`.toLowerCase();
      if (!q || hay.includes(q)) {
        hits.push({ name: node.name || node.url, url: node.url, folder: pathParts.join(" / ") });
      }
    } else if (node.type === "folder" && Array.isArray(node.children)) {
      const nextPath = node.name ? [...pathParts, node.name] : pathParts;
      for (const ch of node.children) walk(ch, nextPath);
    }
  }

  const roots = doc?.roots || {};
  for (const key of ["bookmark_bar", "other", "synced"]) walk(roots[key], []);
  return { totalReturned: hits.length, bookmarksFile: bmFile, items: hits };
}

/* ---------------- Extensible Tool Registry + Drop-in Plugins ---------------- */

export async function loadAssistantTools({ home, connectAiHome, assistantHome } = {}) {
  const ws = ensureAssistantWorkspace({ assistantHome, connectAiHome });
  const tools = new Map();

  const register = (tool) => {
    if (!tool?.name || typeof tool.run !== "function") return;
    tools.set(tool.name, tool);
  };

  register({
    name: "browser_status",
    source: "builtin",
    description: "Check live ELDO browser daemon health, mode, bridge connection, and open spaces.",
    parameters: { type: "object", properties: {} },
    async run() {
      const probe = await probeEldo({ home, timeout: 2500 });
      if (!probe.reachable) return probe;
      const client = createEldoClient({ home, timeout: 3000 });
      const [spaces, approvals] = await Promise.all([
        client.spaces().catch(() => ({ spaces: [] })),
        client.approvals().catch(() => ({ approvals: [] })),
      ]);
      return { ...probe, spaces: spaces.spaces || spaces, approvals: approvals.approvals || approvals };
    },
  });

  register({
    name: "browser_open",
    source: "builtin",
    description: "Open a URL inside the ELDO browser (optionally in mobile viewport).",
    parameters: {
      type: "object",
      properties: {
        url: { type: "string" },
        mobile: { type: "boolean" },
      },
      required: ["url"],
    },
    async run({ url, mobile = false }) {
      return startBrowser({ home, connectAiHome, url, mobile: Boolean(mobile), silent: true });
    },
  });

  register({
    name: "auth_status",
    source: "builtin",
    description: "Check which web services (YouTube, Google, Naver, GitHub, etc.) are logged in.",
    parameters: { type: "object", properties: { profile: { type: "string" } } },
    async run({ profile } = {}) {
      return checkAuthStatus({ home, profile });
    },
  });

  register({
    name: "bookmarks_search",
    source: "builtin",
    description: "Search bookmarks imported from Chrome into ELDO.",
    parameters: {
      type: "object",
      properties: { query: { type: "string" }, limit: { type: "number" } },
    },
    async run({ query = "", limit = 15 } = {}) {
      return searchEldoBookmarks(query, { home, limit });
    },
  });

  register({
    name: "memory_save",
    source: "builtin",
    description: "Save a personal fact, preference, or note to long-term MEMORY.md.",
    parameters: {
      type: "object",
      properties: { note: { type: "string" }, tag: { type: "string" } },
      required: ["note"],
    },
    async run({ note, tag = "memo" }) {
      return appendMemory(note, { tag, assistantHome: ws.dir });
    },
  });

  register({
    name: "memory_search",
    source: "builtin",
    description: "Search long-term MEMORY.md entries.",
    parameters: { type: "object", properties: { query: { type: "string" } } },
    async run({ query = "" } = {}) {
      return searchMemory(query, { assistantHome: ws.dir });
    },
  });

  register({
    name: "profiles_list",
    source: "builtin",
    description: "List all isolated ELDO browser profiles and active profile.",
    parameters: { type: "object", properties: {} },
    async run() {
      return listProfiles({ home });
    },
  });

  register({
    name: "schedule_add",
    source: "builtin",
    description: "Add a recurring scheduled task to schedules.json.",
    parameters: {
      type: "object",
      properties: { title: { type: "string" }, cron: { type: "string" }, prompt: { type: "string" } },
      required: ["prompt"],
    },
    async run({ title, cron = "0 9 * * *", prompt }) {
      return addSchedule({ title, cron, prompt }, { assistantHome: ws.dir });
    },
  });

  register({
    name: "schedule_list",
    source: "builtin",
    description: "List all personal scheduled tasks.",
    parameters: { type: "object", properties: {} },
    async run() {
      return { schedules: listSchedules({ assistantHome: ws.dir }) };
    },
  });

  register({
    name: "calendar_list",
    source: "builtin",
    description: "List personal calendar events (filterable by date YYYY-MM-DD or keyword query).",
    parameters: {
      type: "object",
      properties: { date: { type: "string" }, query: { type: "string" } },
    },
    async run({ date = "", query = "" } = {}) {
      return listCalendarEvents({ date, query, assistantHome: ws.dir });
    },
  });

  register({
    name: "calendar_add",
    source: "builtin",
    description: "Add an event to ELDO calendar and generate a 1-click Google Calendar link.",
    parameters: {
      type: "object",
      properties: {
        title: { type: "string" },
        date: { type: "string" },
        startTime: { type: "string" },
        endTime: { type: "string" },
        location: { type: "string" },
        notes: { type: "string" },
      },
      required: ["title"],
    },
    async run(args) {
      return addCalendarEvent({ ...args, source: "assistant" }, { assistantHome: ws.dir });
    },
  });

  register({
    name: "calendar_delete",
    source: "builtin",
    description: "Delete a calendar event by ID or title keyword (and optional date).",
    parameters: {
      type: "object",
      properties: { query: { type: "string" }, date: { type: "string" } },
      required: ["query"],
    },
    async run({ query, date = "" }) {
      return deleteCalendarEvent(query, { date, assistantHome: ws.dir });
    },
  });

  register({
    name: "voice_guard_status",
    source: "builtin",
    description: "Check SpeechBrain (ECAPA-TDNN) owner speaker verification status and enrollment.",
    parameters: { type: "object", properties: {} },
    async run() {
      return getVoiceGuardStatus({ assistantHome: ws.dir });
    },
  });

  register({
    name: "approval_answer",
    source: "builtin",
    description: "Approve or reject a pending ELDO browser HITL approval request.",
    parameters: {
      type: "object",
      properties: { id: { type: "string" }, ok: { type: "boolean" } },
      required: ["id", "ok"],
    },
    async run({ id, ok }) {
      const client = createEldoClient({ home, timeout: 4000 });
      return client.answerApproval(id, Boolean(ok));
    },
  });

  // Auto-load drop-in plugins from `<assistantHome>/plugins/*.mjs`
  let pluginFiles = [];
  try {
    pluginFiles = readdirSync(ws.pluginsDir).filter((f) => f.endsWith(".mjs")).sort();
  } catch {}

  const pluginErrors = [];
  for (const file of pluginFiles) {
    const full = join(ws.pluginsDir, file);
    try {
      const mod = await import(`${pathToFileURL(full).href}?t=${Date.now()}`);
      const exported = mod.default || mod.tool || mod.tools;
      const items = Array.isArray(exported) ? exported : exported ? [exported] : [];
      for (const item of items) {
        register({ ...item, source: `plugin:${file}` });
      }
    } catch (err) {
      pluginErrors.push({ file, error: err?.message || String(err) });
    }
  }

  return { tools, pluginErrors, pluginsDir: ws.pluginsDir };
}

/* ---------------- Provider-Agnostic Prompt & Agent Turn ---------------- */

function buildSystemPrompt(ws, tools) {
  const soul = readTextSafe(ws.files.soul, "").trim();
  const user = readTextSafe(ws.files.user, "").trim();
  const memory = readTextSafe(ws.files.memory, "").trim();
  const toolList = [...tools.values()].map((t) => `- ${t.name}: ${t.description}`).join("\n");
  return [
    soul,
    "---",
    user,
    "---",
    memory,
    "---",
    "Available tools:\n" + toolList,
  ].join("\n\n");
}

async function callOpenAiCompatible({ baseUrl, apiKey, model, messages, tools, temperature = 0.3 }) {
  const headers = { "content-type": "application/json" };
  if (apiKey) headers.authorization = `Bearer ${apiKey}`;
  const body = {
    model,
    temperature,
    messages,
    tools: [...tools.values()].map((t) => ({
      type: "function",
      function: { name: t.name, description: t.description, parameters: t.parameters || { type: "object", properties: {} } },
    })),
  };
  const res = await fetch(`${String(baseUrl).replace(/\/$/, "")}/chat/completions`, {
    method: "POST",
    headers,
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(45000),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data?.error?.message || `LLM HTTP ${res.status}`);
  return data?.choices?.[0]?.message || { role: "assistant", content: "" };
}

/**
 * Built-in offline command/intent router so the assistant works out of the box with ZERO API keys
 * (perfect for instant local smartphone control, bookmark lookup, memory, schedules, and ELDO status).
 */
async function runOfflineAssistant(message, tools) {
  const text = String(message || "").trim();
  const toolCalls = [];

  const runTool = async (name, args = {}) => {
    const t = tools.get(name);
    if (!t) throw new Error(`Tool "${name}" not found`);
    const result = await t.run(args);
    toolCalls.push({ name, args, result });
    return result;
  };

  // Explicit slash tool call: /tool <name> <json?>
  const slashMatch = /^\/tool\s+([\w.-]+)(?:\s+(.+))?$/i.exec(text);
  if (slashMatch) {
    const [, toolName, rawJson] = slashMatch;
    let parsedArgs = {};
    if (rawJson) {
      try {
        parsedArgs = JSON.parse(rawJson);
      } catch {
        parsedArgs = { input: rawJson };
      }
    }
    const res = await runTool(toolName, parsedArgs);
    return { reply: `도구 \`${toolName}\` 실행 결과:\n\`\`\`json\n${JSON.stringify(res, null, 2)}\n\`\`\``, toolCalls };
  }

  // Remember / Memory save
  const memSave = /^(?:기억해(?:줘)?|메모(?:해줘)?|remember)\s*[:：]?\s*(.+)$/i.exec(text);
  if (memSave) {
    const res = await runTool("memory_save", { note: memSave[1] });
    return { reply: `장기 기억(\`MEMORY.md\`)에 저장했어요:\n> ${res.line}`, toolCalls };
  }

  // Memory search
  if (/기억|메모|memory/i.test(text) && /찾|보여|목록|검색|list|search/i.test(text)) {
    const q = text.replace(/기억|메모|memory|찾아줘|보여줘|목록|검색|list|search/gi, "").trim();
    const res = await runTool("memory_search", { query: q });
    const body = res.matches.length ? res.matches.join("\n") : "아직 저장된 기억이 없어요. `기억해: ...` 로 저장해 보세요!";
    return { reply: `저장된 기억 (${res.matches.length}/${res.total}건):\n${body}`, toolCalls };
  }

  // Bookmarks search
  if (/북마크|즐겨찾기|bookmark/i.test(text)) {
    const q = text
      .replace(/북마크(?:에서|를|을|의)?|즐겨찾기(?:에서|를|을|의)?|bookmarks?|찾아\s*줘|찾아줘|검색해\s*줘|검색|보여\s*줘|보여줘|열어\s*줘|열어줘|목록/gi, "")
      .trim();
    const res = await runTool("bookmarks_search", { query: q, limit: 12 });
    if (!res.items.length) {
      return { reply: q ? `"${q}"와 일치하는 ELDO 북마크를 찾지 못했어요.` : "아직 ELDO 북마크가 비어 있어요. `eldo import bookmarks --browser chrome`으로 가져올 수 있어요.", toolCalls };
    }
    const lines = res.items.map((b, i) => `${i + 1}. **${b.name}** — ${b.url}`);
    return { reply: `ELDO 북마크 검색 결과 (${res.items.length}건):\n${lines.join("\n")}`, toolCalls };
  }

  // Open URL in ELDO
  const urlMatch = /(https?:\/\/[^\s]+)/i.exec(text);
  if (urlMatch && /열어|이동|접속|open|go/i.test(text)) {
    const mobile = /모바일|스마트폰|폰|mobile/i.test(text);
    const res = await runTool("browser_open", { url: urlMatch[1], mobile });
    return { reply: `ELDO 브라우저${mobile ? "(모바일 화면)" : ""}에서 ${urlMatch[1]} 페이지를 열었어요. (driver: ${res.driver})`, toolCalls };
  }

  // Auth status
  if (/로그인|계정|auth/i.test(text) && /상태|확인|status|어디/i.test(text)) {
    const res = await runTool("auth_status");
    const lines = res.services.map((s) => `- ${s.status === "logged_in" ? "✅" : "⚪"} ${s.nameKo} (\`${s.id}\`): ${s.status}`);
    return { reply: `현재 로그인 상태 (프로필 \`${res.profile}\`, ${res.loggedInCount}/${res.total}):\n${lines.join("\n")}`, toolCalls };
  }

  // Browser status
  if (/상태|브라우저|status|probe|연결/i.test(text)) {
    const res = await runTool("browser_status");
    return {
      reply: res.reachable
        ? `ELDO 브라우저가 정상 실행 중이에요! (\`${res.baseUrl}\`, ${res.mode} 모드, bridge=${Boolean(res.health?.bridge)}, 지연 ${res.latencyMs}ms)`
        : `ELDO 브라우저가 현재 꺼져 있어요 (${res.reason || "NOT_RUNNING"}). "브라우저 켜줘" 또는 \`eldo start\`로 켤 수 있어요.`,
      toolCalls,
    };
  }

  // Calendar CRUD (natural Korean calendar add / list / delete)
  const calParsed = parseKoreanCalendarIntent(text);
  if (calParsed.intent === "calendar_add") {
    const res = await runTool("calendar_add", calParsed.calendar);
    const ev = res.event;
    return {
      reply: `📅 일정을 등록했어요:\n- **${ev.title}** (${ev.date}${ev.startTime ? ` ${ev.startTime}` : ""})\n- Google 캘린더 바로가기: ${ev.googleCalendarUrl}`,
      toolCalls,
    };
  }
  if (calParsed.intent === "calendar_delete") {
    const res = await runTool("calendar_delete", {
      query: calParsed.calendar.query || calParsed.calendar.title || "",
      date: calParsed.calendar.date || "",
    });
    return {
      reply: res.deletedCount > 0
        ? `🗑️ 일정 ${res.deletedCount}건을 삭제했어요: ${res.deleted.map((e) => `${e.title} (${e.date})`).join(", ")}`
        : `삭제할 일정을 찾지 못했어요.`,
      toolCalls,
    };
  }
  if (calParsed.intent === "calendar_list" && !/예약\s*작업|루틴|cron/i.test(text)) {
    const res = await runTool("calendar_list", {
      date: calParsed.calendar.date || "",
      query: calParsed.calendar.query || "",
    });
    const lines = res.events.length
      ? res.events.map((e) => `- ${e.date}${e.startTime ? ` ${e.startTime}` : ""} · **${e.title}**`)
      : ["등록된 일정이 아직 없어요. `내일 오후 3시 치과 일정 추가해줘`처럼 말해 보세요!"];
    return { reply: `📅 일정 목록 (${res.events.length}건):\n${lines.join("\n")}`, toolCalls };
  }

  // Schedule list / add
  if (/예약|루틴|schedule|cron/i.test(text)) {
    const res = await runTool("schedule_list");
    const lines = res.schedules.length
      ? res.schedules.map((s) => `- \`${s.id}\` [${s.cron}] **${s.title}**`)
      : ["등록된 예약 작업이 아직 없어요. `eldo assistant schedule add \"매일 아침 요약\"`으로 추가할 수 있어요."];
    return { reply: `예약 작업 목록:\n${lines.join("\n")}`, toolCalls };
  }

  // Default helpful menu listing installed tools (including user plugins!)
  const customPlugins = [...tools.values()].filter((t) => t.source.startsWith("plugin:"));
  const pluginNote = customPlugins.length
    ? `\n\n**설치된 확장 플러그인 (${customPlugins.length}개)**: ${customPlugins.map((p) => `\`${p.name}\``).join(", ")}`
    : `\n\n💡 \`~/.connect-ai/assistant/plugins/\` 폴더에 \`.mjs\` 파일을 넣으면 나만의 도구가 자동 확장돼요!`;

  return {
    reply: [
      `안녕하세요! **ELDO 개인 AI 비서**예요 (현재 \`offline\` 로컬 도구 모드).`,
      `아래처럼 바로 명령해 보세요:`,
      `- \`브라우저 상태 확인해 줘\``,
      `- \`북마크에서 유튜브 찾아줘\``,
      `- \`https://www.youtube.com 열어줘\` (또는 \`모바일로 열어줘\`)`,
      `- \`기억해: 매일 오전 9시에 뉴스 요약하기\``,
      `- \`로그인 상태 확인해 줘\``,
      `- \`/tool <도구이름> {"key":"val"}\` (커스텀 플러그인 직접 실행)`,
      `\n🤖 자유 대화(LLM)를 켜려면 설정에서 **Ollama(무료 로컬)**, **OpenAI**, **OpenRouter**, **Gemini** API를 연결하세요.${pluginNote}`,
    ].join("\n"),
    toolCalls,
  };
}

/** Run one assistant turn on a topic, invoking built-in + drop-in plugin tools and persisting history. */
export async function runAssistantTurn(
  message,
  { topic = "general", home, connectAiHome, assistantHome } = {},
) {
  const ws = ensureAssistantWorkspace({ assistantHome, connectAiHome });
  const cfg = loadAssistantConfig({ assistantHome: ws.dir });
  const { tools, pluginErrors } = await loadAssistantTools({ home, connectAiHome, assistantHome: ws.dir });

  appendSession(topic, "user", message, {}, { assistantHome: ws.dir });

  const provider = String(cfg.provider || "offline").toLowerCase();
  const apiKey = cfg.apiKey || (cfg.apiKeyEnv ? process.env[cfg.apiKeyEnv] : "") || "";
  const canCallOpenAiCompat =
    provider === "ollama" || ((provider === "openai" || provider === "openrouter") && Boolean(apiKey));

  let reply = "";
  let toolCalls = [];

  if (canCallOpenAiCompat && !String(message).trim().startsWith("/tool ")) {
    const history = readSession(topic, { assistantHome: ws.dir }).slice(-12);
    const messages = [
      { role: "system", content: buildSystemPrompt(ws, tools) },
      ...history.map((m) => ({ role: m.role === "assistant" ? "assistant" : "user", content: m.content })),
    ];
    try {
      for (let step = 0; step < (cfg.maxToolSteps || 4); step++) {
        const msg = await callOpenAiCompatible({
          baseUrl: cfg.baseUrl,
          apiKey,
          model: cfg.model,
          messages,
          tools,
          temperature: cfg.temperature ?? 0.3,
        });
        if (Array.isArray(msg.tool_calls) && msg.tool_calls.length) {
          messages.push(msg);
          for (const tc of msg.tool_calls) {
            const name = tc.function?.name;
            let args = {};
            try {
              args = JSON.parse(tc.function?.arguments || "{}");
            } catch {}
            const tool = tools.get(name);
            let result;
            try {
              result = tool ? await tool.run(args) : { error: `Unknown tool: ${name}` };
            } catch (err) {
              result = { error: err?.message || String(err) };
            }
            toolCalls.push({ name, args, result });
            messages.push({ role: "tool", tool_call_id: tc.id, content: JSON.stringify(result) });
          }
          continue;
        }
        reply = msg.content || "";
        break;
      }
    } catch (err) {
      const fallback = await runOfflineAssistant(message, tools);
      reply = `⚠️ LLM(${provider}) 연결 실패로 로컬 도구 모드로 응답합니다 (${err?.message || err}).\n\n${fallback.reply}`;
      toolCalls = fallback.toolCalls;
    }
  } else {
    const res = await runOfflineAssistant(message, tools);
    reply = res.reply;
    toolCalls = res.toolCalls;
  }

  appendSession(topic, "assistant", reply, { toolCalls: toolCalls.map((t) => t.name) }, { assistantHome: ws.dir });

  return {
    ok: true,
    topic: normalizeTopic(topic),
    provider,
    reply,
    toolCalls,
    pluginErrors,
  };
}
