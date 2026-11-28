#!/usr/bin/env node
/**
 * ELDO CLI — One Human. A Full Company. On Autopilot.
 * Open-Source Hub for ELDO & 14 AI Employees · Zero external npm dependencies · Node.js 20+
 *
 * Usage:
 *   eldo                                            Show ELDO status & all 14 AI Employees
 *   eldo list [--json]                              List every employee & companion tool
 *   eldo info <id> [--json]                         Show verified prompts, repo & install cmd
 *   eldo prompts [--browser|--studio|--ready]       Print ready-to-paste trigger prompts
 *   eldo teams [--json]                             List curated Autonomous Company teams
 *   eldo hire <ids|--team name|--all> [--yes]       Hire AI employees (--dry-run | --yes | --ref | --latest | --json)
 *   eldo update [ids|--all] [--yes]                 Update installed AI employees (--dry-run | --yes | --latest)
 *   eldo remove <ids|--team name|--all> [--yes]     Remove installed AI employee skills (--dry-run | --yes | --agent)
 *   eldo doctor [--json]                            Inspect ELDO browser (live HTTP probe), agents & skills
 *   eldo probe [--json] [--timeout ms]              Live HTTP /api/health probe for local ELDO daemon
 *   eldo download [--open]                          Get macOS / Windows ELDO installers
 *   eldo skill [--install] [--agent id] [--dir p]   Print or install the public ELDO agent SKILL.md
 */
import { readFileSync, existsSync, mkdirSync, copyFileSync, rmSync } from "node:fs";
import { join, dirname, basename } from "node:path";
import { homedir } from "node:os";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { discoverEldo, probeEldo, resolveEldoHome } from "../sdk/eldo-client.mjs";
import {
  currentEngineTarget,
  findInstalledEngine,
  findCabRuntime,
  installGoogleFixExtension,
  patchConnectAiBrowser,
  ensureBrowserEngine,
  writeBrowserLauncher,
  createDesktopShortcut,
  startBrowser,
  stopBrowser,
} from "../sdk/eldo-browser.mjs";
import {
  listServices,
  checkAuthStatus,
  detectLiveGoogleAccount,
  loginService,
  listProfiles,
  createProfile,
  useProfile,
  deleteProfile,
  discoverLocalBrowsers,
  importBookmarks,
} from "../sdk/eldo-auth.mjs";
import {
  ensureAssistantWorkspace,
  loadAssistantConfig,
  saveAssistantConfig,
  appendMemory,
  searchMemory,
  listSchedules,
  addSchedule,
  loadAssistantTools,
  runAssistantTurn,
} from "../sdk/eldo-assistant.mjs";
import { startMobileServer } from "../sdk/eldo-mobile.mjs";
import {
  listBenchmarkPlatforms,
  runLiveBenchmark,
  formatBenchmarkMarkdown,
} from "../sdk/eldo-benchmark.mjs";
import {
  VOICE_BACKEND_SCRIPT,
  getVoiceGuardStatus,
  saveVoiceGuardConfig,
  enrollOwnerVoice,
  resetOwnerVoice,
  verifySpeakerVoice,
  listCalendarEvents,
  addCalendarEvent,
  deleteCalendarEvent,
  exportCalendarIcs,
} from "../sdk/eldo-voice.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const PKG = JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8"));
const REG = JSON.parse(readFileSync(join(ROOT, "registry", "employees.json"), "utf8"));

function detectCliCommand() {
  if (process.env.ELDO_CLI_CMD) return process.env.ELDO_CLI_CMD;
  const invoked = basename(process.argv[1] || "").toLowerCase();
  if (invoked === "eldo" || invoked === "eldo.cmd" || invoked === "eldo-ai" || invoked === "eldo-ai.cmd") {
    return invoked.replace(/\.cmd$/, "");
  }
  return "eldo";
}
const CLI_CMD = detectCliCommand();

const useColor = !process.env.NO_COLOR && (Boolean(process.stdout.isTTY) || process.env.FORCE_COLOR === "1");
const rgb = (r, g, b) => (s) => (useColor ? `\x1b[38;2;${r};${g};${b}m${s}\x1b[0m` : String(s));
const bgRgb = (r, g, b, fg = [11, 10, 9]) => (s) =>
  useColor ? `\x1b[48;2;${r};${g};${b}m\x1b[38;2;${fg[0]};${fg[1]};${fg[2]}m${s}\x1b[0m` : String(s);

const pearl = rgb(255, 247, 232);
const goldHi = rgb(244, 206, 134);
const gold = rgb(231, 183, 102);
const amber = rgb(214, 137, 42);
const bronze = rgb(168, 104, 28);
const rail = rgb(148, 108, 48);
const railDim = rgb(78, 66, 48);
const white = rgb(248, 245, 238);
const soft = rgb(176, 170, 160);
const dim = rgb(124, 118, 110);
const bold = (s) => (useColor ? `\x1b[1m${s}\x1b[0m` : String(s));
const ok = rgb(52, 211, 153);
const goldBadge = bgRgb(235, 188, 104, [11, 10, 9]);
const darkPill = bgRgb(38, 33, 25, [244, 206, 134]);
const okPill = bgRgb(18, 52, 40, [82, 230, 176]);

