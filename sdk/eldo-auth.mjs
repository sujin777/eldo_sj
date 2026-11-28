/**
 * ELDO Phase 1 & Phase 2 Auth, Multi-Profile & Chrome Bookmark Importer
 * Zero external npm dependencies · Node.js 20+
 *
 * - Phase 1: Service registry (`registry/services.json`), `checkAuthStatus()`, `loginService()` (HITL)
 * - Phase 2A: Multi-account isolated profiles (`listProfiles`, `createProfile`, `useProfile`, `deleteProfile`)
 * - Phase 2B: Local Chromium browser scanner (`discoverLocalBrowsers`) & non-destructive Chrome bookmark importer (`importBookmarks`)
 */
import { randomUUID } from "node:crypto";
import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  writeFileSync,
  copyFileSync,
  rmSync,
  statSync,
} from "node:fs";
import { join, dirname } from "node:path";
import { homedir } from "node:os";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { resolveEldoHome, probeEldo } from "./eldo-client.mjs";
import {
  findInstalledEngine,
  findCabRuntime,
  writeBrowserLauncher,
  startBrowser,
  ensureBrowserProfile,
} from "./eldo-browser.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const BUILTIN_SERVICES_FILE = join(ROOT, "registry", "services.json");
const PROFILE_NAME_RE = /^[a-zA-Z0-9._-]{1,40}$/;

function readJsonSafe(file, fallback = null) {
  try {
    return JSON.parse(readFileSync(file, "utf8"));
  } catch {
    return fallback;
  }
}

function writeJsonPretty(file, data) {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, JSON.stringify(data, null, 2) + "\n", "utf8");
}

function toChromiumTimestamp(ms = Date.now()) {
  // Microseconds since 1601-01-01T00:00:00Z
  const EPOCH_OFFSET_US = 11644473600000000n;
  return String(BigInt(ms) * 1000n + EPOCH_OFFSET_US);
}

/* ============================================================================
 * Phase 1: Service Registry & Auth Status / HITL Login
 * ========================================================================== */

/** Load built-in services merged with optional user overrides in `<home>/services.json`. */
export function listServices({ home } = {}) {
  const builtin = readJsonSafe(BUILTIN_SERVICES_FILE, { services: [] })?.services || [];
  const dir = resolveEldoHome(home);
  const custom = readJsonSafe(join(dir, "services.json"), { services: [] })?.services || [];
  const map = new Map(builtin.map((s) => [s.id, s]));
  for (const c of custom) {
    if (c?.id) map.set(c.id, { ...(map.get(c.id) || {}), ...c });
  }
  return [...map.values()];
}

export function getService(id, { home } = {}) {
  const key = String(id || "").trim().toLowerCase();
  return listServices({ home }).find((s) => s.id.toLowerCase() === key) || null;
}

/**
 * Locate the Chromium Cookies SQLite file inside an ELDO profile.
 * Never decrypts values — only inspects plaintext ASCII/UTF-8 metadata (host_key & cookie name).
 */
function readCookieDbBuffer(profileDir) {
  const candidates = [
    join(profileDir, "Default", "Network", "Cookies"),
    join(profileDir, "Default", "Cookies"),
  ];
  for (const file of candidates) {
    if (existsSync(file)) {
      try {
        return { file, buf: readFileSync(file) };
      } catch {
        // File might be briefly locked on Windows while Chrome flushes; retry via temp read fallback
        return { file, buf: null, locked: true };
      }
    }
  }
  return { file: null, buf: null, locked: false };
}

function authCachePath(home) {
  return join(resolveEldoHome(home), "auth-state.json");
}

export function recordAuthState(serviceId, status, { home, profile = "default", note = "" } = {}) {
  const file = authCachePath(home);
  const db = readJsonSafe(file, { profiles: {} }) || { profiles: {} };
  db.profiles ||= {};
  db.profiles[profile] ||= {};
  db.profiles[profile][serviceId] = {
    status,
    updatedAt: new Date().toISOString(),
    ...(note ? { note } : {}),
  };
  writeJsonPretty(file, db);
  return db.profiles[profile][serviceId];
}

function readSignedInGoogleAccounts(profileDir, cachedGoogleAccount = null) {
  const emails = new Set();
  const prefs = readJsonSafe(join(profileDir, "Default", "Preferences"), null);
  const accounts = Array.isArray(prefs?.account_info) ? prefs.account_info : [];
  for (const a of accounts) {
    if (typeof a?.email === "string" && a.email.includes("@")) emails.add(a.email);
  }
  if (cachedGoogleAccount?.email && cachedGoogleAccount.email.includes("@")) {
    emails.add(cachedGoogleAccount.email);
  }
  return [...emails];
}

