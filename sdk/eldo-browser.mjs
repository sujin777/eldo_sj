/**
 * ELDO Self-Contained Browser Engine Installer, Windows Bridge Patcher & Launcher
 * Zero external npm dependencies · Node.js 20+
 *
 * Solves:
 * - Zero-click CLI installation of the codec-complete ELDO Chromium engine (`npx sujin777/eldo`)
 * - Fix #3: Windows `ext` mode unpacked extension ID mismatch (Chrome hashes UTF-16LE on Windows,
 *   causing `rejected upgrade /ext` / `CAB_NO_BRIDGE` in connect-ai-browser <= 0.5.3)
 * - Fix #4: Detached visible GUI launch + launcher script generation + window-handle visibility probe
 */
import { createHash } from "node:crypto";
import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  writeFileSync,
  rmSync,
  cpSync,
  renameSync,
  chmodSync,
  statSync,
} from "node:fs";
import { join, dirname } from "node:path";
import { homedir } from "node:os";
import { spawn, spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { resolveEldoHome, discoverEldo, probeEldo } from "./eldo-client.mjs";

const SDK_ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const GOOGLE_FIX_SRC = join(SDK_ROOT, "assets", "google-fix-ext");
const OPEN_SPACE_SRC = join(SDK_ROOT, "assets", "open-space-ext");

export const ENGINE_PREFIX = "eldo-engine-";

export const ENGINE_TARGETS = {
  "darwin-arm64": {
    dirName: "eldo-engine-uc157",
    label: "macOS arm64 · H.264/AAC (157)",
    url: "https://github.com/ungoogled-software/ungoogled-chromium-macos/releases/download/157.0.8103.78-1.1/ungoogled-chromium_157.0.8103.78-1.1_arm64-macos.dmg",
    file: "ungoogled-chromium-arm64.dmg",
    archive: "dmg",
  },
  "darwin-x64": {
    dirName: "eldo-engine-uc157",
    label: "macOS x64 · H.264/AAC (157)",
    url: "https://github.com/ungoogled-software/ungoogled-chromium-macos/releases/download/157.0.8103.78-1.1/ungoogled-chromium_157.0.8103.78-1.1_x86_64-macos.dmg",
    file: "ungoogled-chromium-x64.dmg",
    archive: "dmg",
  },
  "win32-x64": {
    dirName: "eldo-engine-uc158",
    label: "Windows x64 · H.264/AAC (158)",
    url: "https://github.com/ungoogled-software/ungoogled-chromium-windows/releases/download/158.0.8127.88-1.1/ungoogled-chromium_158.0.8127.88-1.1_windows_x64.zip",
    file: "ungoogled-chromium-win64.zip",
    innerDir: "ungoogled-chromium_158.0.8127.88-1.1_windows_x64",
    archive: "zip",
  },
  "win32-arm64": {
    dirName: "eldo-engine-uc158",
    label: "Windows arm64 · H.264/AAC (158)",
    url: "https://github.com/ungoogled-software/ungoogled-chromium-windows/releases/download/158.0.8127.88-1.1/ungoogled-chromium_158.0.8127.88-1.1_windows_arm64.zip",
    file: "ungoogled-chromium-win-arm64.zip",
    innerDir: "ungoogled-chromium_158.0.8127.88-1.1_windows_arm64",
    archive: "zip",
  },
};

export function currentEngineTarget(platform = process.platform, arch = process.arch) {
  return ENGINE_TARGETS[`${platform}-${arch}`] || null;
}

export function resolveConnectAiHome(connectAiHome) {
  return connectAiHome || process.env.CONNECT_AI_HOME || join(homedir(), ".connect-ai");
}

/**
 * Compute Chrome's unpacked extension ID matching Chromium's GenerateIdForPath:
 * - On Windows (win32): uppercase drive letter, hash UTF-16LE bytes of the resolved path.
 * - On macOS / Linux: hash UTF-8 bytes of the resolved path.
 */
export function unpackedExtensionId(dir, platform = process.platform) {
  const input = platform === "win32"
    ? Buffer.from(String(dir).replace(/^[a-z]:/, (m) => m.toUpperCase()), "utf16le")
    : Buffer.from(String(dir), "utf8");
  return createHash("sha256")
    .update(input)
    .digest("hex")
    .slice(0, 32)
    .replace(/[0-9a-f]/g, (c) => String.fromCharCode(97 + parseInt(c, 16)));
}

function exeInside(dir, platform = process.platform) {
  if (platform === "darwin") {
    const branded = join(dir, "ELDO.app", "Contents", "MacOS", "Chromium");
    if (existsSync(branded)) return branded;
    const raw = join(dir, "chrome-mac", "Chromium.app", "Contents", "MacOS", "Chromium");
    if (existsSync(raw)) return raw;
    const direct = join(dir, "Chromium.app", "Contents", "MacOS", "Chromium");
    if (existsSync(direct)) return direct;
    return null;
  }
  if (platform === "win32") {
    const win = join(dir, "chrome-win", "chrome.exe");
    if (existsSync(win)) return win;
    const flat = join(dir, "chrome.exe");
    if (existsSync(flat)) return flat;
    try {
      for (const entry of readdirSync(dir)) {
        const sub = join(dir, entry, "chrome.exe");
        if (existsSync(sub)) return sub;
      }
    } catch {}
    return null;
  }
  const linux = join(dir, "chrome");
  return existsSync(linux) ? linux : null;
}

/** Locate an installed ELDO Chromium engine inside `<home>/engine`. */
export function findInstalledEngine({ home, platform = process.platform, arch = process.arch } = {}) {
  const dir = resolveEldoHome(home);
  const engineRoot = join(dir, "engine");
  if (!existsSync(engineRoot)) return null;
  const target = currentEngineTarget(platform, arch);
  if (target) {
    const pinned = exeInside(join(engineRoot, target.dirName), platform);
    if (pinned) return pinned;
  }
  try {
    const dirs = readdirSync(engineRoot)
      .filter((n) => n.startsWith(ENGINE_PREFIX))
      .sort()
      .reverse();
    for (const d of dirs) {
      const hit = exeInside(join(engineRoot, d), platform);
      if (hit) return hit;
    }
  } catch {}
  return null;
}

/** Locate the newest installed connect-ai-browser runtime (`bin/cab.mjs`). */
export function listCabRuntimes({ connectAiHome } = {}) {
  const runtimes = [];
  const base = join(resolveConnectAiHome(connectAiHome), "connect-ai-browser");
  if (existsSync(base)) {
    try {
      for (const version of readdirSync(base)) {
        const dir = join(base, version);
        const cabBin = join(dir, "bin", "cab.mjs");
        const daemonFile = join(dir, "lib", "daemon.mjs");
        if (existsSync(cabBin) || existsSync(daemonFile)) {
          runtimes.push({ version, dir, cabBin, daemonFile });
        }
      }
    } catch {}
  }

  // On Windows, Inno Setup installs self-updated ELDO releases into %LOCALAPPDATA%\ELDO\app
  if (!connectAiHome && !process.env.CONNECT_AI_HOME && process.platform === "win32") {
    const localAppData = process.env.LOCALAPPDATA || join(homedir(), "AppData", "Local");
    const appDir = join(localAppData, "ELDO", "app");
    const cabBin = join(appDir, "bin", "cab.mjs");
    const daemonFile = join(appDir, "lib", "daemon.mjs");
    if (existsSync(cabBin) || existsSync(daemonFile)) {
      let version = "0.0.0";
      try {
        version = JSON.parse(readFileSync(join(appDir, "package.json"), "utf8")).version || version;
      } catch {}
      runtimes.push({ version, dir: appDir, cabBin, daemonFile });
    }
  }

  return runtimes.sort((a, b) => b.version.localeCompare(a.version, undefined, { numeric: true }));
}

export function findCabRuntime({ connectAiHome } = {}) {
  return listCabRuntimes({ connectAiHome }).find((r) => existsSync(r.cabBin)) || null;
}

const BUGGY_EXT_ID_RE =
  /export function unpackedExtensionId\(dir\)\s*\{\s*return createHash\("sha256"\)\.update\(dir\)\.digest\("hex"\)\.slice\(0,\s*32\)\.replace\(\/\[0-9a-f\]\/g,\s*\(c\)\s*=>\s*String\.fromCharCode\(97\s*\+\s*parseInt\(c,\s*16\)\)\);\s*\}/;

const FIXED_EXT_ID_SRC = `export function unpackedExtensionId(dir) {
  // ELDO-WIN-FIX: Chrome hashes unpacked extension paths as UTF-16LE with uppercase drive letter on Windows
  const input = process.platform === "win32"
    ? Buffer.from(String(dir).replace(/^[a-z]:/, (m) => m.toUpperCase()), "utf16le")
    : Buffer.from(String(dir), "utf8");
  return createHash("sha256").update(input).digest("hex").slice(0, 32).replace(/[0-9a-f]/g, (c) => String.fromCharCode(97 + parseInt(c, 16)));
}`;

const BUGGY_SPAWN_STR =
  'chrome = spawn(exe, chromeArgs(config, { mode, extDir, themeExtDir, searchExtDir, startUrl }), { stdio: "ignore" });';

const FIXED_SPAWN_STR =
  'chrome = spawn(exe, chromeArgs(config, { mode, extDir, themeExtDir, searchExtDir, startUrl }), { stdio: "ignore", windowsHide: Boolean(headless) });';

const BUGGY_EXTS_LINE = '  if (mode === "ext") exts.push(extDir);';
const FIXED_EXTS_LINE =
  '  if (mode === "ext") exts.push(extDir);\n  if (existsSync(join(P.home, "google-fix-ext"))) exts.push(join(P.home, "google-fix-ext")); // ELDO-GOOGLE-FIX\n  if (existsSync(join(P.home, "open-space-ext"))) exts.push(join(P.home, "open-space-ext")); // ELDO-OPEN-SPACE-EXT\n  if (existsSync(join(P.home, "bitwarden-ext"))) exts.push(join(P.home, "bitwarden-ext")); // ELDO-BITWARDEN-EXT';
const PREV_GOOGLE_LINE = '  if (existsSync(join(P.home, "google-fix-ext"))) exts.push(join(P.home, "google-fix-ext")); // ELDO-GOOGLE-FIX';
const UPDATED_GOOGLE_LINE =
  '  if (existsSync(join(P.home, "google-fix-ext"))) exts.push(join(P.home, "google-fix-ext")); // ELDO-GOOGLE-FIX\n  if (existsSync(join(P.home, "open-space-ext"))) exts.push(join(P.home, "open-space-ext")); // ELDO-OPEN-SPACE-EXT\n  if (existsSync(join(P.home, "bitwarden-ext"))) exts.push(join(P.home, "bitwarden-ext")); // ELDO-BITWARDEN-EXT';

/** Patch ELDO Workspace (`bridge-ext/panel.html` & `panel.js`) to show a small golden `🎙️ 작업지시` button right next to `ELDO · 작업실`. */
export function patchBridgePanelWithCommandButton({ home } = {}) {
  const dir = resolveEldoHome(home);
  const bridgeDir = join(dir, "bridge-ext");
  const cmdExtDir = join(dir, "google-fix-ext");
  const panelHtml = join(bridgeDir, "panel.html");
  const panelJs = join(bridgeDir, "panel.js");
  if (!existsSync(panelHtml) || !existsSync(panelJs) || !existsSync(cmdExtDir)) {
    return { patched: false };
  }

  const cmdExtId = unpackedExtensionId(cmdExtDir);
  const openSpaceExtDir = join(dir, "open-space-ext");
  const openSpaceExtId = existsSync(openSpaceExtDir) ? unpackedExtensionId(openSpaceExtDir) : cmdExtId;
  const cmdUrl = `chrome-extension://${cmdExtId}/command-panel.html`;
  const spaceUrl = `chrome-extension://${openSpaceExtId}/spaces-grid.html`;
  let htmlChanged = false;
  let jsChanged = false;

  let html = readFileSync(panelHtml, "utf8");
  const cmdBtnSnippet =
    '    <button id="eldoCmdBtn" type="button" title="ELDO · 작업지시 (PC 음성인식 · 비서 · 일정)" style="margin-left:auto;margin-right:4px;display:inline-flex;align-items:center;gap:4px;padding:3px 8px;border-radius:999px;border:1px solid rgba(244,206,134,.48);background:rgba(244,206,134,.14);color:#f4ce86;font-size:11px;font-weight:700;cursor:pointer;white-space:nowrap;">🎙️ 작업지시</button>';
  const spaceBtnSnippet =
    '    <button id="eldoSpaceBtn" type="button" title="ELDO · Open Space (넓은 작업공간 · 화면 분할)" style="margin-right:6px;display:inline-flex;align-items:center;gap:4px;padding:3px 8px;border-radius:999px;border:1px solid rgba(244,206,134,.48);background:rgba(214,137,42,.22);color:#fff7e8;font-size:11px;font-weight:700;cursor:pointer;white-space:nowrap;">◫ Open Space</button>';

  if (!html.includes('id="eldoCmdBtn"') && html.includes('<button id="inboxBtn"')) {
    html = html.replace('<button id="inboxBtn"', `${cmdBtnSnippet}\n${spaceBtnSnippet}\n    <button id="inboxBtn"`);
    writeFileSync(panelHtml, html, "utf8");
    htmlChanged = true;
  } else if (!html.includes('id="eldoSpaceBtn"') && html.includes('<button id="inboxBtn"')) {
    html = html.replace('<button id="inboxBtn"', `${spaceBtnSnippet}\n    <button id="inboxBtn"`);
    writeFileSync(panelHtml, html, "utf8");
    htmlChanged = true;
  }

  let js = readFileSync(panelJs, "utf8");
  const handlerTag = "// ELDO-CMD-PANEL-BTN";
  const spaceTag = "// ELDO-OPEN-SPACE-BTN";
  const handlerCode = `\n${handlerTag}\n(() => { const b = document.getElementById("eldoCmdBtn"); if (b) b.addEventListener("click", (e) => { e.stopPropagation(); chrome.tabs.create({ url: "${cmdUrl}" }); try { if (chrome.extension.getViews({ type: "popup" }).includes(window)) window.close(); } catch {} }); })();\n`;
  const spaceCode = `\n${spaceTag}\n(() => { const b = document.getElementById("eldoSpaceBtn"); if (b) b.addEventListener("click", (e) => { e.stopPropagation(); chrome.tabs.create({ url: "${spaceUrl}" }); try { if (chrome.extension.getViews({ type: "popup" }).includes(window)) window.close(); } catch {} }); })();\n`;
  if (!js.includes(handlerTag)) {
    js += handlerCode;
    jsChanged = true;
  } else if (!js.includes(cmdUrl)) {
    js = js.replace(/chrome-extension:\/\/[a-p]{32}\/command-panel\.html/, cmdUrl);
    jsChanged = true;
  }
  if (!js.includes(spaceTag)) {
    js += spaceCode;
    jsChanged = true;
  } else if (!js.includes(spaceUrl)) {
    js = js.replace(/chrome-extension:\/\/[a-p]{32}\/(?:open-space|spaces-grid)\.html/, spaceUrl);
    jsChanged = true;
  }
  if (jsChanged) writeFileSync(panelJs, js, "utf8");

  return { patched: htmlChanged || jsChanged, cmdExtId, cmdUrl, spaceUrl };
}

function dirNeedsSync(srcDir, destDir) {
  if (!existsSync(destDir)) return true;
  try {
    const srcFiles = readdirSync(srcDir);
    for (const name of srcFiles) {
      const sPath = join(srcDir, name);
      const dPath = join(destDir, name);
      if (!existsSync(dPath)) return true;
      const sStat = statSync(sPath);
      const dStat = statSync(dPath);
      if (sStat.isDirectory()) {
        if (dirNeedsSync(sPath, dPath)) return true;
      } else if (sStat.size !== dStat.size || sStat.mtimeMs > dStat.mtimeMs + 1) {
        return true;
      }
    }
    return false;
  } catch {
    return true;
  }
}

function syncDirIfChanged(srcDir, destDir, force = false) {
  if (!force && !dirNeedsSync(srcDir, destDir)) return false;
  try {
    rmSync(destDir, { recursive: true, force: true, maxRetries: 4, retryDelay: 150 });
  } catch {}
  cpSync(srcDir, destDir, { recursive: true });
  return true;
}

/** Install/refresh the ELDO · 작업지시, Open Space (2x2 Grid), and Google Services Fix MV3 extensions. */
export function installGoogleFixExtension({ home, force = false } = {}) {
  const dir = resolveEldoHome(home);
  const dest = join(dir, "google-fix-ext");
  if (!existsSync(GOOGLE_FIX_SRC)) return { installed: false, path: null };
  mkdirSync(dir, { recursive: true });
  syncDirIfChanged(GOOGLE_FIX_SRC, dest, force);

  let openSpacePath = null;
  if (existsSync(OPEN_SPACE_SRC)) {
    openSpacePath = join(dir, "open-space-ext");
    syncDirIfChanged(OPEN_SPACE_SRC, openSpacePath, force);
  }

  const workspacePatch = patchBridgePanelWithCommandButton({ home: dir });
  return { installed: true, path: dest, openSpacePath, workspacePatch };
}

/**
 * Patch installed connect-ai-browser runtime(s) to fix:
 * - #3: Windows `ext` mode unpacked extension ID (UTF-16LE) so Bridge WebSocket upgrades succeed (`bridge: true`)
 * - #4: Explicit `windowsHide: Boolean(headless)` when spawning Chromium on Windows
 * - #5: Auto-load `google-fix-ext` so `9oo91e.qjz9zk` links redirect to `google.com` & Google email shows in toolbar
 */
export function patchConnectAiBrowser({ connectAiHome } = {}) {
  const result = { runtimesFound: 0, patchedFiles: [], alreadyPatched: [], skipped: [] };
  const runtimes = listCabRuntimes({ connectAiHome }).filter((r) => existsSync(r.daemonFile));
  if (!runtimes.length) return result;
  result.runtimesFound = runtimes.length;

  for (const rt of runtimes) {
    const v = rt.version;
    const daemonFile = rt.daemonFile;
    let src = readFileSync(daemonFile, "utf8");
    let changed = false;
    const fixes = [];

    if (!src.includes("ELDO-WIN-FIX")) {
      if (BUGGY_EXT_ID_RE.test(src)) {
        src = src.replace(BUGGY_EXT_ID_RE, FIXED_EXT_ID_SRC);
        changed = true;
        fixes.push("win32-utf16le-extension-id");
      }
    }
    if (src.includes(BUGGY_SPAWN_STR)) {
      src = src.replace(BUGGY_SPAWN_STR, FIXED_SPAWN_STR);
      changed = true;
      fixes.push("win32-visible-window-spawn");
    }
    if (!src.includes("ELDO-GOOGLE-FIX") && src.includes(BUGGY_EXTS_LINE)) {
      src = src.replace(BUGGY_EXTS_LINE, FIXED_EXTS_LINE);
      changed = true;
      fixes.push("google-services-domain-and-email-ext");
    } else if (!src.includes("ELDO-OPEN-SPACE-EXT") && src.includes(PREV_GOOGLE_LINE)) {
      src = src.replace(PREV_GOOGLE_LINE, UPDATED_GOOGLE_LINE);
      changed = true;
      fixes.push("open-space-grid-ext");
    }

    if (changed) {
      writeFileSync(daemonFile, src, "utf8");
      result.patchedFiles.push({ version: v, file: daemonFile, fixes });
    } else if (src.includes("ELDO-WIN-FIX")) {
      result.alreadyPatched.push({ version: v, file: daemonFile });
    } else {
      result.skipped.push({ version: v, file: daemonFile, reason: "unrecognized daemon.mjs layout" });
    }
  }
  return result;
}

/** Ensure `<home>`, `profile/`, and default `config.json` exist. */
export function ensureBrowserProfile({ home } = {}) {
  const dir = resolveEldoHome(home);
  const profileDir = join(dir, "profile");
  const configFile = join(dir, "config.json");
  mkdirSync(dir, { recursive: true });
  mkdirSync(profileDir, { recursive: true });
  if (!existsSync(configFile)) {
    writeFileSync(
      configFile,
      JSON.stringify(
        {
          allow: [],
          deny: [],
          channel: "cft",
          windowSize: [1280, 860],
          show: "auto",
          windowMode: "single",
        },
        null,
        2,
      ) + "\n",
      "utf8",
    );
  }
  return { home: dir, profileDir, configFile };
}

/**
 * Write a standalone desktop launcher script (`Launch-ELDO.cmd` on Windows, `launch-eldo.sh` on Unix)
 * so the user can always open a visible ELDO window even if launched from a non-interactive/sandboxed terminal.
 */
export function writeBrowserLauncher({ home, enginePath, cabBin, platform = process.platform } = {}) {
  const dir = resolveEldoHome(home);
  const profileDir = join(dir, "profile");
  mkdirSync(dir, { recursive: true });

  if (platform === "win32") {
    const launcherPath = join(dir, "Launch-ELDO.cmd");
    const lines = [
      "@echo off",
      "setlocal",
      'set "URL=%~1"',
      'if "%URL%"=="" set "URL=https://eldobrowser.com"',
    ];
    const extList = [join(dir, "google-fix-ext"), join(dir, "open-space-ext")].filter((p) => existsSync(p));
    const extArg = extList.length ? ` --load-extension="${extList.join(",")}"` : "";
    if (cabBin && existsSync(cabBin)) {
      lines.push(`node "${cabBin}" start --mode ext`);
      lines.push(`if errorlevel 1 (`);
      lines.push(`  start "" "${enginePath}" --user-data-dir="${profileDir}" --no-first-run --no-default-browser-check --window-size=1280,860 --new-window${extArg} "%URL%"`);
      lines.push(`) else (`);
      lines.push(`  if not "%~1"=="" node "${cabBin}" open "%~1"`);
      lines.push(`)`);
    } else {
      lines.push(`start "" "${enginePath}" --user-data-dir="${profileDir}" --no-first-run --no-default-browser-check --window-size=1280,860 --new-window${extArg} "%URL%"`);
    }
    writeFileSync(launcherPath, lines.join("\r\n") + "\r\n", "utf8");
    return launcherPath;
  }

  const launcherPath = join(dir, "launch-eldo.sh");
  const lines = [
    "#!/usr/bin/env bash",
    "set -euo pipefail",
    'URL="${1:-}"',
  ];
  if (cabBin && existsSync(cabBin)) {
    lines.push(`node "${cabBin}" start --mode ext`);
    lines.push('if [ -n "$URL" ]; then');
    lines.push(`  node "${cabBin}" open "$URL"`);
    lines.push("fi");
  } else {
    lines.push(`"${enginePath}" --user-data-dir="${profileDir}" --no-first-run --no-default-browser-check --new-window "\${URL:-https://eldobrowser.com}" &`);
  }
  writeFileSync(launcherPath, lines.join("\n") + "\n", "utf8");
  try {
    chmodSync(launcherPath, 0o755);
  } catch {}
  return launcherPath;
}

/** Resolve the user's actual Desktop directory (handles Windows OneDrive Desktop redirection). */
export function resolveDesktopDir({ desktopDir, platform = process.platform } = {}) {
  if (desktopDir) return desktopDir;
  if (process.env.ELDO_DESKTOP_DIR) return process.env.ELDO_DESKTOP_DIR;
  if (platform === "win32") {
    const r = spawnSync(
      "powershell.exe",
      ["-NoProfile", "-Command", "[Environment]::GetFolderPath('Desktop')"],
      { encoding: "utf8", timeout: 5000 },
    );
    const out = (r.stdout || "").trim();
    if (out && existsSync(out)) return out;
  }
  return join(homedir(), "Desktop");
}

/**
 * Create a direct one-click Desktop shortcut for ELDO Browser during setup:
 * - Windows: `ELDO Browser.lnk` via WScript.Shell (minimized cmd flash, ELDO browser icon)
 * - macOS:   `ELDO Browser.command` (executable)
 * - Linux:   `ELDO-Browser.desktop` (XDG Desktop Entry)
 */
export function createDesktopShortcut({
  home,
  launcherPath,
  enginePath = null,
  desktopDir = null,
  name = "ELDO Browser",
  platform = process.platform,
} = {}) {
  const dir = resolveEldoHome(home);
  const targetDesktop = resolveDesktopDir({ desktopDir, platform });
  if (!existsSync(targetDesktop)) {
    mkdirSync(targetDesktop, { recursive: true });
  }

  if (platform === "win32") {
    const lnkPath = join(targetDesktop, `${name}.lnk`);
    const esc = (s) => String(s || "").replace(/'/g, "''");
    const iconLoc = enginePath && existsSync(enginePath) ? `${enginePath},0` : `${launcherPath},0`;
    const ps = [
      "$ws = New-Object -ComObject WScript.Shell;",
      `$s = $ws.CreateShortcut('${esc(lnkPath)}');`,
      `$s.TargetPath = '${esc(launcherPath)}';`,
      `$s.WorkingDirectory = '${esc(dir)}';`,
      "$s.WindowStyle = 7;",
      `$s.Description = 'ELDO Browser — AI Agent Browser & Personal Assistant';`,
      `$s.IconLocation = '${esc(iconLoc)}';`,
      "$s.Save();",
    ].join(" ");
    const r = spawnSync("powershell.exe", ["-NoProfile", "-Command", ps], { encoding: "utf8", timeout: 10000 });
    if (r.status === 0 && existsSync(lnkPath)) {
      return { created: true, path: lnkPath, desktopDir: targetDesktop, platform };
    }
    // Fallback: write a lightweight .cmd directly on Desktop if COM shortcut fails
    const fallbackCmd = join(targetDesktop, `${name}.cmd`);
    writeFileSync(fallbackCmd, `@echo off\r\ncall "${launcherPath}" %*\r\n`, "utf8");
    return { created: true, path: fallbackCmd, desktopDir: targetDesktop, platform, fallback: true };
  }

  if (platform === "darwin") {
    const cmdPath = join(targetDesktop, `${name}.command`);
    writeFileSync(cmdPath, `#!/usr/bin/env bash\nexec "${launcherPath}" "$@"\n`, "utf8");
    try { chmodSync(cmdPath, 0o755); } catch {}
    return { created: true, path: cmdPath, desktopDir: targetDesktop, platform };
  }

  const desktopFile = join(targetDesktop, `${name.replace(/\s+/g, "-")}.desktop`);
  writeFileSync(
    desktopFile,
    [
      "[Desktop Entry]",
      "Type=Application",
      `Name=${name}`,
      "Comment=ELDO Browser — AI Agent Browser & Personal Assistant",
      `Exec="${launcherPath}"`,
      "Terminal=false",
      "Categories=Network;WebBrowser;",
    ].join("\n") + "\n",
    "utf8",
  );
  try { chmodSync(desktopFile, 0o755); } catch {}
  return { created: true, path: desktopFile, desktopDir: targetDesktop, platform };
}

async function downloadFile(url, destPath, { silent = false } = {}) {
  const curlBin = process.platform === "win32" ? "curl.exe" : "curl";
  const r = spawnSync(curlBin, ["-fSL", "--retry", "2", url, "-o", destPath], {
    stdio: silent ? "pipe" : "inherit",
  });
  if (r.status === 0 && existsSync(destPath) && statSync(destPath).size > 0) return;

  // Pure Node.js fetch fallback if curl is unavailable
  const res = await fetch(url, { redirect: "follow" });
  if (!res.ok) throw new Error(`Download failed (${res.status}) for ${url}`);
  const buf = Buffer.from(await res.arrayBuffer());
  writeFileSync(destPath, buf);
}

/** Personal data paths that MUST ALWAYS be preserved during clean reinstall. */
export const PRESERVED_PERSONAL_ENTRIES = [
  "profile",
  "profiles",
  "profiles.json",
  "config.json",
  "auth-state.json",
  "services.json",
  "routines.json",
  "approvals.json",
];

/** Disposable program/runtime cache paths removed before clean reinstall. */
export const CLEANABLE_RUNTIME_ENTRIES = [
  "bridge-ext",
  "theme-ext",
  "search-ext",
  "google-fix-ext",
  ".bridge-sw-ver",
  "Launch-ELDO.cmd",
  "launch-eldo.sh",
];

/**
 * Terminate any lingering processes running strictly from `<home>/engine`
 * (never touches user's Chrome, Edge, or Ego Lite) so Windows releases file locks before clean reinstall.
 */
export function stopEngineProcesses({ home } = {}) {
  const dir = resolveEldoHome(home);
  const engineRoot = join(dir, "engine");
  if (!existsSync(engineRoot)) return { stopped: 0 };

  if (process.platform === "win32") {
    const escaped = engineRoot.replace(/'/g, "''");
    const ps = [
      `$root = '${escaped}';`,
      `$procs = Get-Process -ErrorAction SilentlyContinue | Where-Object { $_.Path -and $_.Path.StartsWith($root, [System.StringComparison]::OrdinalIgnoreCase) };`,
      `if ($procs) { $procs | Stop-Process -Force -ErrorAction SilentlyContinue; Write-Output ($procs | Measure-Object).Count } else { Write-Output 0 }`,
    ].join(" ");
    const r = spawnSync("powershell.exe", ["-NoProfile", "-Command", ps], { encoding: "utf8", timeout: 10000 });
    const count = Number((r.stdout || "").trim()) || 0;
    return { stopped: count };
  }

  // On macOS/Linux, pkill by exact engine root prefix
  const r = spawnSync("pkill", ["-f", engineRoot], { encoding: "utf8", timeout: 5000 });
  return { stopped: r.status === 0 ? 1 : 0 };
}

function safeRemovePath(fullPath, { maxRetries = 6, retryDelay = 250 } = {}) {
  try {
    rmSync(fullPath, { recursive: true, force: true, maxRetries, retryDelay });
    return { ok: true, method: "rm" };
  } catch (err) {
    if (err?.code !== "EPERM" && err?.code !== "EBUSY" && err?.code !== "ENOTEMPTY") {
      throw err;
    }
    // Windows fallback: rename locked directory aside so fresh install can proceed cleanly
    const aside = `${fullPath}.old.${Date.now()}`;
    try {
      renameSync(fullPath, aside);
      try {
        rmSync(aside, { recursive: true, force: true, maxRetries: 2, retryDelay: 150 });
      } catch {}
      return { ok: true, method: "renamed-aside", aside };
    } catch (renameErr) {
      return { ok: false, error: err.code || "EPERM", message: renameErr?.message || err.message };
    }
  }
}

/**
 * Remove disposable browser runtime/cache files (and optionally `engine/`) before reinstalling,
 * while strictly preserving all personal data (profiles, cookies, bookmarks, logins, routines, settings).
 */
export function cleanBrowserRuntime({ home, includeEngine = true } = {}) {
  const dir = resolveEldoHome(home);
  const removed = [];
  const preserved = [];
  const locked = [];

  if (!existsSync(dir)) {
    return { home: dir, removed, preserved, locked };
  }

  for (const name of PRESERVED_PERSONAL_ENTRIES) {
    const full = join(dir, name);
    if (existsSync(full)) preserved.push(name);
  }

  // Opportunistically purge any leftover `.old.*` folders from prior locked reinstalls
  try {
    for (const entry of readdirSync(dir)) {
      if (/^(engine|bridge-ext|theme-ext|search-ext)\.old\.\d+$/.test(entry)) {
        safeRemovePath(join(dir, entry), { maxRetries: 2, retryDelay: 100 });
      }
    }
  } catch {}

  const targets = includeEngine ? ["engine", ...CLEANABLE_RUNTIME_ENTRIES] : [...CLEANABLE_RUNTIME_ENTRIES];
  for (const name of targets) {
    const full = join(dir, name);
    if (existsSync(full)) {
      const res = safeRemovePath(full);
      if (res.ok) removed.push(name);
      else locked.push({ name, path: full, error: res.error, message: res.message });
    }
  }

  return { home: dir, removed, preserved, locked };
}

/**
 * Download and install the codec-complete ELDO Chromium engine directly via CLI
 * (no manual .exe / .dmg double-click required).
 *
 * By default (`cleanReinstall: true`), stops running ELDO and cleanly removes old engine/extension
 * artifacts before reinstalling while strictly preserving all personal profiles, cookies, bookmarks,
 * and assistant memory.
 */
export async function ensureBrowserEngine({
  home,
  connectAiHome,
  force = false,
  cleanReinstall = true,
  keepEngine = false,
  silent = false,
  onProgress = null,
} = {}) {
  const { home: dir } = ensureBrowserProfile({ home });
  const existing = findInstalledEngine({ home: dir });
  let cleaned = null;

  const shouldReinstall = force || (cleanReinstall && !keepEngine);
  if (existing && !shouldReinstall) {
    cleaned = cleanBrowserRuntime({ home: dir, includeEngine: false });
    return { installed: true, downloaded: false, cleanReinstalled: false, cleaned, enginePath: existing, home: dir };
  }

  if (shouldReinstall && existing) {
    await stopBrowser({ home: dir, connectAiHome }).catch(() => {});
    const killed = stopEngineProcesses({ home: dir });
    if (killed.stopped > 0) {
      await new Promise((res) => setTimeout(res, 1200));
    }
    cleaned = cleanBrowserRuntime({ home: dir, includeEngine: true });
    // If engine directory remained locked even after stopping processes, retry once more after brief settle
    if (cleaned.locked.some((l) => l.name === "engine")) {
      stopEngineProcesses({ home: dir });
      await new Promise((res) => setTimeout(res, 1500));
      cleaned = cleanBrowserRuntime({ home: dir, includeEngine: true });
    }
    if (cleaned.locked.some((l) => l.name === "engine")) {
      const stillThere = findInstalledEngine({ home: dir });
      if (stillThere) {
        // Keep existing engine cleanly instead of crashing with EPERM
        return {
          installed: true,
          downloaded: false,
          cleanReinstalled: false,
          warning: "ELDO browser engine files were still locked by an active OS process; kept existing engine safely.",
          cleaned,
          enginePath: stillThere,
          home: dir,
        };
      }
    }
  } else {
    cleaned = cleanBrowserRuntime({ home: dir, includeEngine: false });
  }

  const target = currentEngineTarget();
  if (!target) {
    throw new Error(
      `Unsupported platform ${process.platform}/${process.arch} for prebuilt ELDO engine. Visit https://eldobrowser.com`,
    );
  }

  const engineRoot = join(dir, "engine");
  mkdirSync(engineRoot, { recursive: true });
  const destDir = join(engineRoot, target.dirName);
  const stageDir = `${destDir}.tmp-${process.pid}`;
  const archivePath = join(stageDir, target.file);

  rmSync(stageDir, { recursive: true, force: true });
  mkdirSync(stageDir, { recursive: true });

  const report = (msg) => {
    if (typeof onProgress === "function") onProgress(msg);
    else if (!silent) console.log(msg);
  };

  report(`Downloading ELDO browser engine (${target.label})...`);
  try {
    await downloadFile(target.url, archivePath, { silent });
    report("Extracting ELDO browser engine...");

    if (process.platform === "win32") {
      const ex = spawnSync(
        "powershell.exe",
        ["-NoProfile", "-Command", `Expand-Archive -Path '${archivePath}' -DestinationPath '${stageDir}' -Force`],
        { stdio: silent ? "pipe" : "inherit" },
      );
      if (ex.status !== 0) throw new Error("Failed to extract Windows Chromium archive");
      rmSync(archivePath, { force: true });

      const normalized = join(stageDir, "chrome-win");
      if (!existsSync(join(normalized, "chrome.exe"))) {
        let extractedDir = target.innerDir && existsSync(join(stageDir, target.innerDir, "chrome.exe"))
          ? join(stageDir, target.innerDir)
          : null;
        if (!extractedDir) {
          for (const entry of readdirSync(stageDir)) {
            const p = join(stageDir, entry);
            if (existsSync(join(p, "chrome.exe"))) {
              extractedDir = p;
              break;
            }
          }
        }
        if (!extractedDir) throw new Error("chrome.exe not found inside extracted archive");
        renameSync(extractedDir, normalized);
      }
    } else if (process.platform === "darwin") {
      const mountPoint = join(stageDir, "mnt");
      mkdirSync(mountPoint, { recursive: true });
      const attach = spawnSync("hdiutil", ["attach", "-nobrowse", "-readonly", "-mountpoint", mountPoint, archivePath], {
        encoding: "utf8",
      });
      if (attach.status !== 0) throw new Error(`hdiutil attach failed: ${attach.stderr || attach.stdout}`);
      try {
        const srcApp = join(mountPoint, "Chromium.app");
        if (!existsSync(srcApp)) throw new Error("Chromium.app not found in mounted DMG");
        mkdirSync(join(stageDir, "chrome-mac"), { recursive: true });
        cpSync(srcApp, join(stageDir, "chrome-mac", "Chromium.app"), { recursive: true, verbatimSymlinks: true });
      } finally {
        spawnSync("hdiutil", ["detach", mountPoint, "-force"], { stdio: "ignore" });
      }
      rmSync(archivePath, { force: true });
      rmSync(mountPoint, { recursive: true, force: true });
    }

    if (existsSync(destDir)) {
      safeRemovePath(destDir);
    }
    renameSync(stageDir, destDir);
    const enginePath = findInstalledEngine({ home: dir });
    if (!enginePath) throw new Error(`Engine extracted to ${destDir}, but executable was not found`);
    return {
      installed: true,
      downloaded: true,
      cleanReinstalled: Boolean(cleaned?.removed?.includes("engine")),
      cleaned,
      enginePath,
      home: dir,
      target: target.label,
    };
  } catch (err) {
    rmSync(stageDir, { recursive: true, force: true });
    throw err;
  }
}

/** Check on Windows whether a running browser PID actually owns a visible desktop window. */
export function checkWindowsVisibility(pid) {
  if (process.platform !== "win32" || !Number.isInteger(pid) || pid <= 0) {
    return { checked: false, visible: null, handle: null };
  }
  const ps = `$p = Get-Process -Id ${pid} -ErrorAction SilentlyContinue; if ($p) { Write-Output ($p.MainWindowHandle.ToInt64()) } else { Write-Output -1 }`;
  const r = spawnSync("powershell.exe", ["-NoProfile", "-Command", ps], { encoding: "utf8", timeout: 5000 });
  const val = Number((r.stdout || "").trim());
  if (!Number.isFinite(val) || val < 0) return { checked: true, visible: false, handle: 0 };
  return { checked: true, visible: val > 0, handle: val };
}

/**
 * Start ELDO browser cleanly:
 * - Auto-installs engine if missing
 * - Applies Windows #3/#4 patches to connect-ai-browser runtime
 * - Prefers `cab start --mode <ext|cdp>` when connect-ai-browser is installed; otherwise launches engine directly detached
 * - Checks live HTTP health + Windows window handle visibility so isolated terminals get a clear hint
 */
export async function startBrowser({
  home,
  connectAiHome,
  mode = "ext",
  url = null,
  mobile = false,
  silent = false,
  autoInstall = true,
} = {}) {
  const dir = resolveEldoHome(home);

  // Fast warm-path: if ELDO is already running, skip redundant disk sync/patching
  if (!mobile) {
    const already = await probeEldo({ home: dir, timeout: 500 });
    if (already.reachable) {
      const runtime = findCabRuntime({ connectAiHome });
      const launcherPath = join(dir, process.platform === "win32" ? "Launch-ELDO.cmd" : "launch-eldo.sh");
      if (url && runtime) {
        spawnSync(process.execPath, [runtime.cabBin, "open", url], { stdio: "ignore", timeout: 15000 });
      }
      return {
        started: true,
        alreadyRunning: true,
        driver: runtime ? "cab" : "direct",
        probe: already,
        patch: { skippedWarmPath: true },
        launcherPath: existsSync(launcherPath) ? launcherPath : null,
        visibility: checkWindowsVisibility(already.chromePid),
      };
    }
  }

  let enginePath = findInstalledEngine({ home: dir });
  if (!enginePath && autoInstall) {
    const res = await ensureBrowserEngine({ home: dir, connectAiHome, cleanReinstall: true, silent });
    enginePath = res.enginePath;
  }
  if (!enginePath) {
    throw new Error("ELDO browser engine is not installed. Run: eldo setup");
  }

  const googleFix = installGoogleFixExtension({ home: dir });
  const patch = patchConnectAiBrowser({ connectAiHome });
  const runtime = findCabRuntime({ connectAiHome });
  const launcherPath = writeBrowserLauncher({ home: dir, enginePath, cabBin: runtime?.cabBin });

  // Mobile viewport mode launches a dedicated smartphone-sized window (390x844) sharing ELDO's profile
  if (mobile) {
    const { profileDir } = ensureBrowserProfile({ home: dir });
    const mobileArgs = [
      `--user-data-dir=${profileDir}`,
      "--no-first-run",
      "--no-default-browser-check",
      "--window-size=412,915",
      "--user-agent=Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36",
      "--new-window",
      url || "https://m.youtube.com",
    ];
    const child = spawn(enginePath, mobileArgs, {
      detached: true,
      stdio: "ignore",
      windowsHide: false,
    });
    child.unref();
    await new Promise((res) => setTimeout(res, 1200));
    return {
      started: true,
      alreadyRunning: false,
      driver: "mobile-viewport",
      mobile: true,
      pid: child.pid,
      enginePath,
      patch,
      launcherPath,
      visibility: checkWindowsVisibility(child.pid),
    };
  }

  const already = await probeEldo({ home: dir, timeout: 1500 });
  if (already.reachable) {
    if (url && runtime) {
      spawnSync(process.execPath, [runtime.cabBin, "open", url], { stdio: "ignore", timeout: 15000 });
    }
    const vis = checkWindowsVisibility(already.chromePid);
    return {
      started: true,
      alreadyRunning: true,
      driver: runtime ? "cab" : "direct",
      probe: already,
      patch,
      launcherPath,
      visibility: vis,
    };
  }

  if (runtime) {
    const startArgs = [runtime.cabBin, "start", "--mode", mode];
    const r = spawnSync(process.execPath, startArgs, {
      encoding: "utf8",
      env: { ...process.env, ELDO_HOME: dir, CAB_HOME: dir },
      timeout: 35000,
    });
    if (r.status !== 0) {
      throw new Error(`ELDO start failed: ${(r.stderr || r.stdout || "").trim()}`);
    }
    // Give the Bridge extension a moment to connect in ext mode
    let probe = await probeEldo({ home: dir, timeout: 3000 });
    if (mode === "ext") {
      const deadline = Date.now() + 5000;
      while (Date.now() < deadline && probe.reachable && !probe.health?.bridge) {
        await new Promise((res) => setTimeout(res, 250));
        probe = await probeEldo({ home: dir, timeout: 2000 });
      }
    }
    if (url) {
      spawnSync(process.execPath, [runtime.cabBin, "open", url], {
        stdio: "ignore",
        env: { ...process.env, ELDO_HOME: dir, CAB_HOME: dir },
        timeout: 15000,
      });
    }
    const vis = checkWindowsVisibility(probe.chromePid);
    return {
      started: true,
      alreadyRunning: false,
      driver: "cab",
      mode,
      bridgeConnected: mode === "ext" ? Boolean(probe.health?.bridge) : null,
      probe,
      patch,
      launcherPath,
      visibility: vis,
    };
  }

  // Direct standalone Chromium launch (when connect-ai-browser daemon isn't installed)
  const { profileDir } = ensureBrowserProfile({ home: dir });
  const args = [
    `--user-data-dir=${profileDir}`,
    "--no-first-run",
    "--no-default-browser-check",
    "--window-size=1280,860",
    "--new-window",
    url || "https://eldobrowser.com",
  ];
  const child = spawn(enginePath, args, {
    detached: true,
    stdio: "ignore",
    windowsHide: false,
  });
  child.unref();
  await new Promise((res) => setTimeout(res, 1500));
  const vis = checkWindowsVisibility(child.pid);
  return {
    started: true,
    alreadyRunning: false,
    driver: "direct",
    pid: child.pid,
    enginePath,
    patch,
    launcherPath,
    visibility: vis,
  };
}

/** Stop a running local ELDO browser daemon cleanly. */
export async function stopBrowser({ home, connectAiHome } = {}) {
  const dir = resolveEldoHome(home);
  const runtime = findCabRuntime({ connectAiHome });
  const current = discoverEldo({ home: dir });
  if (!current.running) {
    return { stopped: true, wasRunning: false };
  }
  if (runtime) {
    const r = spawnSync(process.execPath, [runtime.cabBin, "stop"], {
      encoding: "utf8",
      env: { ...process.env, ELDO_HOME: dir, CAB_HOME: dir },
      timeout: 15000,
    });
    return { stopped: r.status === 0, wasRunning: true, output: (r.stdout || r.stderr || "").trim() };
  }
  try {
    process.kill(current.daemonPid, "SIGTERM");
  } catch {}
  return { stopped: true, wasRunning: true };
}