const ANSI_RE = /\x1b\[[0-9;]*m/g;
const stripAnsi = (s) => String(s).replace(ANSI_RE, "");

function charWidth(cp) {
  if (cp === 0) return 0;
  if (
    (cp >= 0x1100 && cp <= 0x115f) ||
    (cp >= 0x2e80 && cp <= 0xa4cf && cp !== 0x303f) ||
    (cp >= 0xac00 && cp <= 0xd7a3) ||
    (cp >= 0xf900 && cp <= 0xfaff) ||
    (cp >= 0xfe10 && cp <= 0xfe19) ||
    (cp >= 0xfe30 && cp <= 0xfe6f) ||
    (cp >= 0xff00 && cp <= 0xff60) ||
    (cp >= 0xffe0 && cp <= 0xffe6) ||
    (cp >= 0x20000 && cp <= 0x2fffd)
  ) return 2;
  return 1;
}

function visLen(str) {
  let w = 0;
  for (const ch of stripAnsi(str)) w += charWidth(ch.codePointAt(0));
  return w;
}

function padRight(str, width) {
  return str + " ".repeat(Math.max(0, width - visLen(str)));
}

function truncatePlain(str, maxWidth) {
  if (maxWidth <= 2) return "";
  if (visLen(str) <= maxWidth) return str;
  let w = 0;
  let out = "";
  for (const ch of str) {
    const cw = charWidth(ch.codePointAt(0));
    if (w + cw > maxWidth - 1) break;
    out += ch;
    w += cw;
  }
  return out.trimEnd() + "…";
}

function termWidth() {
  const cols = Number(process.stdout.columns || process.env.COLUMNS || 114);
  return Math.max(80, Math.min(cols - 4, 118));
}

function sectionHeader(title, { accent = false, tag = "" } = {}) {
  const W = termWidth();
  const r = accent ? rail : railDim;
  const left = `  ${r("━━")} ${accent ? gold("◆") : dim("◆")} ${bold(white(title))} `;
  const right = tag ? ` ${tag}` : "";
  const fillLen = Math.max(4, W - visLen(left) - visLen(right) + 2);
  return `${left}${r("─".repeat(fillLen))}${right}`;
}

function railLine(content, { accent = false } = {}) {
  return `  ${accent ? rail("┃") : railDim("│")}  ${content}`;
}

function progressBar(done, total, width = 14) {
  const filled = total > 0 ? Math.round((done / total) * width) : 0;
  return `${ok("█".repeat(filled))}${railDim("░".repeat(Math.max(0, width - filled)))}`;
}

const args = process.argv.slice(2);
const isBareInvocation = args.length === 0;
const cmd = (args[0] && !args[0].startsWith("-"))
  ? args[0]
  : (args.includes("--setup") ? "setup"
    : args.includes("--list") ? "list"
    : args.includes("--version") || args.includes("-v") ? "version"
    : args.includes("--help") || args.includes("-h") ? "help"
    : "default");
const rest = (args[0] && !args[0].startsWith("-")) ? args.slice(1) : args;

const hasFlag = (name) => rest.includes(name) || args.includes(name);
const flagVal = (name) => {
  const i = rest.indexOf(name);
  return i >= 0 && rest[i + 1] && !rest[i + 1].startsWith("-") ? rest[i + 1] : null;
};

const VALUE_FLAGS = new Set([
  "--team", "--dir", "--agent", "--ref", "--timeout", "--mode", "--url",
  "--profile", "--browser", "--source-profile", "--folder", "--desc", "--description",
  "--topic", "--port", "--host", "--provider", "--model", "--base-url", "--cron", "--title", "--tag",
  "--category", "--ids", "--wait", "--threshold", "--label", "--date", "--time", "--location", "--notes",
]);

function detectAgentDirs(env = process.env, home = homedir()) {
  const claude = env.CLAUDE_CONFIG_DIR || join(home, ".claude");
  const codex = env.CODEX_HOME || join(home, ".codex");
  return [
    { id: "claude", label: "Claude Code", detect: [claude], skills: join(claude, "skills") },
    { id: "antigravity", label: "Antigravity", detect: [join(home, ".gemini", "config"), join(home, ".gemini", "antigravity")], skills: join(home, ".gemini", "config", "skills") },
    { id: "codex", label: "Codex", detect: [codex], skills: join(codex, "skills") },
    { id: "cursor", label: "Cursor", detect: [join(home, ".cursor")], skills: join(home, ".cursor", "skills") },
    { id: "agents", label: "Shared .agents", detect: [join(home, ".agents")], skills: join(home, ".agents", "skills") },
  ].filter((a) => a.detect.some((d) => existsSync(d)));
}

function filterAgentDirs(dirs) {
  const customDir = flagVal("--dir");
  if (customDir) return [{ id: "custom", label: "custom", skills: customDir }];
  const agentFilter = flagVal("--agent");
  if (!agentFilter) return dirs;
  const wanted = new Set(agentFilter.split(",").map((s) => s.trim().toLowerCase()).filter(Boolean));
  return dirs.filter((d) => wanted.has(d.id.toLowerCase()) || wanted.has(d.label.toLowerCase()));
}

function skillNamesOf(empOrName) {
  return typeof empOrName === "string"
    ? [empOrName]
    : [...new Set([empOrName.skillName, ...(empOrName.skillAliases || [])].filter(Boolean))];
}

function installedInAgents(empOrName, dirs) {
  const names = skillNamesOf(empOrName);
  return dirs
    .filter((d) => names.some((n) => existsSync(join(d.skills, n, "SKILL.md"))))
    .map((d) => d.label);
}

function isSkillInstalled(empOrName, dirs) {
  return installedInAgents(empOrName, dirs).length > 0;
}

/**
 * Safely spawn npx without DEP0190 `shell: true` warning on Windows.
 */
function runNpx(npxArgs) {
  if (process.platform === "win32") {
    const comspec = process.env.ComSpec || "cmd.exe";
    return spawnSync(comspec, ["/d", "/s", "/c", "npx", "--yes", ...npxArgs], {
      stdio: "inherit",
      windowsHide: false,
    });
  }
  return spawnSync("npx", ["--yes", ...npxArgs], { stdio: "inherit" });
}

/**
 * Resolve install args with optional git ref pinning (`--ref <tag|sha>` or `emp.ref`).
 * Passing `--latest` bypasses any pinned ref.
 */
function resolveInstallCommand(emp, { refOverride = null, latest = false } = {}) {
  const [bin, pkgSpec, ...tail] = emp.install;
  const effectiveRef = latest ? null : (refOverride || emp.ref || null);
  let resolvedPkg = pkgSpec;
  if (effectiveRef && typeof pkgSpec === "string" && pkgSpec.startsWith("github:") && !pkgSpec.includes("#")) {
    resolvedPkg = `${pkgSpec}#${effectiveRef}`;
  }
  return [bin, resolvedPkg, ...tail];
}

function heroBanner({ browser = null, dirs = null, installedCount = null } = {}) {
  const W = termWidth();
  const wordmark = [
    pearl("██████  ██      ██████   ██████ "),
    goldHi("██      ██      ██   ██ ██    ██"),
    gold("█████   ██      ██   ██ ██    ██"),
    amber("██      ██      ██   ██ ██    ██"),
    bronze("██████  ███████ ██████   ██████ "),
  ];

  const bStatus = browser
    ? browser.running
      ? `${okPill(bold(" ● RUNNING "))}  ${soft(`127.0.0.1:${browser.port}`)} ${dim(`· ${browser.mode} mode${browser.latencyMs !== undefined ? ` · ${browser.latencyMs}ms` : ""}`)}`
      : existsSync(resolveEldoHome())
        ? `${darkPill(" ◐ INSTALLED ")}  ${dim(browser.reason === "UNREACHABLE" ? "stale PID — restart ELDO.app" : "stopped — launch ELDO.app")}`
        : `${darkPill(" ○ GET ELDO ")}  ${goldHi("https://eldobrowser.com")}`
    : `${gold("◆")} ${soft("On-Device Sessions · Isolated Gold Spaces · You Hold the Keys")}`;

  const crewStatus = installedCount !== null
    ? `${progressBar(installedCount, REG.employees.length, 14)}  ${bold(ok(`${installedCount}`))} ${dim(`/ ${REG.employees.length} ready`)}`
    : `${soft("14 Open-Source AI Employees")} ${dim("· Zero deps · MIT")}`;

  const meta = [
    `${goldBadge(bold(" ELDO "))} ${darkPill(` v${PKG.version} `)}  ${bold(goldHi("ONE HUMAN. A FULL COMPANY. ON AUTOPILOT."))}`,
    `${white("사람은 단 한 명. 회사는 24시간 완전 자동화")} ${dim("· CONNECT AI LAB")}`,
    `${gold("↗")} ${pearl("https://eldobrowser.com")}   ${dim("14 AI Employees · On-Device · You Hold the Keys")}`,
    `${dim("Browser")}  ${bStatus}`,
    `${dim("Crew   ")}  ${crewStatus}`,
  ];

  console.log("");
  console.log(`  ${rail("━".repeat(W))}`);
  console.log("");
  if (W >= 94) {
    for (let i = 0; i < wordmark.length; i++) {
      console.log(`  ${rail("┃")}  ${wordmark[i]}    ${meta[i]}`);
    }
  } else {
    for (const line of wordmark) console.log(`  ${rail("┃")}  ${line}`);
    console.log(`  ${rail("┃")}`);
    for (const line of meta) console.log(`  ${rail("┃")}  ${line}`);
  }
  if (dirs && dirs.length) {
    console.log(`  ${rail("┃")}`);
    const agentsStr = dirs.map((d) => pearl(d.label)).join(dim(" · "));
    console.log(`  ${rail("┃")}  ${gold("◆")} ${dim("Connected AI Agents")}  ${agentsStr}`);
  }
  console.log("");
  console.log(`  ${rail("━".repeat(W))}`);
  console.log("");
}

function header() {
  heroBanner();
}

function cmdList() {
  const dirs = detectAgentDirs();
  const browser = discoverEldo();
  const installed = new Set(REG.employees.filter((e) => isSkillInstalled(e, dirs)).map((e) => e.id));

  if (hasFlag("--json")) {
    console.log(JSON.stringify({
      version: PKG.version,
      website: REG.website,
      browser,
      agentsDetected: dirs.map((d) => d.label),
      installedEmployees: [...installed],
      teams: REG.teams,
      employees: REG.employees.map((e) => ({ ...e, installedIn: installedInAgents(e, dirs), ready: installed.has(e.id) })),
      companions: REG.companions,
    }, null, 2));
    return;
  }

  heroBanner({ browser, dirs, installedCount: installed.size });

  const W = termWidth();
  const groups = [
    ["browser-native", "BROWSER-POWERED AI EMPLOYEES & HQ (7)", darkPill(" Works with ELDO "), true],
    ["studio", "CREATIVE, MEDIA & GLOBAL STUDIO EMPLOYEES (7)", dim("MIT Open Source"), false],
  ];

  for (const [cat, title, tag, isAccent] of groups) {
    console.log(sectionHeader(title, { accent: isAccent, tag }));
    for (const e of REG.employees.filter((x) => x.category === cat)) {
      const isReady = installed.has(e.id);
      const mark = isReady ? ok("✓") : railDim("·");
      const idCol = padRight(isReady ? bold(goldHi(e.id)) : amber(e.id), 14);
      const nameCol = padRight(isReady ? bold(white(e.name)) : white(e.name), 26);
      const verCol = padRight(dim(`v${e.version}`), 7);
      const descW = Math.max(18, W - 56);
      const desc = soft(truncatePlain(e.summary, descW));
      console.log(railLine(`${mark} ${idCol} ${nameCol} ${verCol} ${desc}`, { accent: isAccent }));
    }
    console.log("");
  }

  console.log(sectionHeader("COMPANION OPEN-SOURCE TOOLS (2)"));
  for (const c of REG.companions) {
    const idCol = padRight(amber(c.id), 14);
    const nameCol = padRight(white(c.name), 34);
    console.log(railLine(`${railDim("·")} ${idCol} ${nameCol} ${gold(c.url)}`));
  }
  console.log("");

  const quick = [
    [`${CLI_CMD} setup`, "Install ELDO browser engine, patch Windows bridge & sync skills"],
    [`${CLI_CMD} start`, "Launch ELDO browser visibly (ext mode with Windows fix)"],
    [`${CLI_CMD} hire --team solo-founder --dry-run`, "Preview solo-founder team install"],
    [`${CLI_CMD} probe --json`, "Live HTTP health check for automation"],
  ];
  const cmdW = Math.max(...quick.map(([c]) => c.length)) + 2;
  console.log(sectionHeader("QUICK COMMANDS", { accent: true, tag: okPill(" ready ") }));
  for (const [c, desc] of quick) {
    const descW = Math.max(16, W - cmdW - 8);
    console.log(railLine(`${gold("❯")} ${padRight(bold(goldHi(c)), cmdW)} ${dim(truncatePlain(desc, descW))}`, { accent: true }));
  }
  console.log("");
}

function cmdInfo() {
  const id = rest.find((a, i) => !a.startsWith("-") && !VALUE_FLAGS.has(rest[i - 1]));
  if (!id) {
    console.error(`Usage: ${CLI_CMD} info <employee-id> [--json]`);
    console.error(`Valid IDs: ${REG.employees.map((e) => e.id).join(", ")}`);
    process.exit(1);
  }
  const emp = REG.employees.find((e) => e.id === id || e.skillName === id || (e.skillAliases || []).includes(id));
  if (!emp) {
    console.error(`Unknown employee "${id}". Valid IDs: ${REG.employees.map((e) => e.id).join(", ")}`);
    process.exit(1);
  }
  const dirs = detectAgentDirs();
  const agents = installedInAgents(emp, dirs);
  const payload = { ...emp, ready: agents.length > 0, installedIn: agents };
  if (hasFlag("--json")) {
    console.log(JSON.stringify(payload, null, 2));
    return;
  }
  header();
  console.log(sectionHeader(`${emp.name} (${emp.nameKo})`, { accent: true, tag: agents.length ? okPill(" ● Ready ") : darkPill(" +Hire ") }));
  console.log(railLine(`${padRight(dim("ID"), 12)} ${bold(goldHi(emp.id))}   ${dim(`v${emp.version} · ${emp.usesBrowser ? "Browser-Powered (ELDO)" : "Studio"}`)}`, { accent: true }));
  console.log(railLine(`${padRight(dim("Status"), 12)} ${agents.length ? ok(`Ready (${agents.join(" · ")})`) : soft("Not installed yet")}`, { accent: true }));
  console.log(railLine(`${padRight(dim("Skill Dir"), 12)} ${white(emp.skillName)}`, { accent: true }));
  console.log(railLine(`${padRight(dim("GitHub"), 12)} ${gold(emp.url)}`, { accent: true }));
  console.log(railLine(`${padRight(dim("Summary"), 12)} ${soft(emp.summary)}`, { accent: true }));
  console.log(railLine(`${padRight(dim("설명"), 12)} ${white(emp.summaryKo)}`, { accent: true }));
  console.log(railLine("", { accent: true }));
  console.log(railLine(`${gold("◆")} ${bold(white("Verified Trigger Prompts"))} ${dim("(Claude Code / Antigravity / Codex / Cursor)")}`, { accent: true }));
  console.log(railLine(`  ${goldBadge(" KO ")}  ${pearl(`“${emp.promptKo}”`)}`, { accent: true }));
  console.log(railLine(`  ${darkPill(" EN ")}  ${soft(`“${emp.promptEn}”`)}`, { accent: true }));
  console.log(railLine("", { accent: true }));
  console.log(railLine(`${gold("❯")} ${bold(goldHi(`${CLI_CMD} hire ${emp.id} --yes`))}`, { accent: true }));
  console.log(railLine(`  ${dim(`or directly: ${emp.runCommand}`)}`, { accent: true }));
  console.log("");
}

function cmdPrompts() {
  const dirs = detectAgentDirs();
  let items = REG.employees.map((e) => ({
    ...e,
    ready: isSkillInstalled(e, dirs),
    installedIn: installedInAgents(e, dirs),
  }));
  if (hasFlag("--browser")) items = items.filter((e) => e.usesBrowser);
  if (hasFlag("--studio")) items = items.filter((e) => !e.usesBrowser);
  if (hasFlag("--ready")) items = items.filter((e) => e.ready);

  if (hasFlag("--json")) {
    console.log(JSON.stringify(items.map((e) => ({
      id: e.id, name: e.name, nameKo: e.nameKo, ready: e.ready, usesBrowser: e.usesBrowser,
      promptKo: e.promptKo, promptEn: e.promptEn, url: e.url,
    })), null, 2));
    return;
  }

  header();
  console.log(sectionHeader(`VERIFIED AI EMPLOYEE PROMPTS (${items.length})`, { accent: true }));
  if (!items.length) {
    console.log(railLine(dim(`No matching installed employees yet. Run: ${CLI_CMD} hire --team solo-founder --yes`), { accent: true }));
    console.log("");
    return;
  }
  for (const e of items) {
    const mark = e.ready ? ok("● Ready") : dim("○ +Hire");
    console.log(railLine(`${padRight(bold(goldHi(e.id)), 14)} ${padRight(bold(white(e.name)), 26)} ${mark}`, { accent: true }));
    console.log(railLine(`  ${gold("KO")}  ${pearl(`“${e.promptKo}”`)}`, { accent: true }));
    console.log(railLine(`  ${dim("EN")}  ${dim(`“${e.promptEn}”`)}`, { accent: true }));
    console.log(railLine("", { accent: true }));
  }
  console.log("");
}

function cmdTeams() {
  if (hasFlag("--json")) {
    console.log(JSON.stringify(REG.teams, null, 2));
    return;
  }
  header();
  console.log(sectionHeader("CURATED AUTONOMOUS COMPANY TEAMS", { accent: true }));
  for (const t of REG.teams) {
    console.log(railLine(`${padRight(bold(goldHi(t.id)), 16)} ${bold(white(t.name))} ${dim(`(${t.members.length} employees)`)}`, { accent: true }));
    console.log(railLine(`  ${soft(t.description)}`, { accent: true }));
    console.log(railLine(`  ${dim("Members:")} ${white(t.members.join(", "))}`, { accent: true }));
    console.log(railLine(`  ${gold("❯")} ${goldHi(`${CLI_CMD} hire --team ${t.id} --yes`)}`, { accent: true }));
    console.log(railLine("", { accent: true }));
  }
  console.log("");
}

function resolveSelection({ allowEmpty = false } = {}) {
  const teamId = flagVal("--team");
  const wantAll = hasFlag("--all");
  const pos = rest.filter((a, i) => !a.startsWith("-") && !VALUE_FLAGS.has(rest[i - 1]));

  let ids = [];
  if (wantAll) {
    ids = REG.employees.map((e) => e.id);
  } else if (teamId) {
    const team = REG.teams.find((t) => t.id === teamId);
    if (!team) {
      console.error(`Unknown team "${teamId}". Available: ${REG.teams.map((t) => t.id).join(", ")}`);
      process.exit(1);
    }
    ids = [...team.members];
  } else if (pos.length) {
    for (const token of pos) {
      for (const part of token.split(",").map((s) => s.trim()).filter(Boolean)) {
        const team = REG.teams.find((t) => t.id === part);
        if (team) ids.push(...team.members);
        else ids.push(part);
      }
    }
  } else if (allowEmpty) {
    return null;
  } else {
    console.error("Specify employee IDs or a team, e.g.:");
    console.error(`  ${CLI_CMD} hire --team solo-founder --dry-run`);
    console.error(`  ${CLI_CMD} hire accountant,marketer,writer --yes`);
    process.exit(1);
  }

  const unique = [...new Set(ids)];
  const map = new Map(REG.employees.map((e) => [e.id, e]));
  const unknown = unique.filter((id) => !map.has(id));
  if (unknown.length) {
    console.error(`Unknown employee ID(s): ${unknown.join(", ")}`);
    console.error(`Valid IDs: ${REG.employees.map((e) => e.id).join(", ")}`);
    process.exit(1);
  }
  return unique.map((id) => map.get(id));
}

function executeInstallPlan(selected, { mode = "hire" } = {}) {
  const dryRun = hasFlag("--dry-run") || !hasFlag("--yes");
  const refOverride = flagVal("--ref");
  const latest = hasFlag("--latest");
  const plan = selected.map((e) => ({
    id: e.id,
    name: e.name,
    repo: e.repo,
    version: e.version,
    command: resolveInstallCommand(e, { refOverride, latest }),
    employee: e,
  }));

  if (hasFlag("--json") && dryRun) {
    console.log(JSON.stringify({
      action: mode,
      dryRun: true,
      count: plan.length,
      items: plan.map(({ id, name, repo, version, command }) => ({ id, name, repo, version, command })),
    }, null, 2));
    return;
  }

  header();
  const title = mode === "update"
    ? (dryRun ? "UPDATE PLAN (DRY RUN)" : "UPDATING AI EMPLOYEES")
    : (dryRun ? "HIRE PLAN (DRY RUN)" : "HIRING AI EMPLOYEES");
  console.log(sectionHeader(`${title} — ${plan.length} selected`, { accent: true }));
  for (const item of plan) {
    console.log(railLine(`${gold("◆")} ${padRight(bold(goldHi(item.id)), 14)} ${padRight(white(item.name), 26)} ${dim(item.command.join(" "))}`, { accent: true }));
  }
  if (dryRun) {
    console.log(railLine("", { accent: true }));
    console.log(railLine(dim("Dry run only — nothing was executed. Run with --yes to install:"), { accent: true }));
    console.log(railLine(`${gold("❯")} ${bold(goldHi(`${CLI_CMD} ${mode} ${plan.map((p) => p.id).join(",")} --yes`))}`, { accent: true }));
    console.log("");
    return;
  }
  console.log("");

  let passed = 0;
  let failed = 0;
  const results = [];
  for (const item of plan) {
    const e = item.employee;
    console.log(`  ${gold("→")} ${mode === "update" ? "Updating" : "Hiring"} ${bold(white(e.name))} ${dim(`(${e.repo})`)}…`);
    const [, ...npxArgs] = item.command;
    const r = runNpx(npxArgs);
    if (r.status === 0) {
      console.log(`    ${ok("✓")} ${e.name} ready — try: “${e.promptKo}”\n`);
      passed++;
      results.push({ id: e.id, ok: true, status: 0 });
    } else {
      console.error(`    ! ${e.name} exited with status ${r.status ?? 1} (run manually: ${e.runCommand})\n`);
      failed++;
      results.push({ id: e.id, ok: false, status: r.status ?? 1 });
    }
  }
  if (hasFlag("--json")) {
    console.log(JSON.stringify({ action: mode, dryRun: false, passed, failed, results }, null, 2));
  } else {
    console.log(`  ${bold("Summary:")} ${ok(`${passed} installed`)}${failed ? `, ${amber(`${failed} need manual check`)}` : ""}.`);
    if (!discoverEldo().running && selected.some((e) => e.usesBrowser)) {
      console.log(`  ${gold("◆")} Some hired employees use a browser — download ELDO at ${bold(goldHi("https://eldobrowser.com"))}`);
    }
    console.log("");
  }
  if (failed > 0) process.exitCode = 1;
}

function cmdHire() {
  const selected = resolveSelection();
  executeInstallPlan(selected, { mode: "hire" });
}

function cmdUpdate() {
  const dirs = detectAgentDirs();
  let selected = resolveSelection({ allowEmpty: true });
  if (!selected) {
    selected = REG.employees.filter((e) => isSkillInstalled(e, dirs));
  }
  if (!selected.length) {
    if (hasFlag("--json")) {
      console.log(JSON.stringify({ action: "update", dryRun: true, count: 0, items: [] }, null, 2));
    } else {
      console.log("No installed AI employees found to update.");
    }
    return;
  }
  executeInstallPlan(selected, { mode: "update" });
}

function cmdRemove() {
  const selected = resolveSelection();
  const dryRun = hasFlag("--dry-run") || !hasFlag("--yes");
  const targets = filterAgentDirs(detectAgentDirs());

  const removals = [];
  for (const emp of selected) {
    const names = skillNamesOf(emp);
    for (const agent of targets) {
      for (const n of names) {
        const dirPath = join(agent.skills, n);
        if (existsSync(dirPath)) {
          removals.push({ employee: emp.id, agent: agent.id, agentLabel: agent.label, skillName: n, path: dirPath });
        }
      }
    }
  }

  if (!dryRun) {
    for (const item of removals) {
      rmSync(item.path, { recursive: true, force: true });
    }
  }

  if (hasFlag("--json")) {
    console.log(JSON.stringify({
      action: "remove",
      dryRun,
      count: removals.length,
      removals,
    }, null, 2));
    return;
  }

  header();
  console.log(sectionHeader(`${dryRun ? "REMOVE PLAN (DRY RUN)" : "REMOVED AI EMPLOYEE SKILLS"} — ${removals.length} path(s)`, { accent: true }));
  if (!removals.length) {
    console.log(railLine(dim("No matching installed skill directories found."), { accent: true }));
    console.log("");
    return;
  }
  for (const item of removals) {
    const icon = dryRun ? amber("−") : ok("✓");
    console.log(railLine(`${icon} ${padRight(bold(goldHi(item.employee)), 14)} ${padRight(white(item.agentLabel), 16)} ${dim(item.path)}`, { accent: true }));
  }
  if (dryRun) {
    console.log(railLine("", { accent: true }));
    console.log(railLine(dim("Dry run only — nothing was removed. Re-run with --yes to delete:"), { accent: true }));
    console.log(railLine(`${gold("❯")} ${bold(goldHi(`${CLI_CMD} remove ${selected.map((e) => e.id).join(",")} --yes`))}`, { accent: true }));
  }
  console.log("");
}

async function cmdProbe() {
  const timeout = Number(flagVal("--timeout")) || 3000;
  const result = await probeEldo({ timeout });
  if (hasFlag("--json")) {
    console.log(JSON.stringify(result, null, 2));
    if (!result.reachable) process.exitCode = 1;
    return;
  }
  header();
  console.log(sectionHeader("ELDO LIVE BROWSER PROBE", { accent: true, tag: result.reachable ? okPill(" ● Reachable ") : darkPill(" ○ Offline ") }));
  console.log(railLine(`${result.reachable ? ok("✓ ok  ") : amber("! fail")} Status: ${result.reachable ? ok(`reachable at ${result.baseUrl} (${result.latencyMs}ms)`) : soft(result.reason || "NOT_RUNNING")}`, { accent: true }));
  if (result.port) console.log(railLine(`       Port: ${white(String(result.port))}  ${dim(`mode=${result.mode || "unknown"} pid=${result.daemonPid}`)}`, { accent: true }));
  console.log("");
  if (!result.reachable) process.exitCode = 1;
}

async function cmdDoctor() {
  const nodeMajor = Number(process.versions.node.split(".")[0]);
  const dirs = detectAgentDirs();
  const browser = await probeEldo({ timeout: Number(flagVal("--timeout")) || 2000 });
  const enginePath = findInstalledEngine();
  const target = currentEngineTarget();
  const runtime = findCabRuntime();
  const googleFix = installGoogleFixExtension();
  const patch = patchConnectAiBrowser();
  const launcherPath = enginePath ? writeBrowserLauncher({ enginePath, cabBin: runtime?.cabBin }) : null;
  const installed = REG.employees.filter((e) => isSkillInstalled(e, dirs)).map((e) => e.id);
  const eldoSkillInstalled = isSkillInstalled("eldo-browser", dirs) || isSkillInstalled("connect-ai-browser", dirs);

  const report = {
    ok: nodeMajor >= 20,
    node: process.versions.node,
    platform: `${process.platform}/${process.arch}`,
    browserEngine: {
      installed: Boolean(enginePath),
      path: enginePath,
      target: target?.label || null,
    },
    bridgePatch: patch,
    launcherPath,
    eldoBrowser: browser,
    eldoSkillInstalled,
    agentsDetected: dirs.map((d) => ({ id: d.id, label: d.label, skills: d.skills })),
    installedEmployees: installed,
    totalCatalogEmployees: REG.employees.length,
    downloadUrl: REG.website,
  };

  if (hasFlag("--json")) {
    console.log(JSON.stringify(report, null, 2));
    return;
  }

  heroBanner({ browser, dirs, installedCount: installed.length });
  console.log(sectionHeader("ELDO ENVIRONMENT DOCTOR", { accent: true }));
  console.log(railLine(`${nodeMajor >= 20 ? ok("✓ ok  ") : amber("! warn")} Node.js ${white(process.versions.node)} ${dim(`(${process.platform}/${process.arch})`)}`, { accent: true }));
  console.log(railLine(`${enginePath ? ok("✓ ok  ") : amber("· info")} Browser Engine: ${enginePath ? ok(enginePath) : dim(`not installed (run: ${CLI_CMD} setup)`)}`, { accent: true }));
  console.log(railLine(`${browser.reachable ? ok("✓ ok  ") : amber("· info")} ELDO Browser: ${browser.reachable ? ok(`reachable at ${browser.baseUrl} (${browser.mode}, ${browser.latencyMs}ms${browser.mode === "ext" ? `, bridge=${Boolean(browser.health?.bridge)}` : ""})`) : dim(`${browser.reason || "not running"} (run: ${CLI_CMD} start)`)}`, { accent: true }));
  if (patch.runtimesFound > 0) {
    const pMsg = patch.patchedFiles.length
      ? ok(`patched ${patch.patchedFiles.length} runtime(s) (Windows UTF-16LE bridge + visible spawn)`)
      : ok(`${patch.alreadyPatched.length}/${patch.runtimesFound} runtime(s) already patched`);
    console.log(railLine(`${ok("✓ ok  ")} Windows Bridge Fix: ${pMsg}`, { accent: true }));
  }
  if (launcherPath) {
    console.log(railLine(`${ok("✓ ok  ")} Desktop Launcher: ${white(launcherPath)}`, { accent: true }));
  }
  console.log(railLine(`${eldoSkillInstalled ? ok("✓ ok  ") : amber("· info")} ELDO Agent Skill: ${eldoSkillInstalled ? ok("installed") : dim(`not installed (run: ${CLI_CMD} skill --install)`)}`, { accent: true }));
  console.log(railLine(`${dirs.length ? ok("✓ ok  ") : amber("· info")} AI Coding Agents: ${dirs.length ? white(dirs.map((d) => d.label).join(", ")) : dim("none detected")}`, { accent: true }));
  console.log(railLine(`${installed.length ? ok("✓ ok  ") : amber("· info")} Hired AI Employees: ${ok(`${installed.length}/${REG.employees.length}`)}${installed.length ? dim(` (${installed.join(", ")})`) : ""}`, { accent: true }));
  console.log("");
}

function installEldoSkillsInternal() {
  const src = join(ROOT, "skills", "eldo-browser", "SKILL.md");
  const targets = filterAgentDirs(detectAgentDirs());
  const installed = [];
  for (const t of targets) {
    const destDir = join(t.skills, "eldo-browser");
    const destFile = join(destDir, "SKILL.md");
    mkdirSync(destDir, { recursive: true });
    copyFileSync(src, destFile);
    installed.push({ agent: t.id, label: t.label, path: destFile });
  }
  return installed;
}

async function cmdSetup() {
  const json = hasFlag("--json");
  const force = hasFlag("--force");
  const keepEngine = hasFlag("--keep-engine") || hasFlag("--no-clean");
  const noLaunch = hasFlag("--no-launch");
  const mode = flagVal("--mode") || "ext";

  if (!json) {
    header();
    console.log(sectionHeader("ELDO ALL-IN-ONE CLEAN SETUP (PERSONAL DATA PRESERVED)", { accent: true }));
  }

  const engine = await ensureBrowserEngine({
    force,
    cleanReinstall: !keepEngine,
    keepEngine,
    silent: json,
    onProgress: json ? null : (msg) => console.log(railLine(`${gold("→")} ${soft(msg)}`, { accent: true })),
  });
  if (!json) {
    const modeLabel = engine.cleanReinstalled
      ? "(clean reinstalled)"
      : engine.downloaded
        ? "(installed)"
        : "(ready · --keep-engine)";
    console.log(railLine(`${ok("✓")} Browser Engine: ${white(engine.enginePath)} ${dim(modeLabel)}`, { accent: true }));
    if (engine.cleaned?.preserved?.length) {
      console.log(railLine(`${ok("✓")} Personal Data Preserved: ${ok(engine.cleaned.preserved.join(", "))}`, { accent: true }));
    }
    if (engine.cleaned?.removed?.length) {
      console.log(railLine(`${ok("✓")} Clean Reset Removed: ${dim(engine.cleaned.removed.join(", "))}`, { accent: true }));
    }
  }

  const assistantWs = ensureAssistantWorkspace();
  if (!json) {
    console.log(railLine(`${ok("✓")} Personal AI Assistant: ${white(assistantWs.dir)} ${dim("(SOUL.md · USER.md · MEMORY.md · plugins/)")}`, { accent: true }));
  }

  const googleFix = installGoogleFixExtension();
  if (!json && googleFix.installed) {
    console.log(railLine(`${ok("✓")} Google Services Fix: ${white(googleFix.path)} ${dim("(9oo91e.qjz9zk -> google.com + email display)")}`, { accent: true }));
  }

  const patch = patchConnectAiBrowser();
  if (!json && patch.runtimesFound > 0) {
    const pText = patch.patchedFiles.length
      ? `applied Windows bridge & visible-spawn patch to ${patch.patchedFiles.length} runtime(s)`
      : `all ${patch.alreadyPatched.length} runtime(s) patched`;
    console.log(railLine(`${ok("✓")} Windows Bridge Fix: ${ok(pText)}`, { accent: true }));
  }

  const skills = hasFlag("--skip-skill") ? [] : installEldoSkillsInternal();
  if (!json) {
    console.log(railLine(`${ok("✓")} Agent Skill: ${skills.length ? ok(`synced to ${skills.map((s) => s.label).join(", ")}`) : dim("no agent folder detected")}`, { accent: true }));
  }

  const runtime = findCabRuntime();
  const launcherPath = writeBrowserLauncher({ enginePath: engine.enginePath, cabBin: runtime?.cabBin });
  if (!json) {
    console.log(railLine(`${ok("✓")} Launcher Script: ${white(launcherPath)}`, { accent: true }));
  }

  let desktopShortcut = null;
  if (!hasFlag("--no-shortcut")) {
    try {
      desktopShortcut = createDesktopShortcut({ launcherPath, enginePath: engine.enginePath });
      if (!json && desktopShortcut?.created) {
        console.log(railLine(`${ok("✓")} Desktop Shortcut: ${bold(goldHi(desktopShortcut.path))}`, { accent: true }));
      }
    } catch (err) {
      desktopShortcut = { created: false, error: err?.message || String(err) };
    }
  }

  let launch = null;
  if (!noLaunch) {
    try {
      launch = await startBrowser({ mode, url: flagVal("--url"), mobile: hasFlag("--mobile"), silent: json, autoInstall: false });
      if (!json) {
        const bText = launch.driver === "cab"
          ? `running (${mode} mode${mode === "ext" ? `, bridge=${launch.bridgeConnected}` : ""}, ${launch.probe?.baseUrl || ""})`
          : `launched standalone (PID ${launch.pid})`;
        console.log(railLine(`${ok("✓")} ELDO Browser: ${ok(bText)}`, { accent: true }));
        if (launch.visibility?.checked && !launch.visibility.visible) {
          console.log(railLine(`${amber("! note")} Non-interactive terminal detected (window handle=0). Run launcher from your desktop shell:`, { accent: true }));
          console.log(railLine(`  ${gold("❯")} ${bold(goldHi(`"${launcherPath}"`))}`, { accent: true }));
        }
      }
    } catch (err) {
      launch = { started: false, error: err?.message || String(err) };
      if (!json) {
        console.log(railLine(`${amber("! warn")} Auto-launch skipped: ${soft(launch.error)}`, { accent: true }));
        console.log(railLine(`  ${gold("❯")} Launch anytime: ${bold(goldHi(`"${launcherPath}"`))}`, { accent: true }));
      }
    }
  }

  if (json) {
    console.log(JSON.stringify({ ok: true, engine, assistant: { dir: assistantWs.dir, created: assistantWs.created }, patch, skills, launcherPath, desktopShortcut, launch }, null, 2));
  } else {
    console.log("");
  }
}

async function cmdStart() {
  const json = hasFlag("--json");
  const mode = flagVal("--mode") || "ext";
  const mobile = hasFlag("--mobile");
  const positionalUrl = rest.find((a, i) => !a.startsWith("-") && !VALUE_FLAGS.has(rest[i - 1]));
  const url = flagVal("--url") || positionalUrl || null;
  const res = await startBrowser({ mode, url, mobile, silent: json, autoInstall: true });

  if (json) {
    console.log(JSON.stringify(res, null, 2));
    return;
  }
  header();
  console.log(sectionHeader("ELDO BROWSER LAUNCH", { accent: true, tag: okPill(" ● Running ") }));
  if (res.driver === "cab") {
    console.log(railLine(`${ok("✓ ok  ")} Control Plane: ${ok(`${res.probe?.baseUrl || "ready"} (${res.mode || mode} mode${res.bridgeConnected !== null ? `, bridge=${res.bridgeConnected}` : ""})`)}`, { accent: true }));
  } else {
    console.log(railLine(`${ok("✓ ok  ")} Standalone Engine: ${ok(`PID ${res.pid}`)} ${dim(res.enginePath)}`, { accent: true }));
  }
  console.log(railLine(`${ok("✓ ok  ")} Desktop Launcher: ${white(res.launcherPath)}`, { accent: true }));
  if (res.visibility?.checked && !res.visibility.visible) {
    console.log(railLine(`${amber("! note")} Window is not visible from this terminal session (Handle=0). Double-click or run from PowerShell:`, { accent: true }));
    console.log(railLine(`  ${gold("❯")} ${bold(goldHi(`"${res.launcherPath}"`))}`, { accent: true }));
  }
  console.log("");
}

async function cmdStop() {
  const res = await stopBrowser();
  if (hasFlag("--json")) {
    console.log(JSON.stringify(res, null, 2));
    return;
  }
  console.log(res.wasRunning ? `${ok("✓")} ELDO Browser stopped.` : `${dim("·")} ELDO Browser is not running.`);
}

function cmdPatch() {
  const googleFix = installGoogleFixExtension();
  const res = patchConnectAiBrowser();
  if (hasFlag("--json")) {
    console.log(JSON.stringify({ ...res, googleFix }, null, 2));
    return;
  }
  header();
  console.log(sectionHeader("ELDO WINDOWS BRIDGE & LAUNCH PATCHER", { accent: true }));
  if (!res.runtimesFound) {
    console.log(railLine(dim("No connect-ai-browser runtime found under ~/.connect-ai/connect-ai-browser."), { accent: true }));
  } else {
    for (const p of res.patchedFiles) {
      console.log(railLine(`${ok("✓ patched")} v${p.version} (${p.fixes.join(", ")}) -> ${dim(p.file)}`, { accent: true }));
    }
    for (const p of res.alreadyPatched) {
      console.log(railLine(`${ok("✓ ok     ")} v${p.version} already patched -> ${dim(p.file)}`, { accent: true }));
    }
    for (const p of res.skipped) {
      console.log(railLine(`${amber("· skip   ")} v${p.version} (${p.reason}) -> ${dim(p.file)}`, { accent: true }));
    }
  }
  console.log("");
}

async function cmdLogin() {
  const target = rest.find((a, i) => !a.startsWith("-") && !VALUE_FLAGS.has(rest[i - 1]));
  if (!target) {
    const services = listServices();
    if (hasFlag("--json")) {
      console.log(JSON.stringify({ services }, null, 2));
      return;
    }
    header();
    console.log(sectionHeader("ELDO SERVICE LOGIN (HUMAN-IN-THE-LOOP)", { accent: true }));
    console.log(railLine(soft("Choose a service to open its login page in ELDO (passwords stay strictly with you):"), { accent: true }));
    console.log(railLine("", { accent: true }));
    for (const s of services) {
      console.log(railLine(`${gold("◆")} ${padRight(bold(goldHi(s.id)), 14)} ${padRight(white(s.nameKo), 24)} ${dim(s.noteKo || s.loginUrl)}`, { accent: true }));
    }
    console.log(railLine("", { accent: true }));
    console.log(railLine(`${gold("❯")} ${bold(goldHi(`${CLI_CMD} login youtube`))}`, { accent: true }));
    console.log("");
    return;
  }

  const res = await loginService(target, {
    profile: flagVal("--profile") || undefined,
    mode: flagVal("--mode") || "ext",
    silent: hasFlag("--json"),
  });

  if (hasFlag("--json")) {
    console.log(JSON.stringify(res, null, 2));
    return;
  }
  header();
  console.log(sectionHeader(`ELDO LOGIN — ${res.service.nameKo || res.service.name}`, { accent: true, tag: okPill(" ● Ready ") }));
  console.log(railLine(`${ok("✓")} Opened login page in ELDO (${white(`profile=${res.profile}`)}): ${gold(res.loginUrl)}`, { accent: true }));
  console.log(railLine(`${gold("◆")} Complete sign-in directly in the ELDO window, then check: ${bold(goldHi(`${CLI_CMD} auth status`))}`, { accent: true }));
  if (res.launch?.visibility?.checked && !res.launch.visibility.visible && res.launch.launcherPath) {
    console.log(railLine(`${amber("! note")} If running from a hidden terminal, open via: ${bold(goldHi(`"${res.launch.launcherPath}" "${res.loginUrl}"`))}`, { accent: true }));
  }
  console.log("");
}

async function cmdAuth() {
  const pos = rest.filter((a, i) => !a.startsWith("-") && !VALUE_FLAGS.has(rest[i - 1]));
  const sub = pos[0] || "status";
  const filterIds = sub === "status" ? pos.slice(1) : pos;
  const profile = flagVal("--profile") || undefined;
  if (hasFlag("--live") || hasFlag("--refresh")) {
    await detectLiveGoogleAccount({ profile });
  }
  const report = checkAuthStatus({
    profile,
    serviceIds: filterIds.length ? filterIds : null,
  });

  if (hasFlag("--json")) {
    console.log(JSON.stringify(report, null, 2));
    return;
  }

  header();
  console.log(sectionHeader(`ELDO AUTH STATUS — profile: ${report.profile} (${report.loggedInCount}/${report.total})`, { accent: true }));
  if (report.googleAccount?.email) {
    console.log(railLine(`${ok("✓ Google 계정")}  ${bold(goldHi(report.googleAccount.email))}${report.googleAccount.name ? dim(` (${report.googleAccount.name})`) : ""}`, { accent: true }));
    console.log(railLine("", { accent: true }));
  }
  for (const s of report.services) {
    const badge = s.status === "logged_in"
      ? ok("✓ logged_in  ")
      : s.status === "unknown_locked"
        ? amber("◐ locked     ")
        : dim("· logged_out ");
    const detail = s.email
      ? ok(s.email)
      : s.status === "logged_in"
        ? dim(`cookies: ${s.matchedCookies.join(", ")}`)
        : dim(`${CLI_CMD} login ${s.id}`);
    console.log(railLine(`${badge} ${padRight(bold(goldHi(s.id)), 12)} ${padRight(white(s.nameKo), 24)} ${detail}`, { accent: true }));
  }
  console.log("");
}

async function cmdGoogle() {
  const profile = flagVal("--profile") || undefined;
  const live = hasFlag("--refresh") || hasFlag("--live") || !checkAuthStatus({ profile }).googleAccount?.email;
  let liveResult = null;
  if (live) {
    liveResult = await detectLiveGoogleAccount({ profile });
  }
  const status = checkAuthStatus({ profile, serviceIds: ["google", "youtube", "gemini"] });
  const email = liveResult?.account?.email || status.googleAccount?.email || null;
  const links = {
    account: "https://myaccount.google.com/",
    passwords: "https://passwords.google.com/",
    wallet: "https://wallet.google.com/",
    youtube: "https://www.youtube.com/",
  };

  if (hasFlag("--json")) {
    console.log(JSON.stringify({ ok: true, profile: status.profile, email, account: status.googleAccount, links }, null, 2));
    return;
  }

  header();
  console.log(sectionHeader("관련 GOOGLE 서비스 설정", { accent: true, tag: email ? okPill(" ● 로그인됨 ") : darkPill(" ○ 미로그인 ") }));
  console.log(railLine(`${padRight(dim("Google 이메일"), 16)} ${email ? bold(ok(email)) : soft("미로그인 (eldo login google)")}`, { accent: true }));
  console.log(railLine(`${padRight(dim("비밀번호 관리자"), 16)} ${gold(links.passwords)}`, { accent: true }));
  console.log(railLine(`${padRight(dim("Google 월렛"), 16)} ${gold(links.wallet)}`, { accent: true }));
  console.log(railLine(`${padRight(dim("Google 계정"), 16)} ${gold(links.account)}`, { accent: true }));
  console.log("");
}

function cmdProfile() {
  const pos = rest.filter((a, i) => !a.startsWith("-") && !VALUE_FLAGS.has(rest[i - 1]));
  const sub = pos[0] || "list";
  const name = pos[1];

  if (sub === "create") {
    if (!name) {
      console.error(`Usage: ${CLI_CMD} profile create <name> [--desc "description"]`);
      process.exit(1);
    }
    const created = createProfile(name, { description: flagVal("--desc") || flagVal("--description") || "" });
    if (hasFlag("--json")) {
      console.log(JSON.stringify(created, null, 2));
      return;
    }
    console.log(`${ok("✓")} Created profile ${bold(goldHi(created.name))} -> ${dim(created.path)}`);
    console.log(`  Switch with: ${bold(goldHi(`${CLI_CMD} profile use ${created.name}`))}`);
    return;
  }

  if (sub === "use" || sub === "switch") {
    if (!name) {
      console.error(`Usage: ${CLI_CMD} profile use <name>`);
      process.exit(1);
    }
    const switched = useProfile(name);
    if (hasFlag("--json")) {
      console.log(JSON.stringify(switched, null, 2));
      return;
    }
    console.log(`${ok("✓")} Active profile set to ${bold(goldHi(switched.active))} -> ${dim(switched.path)}`);
    if (switched.launcherPath) console.log(`  Launcher: ${white(switched.launcherPath)}`);
    return;
  }

  if (sub === "delete" || sub === "rm" || sub === "remove") {
    if (!name) {
      console.error(`Usage: ${CLI_CMD} profile delete <name>`);
      process.exit(1);
    }
    const removed = deleteProfile(name);
    if (hasFlag("--json")) {
      console.log(JSON.stringify(removed, null, 2));
      return;
    }
    console.log(`${ok("✓")} Deleted profile ${bold(goldHi(removed.deleted))} (active: ${white(removed.active)})`);
    return;
  }

  const report = listProfiles();
  if (hasFlag("--json")) {
    console.log(JSON.stringify(report, null, 2));
    return;
  }
  header();
  console.log(sectionHeader(`ELDO BROWSER PROFILES (${report.profiles.length})`, { accent: true }));
  for (const p of report.profiles) {
    const mark = p.active ? ok("● active") : dim("○       ");
    console.log(railLine(`${mark} ${padRight(bold(goldHi(p.name)), 16)} ${padRight(white(`${p.bookmarksCount} bookmarks`), 16)} ${dim(p.path)}`, { accent: true }));
  }
  console.log(railLine("", { accent: true }));
  console.log(railLine(`${gold("❯")} ${bold(goldHi(`${CLI_CMD} profile create work --desc "회사 계정"`))}`, { accent: true }));
  console.log("");
}

function cmdImport() {
  const pos = rest.filter((a, i) => !a.startsWith("-") && !VALUE_FLAGS.has(rest[i - 1]));
  const sub = pos[0] || "bookmarks";

  if (sub === "list") {
    const browsers = discoverLocalBrowsers();
    if (hasFlag("--json")) {
      console.log(JSON.stringify({ browsers }, null, 2));
      return;
    }
    header();
    console.log(sectionHeader(`DETECTED LOCAL BROWSERS (${browsers.length})`, { accent: true }));
    if (!browsers.length) {
      console.log(railLine(dim("No local Chrome, Edge, or Brave profiles detected."), { accent: true }));
      console.log("");
      return;
    }
    for (const b of browsers) {
      console.log(railLine(`${gold("◆")} ${bold(white(b.label))} ${dim(`(--browser ${b.id} · ${b.totalBookmarks} total bookmarks)`)}`, { accent: true }));
      for (const p of b.profiles) {
        const acct = p.account ? ` · ${p.account}` : "";
        console.log(railLine(`  ${ok("·")} ${padRight(goldHi(p.dirName), 14)} ${padRight(white(p.displayName), 20)} ${ok(`${p.bookmarksCount} bookmarks`)} ${dim(`(${p.bookmarkFolders} folders${acct})`)}`, { accent: true }));
      }
      console.log(railLine("", { accent: true }));
    }
    console.log(railLine(`${gold("❯")} ${bold(goldHi(`${CLI_CMD} import bookmarks --browser chrome --all-profiles`))}`, { accent: true }));
    console.log("");
    return;
  }

  const browser = flagVal("--browser") || "chrome";
  const sourceProfile = flagVal("--source-profile") || "Default";
  const allProfiles = hasFlag("--all-profiles") || hasFlag("--all");
  const mode = flagVal("--mode") || "merge";
  const dryRun = hasFlag("--dry-run");
  const folderName = flagVal("--folder");
  const targetProfile = flagVal("--profile") || undefined;

  const res = importBookmarks({
    browser,
    sourceProfile,
    allProfiles,
    targetProfile,
    mode,
    folderName,
    dryRun,
  });

  if (hasFlag("--json")) {
    console.log(JSON.stringify(res, null, 2));
    return;
  }

  header();
  console.log(sectionHeader(`${dryRun ? "BOOKMARK IMPORT PREVIEW (DRY RUN)" : "IMPORTED BOOKMARKS INTO ELDO"}`, { accent: true, tag: okPill(` +${res.addedUrls} `) }));
  console.log(railLine(`${padRight(dim("Source"), 14)} ${white(res.browserLabel)} ${dim(`(${res.importedFrom.map((p) => `${p.dirName}:${p.sourceBookmarks}`).join(", ")})`)}`, { accent: true }));
  console.log(railLine(`${padRight(dim("Target"), 14)} ${bold(goldHi(res.targetProfile))} ${dim(`-> ${res.targetBookmarksFile}`)}`, { accent: true }));
  console.log(railLine(`${padRight(dim("Mode"), 14)} ${white(res.mode)}`, { accent: true }));
  console.log(railLine(`${padRight(dim("Added"), 14)} ${ok(`${res.addedUrls} bookmarks`)} ${dim(`(${res.addedFolders} folders, ${res.skippedDuplicates} duplicates skipped)`)}`, { accent: true }));
  console.log(railLine(`${padRight(dim("Total Now"), 14)} ${bold(white(`${res.totalAfter.urls} bookmarks`))} ${dim(`across ${res.totalAfter.folders} folders`)}`, { accent: true }));
  if (res.backupFile) {
    console.log(railLine(`${padRight(dim("Backup"), 14)} ${dim(res.backupFile)}`, { accent: true }));
  }
  if (!dryRun) {
    console.log(railLine("", { accent: true }));
    console.log(railLine(`${gold("◆")} Bookmark bar enabled automatically. Restart ELDO if it was already open to view imported bookmarks.`, { accent: true }));
  }
  console.log("");
}

async function cmdAssistant() {
  const pos = rest.filter((a, i) => !a.startsWith("-") && !VALUE_FLAGS.has(rest[i - 1]));
  const sub = pos[0] || "init";

  if (sub === "init") {
    const ws = ensureAssistantWorkspace();
    const { tools, pluginErrors } = await loadAssistantTools();
    const payload = { ok: true, workspace: ws, toolCount: tools.size, pluginErrors };
    if (hasFlag("--json")) {
      console.log(JSON.stringify(payload, null, 2));
      return;
    }
    header();
    console.log(sectionHeader("ELDO PERSONAL AI ASSISTANT (NANOBOT-STYLE)", { accent: true }));
    console.log(railLine(`${ok("✓")} Workspace: ${white(ws.dir)}`, { accent: true }));
    console.log(railLine(`${ok("✓")} Files: ${dim("SOUL.md · USER.md · MEMORY.md · HEARTBEAT.md · config.json")}`, { accent: true }));
    console.log(railLine(`${ok("✓")} Plugins Dir: ${white(ws.pluginsDir)} ${dim(`(${tools.size} tools loaded)`)}`, { accent: true }));
    console.log(railLine("", { accent: true }));
    console.log(railLine(`${gold("❯")} ${bold(goldHi(`${CLI_CMD} assistant chat "브라우저 상태 확인해 줘"`))}`, { accent: true }));
    console.log(railLine(`${gold("❯")} ${bold(goldHi(`${CLI_CMD} mobile`))}`, { accent: true }));
    console.log("");
    return;
  }

  if (sub === "chat") {
    const message = pos.slice(1).join(" ").trim();
    if (!message) {
      console.error(`Usage: ${CLI_CMD} assistant chat "<message>" [--topic general]`);
      process.exit(1);
    }
    const res = await runAssistantTurn(message, { topic: flagVal("--topic") || "general" });
    if (hasFlag("--json")) {
      console.log(JSON.stringify(res, null, 2));
      return;
    }
    console.log(`\n${gold("◆ ELDO Assistant")} ${dim(`[${res.topic} · ${res.provider}]`)}\n${res.reply}\n`);
    return;
  }

  if (sub === "memory") {
    const action = pos[1] || "list";
    if (action === "add") {
      const note = pos.slice(2).join(" ").trim();
      if (!note) {
        console.error(`Usage: ${CLI_CMD} assistant memory add "<note>" [--tag memo]`);
        process.exit(1);
      }
      const res = appendMemory(note, { tag: flagVal("--tag") || "memo" });
      if (hasFlag("--json")) console.log(JSON.stringify(res, null, 2));
      else console.log(`${ok("✓")} Saved to MEMORY.md: ${res.line}`);
      return;
    }
    const q = action === "list" ? pos.slice(2).join(" ") : pos.slice(1).join(" ");
    const res = searchMemory(q);
    if (hasFlag("--json")) {
      console.log(JSON.stringify(res, null, 2));
      return;
    }
    header();
    console.log(sectionHeader(`LONG-TERM MEMORY (${res.matches.length}/${res.total})`, { accent: true }));
    if (!res.matches.length) console.log(railLine(dim("No matching memories yet."), { accent: true }));
    for (const m of res.matches) console.log(railLine(white(m), { accent: true }));
    console.log("");
    return;
  }

  if (sub === "plugins" || sub === "tools") {
    const { tools, pluginErrors, pluginsDir } = await loadAssistantTools();
    const list = [...tools.values()].map(({ name, source, description }) => ({ name, source, description }));
    if (hasFlag("--json")) {
      console.log(JSON.stringify({ pluginsDir, tools: list, pluginErrors }, null, 2));
      return;
    }
    header();
    console.log(sectionHeader(`ASSISTANT TOOLS & DROP-IN PLUGINS (${list.length})`, { accent: true }));
    console.log(railLine(`${dim("Plugins dir:")} ${white(pluginsDir)}`, { accent: true }));
    console.log(railLine("", { accent: true }));
    for (const t of list) {
      console.log(railLine(`${gold("◆")} ${padRight(bold(goldHi(t.name)), 18)} ${padRight(dim(t.source), 18)} ${soft(t.description)}`, { accent: true }));
    }
    console.log("");
    return;
  }

  if (sub === "schedule") {
    const action = pos[1] || "list";
    if (action === "add") {
      const prompt = pos.slice(2).join(" ").trim();
      if (!prompt) {
        console.error(`Usage: ${CLI_CMD} assistant schedule add "<prompt>" [--cron "0 9 * * *"]`);
        process.exit(1);
      }
      const item = addSchedule({ title: flagVal("--title") || prompt, cron: flagVal("--cron") || "0 9 * * *", prompt });
      if (hasFlag("--json")) console.log(JSON.stringify(item, null, 2));
      else console.log(`${ok("✓")} Added schedule ${bold(goldHi(item.id))} [${item.cron}] ${item.title}`);
      return;
    }
    const items = listSchedules();
    if (hasFlag("--json")) {
      console.log(JSON.stringify({ schedules: items }, null, 2));
      return;
    }
    header();
    console.log(sectionHeader(`PERSONAL SCHEDULES (${items.length})`, { accent: true }));
    if (!items.length) console.log(railLine(dim("No schedules registered yet."), { accent: true }));
    for (const s of items) console.log(railLine(`${gold("◆")} ${padRight(goldHi(s.id), 14)} ${padRight(dim(s.cron), 16)} ${white(s.title)}`, { accent: true }));
    console.log("");
    return;
  }

  if (sub === "config") {
    const patch = {};
    if (flagVal("--provider")) patch.provider = flagVal("--provider");
    if (flagVal("--model")) patch.model = flagVal("--model");
    if (flagVal("--base-url")) patch.baseUrl = flagVal("--base-url");
    const cfg = Object.keys(patch).length ? saveAssistantConfig(patch) : loadAssistantConfig();
    console.log(JSON.stringify(cfg, null, 2));
    return;
  }

  // Fallback: treat positional text as chat message
  const res = await runAssistantTurn(pos.join(" "), { topic: flagVal("--topic") || "general" });
  console.log(hasFlag("--json") ? JSON.stringify(res, null, 2) : res.reply);
}

async function cmdMobile() {
  const port = Number(flagVal("--port")) || 8765;
  const host = flagVal("--host") || "0.0.0.0";
  const srv = await startMobileServer({ port, host });

  if (hasFlag("--json")) {
    console.log(JSON.stringify({
      ok: true,
      port: srv.port,
      host: srv.host,
      pin: srv.pin,
      localUrl: srv.localUrl,
      lanUrls: srv.lanUrls,
      workspace: srv.workspace,
    }, null, 2));
  } else {
    header();
    console.log(sectionHeader("ELDO MOBILE PWA & PERSONAL AI ASSISTANT SERVER", { accent: true, tag: okPill(" ● LIVE ") }));
    console.log(railLine(`${padRight(dim("PC / Local"), 16)} ${goldHi(srv.localUrl)}`, { accent: true }));
    for (const l of srv.lanUrls) {
      console.log(railLine(`${padRight(dim(`Phone (${l.interface})`), 16)} ${bold(ok(l.pairUrl))}`, { accent: true }));
    }
    console.log(railLine(`${padRight(dim("6-Digit PIN"), 16)} ${goldBadge(bold(` ${srv.pin} `))}`, { accent: true }));
    console.log(railLine(`${padRight(dim("Workspace"), 16)} ${white(srv.workspace)}`, { accent: true }));
    console.log(railLine("", { accent: true }));
    console.log(railLine(soft("같은 Wi-Fi에 연결된 스마트폰 브라우저에서 위 Phone 주소를 열면 1초 만에 연결됩니다."), { accent: true }));
    console.log(railLine(dim("iPhone Safari / Android Chrome에서 '홈 화면에 추가'하면 앱처럼 쓸 수 있습니다. (종료: Ctrl+C)"), { accent: true }));
    console.log("");
  }

  // Keep running until Ctrl+C / SIGTERM
  await new Promise((resolve) => {
    const shutdown = async () => {
      await srv.close().catch(() => {});
      resolve();
    };
    process.once("SIGINT", shutdown);
    process.once("SIGTERM", shutdown);
  });
}

async function cmdBenchmark() {
  const category = flagVal("--category") || null;
  const idsRaw = flagVal("--ids");
  const ids = idsRaw ? idsRaw.split(",").map((s) => s.trim()).filter(Boolean) : null;
  const dryRun = hasFlag("--dry-run");
  const json = hasFlag("--json");
  const markdown = hasFlag("--markdown");
  const mode = flagVal("--mode") || "ext";
  const waitMs = Number(flagVal("--wait")) || 2500;

  const platforms = listBenchmarkPlatforms({ category, ids });
  if (dryRun) {
    if (json) {
      console.log(JSON.stringify({ dryRun: true, count: platforms.length, platforms }, null, 2));
      return;
    }
    header();
    console.log(sectionHeader(`ELDO 21-PLATFORM BENCHMARK PLAN (DRY RUN) — ${platforms.length} selected`, { accent: true }));
    for (const p of platforms) {
      console.log(railLine(`${gold("◆")} ${padRight(bold(goldHi(p.id)), 18)} ${padRight(white(p.nameKo), 28)} ${dim(p.url)}`, { accent: true }));
    }
    console.log("");
    return;
  }

  if (!json && !markdown) {
    header();
    console.log(sectionHeader(`RUNNING ELDO LIVE BENCHMARK (${platforms.length} PLATFORMS)`, { accent: true }));
  }

  const report = await runLiveBenchmark({
    category,
    ids,
    mode,
    waitMs,
    onProgress: (entry, done, total) => {
      if (!json && !markdown) {
        const badge = entry.outcome === "PASS"
          ? ok("✓ PASS ")
          : entry.outcome === "HANDOFF_LOGIN"
            ? amber("◐ LOGIN")
            : entry.outcome === "BLOCKED_CHALLENGE"
              ? amber("! BLOCK")
              : dim("× ERROR");
        console.log(railLine(`[${String(done).padStart(2, "0")}/${total}] ${badge} ${padRight(white(entry.nameKo), 26)} ${dim(`${entry.ms ?? "-"}ms · ${entry.reason}`)}`, { accent: true }));
      }
    },
  });

  if (json) {
    console.log(JSON.stringify(report, null, 2));
    return;
  }
  if (markdown) {
    console.log(formatBenchmarkMarkdown(report));
    return;
  }
  console.log(railLine("", { accent: true }));
  console.log(railLine(`${bold(white("Summary:"))} ${ok(`${report.counts.pass}/${report.counts.total} PASS`)} · ${amber(`${report.counts.handoffLogin} LOGIN`)} · ${amber(`${report.counts.blockedChallenge} BLOCKED`)} · ${dim(`${report.counts.error} ERROR`)} (${(report.durationMs / 1000).toFixed(1)}s)`, { accent: true }));
  console.log("");
}

async function cmdVoice() {
  const pos = rest.filter((a, i) => !a.startsWith("-") && !VALUE_FLAGS.has(rest[i - 1]));
  const sub = pos[0] || "status";
  const json = hasFlag("--json");

  if (sub === "setup") {
    const reqPath = join(ROOT, "voice", "requirements.txt");
    console.log(`${gold("❯")} Installing SpeechBrain (ECAPA-TDNN) & warming up model...`);
    const pip = spawnSync("python", ["-m", "pip", "install", "-r", reqPath], { stdio: "inherit" });
    if (pip.status !== 0) process.exit(pip.status || 1);
    const warm = spawnSync("python", [VOICE_BACKEND_SCRIPT, "warmup"], { stdio: "inherit" });
    process.exit(warm.status || 0);
  }

  if (sub === "serve") {
    const host = flagVal("--host") || "127.0.0.1";
    const port = flagVal("--port") || "8766";
    console.log(`${ok("✓")} Starting SpeechBrain (ECAPA-TDNN) Voice Guard on http://${host}:${port} ...`);
    const srv = spawnSync("python", [VOICE_BACKEND_SCRIPT, "serve", "--host", host, "--port", port], { stdio: "inherit" });
    process.exit(srv.status || 0);
  }

  if (sub === "enroll") {
    const file = pos[1];
    if (!file || !existsSync(file)) {
      console.error(`Usage: ${CLI_CMD} voice enroll <audio.wav> [--label owner] [--append]`);
      process.exit(1);
    }
    const res = await enrollOwnerVoice({
      audioBuffer: readFileSync(file),
      filename: basename(file),
      label: flagVal("--label") || "owner",
      append: hasFlag("--append"),
    });
    if (json) { console.log(JSON.stringify(res, null, 2)); return; }
    console.log(res.ok ? `${ok("✓")} Owner voiceprint enrolled (${res.model}, samples=${res.sampleCount}, dim=${res.embeddingDim})` : `× Enroll failed: ${res.error}`);
    return;
  }

  if (sub === "verify") {
    const file = pos[1];
    if (!file || !existsSync(file)) {
      console.error(`Usage: ${CLI_CMD} voice verify <audio.wav> [--threshold 0.35]`);
      process.exit(1);
    }
    const threshold = flagVal("--threshold") ? Number(flagVal("--threshold")) : undefined;
    const res = await verifySpeakerVoice({ audioBuffer: readFileSync(file), filename: basename(file), threshold });
    if (json) { console.log(JSON.stringify(res, null, 2)); return; }
    console.log(res.verified ? `${ok("✓ VERIFIED")} score=${res.score} >= ${res.threshold}` : `${amber("✗ BLOCKED")} score=${res.score} < ${res.threshold} (${res.reason})`);
    return;
  }

  if (sub === "reset") {
    const res = await resetOwnerVoice();
    if (json) { console.log(JSON.stringify(res, null, 2)); return; }
    console.log(`${ok("✓")} Owner voiceprint reset.`);
    return;
  }

  if (sub === "config") {
    const patch = {};
    if (flagVal("--threshold")) patch.threshold = Number(flagVal("--threshold"));
    const cfg = saveVoiceGuardConfig(patch);
    console.log(JSON.stringify(cfg, null, 2));
    return;
  }

  const st = await getVoiceGuardStatus();
  if (json) { console.log(JSON.stringify(st, null, 2)); return; }
  header();
  console.log(sectionHeader("ELDO OWNER VOICE GUARD (SPEECHBRAIN ECAPA-TDNN)", { accent: true }));
  console.log(railLine(`${padRight(dim("Engine / Model"), 18)} ${bold(goldHi(st.config.model))}`, { accent: true }));
  console.log(railLine(`${padRight(dim("SpeechBrain"), 18)} ${st.speechbrainInstalled ? ok("✓ installed") : amber("○ not installed (eldo voice setup)")}`, { accent: true }));
  console.log(railLine(`${padRight(dim("Owner Enrolled"), 18)} ${st.enrolled ? ok(`✓ yes (${st.backend?.owner?.sampleCount || 1} sample)`) : dim("○ not enrolled yet")}`, { accent: true }));
  console.log(railLine(`${padRight(dim("Threshold"), 18)} ${white(String(st.config.threshold))}  ${dim(`(wake-word guard: ${st.config.requireWakeWord ? st.config.wakeWords.join(", ") : "off"})`)}`, { accent: true }));
  console.log(railLine(`${padRight(dim("Gemini Audio"), 18)} ${st.geminiReady ? ok("✓ GEMINI_API_KEY ready") : dim("○ offline Korean parser fallback")}`, { accent: true }));
  console.log(railLine(`${padRight(dim("FastAPI Service"), 18)} ${st.serviceRunning ? ok(`● ${st.serviceUrl}`) : dim(`○ on-demand CLI (start hot server: ${CLI_CMD} voice serve)`)}`, { accent: true }));
  console.log("");
}

function cmdCalendar() {
  const pos = rest.filter((a, i) => !a.startsWith("-") && !VALUE_FLAGS.has(rest[i - 1]));
  const sub = pos[0] || "list";
  const json = hasFlag("--json");

  if (sub === "add") {
    const title = flagVal("--title") || pos.slice(1).join(" ").trim();
    if (!title) {
      console.error(`Usage: ${CLI_CMD} calendar add "팀 미팅" [--date YYYY-MM-DD] [--time HH:MM] [--location "..."]`);
      process.exit(1);
    }
    const res = addCalendarEvent({
      title,
      date: flagVal("--date") || undefined,
      startTime: flagVal("--time") || "",
      location: flagVal("--location") || "",
      notes: flagVal("--notes") || "",
      source: "cli",
    });
    if (json) { console.log(JSON.stringify(res, null, 2)); return; }
    console.log(`${ok("✓")} Added event: ${bold(white(res.event.title))} (${res.event.date}${res.event.startTime ? ` ${res.event.startTime}` : ""})`);
    console.log(`  Google Calendar: ${gold(res.event.googleCalendarUrl)}`);
    return;
  }

  if (sub === "delete" || sub === "rm" || sub === "remove") {
    const q = pos.slice(1).join(" ").trim();
    const res = deleteCalendarEvent(q, { date: flagVal("--date") || "" });
    if (json) { console.log(JSON.stringify(res, null, 2)); return; }
    console.log(res.deletedCount > 0 ? `${ok("✓")} Deleted ${res.deletedCount} event(s).` : `No matching event found.`);
    return;
  }

  if (sub === "export") {
    process.stdout.write(exportCalendarIcs());
    return;
  }

  const res = listCalendarEvents({ date: flagVal("--date") || "", query: pos[0] === "list" ? pos.slice(1).join(" ") : "" });
  if (json) { console.log(JSON.stringify(res, null, 2)); return; }
  header();
  console.log(sectionHeader(`ELDO CALENDAR (${res.count} EVENTS)`, { accent: true }));
  if (!res.events.length) {
    console.log(railLine(dim(`No events yet. Add one with: ${CLI_CMD} calendar add "팀 미팅" --time 15:00`), { accent: true }));
  } else {
    for (const e of res.events) {
      console.log(railLine(`${goldHi(e.date)} ${padRight(dim(e.startTime || "all-day"), 8)} ${bold(white(e.title))} ${dim(`[${e.id}]`)}`, { accent: true }));
    }
  }
  console.log("");
}

function cmdDownload() {
  header();
  console.log(sectionHeader("DOWNLOAD ELDO — ONE HUMAN. A FULL COMPANY. ON AUTOPILOT.", { accent: true }));
  console.log(railLine(`${padRight(bold(white("Website")), 24)} ${goldHi(REG.website)}`, { accent: true }));
  console.log(railLine(`${padRight(bold(white("macOS (Apple Silicon)")), 24)} ${pearl(REG.downloads.macosArm64)}  ${ok("Apple Notarized")}`, { accent: true }));
  console.log(railLine(`${padRight(bold(white("macOS (Intel)")), 24)} ${pearl(REG.downloads.macosX64)}  ${ok("Apple Notarized")}`, { accent: true }));
  console.log(railLine(`${padRight(bold(white("Windows (64-bit)")), 24)} ${pearl(REG.downloads.windowsX64)}`, { accent: true }));
  console.log("");
  if (hasFlag("--open")) {
    const customBrowser = process.env.ELDO_BROWSER_BIN;
    const egoLitePath = "C:\\Program Files\\Citro Labs\\ego lite\\Application\\ego.exe";
    if (customBrowser && existsSync(customBrowser)) {
      spawnSync(customBrowser, [REG.website], { stdio: "ignore" });
    } else if (process.platform === "win32" && existsSync(egoLitePath)) {
      spawnSync(egoLitePath, [REG.website], { stdio: "ignore" });
    } else {
      const opener = process.platform === "darwin" ? "open" : process.platform === "win32" ? (process.env.ComSpec || "cmd.exe") : "xdg-open";
      const oArgs = process.platform === "win32" ? ["/d", "/s", "/c", "start", "", REG.website] : [REG.website];
      spawnSync(opener, oArgs, { stdio: "ignore" });
    }
  }
}

function cmdSkill() {
  const src = join(ROOT, "skills", "eldo-browser", "SKILL.md");
  if (!hasFlag("--install")) {
    console.log(readFileSync(src, "utf8"));
    return;
  }
  const targets = filterAgentDirs(detectAgentDirs());
  if (!targets.length) {
    if (hasFlag("--json")) {
      console.log(JSON.stringify({ installed: [], error: "No matching AI coding agent folder detected" }, null, 2));
    } else {
      console.log("No AI coding agent folder detected. Pass --dir <skills folder>.");
    }
    return;
  }
  const installed = [];
  for (const t of targets) {
    const destDir = join(t.skills, "eldo-browser");
    const destFile = join(destDir, "SKILL.md");
    mkdirSync(destDir, { recursive: true });
    copyFileSync(src, destFile);
    installed.push({ agent: t.id, label: t.label, path: destFile });
    if (!hasFlag("--json")) {
      console.log(`${ok("✓")} Installed eldo-browser skill for ${t.label} -> ${destFile}`);
    }
  }
  if (hasFlag("--json")) {
    console.log(JSON.stringify({ installed }, null, 2));
  }
}

function cmdHelp() {
  header();
  console.log(sectionHeader("USAGE & COMMANDS", { accent: true }));
  console.log(railLine(`${gold("❯")} ${bold(goldHi(`${CLI_CMD} <command> [options]`))}`, { accent: true }));
  console.log(railLine("", { accent: true }));
  console.log(railLine(`${padRight(amber("setup [--no-launch|--force|--json]"), 40)} ${soft("Install ELDO Chromium engine, fix Windows bridge & sync skills")}`, { accent: true }));
  console.log(railLine(`${padRight(amber("start [url] [--mode ext|cdp]"), 40)} ${soft("Start ELDO browser visibly (auto-installs engine if missing)")}`, { accent: true }));
  console.log(railLine(`${padRight(amber("stop [--json]"), 40)} ${soft("Stop running local ELDO browser daemon")}`, { accent: true }));
  console.log(railLine(`${padRight(amber("patch [--json]"), 40)} ${soft("Apply Windows ext-mode UTF-16LE bridge & visible-spawn fixes")}`, { accent: true }));
  console.log(railLine(`${padRight(amber("login <service|url> [--profile name]"), 40)} ${soft("Open HITL login page in ELDO (youtube, naver, google, ...)")}`, { accent: true }));
  console.log(railLine(`${padRight(amber("auth [status] [--profile name] [--json]"), 40)} ${soft("Check service login sessions without decrypting cookies")}`, { accent: true }));
  console.log(railLine(`${padRight(amber("profile [list|create|use|delete]"), 40)} ${soft("Manage isolated multi-account ELDO browser profiles")}`, { accent: true }));
  console.log(railLine(`${padRight(amber("import [list|bookmarks] [--browser]"), 40)} ${soft("Import Chrome/Edge/Brave bookmarks into ELDO cleanly")}`, { accent: true }));
  console.log(railLine(`${padRight(amber("assistant [init|chat|memory|plugins]"), 40)} ${soft("Nanobot-style extensible personal AI assistant CLI")}`, { accent: true }));
  console.log(railLine(`${padRight(amber("mobile|webui [--port 8765]"), 40)} ${soft("Start smartphone-ready Mobile PWA & PIN-paired remote UI")}`, { accent: true }));
  console.log(railLine(`${padRight(amber("voice [status|setup|serve|enroll|verify]"), 40)} ${soft("Owner-only SpeechBrain (ECAPA-TDNN) voice guard & Gemini audio")}`, { accent: true }));
  console.log(railLine(`${padRight(amber("calendar [list|add|delete|export]"), 40)} ${soft("Manage ELDO & Google Calendar events (voice-verified ready)")}`, { accent: true }));
  console.log(railLine(`${padRight(amber("benchmark [--category|--dry-run|--json]"), 40)} ${soft("Run 21 monetization platform automation benchmark in ELDO")}`, { accent: true }));
  console.log(railLine(`${padRight(amber("list [--json]"), 40)} ${soft("Browse all 14 open-source AI Employees & tools")}`, { accent: true }));
  console.log(railLine(`${padRight(amber("info <id> [--json]"), 40)} ${soft("Inspect one employee's repo, status & verified prompts")}`, { accent: true }));
  console.log(railLine(`${padRight(amber("prompts [--browser|--studio|--ready]"), 40)} ${soft("Print copy-paste trigger prompts from SKILL.md")}`, { accent: true }));
  console.log(railLine(`${padRight(amber("teams [--json]"), 40)} ${soft("View curated Autonomous Company starter teams")}`, { accent: true }));
  console.log(railLine(`${padRight(amber("hire <ids|--team|--all> [--yes|--ref]"), 40)} ${soft("Hire AI employees (--dry-run default, --yes to run)")}`, { accent: true }));
  console.log(railLine(`${padRight(amber("update [ids|--all] [--yes|--latest]"), 40)} ${soft("Update already-installed AI employees")}`, { accent: true }));
  console.log(railLine(`${padRight(amber("remove <ids|--team|--all> [--yes]"), 40)} ${soft("Remove installed AI employee skills (--agent/--dir)")}`, { accent: true }));
  console.log(railLine(`${padRight(amber("doctor [--json] [--timeout ms]"), 40)} ${soft("Check ELDO browser (HTTP probe), agents & skills")}`, { accent: true }));
  console.log(railLine(`${padRight(amber("probe [--json] [--timeout ms]"), 40)} ${soft("Live HTTP /api/health probe for automation scripts")}`, { accent: true }));
  console.log(railLine(`${padRight(amber("download [--open]"), 40)} ${soft("Show direct macOS & Windows installer URLs")}`, { accent: true }));
  console.log(railLine(`${padRight(amber("skill [--install] [--agent] [--dir]"), 40)} ${soft("Print or install the public ELDO agent SKILL.md")}`, { accent: true }));
  console.log(railLine(`${padRight(amber("version"), 40)} ${soft("Print CLI version")}`, { accent: true }));
  console.log("");
}

switch (cmd) {
  case "default":
    if (isBareInvocation && !findInstalledEngine()) {
      await cmdSetup();
    } else {
      patchConnectAiBrowser();
      const eng = findInstalledEngine();
      if (eng) writeBrowserLauncher({ enginePath: eng, cabBin: findCabRuntime()?.cabBin });
      cmdList();
    }
    break;
  case "setup": await cmdSetup(); break;
  case "start": case "launch": await cmdStart(); break;
  case "stop": await cmdStop(); break;
  case "patch": cmdPatch(); break;
  case "login": await cmdLogin(); break;
  case "auth": await cmdAuth(); break;
  case "google": await cmdGoogle(); break;
  case "profile": case "profiles": cmdProfile(); break;
  case "import": cmdImport(); break;
  case "assistant": case "ai": await cmdAssistant(); break;
  case "mobile": case "webui": await cmdMobile(); break;
  case "voice": await cmdVoice(); break;
  case "calendar": case "cal": cmdCalendar(); break;
  case "benchmark": case "bench": await cmdBenchmark(); break;
  case "list": cmdList(); break;
  case "info": cmdInfo(); break;
  case "prompts": cmdPrompts(); break;
  case "teams": cmdTeams(); break;
  case "hire": case "install": cmdHire(); break;
  case "update": cmdUpdate(); break;
  case "remove": case "unhire": case "uninstall": cmdRemove(); break;
  case "doctor": await cmdDoctor(); break;
  case "probe": await cmdProbe(); break;
  case "download": cmdDownload(); break;
  case "skill": cmdSkill(); break;
  case "version": console.log(`eldo ${PKG.version}`); break;
  case "help": default: cmdHelp(); break;
}