export function getCachedGoogleAccount({ home, profile } = {}) {
  const dir = resolveEldoHome(home);
  const active = profile || getActiveProfileName({ home: dir });
  const db = readJsonSafe(authCachePath(dir), { profiles: {} }) || { profiles: {} };
  const acct = db.profiles?.[active]?.__googleAccount || null;
  if (acct?.email) return acct;
  const prefEmails = readSignedInGoogleAccounts(resolveProfileDir({ home: dir, profile: active }));
  if (prefEmails.length) return { email: prefEmails[0], name: "", source: "preferences", updatedAt: null };
  return null;
}

export function saveGoogleAccount(account, { home, profile } = {}) {
  const dir = resolveEldoHome(home);
  const active = profile || getActiveProfileName({ home: dir });
  const file = authCachePath(dir);
  const db = readJsonSafe(file, { profiles: {} }) || { profiles: {} };
  db.profiles ||= {};
  db.profiles[active] ||= {};
  const record = {
    email: String(account.email || "").trim(),
    name: String(account.name || "").trim(),
    source: account.source || "live",
    updatedAt: new Date().toISOString(),
  };
  db.profiles[active].__googleAccount = record;
  for (const id of ["google", "youtube", "gemini"]) {
    db.profiles[active][id] = { status: "logged_in", email: record.email, updatedAt: record.updatedAt };
  }
  writeJsonPretty(file, db);
  return record;
}

/**
 * Live-detect the signed-in Google email from a running ELDO browser by reading the visible
 * Google Account label on myaccount.google.com (no password/cookie decryption).
 */
export async function detectLiveGoogleAccount({ home, connectAiHome, profile } = {}) {
  const dir = resolveEldoHome(home);
  const active = profile || getActiveProfileName({ home: dir });
  const probe = await probeEldo({ home: dir, timeout: 2500 });
  const runtime = findCabRuntime({ connectAiHome });
  if (!probe.reachable || !runtime) {
    return { detected: false, reason: !probe.reachable ? "ELDO_NOT_RUNNING" : "NO_CAB_RUNTIME", account: getCachedGoogleAccount({ home: dir, profile: active }) };
  }

  const script = `
const task = await taskSpace("eldo-google-account-check");
const page = task.page("p1");
await page.goto("https://myaccount.google.com/");
await page.waitForTimeout(3000);
const url = await page.url();
const info = await page.evaluate(() => {
  const re = /([a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\\.[a-zA-Z]{2,})/;
  const sels = ['a[aria-label*="@"]', 'button[aria-label*="@"]', '[data-email*="@"]', 'header', 'main'];
  for (const s of sels) {
    for (const el of document.querySelectorAll(s)) {
      const txt = el.getAttribute('data-email') || el.getAttribute('aria-label') || el.innerText || '';
      const m = re.exec(txt);
      if (m) {
        const nm = /Google\\s*(?:계정|Account)\\s*[:：]\\s*([^\\n(]+)/i.exec(txt);
        return { email: m[1], name: nm ? nm[1].trim() : '' };
      }
    }
  }
  return null;
});
await task.finish({ keep: [] });
console.log("__ELDO_GOOGLE_ACCT__" + JSON.stringify({ url, info }));
`;
  const r = spawnSync(process.execPath, [runtime.cabBin, "nodejs"], {
    input: script,
    encoding: "utf8",
    env: { ...process.env, CAB_AGENT: "eldo-auth", CAB_SHOW: "0", ELDO_HOME: dir, CAB_HOME: dir },
    timeout: 30000,
  });
  const line = (r.stdout || "").split(/\r?\n/).find((l) => l.includes("__ELDO_GOOGLE_ACCT__"));
  if (!line) {
    return { detected: false, reason: "SCAN_FAILED", account: getCachedGoogleAccount({ home: dir, profile: active }) };
  }
  try {
    const parsed = JSON.parse(line.slice(line.indexOf("__ELDO_GOOGLE_ACCT__") + "__ELDO_GOOGLE_ACCT__".length));
    if (parsed?.info?.email) {
      const saved = saveGoogleAccount({ ...parsed.info, source: "myaccount.google.com" }, { home: dir, profile: active });
      return { detected: true, account: saved };
    }
    return { detected: false, reason: "NOT_SIGNED_IN", url: parsed.url, account: null };
  } catch {
    return { detected: false, reason: "PARSE_ERROR", account: getCachedGoogleAccount({ home: dir, profile: active }) };
  }
}

/**
 * Inspect authentication presence for all (or selected) services in an ELDO profile.
 * Safe & zero-decryption: checks plaintext domain + cookie-name markers inside the local Cookies DB,
 * Chromium Preferences `account_info`, and cached Google account / HITL login timestamps.
 */
export function checkAuthStatus({ home, profile, serviceIds = null } = {}) {
  const dir = resolveEldoHome(home);
  const active = profile || getActiveProfileName({ home: dir });
  const profileDir = resolveProfileDir({ home: dir, profile: active });
  const cookieDb = readCookieDbBuffer(profileDir);
  const cache = readJsonSafe(authCachePath(dir), { profiles: {} })?.profiles?.[active] || {};
  const cachedGoogleAccount = cache.__googleAccount || null;
  const googleAccounts = readSignedInGoogleAccounts(profileDir, cachedGoogleAccount);

  let services = listServices({ home: dir });
  if (Array.isArray(serviceIds) && serviceIds.length) {
    const wanted = new Set(serviceIds.map((s) => String(s).toLowerCase()));
    services = services.filter((s) => wanted.has(s.id.toLowerCase()));
  }

  const googleFamily = new Set(["google", "youtube", "gemini"]);

  const results = services.map((svc) => {
    const cached = cache[svc.id] || null;
    const googleEmail = googleFamily.has(svc.id) && googleAccounts.length > 0 ? googleAccounts[0] : null;
    const hasGooglePrefAccount = Boolean(googleEmail);

    if (!cookieDb.buf) {
      return {
        id: svc.id,
        name: svc.name,
        nameKo: svc.nameKo,
        status: hasGooglePrefAccount
          ? "logged_in"
          : (cached?.status || (cookieDb.locked ? "unknown_locked" : "logged_out")),
        email: googleEmail || cached?.email || null,
        cookieFileLocked: Boolean(cookieDb.locked),
        matchedDomains: hasGooglePrefAccount ? ["google.com"] : [],
        matchedCookies: hasGooglePrefAccount ? [`account:${googleEmail}`] : [],
        lastLoginAt: cached?.updatedAt || cachedGoogleAccount?.updatedAt || null,
        loginUrl: svc.loginUrl,
      };
    }

    const matchedDomains = (svc.domains || []).filter((d) => cookieDb.buf.includes(Buffer.from(d, "utf8")));
    const matchedCookies = (svc.cookieNames || []).filter((c) => cookieDb.buf.includes(Buffer.from(c, "utf8")));
    const hasSession = (matchedDomains.length > 0 && matchedCookies.length > 0) || hasGooglePrefAccount;

    return {
      id: svc.id,
      name: svc.name,
      nameKo: svc.nameKo,
      status: hasSession ? "logged_in" : (cached?.status === "logged_in" ? "maybe_expired" : "logged_out"),
      email: googleEmail || cached?.email || null,
      cookieFileLocked: false,
      matchedDomains: hasSession && !matchedDomains.length && hasGooglePrefAccount ? ["google.com"] : matchedDomains,
      matchedCookies: hasSession && !matchedCookies.length && hasGooglePrefAccount ? [`account:${googleEmail}`] : matchedCookies,
      lastLoginAt: cached?.updatedAt || cachedGoogleAccount?.updatedAt || null,
      loginUrl: svc.loginUrl,
    };
  });

  return {
    home: dir,
    profile: active,
    profileDir,
    cookieFile: cookieDb.file,
    googleAccount: googleAccounts.length
      ? { email: googleAccounts[0], name: cachedGoogleAccount?.name || "", updatedAt: cachedGoogleAccount?.updatedAt || null }
      : null,
    loggedInCount: results.filter((r) => r.status === "logged_in").length,
    total: results.length,
    services: results,
  };
}

/**
 * Start a Human-in-the-Loop login flow for a known service ID or custom URL.
 * Opens the login page in ELDO browser (never touches passwords/2FA).
 */
export async function loginService(
  serviceIdOrUrl,
  { home, connectAiHome, profile, mode = "ext", silent = false } = {},
) {
  const dir = resolveEldoHome(home);
  const active = profile || getActiveProfileName({ home: dir });
  const isUrl = /^https?:\/\//i.test(String(serviceIdOrUrl || ""));
  const svc = isUrl ? null : getService(serviceIdOrUrl, { home: dir });
  if (!isUrl && !svc) {
    const ids = listServices({ home: dir }).map((s) => s.id).join(", ");
    throw new Error(`Unknown service "${serviceIdOrUrl}". Available services: ${ids}`);
  }

  const loginUrl = isUrl ? serviceIdOrUrl : svc.loginUrl;
  const serviceId = isUrl ? new URL(serviceIdOrUrl).hostname : svc.id;

  const launch = await startBrowser({
    home: dir,
    connectAiHome,
    mode,
    url: loginUrl,
    silent,
    autoInstall: true,
  });

  recordAuthState(serviceId, "login_opened", { home: dir, profile: active, note: loginUrl });

  return {
    ok: true,
    service: svc || { id: serviceId, name: serviceId, nameKo: serviceId, loginUrl },
    profile: active,
    loginUrl,
    launch,
  };
}

/* ============================================================================
 * Phase 2A: Multi-Account Isolated Profiles (`eldo profile`)
 * ========================================================================== */

function profilesMetaPath(home) {
  return join(resolveEldoHome(home), "profiles.json");
}

function readProfilesMeta(home) {
  return readJsonSafe(profilesMetaPath(home), { active: "default", profiles: {} }) || { active: "default", profiles: {} };
}

export function getActiveProfileName({ home } = {}) {
  return readProfilesMeta(home).active || "default";
}

export function resolveProfileDir({ home, profile } = {}) {
  const dir = resolveEldoHome(home);
  const name = profile || getActiveProfileName({ home: dir });
  if (!name || name === "default") return join(dir, "profile");
  if (!PROFILE_NAME_RE.test(name)) {
    throw new Error(`Invalid profile name "${name}". Use 1-40 chars of letters, digits, ".", "_", "-".`);
  }
  return join(dir, "profiles", name);
}

/** Count URLs and folders in a Chromium Bookmarks JSON object. */
export function countBookmarksTree(data) {
  let urls = 0;
  let folders = 0;
  function walk(node) {
    if (!node || typeof node !== "object") return;
    if (node.type === "url") urls++;
    else if (node.type === "folder") {
      folders++;
      if (Array.isArray(node.children)) {
        for (const ch of node.children) walk(ch);
      }
    }
  }
  const roots = data?.roots || {};
  for (const key of ["bookmark_bar", "other", "synced"]) {
    if (roots[key] && Array.isArray(roots[key].children)) {
      for (const ch of roots[key].children) walk(ch);
    }
  }
  return { urls, folders };
}

function profileStats(profileDir) {
  const bmFile = join(profileDir, "Default", "Bookmarks");
  const bm = existsSync(bmFile) ? readJsonSafe(bmFile, null) : null;
  const counts = bm ? countBookmarksTree(bm) : { urls: 0, folders: 0 };
  const hasCookies =
    existsSync(join(profileDir, "Default", "Network", "Cookies")) ||
    existsSync(join(profileDir, "Default", "Cookies"));
  return {
    exists: existsSync(profileDir),
    bookmarksCount: counts.urls,
    bookmarkFolders: counts.folders,
    hasCookies,
  };
}

export function listProfiles({ home } = {}) {
  const dir = resolveEldoHome(home);
  const meta = readProfilesMeta(dir);
  const names = new Set(["default", ...Object.keys(meta.profiles || {})]);
  const profilesRoot = join(dir, "profiles");
  if (existsSync(profilesRoot)) {
    try {
      for (const entry of readdirSync(profilesRoot)) {
        const full = join(profilesRoot, entry);
        if (statSync(full).isDirectory() && PROFILE_NAME_RE.test(entry)) names.add(entry);
      }
    } catch {}
  }

  const list = [...names].map((name) => {
    const pDir = resolveProfileDir({ home: dir, profile: name });
    const info = meta.profiles?.[name] || {};
    return {
      name,
      active: (meta.active || "default") === name,
      description: info.description || (name === "default" ? "Default ELDO profile" : ""),
      createdAt: info.createdAt || null,
      path: pDir,
      ...profileStats(pDir),
    };
  });

  return { home: dir, active: meta.active || "default", profiles: list };
}

export function createProfile(name, { home, description = "" } = {}) {
  if (!name || name === "default" || !PROFILE_NAME_RE.test(name)) {
    throw new Error(`Invalid profile name "${name}". Choose a name (letters, digits, ".", "_", "-") other than "default".`);
  }
  const dir = resolveEldoHome(home);
  ensureBrowserProfile({ home: dir });
  const pDir = resolveProfileDir({ home: dir, profile: name });
  mkdirSync(join(pDir, "Default"), { recursive: true });

  const meta = readProfilesMeta(dir);
  meta.profiles ||= {};
  meta.profiles[name] = {
    description,
    createdAt: meta.profiles[name]?.createdAt || new Date().toISOString(),
  };
  writeJsonPretty(profilesMetaPath(dir), meta);

  return { name, path: pDir, description, createdAt: meta.profiles[name].createdAt };
}

export function useProfile(name, { home, connectAiHome } = {}) {
  const dir = resolveEldoHome(home);
  const pDir = resolveProfileDir({ home: dir, profile: name });
  if (name !== "default" && !existsSync(pDir)) {
    throw new Error(`Profile "${name}" does not exist. Create it first: eldo profile create ${name}`);
  }
  mkdirSync(join(pDir, "Default"), { recursive: true });

  const meta = readProfilesMeta(dir);
  meta.active = name;
  writeJsonPretty(profilesMetaPath(dir), meta);

  const enginePath = findInstalledEngine({ home: dir });
  const runtime = findCabRuntime({ connectAiHome });
  let launcherPath = null;
  if (enginePath) {
    launcherPath = writeProfileLauncher({ home: dir, enginePath, profileDir: pDir, profileName: name, cabBin: name === "default" ? runtime?.cabBin : null });
  }
  return { active: name, path: pDir, launcherPath };
}

export function deleteProfile(name, { home } = {}) {
  if (!name || name === "default") {
    throw new Error('Cannot delete the "default" profile.');
  }
  const dir = resolveEldoHome(home);
  const pDir = resolveProfileDir({ home: dir, profile: name });
  const existed = existsSync(pDir);
  if (existed) rmSync(pDir, { recursive: true, force: true });

  const meta = readProfilesMeta(dir);
  if (meta.profiles) delete meta.profiles[name];
  if (meta.active === name) meta.active = "default";
  writeJsonPretty(profilesMetaPath(dir), meta);

  return { deleted: name, existed, active: meta.active };
}

function writeProfileLauncher({ home, enginePath, profileDir, profileName, cabBin, platform = process.platform }) {
  if (profileName === "default") {
    return writeBrowserLauncher({ home, enginePath, cabBin, platform });
  }
  const dir = resolveEldoHome(home);
  if (platform === "win32") {
    const launcherPath = join(dir, `Launch-ELDO-${profileName}.cmd`);
    const lines = [
      "@echo off",
      "setlocal",
      'set "URL=%~1"',
      'if "%URL%"=="" set "URL=https://eldobrowser.com"',
      `start "" "${enginePath}" --user-data-dir="${profileDir}" --no-first-run --no-default-browser-check --window-size=1280,860 --new-window "%URL%"`,
    ];
    writeFileSync(launcherPath, lines.join("\r\n") + "\r\n", "utf8");
    return launcherPath;
  }
  const launcherPath = join(dir, `launch-eldo-${profileName}.sh`);
  writeFileSync(
    launcherPath,
    `#!/usr/bin/env bash\n"${enginePath}" --user-data-dir="${profileDir}" --no-first-run --no-default-browser-check --new-window "\${1:-https://eldobrowser.com}" &\n`,
    "utf8",
  );
  return launcherPath;
}

/* ============================================================================
 * Phase 2B: Local Browser Scanner & Chrome Bookmark Importer (`eldo import`)
 * ========================================================================== */

function browserUserDataRoots({ platform = process.platform, env = process.env, home = homedir() } = {}) {
  if (platform === "win32") {
    const localApp = env.LOCALAPPDATA || join(home, "AppData", "Local");
    return [
      { id: "chrome", label: "Google Chrome", root: join(localApp, "Google", "Chrome", "User Data") },
      { id: "edge", label: "Microsoft Edge", root: join(localApp, "Microsoft", "Edge", "User Data") },
      { id: "brave", label: "Brave", root: join(localApp, "BraveSoftware", "Brave-Browser", "User Data") },
      { id: "ego", label: "Ego Lite", root: join(localApp, "Citro Labs", "ego lite", "User Data") },
    ];
  }
  if (platform === "darwin") {
    const appSupport = join(home, "Library", "Application Support");
    return [
      { id: "chrome", label: "Google Chrome", root: join(appSupport, "Google", "Chrome") },
      { id: "edge", label: "Microsoft Edge", root: join(appSupport, "Microsoft Edge") },
      { id: "brave", label: "Brave", root: join(appSupport, "BraveSoftware", "Brave-Browser") },
    ];
  }
  const cfg = env.XDG_CONFIG_HOME || join(home, ".config");
  return [
    { id: "chrome", label: "Google Chrome", root: join(cfg, "google-chrome") },
    { id: "chromium", label: "Chromium", root: join(cfg, "chromium") },
    { id: "edge", label: "Microsoft Edge", root: join(cfg, "microsoft-edge") },
    { id: "brave", label: "Brave", root: join(cfg, "BraveSoftware", "Brave-Browser") },
  ];
}

/** Discover installed Chromium browsers and their profiles + bookmark counts on this machine. */
export function discoverLocalBrowsers({ platform = process.platform, env = process.env, home = homedir(), customRoots = null } = {}) {
  const candidates = customRoots || browserUserDataRoots({ platform, env, home });
  const browsers = [];

  for (const b of candidates) {
    if (!existsSync(b.root)) continue;
    const localState = readJsonSafe(join(b.root, "Local State"), null);
    const infoCache = localState?.profile?.info_cache || {};

    let entries = [];
    try {
      entries = readdirSync(b.root).filter((name) => {
        if (name !== "Default" && !/^Profile \d+$/.test(name)) return false;
        const full = join(b.root, name);
        try {
          return statSync(full).isDirectory();
        } catch {
          return false;
        }
      });
    } catch {}

    const profiles = entries.map((dirName) => {
      const bmFile = join(b.root, dirName, "Bookmarks");
      const bm = existsSync(bmFile) ? readJsonSafe(bmFile, null) : null;
      const counts = bm ? countBookmarksTree(bm) : { urls: 0, folders: 0 };
      const meta = infoCache[dirName] || {};
      return {
        dirName,
        displayName: meta.name || meta.gaia_name || dirName,
        account: meta.user_name || null,
        bookmarksFile: existsSync(bmFile) ? bmFile : null,
        bookmarksCount: counts.urls,
        bookmarkFolders: counts.folders,
      };
    });

    if (profiles.length) {
      browsers.push({
        id: b.id,
        label: b.label,
        root: b.root,
        profiles,
        totalBookmarks: profiles.reduce((acc, p) => acc + p.bookmarksCount, 0),
      });
    }
  }

  return browsers;
}

function emptyBookmarksDoc() {
  const now = toChromiumTimestamp();
  return {
    roots: {
      bookmark_bar: {
        children: [],
        date_added: now,
        date_last_used: "0",
        date_modified: now,
        guid: randomUUID(),
        id: "1",
        name: "북마크바",
        type: "folder",
      },
      other: {
        children: [],
        date_added: now,
        date_last_used: "0",
        date_modified: now,
        guid: randomUUID(),
        id: "2",
        name: "기타 북마크",
        type: "folder",
      },
      synced: {
        children: [],
        date_added: now,
        date_last_used: "0",
        date_modified: now,
        guid: randomUUID(),
        id: "3",
        name: "모바일 북마크",
        type: "folder",
      },
    },
    version: 1,
  };
}

function maxNodeId(doc) {
  let max = 3;
  function walk(node) {
    if (!node || typeof node !== "object") return;
    const n = Number(node.id);
    if (Number.isFinite(n) && n > max) max = n;
    if (Array.isArray(node.children)) {
      for (const ch of node.children) walk(ch);
    }
  }
  const roots = doc?.roots || {};
  for (const k of Object.keys(roots)) walk(roots[k]);
  return max;
}

function collectUrls(node, set = new Set()) {
  if (!node || typeof node !== "object") return set;
  if (node.type === "url" && node.url) set.add(node.url);
  if (Array.isArray(node.children)) {
    for (const ch of node.children) collectUrls(ch, set);
  }
  return set;
}

/**
 * Pure non-destructive Chrome bookmarks merger.
 * Modes:
 * - "merge"   (default): merges bookmark_bar / other / synced directly, skipping duplicate URLs
 * - "folder"  : places all imported Chrome bookmarks inside a clean folder on ELDO's bookmark_bar
 * - "replace" : replaces ELDO's Bookmarks roots cleanly with a re-indexed copy of Chrome's Bookmarks
 */
export function mergeChromeBookmarks(
  sourceDoc,
  targetDoc = null,
  { mode = "merge", folderName = "Chrome 북마크" } = {},
) {
  const base = mode === "replace" || !targetDoc?.roots ? emptyBookmarksDoc() : structuredClone(targetDoc);
  delete base.checksum; // Chrome regenerates a fresh checksum automatically on launch

  let nextId = maxNodeId(base) + 1;
  const existingUrls = mode === "replace" ? new Set() : collectUrls(base.roots.bookmark_bar);
  if (mode !== "replace") {
    collectUrls(base.roots.other, existingUrls);
    collectUrls(base.roots.synced, existingUrls);
  }

  let addedUrls = 0;
  let skippedDuplicates = 0;
  let addedFolders = 0;

  function cloneNode(node) {
    if (!node || typeof node !== "object") return null;
    if (node.type === "url") {
      if (!node.url) return null;
      if (mode === "merge" && existingUrls.has(node.url)) {
        skippedDuplicates++;
        return null;
      }
      existingUrls.add(node.url);
      addedUrls++;
      return {
        date_added: node.date_added || toChromiumTimestamp(),
        date_last_used: node.date_last_used || "0",
        guid: randomUUID(),
        id: String(nextId++),
        name: node.name || node.url,
        type: "url",
        url: node.url,
      };
    }
    if (node.type === "folder") {
      const children = [];
      for (const ch of node.children || []) {
        const cloned = cloneNode(ch);
        if (cloned) children.push(cloned);
      }
      // In merge mode, omit folders whose URLs were all duplicates (unless explicitly empty in replace mode)
      if (mode === "merge" && children.length === 0 && (node.children || []).length > 0) return null;
      addedFolders++;
      return {
        children,
        date_added: node.date_added || toChromiumTimestamp(),
        date_last_used: node.date_last_used || "0",
        date_modified: node.date_modified || toChromiumTimestamp(),
        guid: randomUUID(),
        id: String(nextId++),
        name: node.name || "Folder",
        type: "folder",
      };
    }
    return null;
  }

  const srcRoots = sourceDoc?.roots || {};

  if (mode === "folder") {
    const folderChildren = [];
    for (const rootKey of ["bookmark_bar", "other", "synced"]) {
      const rootNode = srcRoots[rootKey];
      if (!rootNode || !Array.isArray(rootNode.children) || !rootNode.children.length) continue;
      if (rootKey === "bookmark_bar") {
        for (const ch of rootNode.children) {
          const cloned = cloneNode(ch);
          if (cloned) folderChildren.push(cloned);
        }
      } else {
        const subChildren = [];
        for (const ch of rootNode.children) {
          const cloned = cloneNode(ch);
          if (cloned) subChildren.push(cloned);
        }
        if (subChildren.length) {
          addedFolders++;
          folderChildren.push({
            children: subChildren,
            date_added: toChromiumTimestamp(),
            date_last_used: "0",
            date_modified: toChromiumTimestamp(),
            guid: randomUUID(),
            id: String(nextId++),
            name: rootNode.name || rootKey,
            type: "folder",
          });
        }
      }
    }
    if (folderChildren.length) {
      addedFolders++;
      base.roots.bookmark_bar.children.push({
        children: folderChildren,
        date_added: toChromiumTimestamp(),
        date_last_used: "0",
        date_modified: toChromiumTimestamp(),
        guid: randomUUID(),
        id: String(nextId++),
        name: folderName,
        type: "folder",
      });
    }
  } else {
    for (const rootKey of ["bookmark_bar", "other", "synced"]) {
      const srcRoot = srcRoots[rootKey];
      const dstRoot = base.roots[rootKey];
      if (!srcRoot || !dstRoot || !Array.isArray(srcRoot.children)) continue;
      for (const ch of srcRoot.children) {
        if (mode === "merge" && ch.type === "folder") {
          // Merge into an existing folder with the same name if present at this level
          const existingFolder = dstRoot.children.find((x) => x.type === "folder" && x.name === ch.name);
          if (existingFolder) {
            for (const sub of ch.children || []) {
              const cloned = cloneNode(sub);
              if (cloned) existingFolder.children.push(cloned);
            }
            continue;
          }
        }
        const cloned = cloneNode(ch);
        if (cloned) dstRoot.children.push(cloned);
      }
    }
  }

  return {
    merged: base,
    stats: {
      addedUrls,
      addedFolders,
      skippedDuplicates,
      totalAfter: countBookmarksTree(base),
    },
  };
}

function enableBookmarkBar(profileDir) {
  const prefFile = join(profileDir, "Default", "Preferences");
  const prefs = existsSync(prefFile) ? readJsonSafe(prefFile, {}) || {} : {};
  prefs.bookmark_bar ||= {};
  prefs.bookmark_bar.show_on_all_tabs = true;
  writeJsonPretty(prefFile, prefs);
}

/**
 * Import bookmarks from a local Chromium browser (default: Google Chrome) into an ELDO profile.
 * Automatically backs up existing ELDO `Bookmarks` before writing.
 */
export function importBookmarks({
  browser = "chrome",
  sourceProfile = "Default",
  allProfiles = false,
  home,
  targetProfile,
  mode = "merge",
  folderName = null,
  dryRun = false,
  customRoots = null,
} = {}) {
  const dir = resolveEldoHome(home);
  const activeProfile = targetProfile || getActiveProfileName({ home: dir });
  const targetDir = resolveProfileDir({ home: dir, profile: activeProfile });
  const browsers = discoverLocalBrowsers({ customRoots });
  const foundBrowser = browsers.find((b) => b.id.toLowerCase() === String(browser).toLowerCase());

  if (!foundBrowser) {
    const avail = browsers.map((b) => b.id).join(", ") || "none";
    throw new Error(`Browser "${browser}" not found on this machine. Detected browsers: ${avail}`);
  }

  const chosenProfiles = allProfiles
    ? foundBrowser.profiles.filter((p) => p.bookmarksFile && p.bookmarksCount > 0)
    : foundBrowser.profiles.filter(
        (p) =>
          p.dirName.toLowerCase() === String(sourceProfile).toLowerCase() ||
          p.displayName.toLowerCase() === String(sourceProfile).toLowerCase(),
      );

  if (!chosenProfiles.length) {
    const avail = foundBrowser.profiles.map((p) => `${p.dirName} (${p.displayName}, ${p.bookmarksCount} bookmarks)`).join(", ");
    throw new Error(`Profile "${sourceProfile}" not found in ${foundBrowser.label}. Available: ${avail}`);
  }

  const targetDefaultDir = join(targetDir, "Default");
  const targetBmFile = join(targetDefaultDir, "Bookmarks");
  let currentDoc = existsSync(targetBmFile) ? readJsonSafe(targetBmFile, null) : null;

  let totalAddedUrls = 0;
  let totalAddedFolders = 0;
  let totalSkippedDuplicates = 0;
  const importedFrom = [];

  for (let i = 0; i < chosenProfiles.length; i++) {
    const p = chosenProfiles[i];
    if (!p.bookmarksFile) continue;
    const srcDoc = readJsonSafe(p.bookmarksFile, null);
    if (!srcDoc) continue;
    const effectiveMode = i === 0 ? mode : (mode === "replace" ? "merge" : mode);
    const label = folderName || `${foundBrowser.label} (${p.displayName})`;
    const { merged, stats } = mergeChromeBookmarks(srcDoc, currentDoc, {
      mode: effectiveMode,
      folderName: label,
    });
    currentDoc = merged;
    totalAddedUrls += stats.addedUrls;
    totalAddedFolders += stats.addedFolders;
    totalSkippedDuplicates += stats.skippedDuplicates;
    importedFrom.push({
      dirName: p.dirName,
      displayName: p.displayName,
      sourceBookmarks: p.bookmarksCount,
      addedUrls: stats.addedUrls,
      addedFolders: stats.addedFolders,
      skippedDuplicates: stats.skippedDuplicates,
    });
  }

  let backupFile = null;
  if (!dryRun && currentDoc) {
    mkdirSync(targetDefaultDir, { recursive: true });
    if (existsSync(targetBmFile)) {
      backupFile = `${targetBmFile}.bak.${Date.now()}`;
      copyFileSync(targetBmFile, backupFile);
    }
    writeJsonPretty(targetBmFile, currentDoc);
    enableBookmarkBar(targetDir);
  }

  return {
    ok: true,
    dryRun,
    mode,
    browser: foundBrowser.id,
    browserLabel: foundBrowser.label,
    targetProfile: activeProfile,
    targetBookmarksFile: targetBmFile,
    backupFile,
    importedFrom,
    addedUrls: totalAddedUrls,
    addedFolders: totalAddedFolders,
    skippedDuplicates: totalSkippedDuplicates,
    totalAfter: currentDoc ? countBookmarksTree(currentDoc) : { urls: 0, folders: 0 },
  };
}
