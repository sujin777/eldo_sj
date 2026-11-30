import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { readFileSync, mkdtempSync, writeFileSync, mkdirSync, existsSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { spawnSync, spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import {
  EldoError,
  discoverEldo,
  probeEldo,
  createEldoClient,
  resolveEldoHome,
} from "../sdk/eldo-client.mjs";
import {
  unpackedExtensionId,
  findInstalledEngine,
  installGoogleFixExtension,
  patchConnectAiBrowser,
  writeBrowserLauncher,
  createDesktopShortcut,
  cleanBrowserRuntime,
} from "../sdk/eldo-browser.mjs";
import {
  listServices,
  getService,
  saveGoogleAccount,
  checkAuthStatus,
  listProfiles,
  createProfile,
  useProfile,
  deleteProfile,
  discoverLocalBrowsers,
  mergeChromeBookmarks,
  importBookmarks,
} from "../sdk/eldo-auth.mjs";
import {
  ensureAssistantWorkspace,
  appendMemory,
  searchMemory,
  loadAssistantTools,
  runAssistantTurn,
  readSession,
} from "../sdk/eldo-assistant.mjs";
import { startMobileServer } from "../sdk/eldo-mobile.mjs";
import {
  listBenchmarkPlatforms,
  classifyBenchmarkPage,
  formatBenchmarkMarkdown,
} from "../sdk/eldo-benchmark.mjs";
import {
  addCalendarEvent,
  listCalendarEvents,
  deleteCalendarEvent,
  exportCalendarIcs,
  parseKoreanCalendarIntent,
  checkWakeWord,
  issueVoiceChallenge,
  matchesDynamicChallenge,
  consumeVoiceChallenge,
  syncCalendarWithGoogle,
  verifyAndExecuteVoiceCommand,
} from "../sdk/eldo-voice.mjs";
import { saveGoogleCalendarAuth } from "../sdk/eldo-gcal.mjs";
import { ensureLocalTlsCert } from "../sdk/eldo-tls.mjs";
import { parseTailscaleStatus } from "../sdk/eldo-tunnel.mjs";
import https from "node:https";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const BIN = join(ROOT, "bin", "eldo.mjs");
const REG = JSON.parse(readFileSync(join(ROOT, "registry", "employees.json"), "utf8"));

function runCli(args, env = {}) {
  return spawnSync(process.execPath, [BIN, ...args], {
    encoding: "utf8",
    env: { ...process.env, ...env },
  });
}

function runCliAsync(args, env = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [BIN, ...args], {
      env: { ...process.env, ...env },
      stdio: ["ignore", "pipe", "pipe"],
    });
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (d) => { stdout += d.toString("utf8"); });
    child.stderr.on("data", (d) => { stderr += d.toString("utf8"); });
    child.on("error", reject);
    child.on("close", (status) => resolve({ status, stdout, stderr }));
  });
}

function makeTempDir(prefix = "eldo-test-") {
  return mkdtempSync(join(tmpdir(), prefix));
}

async function startMockServer(handler) {
  const server = http.createServer(handler);
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address();
  return {
    port,
    close: () => new Promise((resolve) => server.close(resolve)),
  };
}

function writeMockHome(dir, { port, token = "secret-test-token", daemonPid = process.pid } = {}) {
  writeFileSync(
    join(dir, "run.json"),
    JSON.stringify({
      proxyPort: port,
      mode: "ext",
      headless: false,
      daemonPid,
      chromePid: process.pid,
      startedAt: new Date().toISOString(),
    }),
  );
  if (token !== null) {
    writeFileSync(join(dir, "token"), `${token}\n`);
  }
}

test("registry has 6 browser-powered + 7 studio public open-source AI employees, OPCT standalone redirect, and valid teams", () => {
  assert.equal(REG.employees.length, 13);
  assert.equal(REG.companions.length, 2);
  assert.equal(REG.website, "https://eldobrowser.com");
  assert.equal(REG.employees.filter((e) => e.usesBrowser).length, 6);
  assert.equal(REG.employees.filter((e) => !e.usesBrowser).length, 7);
  assert.ok(!REG.employees.some((e) => /connect-ai-autonomous-company/.test(e.url || "")), "private repo must not be in public install catalog");
  const three = REG.employees.find((e) => e.id === "three");
  assert.deepEqual(three.install, ["npx", "github:wonseokjung/connect-ai-three", "install"]);

  const ids = new Set();
  for (const e of REG.employees) {
    assert.ok(e.id && !ids.has(e.id), `duplicate or missing id: ${e.id}`);
    ids.add(e.id);
    // Allow community GitHub repos as documented in CONTRIBUTING.md
    assert.match(e.url, /^https:\/\/github\.com\/[^/]+\/[^/]+/);
    assert.ok(Array.isArray(e.install) && e.install[0] === "npx", `invalid install cmd for ${e.id}`);
    assert.ok(e.summary && e.summaryKo && e.name && e.nameKo);
    assert.ok(e.promptKo && e.promptEn, `missing verified prompts for ${e.id}`);
    assert.ok(Array.isArray(e.skillAliases) && e.skillAliases.includes(e.skillName));
  }
  for (const t of REG.teams) {
    assert.ok(t.members.length > 0);
    for (const m of t.members) {
      assert.ok(ids.has(m), `team ${t.id} references unknown member ${m}`);
    }
  }
});

test("CLI list --json, info, prompts, hire --dry-run --json, and hq -> opct.ai standalone redirect work cleanly", () => {
  const r = runCli(["list", "--json"]);
  assert.equal(r.status, 0, r.stderr);
  const out = JSON.parse(r.stdout);
  assert.equal(out.employees.length, 13);
  assert.equal(out.teams.length, 6);
  assert.equal(out.website, "https://eldobrowser.com");

  // Asking about legacy `hq` gracefully directs users to https://opct.ai instead of 404
  const hqInfo = runCli(["info", "hq", "--json"]);
  assert.equal(hqInfo.status, 0, hqInfo.stderr);
  const parsedHq = JSON.parse(hqInfo.stdout);
  assert.equal(parsedHq.standaloneApp, true);
  assert.equal(parsedHq.url, "https://opct.ai");

  const hqHire = runCli(["hire", "hq", "--dry-run"]);
  assert.equal(hqHire.status, 0, hqHire.stderr);
  assert.match(hqHire.stdout, /https:\/\/opct\.ai/);

  const prompts = runCli(["prompts", "--browser", "--json"]);
  assert.equal(prompts.status, 0, prompts.stderr);
  assert.equal(JSON.parse(prompts.stdout).length, 6);

  const hirePlan = runCli(["hire", "--team", "browser-crew", "--dry-run", "--ref", "v1.0.0", "--json"]);
  assert.equal(hirePlan.status, 0, hirePlan.stderr);
  const plan = JSON.parse(hirePlan.stdout);
  assert.equal(plan.dryRun, true);
  assert.equal(plan.count, 6);
  assert.ok(plan.items.every((i) => i.command[1].endsWith("#v1.0.0")));
});

test("CLI hire --team browser-crew --dry-run previews all 6 browser employees without executing", () => {
  const r = runCli(["hire", "--team", "browser-crew", "--dry-run"]);
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /HIRE PLAN \(DRY RUN\)/);
  assert.match(r.stdout, /6 selected/);
  assert.match(r.stdout, /accountant/);
  assert.match(r.stdout, /image/);
});

test("CLI doctor --json, download, skill --install --dir, and remove lifecycle work cleanly", () => {
  const tmpHome = makeTempDir("eldo-cli-home-");
  const tmpSkills = makeTempDir("eldo-cli-skills-");
  try {
    const d = runCli(["doctor", "--json"], { ELDO_HOME: tmpHome, CONNECT_AI_HOME: tmpHome });
    assert.equal(d.status, 0, d.stderr);
    const parsed = JSON.parse(d.stdout);
    assert.equal(parsed.totalCatalogEmployees, 13);
    assert.equal(parsed.downloadUrl, "https://eldobrowser.com");
    assert.equal(parsed.eldoBrowser.reachable, false);

    const dl = runCli(["download"]);
    assert.equal(dl.status, 0, dl.stderr);
    assert.match(dl.stdout, /ELDO-macOS-arm64\.dmg/);
    assert.match(dl.stdout, /ELDO-Windows-x64-Setup\.exe/);

    const sk = runCli(["skill", "--install", "--dir", tmpSkills, "--json"]);
    assert.equal(sk.status, 0, sk.stderr);
    const skOut = JSON.parse(sk.stdout);
    assert.equal(skOut.installed.length, 1);
    assert.ok(existsSync(join(tmpSkills, "eldo-browser", "SKILL.md")));

    // Create fake installed employee skill and test dry-run + real remove
    const fakeSkillDir = join(tmpSkills, "connect-ai-marketer");
    mkdirSync(fakeSkillDir, { recursive: true });
    writeFileSync(join(fakeSkillDir, "SKILL.md"), "# mock marketer\n");

    const rmDry = runCli(["remove", "marketer", "--dir", tmpSkills, "--dry-run", "--json"]);
    assert.equal(rmDry.status, 0, rmDry.stderr);
    const rmDryOut = JSON.parse(rmDry.stdout);
    assert.equal(rmDryOut.dryRun, true);
    assert.equal(rmDryOut.count, 1);
    assert.ok(existsSync(fakeSkillDir));

    const rmReal = runCli(["remove", "marketer", "--dir", tmpSkills, "--yes", "--json"]);
    assert.equal(rmReal.status, 0, rmReal.stderr);
    const rmRealOut = JSON.parse(rmReal.stdout);
    assert.equal(rmRealOut.dryRun, false);
    assert.equal(rmRealOut.count, 1);
    assert.equal(existsSync(fakeSkillDir), false);
  } finally {
    rmSync(tmpHome, { recursive: true, force: true });
    rmSync(tmpSkills, { recursive: true, force: true });
  }
});

test("SDK discoverEldo, probeEldo, and structured errors handle missing daemon, missing token, and stale PID", async () => {
  const missing = join(tmpdir(), `eldo-nonexistent-${Date.now()}`);
  assert.equal(resolveEldoHome(missing), missing);
  const info = discoverEldo({ home: missing });
  assert.equal(info.running, false);
  assert.equal(info.downloadUrl, "https://eldobrowser.com");

  const missingProbe = await probeEldo({ home: missing });
  assert.equal(missingProbe.reachable, false);
  assert.equal(missingProbe.reason, "NOT_RUNNING");

  const tmpHome = makeTempDir("eldo-sdk-err-");
  try {
    // Alive PID (current process) but no token file
    writeMockHome(tmpHome, { port: 65432, token: null, daemonPid: process.pid });
    const tokenMissingProbe = await probeEldo({ home: tmpHome, timeout: 500 });
    assert.equal(tokenMissingProbe.reachable, false);
    assert.equal(tokenMissingProbe.reason, "TOKEN_MISSING");

    const client = createEldoClient({ home: tmpHome, retries: 0 });
    await assert.rejects(
      () => client.health(),
      (err) => err instanceof EldoError && err.code === "ELDO_TOKEN_MISSING",
    );

    // Alive PID + token, but nothing listening on an unreachable port -> detects stale PID!
    const deadServer = await startMockServer((_req, res) => res.end("{}"));
    const unusedPort = deadServer.port;
    await deadServer.close();
    writeMockHome(tmpHome, { port: unusedPort, token: "abc", daemonPid: process.pid });

    const staleProbe = await probeEldo({ home: tmpHome, timeout: 1000 });
    assert.equal(staleProbe.reachable, false);
    assert.equal(staleProbe.running, false);
    assert.equal(staleProbe.reason, "UNREACHABLE");
  } finally {
    rmSync(tmpHome, { recursive: true, force: true });
  }
});

test("SDK HTTP client supports auth, retries, policy guardrails, tracing, and waitForApproval", async () => {
  let crewCalls = 0;
  let approvalPollCount = 0;

  const mock = await startMockServer((req, res) => {
    const token = req.headers["x-cab-token"];
    if (token !== "secret-test-token") {
      res.writeHead(401, { "content-type": "application/json" });
      res.end(JSON.stringify({ ok: false, error: "invalid token" }));
      return;
    }
    if (req.url === "/api/health") {
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify({ ok: true, version: "1.2.0" }));
      return;
    }
    if (req.url === "/api/crew") {
      crewCalls++;
      if (crewCalls === 1) {
        res.writeHead(503, { "content-type": "application/json" });
        res.end(JSON.stringify({ ok: false, error: "transient overload" }));
        return;
      }
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify({ readyCount: 4, total: 14 }));
      return;
    }
    if (req.url === "/api/approvals" && req.method === "GET") {
      approvalPollCount++;
      const status = approvalPollCount >= 2 ? "approved" : "pending";
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify({ approvals: [{ id: "apr-1", status }] }));
      return;
    }
    if (req.url === "/api/spaces/1/front" && req.method === "POST") {
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify({ ok: true, fronted: 1 }));
      return;
    }
    res.writeHead(404, { "content-type": "application/json" });
    res.end(JSON.stringify({ ok: false, error: "not found" }));
  });

  const tmpHome = makeTempDir("eldo-sdk-http-");
  try {
    writeMockHome(tmpHome, { port: mock.port, token: "secret-test-token" });

    // Live probe succeeds + CLI probe --json succeeds
    const probe = await probeEldo({ home: tmpHome });
    assert.equal(probe.reachable, true);
    assert.equal(probe.health.ok, true);

    const cliProbe = await runCliAsync(["probe", "--json"], { ELDO_HOME: tmpHome });
    assert.equal(cliProbe.status, 0, cliProbe.stderr);
    assert.equal(JSON.parse(cliProbe.stdout).reachable, true);

    // Retry on transient 503 + trace capture
    const traces = [];
    const client = createEldoClient({
      home: tmpHome,
      retries: 2,
      retryDelayMs: 10,
      onTrace: (t) => traces.push(t),
    });
    const crew = await client.crew();
    assert.equal(crew.readyCount, 4);
    assert.equal(crewCalls, 2);
    assert.equal(traces.length, 2);
    assert.equal(traces[0].status, 503);
    assert.equal(traces[1].status, 200);

    // waitForApproval resolves on second poll
    const approvalResult = await client.waitForApproval("apr-1", { pollIntervalMs: 15, timeoutMs: 2000 });
    assert.equal(approvalResult.resolved, true);
    assert.equal(approvalResult.status, "approved");

    // readOnly policy blocks mutating POST calls
    const roClient = createEldoClient({
      home: tmpHome,
      policy: { readOnly: true },
    });
    await assert.rejects(
      () => roClient.frontSpace(1),
      (err) => err instanceof EldoError && err.code === "ELDO_POLICY_DENIED",
    );

    // Unauthorized scoped token returns ELDO_UNAUTHORIZED
    const badClient = createEldoClient({ home: tmpHome, token: "wrong-token", retries: 0 });
    await assert.rejects(
      () => badClient.health(),
      (err) => err instanceof EldoError && err.code === "ELDO_UNAUTHORIZED" && err.status === 401,
    );
  } finally {
    await mock.close();
    rmSync(tmpHome, { recursive: true, force: true });
  }
});

test("SDK subscribe handles CRLF SSE frames, Last-Event-ID, and auto-reconnect cleanly", async () => {
  let connections = 0;
  const seenLastEventIds = [];

  const mock = await startMockServer((req, res) => {
    if (req.url === "/api/events") {
      connections++;
      seenLastEventIds.push(req.headers["last-event-id"] || "");
      res.writeHead(200, {
        "content-type": "text/event-stream",
        "cache-control": "no-cache",
        connection: "keep-alive",
      });
      if (connections === 1) {
        // Use CRLF (\r\n) frames and close stream to trigger reconnect
        res.write("id: ev-1\r\nevent: spaces\r\ndata: {\"count\":2}\r\n\r\n");
        res.end();
      } else {
        res.write("id: ev-2\r\nevent: approval\r\ndata: {\"ok\":true}\r\n\r\n");
        res.end();
      }
      return;
    }
    res.writeHead(404);
    res.end();
  });

  const tmpHome = makeTempDir("eldo-sdk-sse-");
  try {
    writeMockHome(tmpHome, { port: mock.port, token: "secret-test-token" });
    const client = createEldoClient({ home: tmpHome });
    const events = [];
    const errors = [];

    const sub = await client.subscribe(
      (ev) => {
        events.push(ev);
        if (events.length >= 2) sub.close();
      },
      {
        reconnect: true,
        retryDelayMs: 15,
        maxRetries: 3,
        onError: (err) => errors.push(err),
      },
    );
    await sub.done;

    assert.equal(errors.length, 0);
    assert.equal(events.length, 2);
    assert.deepEqual(events[0], { event: "spaces", data: { count: 2 }, id: "ev-1" });
    assert.deepEqual(events[1], { event: "approval", data: { ok: true }, id: "ev-2" });
    assert.equal(sub.getLastEventId(), "ev-2");
    assert.equal(seenLastEventIds[0], "");
    assert.equal(seenLastEventIds[1], "ev-1");
  } finally {
    await mock.close();
    rmSync(tmpHome, { recursive: true, force: true });
  }
});

test("eldo-browser unpackedExtensionId computes Chrome Windows UTF-16LE and Unix UTF-8 IDs accurately", () => {
  // Exact Windows Chrome extension ID verified against live daemon.log
  const winId = unpackedExtensionId("C:\\Users\\jin81\\.connect-ai\\browser\\bridge-ext", "win32");
  assert.equal(winId, "epalncjkeoglheefpcmalonbigfohhaj");
  // Lowercase drive letter normalizes to identical ID
  const winLowerId = unpackedExtensionId("c:\\Users\\jin81\\.connect-ai\\browser\\bridge-ext", "win32");
  assert.equal(winLowerId, "epalncjkeoglheefpcmalonbigfohhaj");
  // Unix uses UTF-8
  const unixId = unpackedExtensionId("C:\\Users\\jin81\\.connect-ai\\browser\\bridge-ext", "linux");
  assert.equal(unixId, "obciggfnpkdogmchmolppnppcchlafbi");
});

test("eldo-browser patchConnectAiBrowser fixes Windows ext-mode bridge and visible spawn idempotently", () => {
  const tmpConnectAi = makeTempDir("eldo-patch-");
  try {
    const libDir = join(tmpConnectAi, "connect-ai-browser", "0.5.3", "lib");
    mkdirSync(libDir, { recursive: true });
    const daemonFile = join(libDir, "daemon.mjs");
    writeFileSync(
      daemonFile,
      [
        'import { createHash } from "node:crypto";',
        'export function unpackedExtensionId(dir) {',
        '  return createHash("sha256").update(dir).digest("hex").slice(0, 32).replace(/[0-9a-f]/g, (c) => String.fromCharCode(97 + parseInt(c, 16)));',
        '}',
        'chrome = spawn(exe, chromeArgs(config, { mode, extDir, themeExtDir, searchExtDir, startUrl }), { stdio: "ignore" });',
      ].join("\n"),
      "utf8",
    );

    const first = patchConnectAiBrowser({ connectAiHome: tmpConnectAi });
    assert.equal(first.runtimesFound, 1);
    assert.equal(first.patchedFiles.length, 1);
    assert.deepEqual(first.patchedFiles[0].fixes, ["win32-utf16le-extension-id", "win32-visible-window-spawn"]);

    const patchedSrc = readFileSync(daemonFile, "utf8");
    assert.match(patchedSrc, /ELDO-WIN-FIX/);
    assert.match(patchedSrc, /utf16le/);
    assert.match(patchedSrc, /windowsHide: Boolean\(headless\)/);

    // Second run is idempotent
    const second = patchConnectAiBrowser({ connectAiHome: tmpConnectAi });
    assert.equal(second.patchedFiles.length, 0);
    assert.equal(second.alreadyPatched.length, 1);
  } finally {
    rmSync(tmpConnectAi, { recursive: true, force: true });
  }
});

test("eldo-browser findInstalledEngine, writeBrowserLauncher, and CLI setup --no-launch --json work cleanly", () => {
  const tmpHome = makeTempDir("eldo-browser-home-");
  const tmpConnectAi = makeTempDir("eldo-browser-cai-");
  try {
    const fakeEngineDir = join(tmpHome, "engine", "eldo-engine-uc158", "chrome-win");
    mkdirSync(fakeEngineDir, { recursive: true });
    const fakeExe = join(fakeEngineDir, process.platform === "win32" ? "chrome.exe" : "chrome");
    writeFileSync(fakeExe, "stub", "utf8");

    if (process.platform === "win32") {
      assert.equal(findInstalledEngine({ home: tmpHome, platform: "win32", arch: "x64" }), fakeExe);
    }

    const winLauncher = writeBrowserLauncher({ home: tmpHome, enginePath: fakeExe, platform: "win32" });
    assert.ok(existsSync(winLauncher));
    assert.match(readFileSync(winLauncher, "utf8"), /--user-data-dir=/);

    // Test CLI patch --json and setup --no-launch --json (using pre-populated engine so no network call occurs)
    const patchCli = runCli(["patch", "--json"], { CONNECT_AI_HOME: tmpConnectAi });
    assert.equal(patchCli.status, 0, patchCli.stderr);
    assert.equal(JSON.parse(patchCli.stdout).runtimesFound, 0);

    if (process.platform === "win32") {
      const tmpDesktop = makeTempDir("eldo-test-desktop-");
      try {
        const setupCli = runCli(["setup", "--keep-engine", "--no-launch", "--skip-skill", "--json"], {
          ELDO_HOME: tmpHome,
          CONNECT_AI_HOME: tmpConnectAi,
          ELDO_DESKTOP_DIR: tmpDesktop,
        });
        assert.equal(setupCli.status, 0, setupCli.stderr);
        const out = JSON.parse(setupCli.stdout);
        assert.equal(out.ok, true);
        assert.equal(out.engine.installed, true);
        assert.equal(out.engine.downloaded, false);
        assert.ok(existsSync(out.launcherPath));
        assert.equal(out.desktopShortcut?.created, true);
        assert.ok(existsSync(out.desktopShortcut.path));
      } finally {
        rmSync(tmpDesktop, { recursive: true, force: true });
      }
    }
  } finally {
    rmSync(tmpHome, { recursive: true, force: true });
    rmSync(tmpConnectAi, { recursive: true, force: true });
  }
});

test("Phase 1 auth registry and checkAuthStatus detect service sessions safely without decrypting cookies", () => {
  const services = listServices();
  assert.ok(services.length >= 10);
  assert.equal(getService("youtube")?.id, "youtube");
  assert.equal(getService("naver")?.id, "naver");

  const tmpHome = makeTempDir("eldo-auth-");
  try {
    const netDir = join(tmpHome, "profile", "Default", "Network");
    mkdirSync(netDir, { recursive: true });
    // Simulated Chromium SQLite cookie metadata (plaintext host_key + name, encrypted value)
    writeFileSync(join(netDir, "Cookies"), Buffer.from("SQLite format 3\0.youtube.com\0SAPISID\0.naver.com\0NID_AUT\0"));

    const report = checkAuthStatus({ home: tmpHome, serviceIds: ["youtube", "naver", "instagram"] });
    assert.equal(report.profile, "default");
    assert.equal(report.loggedInCount, 2);
    assert.equal(report.services.find((s) => s.id === "youtube").status, "logged_in");
    assert.equal(report.services.find((s) => s.id === "naver").status, "logged_in");
    assert.equal(report.services.find((s) => s.id === "instagram").status, "logged_out");

    const cliAuth = runCli(["auth", "status", "--json"], { ELDO_HOME: tmpHome });
    assert.equal(cliAuth.status, 0, cliAuth.stderr);
    assert.equal(JSON.parse(cliAuth.stdout).loggedInCount >= 2, true);
  } finally {
    rmSync(tmpHome, { recursive: true, force: true });
  }
});

test("Phase 2A multi-account profiles create, list, switch, and delete safely", () => {
  const tmpHome = makeTempDir("eldo-profiles-");
  try {
    const created = createProfile("work", { home: tmpHome, description: "Work Google" });
    assert.equal(created.name, "work");
    assert.ok(existsSync(created.path));

    const switched = useProfile("work", { home: tmpHome });
    assert.equal(switched.active, "work");

    const listed = listProfiles({ home: tmpHome });
    assert.equal(listed.active, "work");
    assert.ok(listed.profiles.some((p) => p.name === "default" && !p.active));
    assert.ok(listed.profiles.some((p) => p.name === "work" && p.active));

    assert.throws(() => deleteProfile("default", { home: tmpHome }));
    const deleted = deleteProfile("work", { home: tmpHome });
    assert.equal(deleted.deleted, "work");
    assert.equal(deleted.active, "default");
  } finally {
    rmSync(tmpHome, { recursive: true, force: true });
  }
});

test("Phase 2B Chrome bookmark discovery and importBookmarks (merge, folder, replace, dedupe & backup)", () => {
  const tmpChromeRoot = makeTempDir("eldo-mock-chrome-");
  const tmpHome = makeTempDir("eldo-mock-home-");
  try {
    // Build a realistic Chrome User Data directory with Default and Profile 1
    writeFileSync(
      join(tmpChromeRoot, "Local State"),
      JSON.stringify({
        profile: {
          info_cache: {
            Default: { name: "Personal", user_name: "me@example.com" },
            "Profile 1": { name: "Work", user_name: "work@example.com" },
          },
        },
      }),
    );
    mkdirSync(join(tmpChromeRoot, "Default"), { recursive: true });
    mkdirSync(join(tmpChromeRoot, "Profile 1"), { recursive: true });

    const chromeBookmarksDefault = {
      version: 1,
      roots: {
        bookmark_bar: {
          type: "folder",
          id: "1",
          name: "Bookmarks Bar",
          children: [
            { type: "url", id: "10", name: "YouTube", url: "https://www.youtube.com/" },
            {
              type: "folder",
              id: "11",
              name: "AI Tools",
              children: [
                { type: "url", id: "12", name: "ELDO", url: "https://eldobrowser.com/" },
                { type: "url", id: "13", name: "GitHub", url: "https://github.com/" },
              ],
            },
          ],
        },
        other: {
          type: "folder",
          id: "2",
          name: "Other Bookmarks",
          children: [{ type: "url", id: "14", name: "Naver", url: "https://www.naver.com/" }],
        },
        synced: { type: "folder", id: "3", name: "Mobile", children: [] },
      },
    };
    const chromeBookmarksWork = {
      version: 1,
      roots: {
        bookmark_bar: {
          type: "folder",
          id: "1",
          name: "Bookmarks Bar",
          children: [
            { type: "url", id: "20", name: "GitHub Duplicate", url: "https://github.com/" },
            { type: "url", id: "21", name: "Notion", url: "https://www.notion.so/" },
          ],
        },
        other: { type: "folder", id: "2", name: "Other", children: [] },
        synced: { type: "folder", id: "3", name: "Mobile", children: [] },
      },
    };
    writeFileSync(join(tmpChromeRoot, "Default", "Bookmarks"), JSON.stringify(chromeBookmarksDefault));
    writeFileSync(join(tmpChromeRoot, "Profile 1", "Bookmarks"), JSON.stringify(chromeBookmarksWork));

    const customRoots = [{ id: "chrome", label: "Google Chrome", root: tmpChromeRoot }];
    const found = discoverLocalBrowsers({ customRoots });
    assert.equal(found.length, 1);
    assert.equal(found[0].profiles.length, 2);
    assert.equal(found[0].totalBookmarks, 6);

    // Dry-run import across all Chrome profiles deduplicates github.com
    const dry = importBookmarks({ browser: "chrome", allProfiles: true, home: tmpHome, dryRun: true, customRoots });
    assert.equal(dry.dryRun, true);
    assert.equal(dry.addedUrls, 5);
    assert.equal(dry.skippedDuplicates, 1);

    // Real import writes Bookmarks + enables bookmark bar in Preferences
    const first = importBookmarks({ browser: "chrome", allProfiles: true, home: tmpHome, customRoots });
    assert.equal(first.addedUrls, 5);
    assert.equal(first.totalAfter.urls, 5);
    assert.ok(existsSync(first.targetBookmarksFile));
    const prefs = JSON.parse(readFileSync(join(tmpHome, "profile", "Default", "Preferences"), "utf8"));
    assert.equal(prefs.bookmark_bar.show_on_all_tabs, true);

    // Re-importing in merge mode creates backup and skips all 6 duplicates
    const second = importBookmarks({ browser: "chrome", allProfiles: true, home: tmpHome, customRoots });
    assert.ok(second.backupFile && existsSync(second.backupFile));
    assert.equal(second.addedUrls, 0);
    assert.equal(second.skippedDuplicates, 6);
    assert.equal(second.totalAfter.urls, 5);

    // Folder mode places Chrome bookmarks cleanly inside a dedicated folder
    const folderMerged = mergeChromeBookmarks(chromeBookmarksDefault, null, { mode: "folder", folderName: "From Chrome" });
    assert.equal(folderMerged.merged.roots.bookmark_bar.children[0].name, "From Chrome");
    assert.equal(folderMerged.stats.addedUrls, 4);
  } finally {
    rmSync(tmpChromeRoot, { recursive: true, force: true });
    rmSync(tmpHome, { recursive: true, force: true });
  }
});

test("Clean reinstall removes old engine & extension caches while preserving 100% of personal data", () => {
  const tmpRoot = makeTempDir("eldo-clean-reinstall-");
  const browserHome = join(tmpRoot, "browser");
  const assistantHome = join(tmpRoot, "assistant");
  try {
    // Disposable runtime artifacts (including leftover .old.* folder)
    mkdirSync(join(browserHome, "engine", "eldo-engine-old"), { recursive: true });
    mkdirSync(join(browserHome, "engine.old.12345"), { recursive: true });
    mkdirSync(join(browserHome, "bridge-ext"), { recursive: true });
    mkdirSync(join(browserHome, "theme-ext"), { recursive: true });
    writeFileSync(join(browserHome, "Launch-ELDO.cmd"), "old launcher");

    // Personal data that MUST be preserved
    mkdirSync(join(browserHome, "profile", "Default", "Network"), { recursive: true });
    writeFileSync(join(browserHome, "profile", "Default", "Bookmarks"), '{"version":1,"roots":{}}');
    writeFileSync(join(browserHome, "profile", "Default", "Network", "Cookies"), "secret-cookie-db");
    mkdirSync(join(browserHome, "profiles", "work", "Default"), { recursive: true });
    writeFileSync(join(browserHome, "config.json"), '{"allow":["youtube.com"]}');
    writeFileSync(join(browserHome, "profiles.json"), '{"active":"work"}');
    ensureAssistantWorkspace({ assistantHome });
    appendMemory("내 중요 개인 기억", { assistantHome });

    const res = cleanBrowserRuntime({ home: browserHome, includeEngine: true });
    assert.ok(res.removed.includes("engine"));
    assert.ok(res.removed.includes("bridge-ext"));
    assert.ok(res.removed.includes("theme-ext"));
    assert.ok(res.removed.includes("Launch-ELDO.cmd"));
    assert.deepEqual(res.locked, []);

    assert.equal(existsSync(join(browserHome, "engine")), false);
    assert.equal(existsSync(join(browserHome, "engine.old.12345")), false);
    assert.equal(existsSync(join(browserHome, "bridge-ext")), false);

    // Every personal data path survives untouched
    assert.equal(existsSync(join(browserHome, "profile", "Default", "Bookmarks")), true);
    assert.equal(readFileSync(join(browserHome, "profile", "Default", "Network", "Cookies"), "utf8"), "secret-cookie-db");
    assert.equal(existsSync(join(browserHome, "profiles", "work", "Default")), true);
    assert.equal(readFileSync(join(browserHome, "config.json"), "utf8"), '{"allow":["youtube.com"]}');
    assert.equal(searchMemory("중요 개인 기억", { assistantHome }).matches.length, 1);
  } finally {
    rmSync(tmpRoot, { recursive: true, force: true });
  }
});

test("Nanobot-style extensible personal AI assistant supports memory, sessions, and drop-in .mjs plugins", async () => {
  const tmpRoot = makeTempDir("eldo-assistant-");
  const browserHome = join(tmpRoot, "browser");
  const assistantHome = join(tmpRoot, "assistant");
  try {
    const ws = ensureAssistantWorkspace({ assistantHome });
    assert.ok(existsSync(ws.files.soul));
    assert.ok(existsSync(ws.files.user));
    assert.ok(existsSync(ws.files.memory));
    assert.ok(existsSync(ws.files.heartbeat));

    // Drop in a custom plugin
    writeFileSync(
      join(ws.pluginsDir, "sum-plugin.mjs"),
      `export default {
        name: "my_sum",
        description: "Add two numbers",
        async run({ a = 0, b = 0 }) { return { sum: Number(a) + Number(b) }; }
      };\n`,
      "utf8",
    );

    const { tools, pluginErrors } = await loadAssistantTools({ home: browserHome, assistantHome });
    assert.equal(pluginErrors.length, 0);
    assert.ok(tools.has("my_sum"));
    assert.equal(tools.get("my_sum").source, "plugin:sum-plugin.mjs");

    // Test memory save + drop-in plugin invocation + JSONL topic history
    const memTurn = await runAssistantTurn("기억해: 매주 월요일 오전 10시 팀 회의", { topic: "work", home: browserHome, assistantHome });
    assert.equal(memTurn.ok, true);
    assert.equal(searchMemory("팀 회의", { assistantHome }).matches.length, 1);

    const pluginTurn = await runAssistantTurn('/tool my_sum {"a":7,"b":5}', { topic: "work", home: browserHome, assistantHome });
    assert.equal(pluginTurn.ok, true);
    assert.equal(pluginTurn.toolCalls[0].result.sum, 12);
    assert.equal(readSession("work", { assistantHome }).length, 4);
  } finally {
    rmSync(tmpRoot, { recursive: true, force: true });
  }
});

test("Smartphone Mobile PWA server enforces PIN pairing and serves chat, memory, and tools APIs", async () => {
  const tmpRoot = makeTempDir("eldo-mobile-");
  const browserHome = join(tmpRoot, "browser");
  const assistantHome = join(tmpRoot, "assistant");
  const srv = await startMobileServer({ host: "127.0.0.1", port: 0, home: browserHome, assistantHome, pin: "246810" });
  try {
    const base = `http://127.0.0.1:${srv.port}`;

    // PWA manifest & HTML are served publicly
    const manifestRes = await fetch(`${base}/manifest.json`);
    assert.equal(manifestRes.status, 200);
    const manifest = await manifestRes.json();
    assert.equal(manifest.display, "standalone");

    // Protected API requires pairing first
    const unauth = await fetch(`${base}/api/status`);
    assert.equal(unauth.status, 401);

    // Pair with 6-digit PIN -> receives HttpOnly session cookie
    const pairRes = await fetch(`${base}/api/pair`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ code: "246810" }),
    });
    assert.equal(pairRes.status, 200);
    const cookie = (pairRes.headers.get("set-cookie") || "").split(";")[0];
    assert.ok(cookie.startsWith("eldo_pair="));

    // Authenticated chat & memory via cookie
    const chatRes = await fetch(`${base}/api/chat`, {
      method: "POST",
      headers: { "content-type": "application/json", cookie },
      body: JSON.stringify({ topic: "phone", message: "기억해: 스마트폰에서 테스트 성공" }),
    });
    assert.equal(chatRes.status, 200);
    const chatJson = await chatRes.json();
    assert.equal(chatJson.ok, true);

    const memRes = await fetch(`${base}/api/memory?q=${encodeURIComponent("스마트폰")}`, { headers: { cookie } });
    const memJson = await memRes.json();
    assert.equal(memJson.matches.length, 1);

    const toolsRes = await fetch(`${base}/api/tools`, { headers: { cookie } });
    const toolsJson = await toolsRes.json();
    assert.ok(toolsJson.tools.length >= 10);
  } finally {
    await srv.close();
    rmSync(tmpRoot, { recursive: true, force: true });
  }
});

test("Google Services Fix extension redirects 9oo91e.qjz9zk -> google.com and auth reports signed-in Google email", () => {
  const tmpRoot = makeTempDir("eldo-google-fix-");
  const browserHome = join(tmpRoot, "browser");
  const connectAiHome = join(tmpRoot, "cai");
  try {
    const ext = installGoogleFixExtension({ home: browserHome });
    assert.equal(ext.installed, true);
    assert.ok(existsSync(join(ext.path, "manifest.json")));
    assert.ok(existsSync(join(ext.path, "video-speed.js")));
    const manifest = JSON.parse(readFileSync(join(ext.path, "manifest.json"), "utf8"));
    assert.ok(manifest.content_scripts.some((c) => c.js?.includes("video-speed.js") && c.all_frames === true));
    const rules = JSON.parse(readFileSync(join(ext.path, "rules.json"), "utf8"));
    assert.equal(rules.length, 2);
    assert.match(rules[0].condition.regexFilter, /9oo91e/);
    assert.match(rules[0].action.redirect.regexSubstitution, /google\.com/);

    // Verify daemon.mjs patcher adds google-fix-ext loading
    const libDir = join(connectAiHome, "connect-ai-browser", "0.5.3", "lib");
    mkdirSync(libDir, { recursive: true });
    const daemonFile = join(libDir, "daemon.mjs");
    writeFileSync(
      daemonFile,
      [
        '  if (mode === "ext") exts.push(extDir);',
        'chrome = spawn(exe, chromeArgs(config, { mode, extDir, themeExtDir, searchExtDir, startUrl }), { stdio: "ignore" });',
      ].join("\n"),
      "utf8",
    );
    const patched = patchConnectAiBrowser({ connectAiHome });
    assert.equal(patched.patchedFiles.length, 1);
    assert.ok(patched.patchedFiles[0].fixes.includes("google-services-domain-and-email-ext"));
    assert.match(readFileSync(daemonFile, "utf8"), /google-fix-ext/);

    // Verify saved Google email is exposed in checkAuthStatus
    saveGoogleAccount({ email: "user@gmail.com", name: "Tester" }, { home: browserHome });
    const status = checkAuthStatus({ home: browserHome, serviceIds: ["google", "youtube"] });
    assert.equal(status.googleAccount.email, "user@gmail.com");
    assert.equal(status.services[0].status, "logged_in");
    assert.equal(status.services[0].email, "user@gmail.com");
  } finally {
    rmSync(tmpRoot, { recursive: true, force: true });
  }
});

test("21-platform monetization benchmark registry, classifier, and CLI dry-run work cleanly", () => {
  const all = listBenchmarkPlatforms();
  assert.equal(all.length, 21);
  assert.equal(listBenchmarkPlatforms({ category: "ecommerce" }).length, 4);
  assert.equal(listBenchmarkPlatforms({ category: "creator" }).length, 8);
  assert.equal(listBenchmarkPlatforms({ category: "b2b" }).length, 9);

  assert.equal(classifyBenchmarkPage({ url: "https://www.amazon.com/Best-Sellers", title: "Amazon Best Sellers", textPreview: "Top 60 products...", textLength: 4200, linkCount: 120 }).outcome, "PASS");
  assert.equal(classifyBenchmarkPage({ url: "https://accounts.google.com/v3/signin", title: "Sign in", textPreview: "Sign in", textLength: 300, linkCount: 3 }).outcome, "HANDOFF_LOGIN");
  assert.equal(classifyBenchmarkPage({ url: "https://example.com", title: "Just a moment...", textPreview: "Verify you are human Cloudflare", textLength: 200, linkCount: 1 }).outcome, "BLOCKED_CHALLENGE");

  const md = formatBenchmarkMarkdown({
    results: [{ categoryKo: "이커머스·소싱", nameKo: "Amazon US", outcome: "PASS", ms: 1200, reason: "정상 수집" }],
  });
  assert.match(md, /✅ 통과/);

  const dry = runCli(["benchmark", "--dry-run", "--json"]);
  assert.equal(dry.status, 0, dry.stderr);
  assert.equal(JSON.parse(dry.stdout).count, 21);
});

test("Owner Voice Guard (SpeechBrain ECAPA-TDNN pipeline), Replay-Attack defense, and Calendar CRUD work end-to-end", async () => {
  const tmpRoot = makeTempDir("eldo-voice-cal-");
  const assistantHome = join(tmpRoot, "assistant");
  const browserHome = join(tmpRoot, "browser");
  const voiceDir = join(assistantHome, "voice");
  mkdirSync(browserHome, { recursive: true });

  // 1) Korean calendar intent parser & replay-attack wake word guard
  const fixedNow = new Date(2026, 10, 29, 9, 0, 0); // 2026-11-29
  const addIntent = parseKoreanCalendarIntent("엘도, 내일 오후 3시에 치과 예약 일정 추가해줘", fixedNow);
  assert.equal(addIntent.intent, "calendar_add");
  assert.equal(addIntent.calendar.date, "2026-11-30");
  assert.equal(addIntent.calendar.startTime, "15:00");
  assert.match(addIntent.calendar.title, /치과/);

  const delIntent = parseKoreanCalendarIntent("엘도, 치과 일정 지워줘", fixedNow);
  assert.equal(delIntent.intent, "calendar_delete");
  assert.match(delIntent.calendar.query, /치과/);

  assert.equal(checkWakeWord("엘도, 오늘 일정 보여줘", ["엘도", "eldo"], fixedNow).matched, true);
  assert.equal(checkWakeWord("그냥 일정 다 지워줘", ["엘도", "eldo"], fixedNow).matched, false);

  // 2) Direct Calendar CRUD + Google Calendar URL + ICS export
  const added = addCalendarEvent({ title: "치과 예약", date: "2026-11-30", startTime: "15:00", location: "강남" }, { assistantHome });
  assert.equal(added.ok, true);
  assert.match(added.event.googleCalendarUrl, /^https:\/\/calendar\.google\.com\/calendar\/render\?/);
  assert.equal(listCalendarEvents({ assistantHome }).count, 1);
  assert.match(exportCalendarIcs({ assistantHome }), /BEGIN:VCALENDAR/);
  assert.equal(deleteCalendarEvent("치과", { assistantHome }).deletedCount, 1);
  assert.equal(listCalendarEvents({ assistantHome }).count, 0);

  // 3) Mobile PWA HTTP Security Gate: Imposter BLOCKED (403) -> Replay BLOCKED (403) -> Owner ALLOWED (200)
  let mockOwnerVerified = false;
  const srv = await startMobileServer({
    host: "127.0.0.1",
    port: 0,
    home: browserHome,
    assistantHome,
    voiceDir,
    pin: "654321",
    voiceVerifierOverride: async ({ threshold }) => ({
      ok: true,
      verified: mockOwnerVerified,
      score: mockOwnerVerified ? 0.84 : 0.11,
      threshold,
      engine: "speechbrain-ecapa-tdnn",
      model: "speechbrain/spkrec-ecapa-voxceleb",
      reason: mockOwnerVerified ? "OWNER_VERIFIED" : "SPEAKER_MISMATCH",
    }),
  });

  try {
    const base = `http://127.0.0.1:${srv.port}`;
    const pairRes = await fetch(`${base}/api/pair`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ code: "654321" }),
    });
    const cookie = pairRes.headers.get("set-cookie").split(";")[0];

    const dummyWav = Buffer.from("RIFF0000WAVEfmt ").toString("base64");

    // Gate 1: Imposter voice MUST be blocked with HTTP 403
    mockOwnerVerified = false;
    const imposterRes = await fetch(`${base}/api/voice/command`, {
      method: "POST",
      headers: { "content-type": "application/json", cookie },
      body: JSON.stringify({ audioBase64: dummyWav, transcriptHint: "엘도, 내일 오후 2시 팀 미팅 일정 추가해줘" }),
    });
    assert.equal(imposterRes.status, 403);
    const imposterJson = await imposterRes.json();
    assert.equal(imposterJson.blocked, true);
    assert.equal(imposterJson.stage, "speaker_verification");
    assert.equal(listCalendarEvents({ assistantHome }).count, 0);

    // Gate 2: Owner voice WITHOUT wake word MUST be blocked by Replay-Attack guard (403)
    mockOwnerVerified = true;
    const replayRes = await fetch(`${base}/api/voice/command`, {
      method: "POST",
      headers: { "content-type": "application/json", cookie },
      body: JSON.stringify({ audioBase64: dummyWav, transcriptHint: "내일 오후 2시 팀 미팅 일정 추가해줘" }),
    });
    assert.equal(replayRes.status, 403);
    const replayJson = await replayRes.json();
    assert.equal(replayJson.stage, "replay_guard");

    // Gate 3: Owner voice WITH wake word PASSES and creates calendar event (200)
    const ownerRes = await fetch(`${base}/api/voice/command`, {
      method: "POST",
      headers: { "content-type": "application/json", cookie },
      body: JSON.stringify({ audioBase64: dummyWav, transcriptHint: "엘도, 내일 오후 2시 팀 미팅 일정 추가해줘" }),
    });
    assert.equal(ownerRes.status, 200);
    const ownerJson = await ownerRes.json();
    assert.equal(ownerJson.ok, true);
    assert.equal(ownerJson.intent, "calendar_add");

    const calRes = await fetch(`${base}/api/calendar`, { headers: { cookie } });
    const calJson = await calRes.json();
    assert.equal(calJson.count, 1);
    assert.match(calJson.events[0].title, /팀 미팅/);

    // Verify Calendar Edit API (/api/calendar/update) updates title & sets updatedAt
    const updRes = await fetch(`${base}/api/calendar/update`, {
      method: "POST",
      headers: { "content-type": "application/json", cookie },
      body: JSON.stringify({ id: calJson.events[0].id, title: "팀 미팅 (수정됨)", location: "회의실 A" }),
    });
    assert.equal(updRes.status, 200);
    const updJson = await updRes.json();
    assert.equal(updJson.ok, true);
    assert.equal(updJson.event.title, "팀 미팅 (수정됨)");
    assert.equal(updJson.event.location, "회의실 A");
    assert.ok(updJson.event.updatedAt);

    const icsRes = await fetch(`${base}/api/calendar.ics`, { headers: { cookie } });
    assert.equal(icsRes.status, 200);
    assert.match(await icsRes.text(), /SUMMARY:팀 미팅 \(수정됨\)/);

    // Verify Browser HTML & modular static assets render SpeechBrain Voice Guard, AudioWorklet, Assistant Call & Calendar Review UI
    const html = await (await fetch(`${base}/`)).text();
    assert.match(html, /SpeechBrain ECAPA-TDNN/);
    assert.match(html, /tab-voice/);
    assert.match(html, /callAssistantNow/);
    assert.match(html, /checkCalendarChanges/);
    const workletJs = await (await fetch(`${base}/assets/pcm-worklet.js`)).text();
    assert.match(workletJs, /AudioWorkletProcessor/);
    const appJs = await (await fetch(`${base}/assets/app.js`)).text();
    assert.match(appJs, /trimSilencePcm/);
    assert.match(appJs, /saveEditCal/);
  } finally {
    await srv.close();
    rmSync(tmpRoot, { recursive: true, force: true });
  }
});

test("P0 Local HTTPS TLS cert generation & HTTPS Mobile PWA server work cleanly", async () => {
  const tmpRoot = makeTempDir("eldo-https-");
  const assistantHome = join(tmpRoot, "assistant");
  const browserHome = join(tmpRoot, "browser");
  mkdirSync(browserHome, { recursive: true });

  const cert1 = ensureLocalTlsCert({ assistantHome, lanIps: ["192.168.0.50"] });
  assert.equal(cert1.ok, true);
  assert.equal(cert1.reused, false);
  assert.match(cert1.cert, /BEGIN CERTIFICATE/);
  assert.match(cert1.key, /PRIVATE KEY/);

  const cert2 = ensureLocalTlsCert({ assistantHome, lanIps: ["192.168.0.50"] });
  assert.equal(cert2.reused, true);

  const srv = await startMobileServer({
    host: "127.0.0.1",
    port: 0,
    https: true,
    home: browserHome,
    assistantHome,
    pin: "777888",
  });
  try {
    assert.equal(srv.protocol, "https");
    assert.match(srv.localUrl, /^https:\/\/127\.0\.0\.1:/);

    const health = await new Promise((resolveReq, rejectReq) => {
      const req = https.get(
        `https://127.0.0.1:${srv.port}/api/health`,
        { rejectUnauthorized: false },
        (res) => {
          let buf = "";
          res.on("data", (d) => (buf += d));
          res.on("end", () => resolveReq(JSON.parse(buf)));
        },
      );
      req.on("error", rejectReq);
    });
    assert.equal(health.ok, true);
    assert.equal(health.protocol, "https");
  } finally {
    await srv.close();
    rmSync(tmpRoot, { recursive: true, force: true });
  }
});

test("P1 Dynamic 1-time anti-replay challenge & bidirectional Google Calendar sync work cleanly", async () => {
  const tmpRoot = makeTempDir("eldo-gcal-challenge-");
  const assistantHome = join(tmpRoot, "assistant");
  const voiceDir = join(assistantHome, "voice");

  // 1) Dynamic 1-time spoken challenge (single-use + Korean pronunciation support)
  assert.equal(matchesDynamicChallenge("엘도 사십칠 내일 일정 알려줘", "47"), true);
  assert.equal(matchesDynamicChallenge("엘도 47 내일 일정 알려줘", "47"), true);
  assert.equal(matchesDynamicChallenge("엘도 99 내일 일정 알려줘", "47"), false);

  const ch = issueVoiceChallenge();
  assert.match(ch.code, /^\d{2}$/);
  const okAttempt = consumeVoiceChallenge(ch.challengeId, `엘도 ${ch.code} 오늘 일정 보여줘`);
  assert.equal(okAttempt.ok, true);
  // Replaying same challengeId a second time MUST fail
  const replayAttempt = consumeVoiceChallenge(ch.challengeId, `엘도 ${ch.code} 오늘 일정 보여줘`);
  assert.equal(replayAttempt.ok, false);
  assert.equal(replayAttempt.reason, "CHALLENGE_MISSING_OR_EXPIRED");

  // 2) Bidirectional Google Calendar REST API sync against local mock Google API server
  const remoteEvents = [
    {
      id: "g-remote-1",
      summary: "구글 기존 회의",
      start: { dateTime: "2026-12-01T10:00:00+09:00" },
      end: { dateTime: "2026-12-01T11:00:00+09:00" },
      htmlLink: "https://calendar.google.com/event?eid=g-remote-1",
    },
  ];
  const createdOnGoogle = [];

  const mockGcal = http.createServer((req, res) => {
    assert.equal(req.headers.authorization, "Bearer mock-gcal-token");
    if (req.method === "GET") {
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify({ items: remoteEvents }));
      return;
    }
    if (req.method === "POST") {
      let body = "";
      req.on("data", (d) => (body += d));
      req.on("end", () => {
        const parsed = JSON.parse(body);
        createdOnGoogle.push(parsed);
        res.writeHead(200, { "content-type": "application/json" });
        res.end(
          JSON.stringify({
            id: `g-pushed-${createdOnGoogle.length}`,
            summary: parsed.summary,
            start: parsed.start,
            end: parsed.end,
            htmlLink: `https://calendar.google.com/event?eid=g-pushed-${createdOnGoogle.length}`,
          }),
        );
      });
      return;
    }
    res.writeHead(204);
    res.end();
  });

  await new Promise((r) => mockGcal.listen(0, "127.0.0.1", r));
  const apiBase = `http://127.0.0.1:${mockGcal.address().port}`;
  try {
    saveGoogleCalendarAuth(
      { accessToken: "mock-gcal-token", expiresAt: Date.now() + 3600_000 },
      { assistantHome },
    );
    addCalendarEvent({ title: "로컬 신규 일정", date: "2026-12-02", startTime: "14:00" }, { assistantHome });

    const synced = await syncCalendarWithGoogle({ assistantHome, apiBase });
    assert.equal(synced.ok, true);
    assert.equal(synced.pulled, 1);
    assert.equal(synced.pushed, 1);
    assert.equal(synced.total, 2);
    assert.equal(createdOnGoogle.length, 1);
    assert.equal(createdOnGoogle[0].summary, "로컬 신규 일정");

    // Verify local DB now has both pulled and pushed googleEventIds
    const allLocal = listCalendarEvents({ assistantHome }).events;
    assert.ok(allLocal.some((e) => e.googleEventId === "g-remote-1" && e.title === "구글 기존 회의"));
    assert.ok(allLocal.some((e) => e.googleEventId === "g-pushed-1" && e.title === "로컬 신규 일정"));

    // Verify dynamic challenge enforcement inside verifyAndExecuteVoiceCommand
    const ch2 = issueVoiceChallenge();
    const blocked = await verifyAndExecuteVoiceCommand({
      audioBuffer: Buffer.from("RIFF0000WAVE"),
      transcriptHint: "엘도 00 오늘 일정 보여줘",
      challengeId: ch2.challengeId,
      assistantHome,
      voiceDir,
      verifierOverride: async () => ({ ok: true, verified: true, score: 0.9, threshold: 0.35 }),
    });
    assert.equal(blocked.blocked, true);
    assert.equal(blocked.stage, "dynamic_challenge");
  } finally {
    await new Promise((r) => mockGcal.close(r));
    rmSync(tmpRoot, { recursive: true, force: true });
  }
});

test("Tailscale remote tunnel status parser and `eldo remote status --json` CLI work cleanly", () => {
  const parsed = parseTailscaleStatus({
    BackendState: "Running",
    Self: {
      HostName: "home-pc",
      DNSName: "home-pc.tail1234.ts.net.",
      TailscaleIPs: ["100.88.12.34", "fd7a:115c:a1e0::1"],
    },
  });
  assert.equal(parsed.ok, true);
  assert.equal(parsed.running, true);
  assert.equal(parsed.loggedIn, true);
  assert.equal(parsed.dnsName, "home-pc.tail1234.ts.net");
  assert.equal(parsed.ipv4, "100.88.12.34");
  assert.equal(parsed.httpsUrl, "https://home-pc.tail1234.ts.net");

  const loggedOut = parseTailscaleStatus({ BackendState: "NeedsLogin", Self: {} });
  assert.equal(loggedOut.loggedIn, false);

  const cliRemote = runCli(["remote", "status", "--json"]);
  assert.equal(cliRemote.status, 0, cliRemote.stderr);
  const remoteJson = JSON.parse(cliRemote.stdout);
  assert.equal(typeof remoteJson.installed, "boolean");
  assert.equal(typeof remoteJson.loggedIn, "boolean");
});

test("ELDO Task Command icon/SidePanel extension, Workspace panel patch, and PC Voice Command API work cleanly", async () => {
  const tmpRoot = makeTempDir("eldo-cmd-panel-");
  const browserHome = join(tmpRoot, "browser");
  const assistantHome = join(tmpRoot, "assistant");
  const bridgeDir = join(browserHome, "bridge-ext");
  mkdirSync(bridgeDir, { recursive: true });
  writeFileSync(
    join(bridgeDir, "panel.html"),
    '<div class="bar"><div class="brand">ELDO · 작업실</div><button id="inboxBtn" hidden></button></div>',
    "utf8",
  );
  writeFileSync(join(bridgeDir, "panel.js"), "// mock panel\n", "utf8");

  const ext = installGoogleFixExtension({ home: browserHome });
  assert.equal(ext.installed, true);
  assert.ok(existsSync(join(ext.path, "command-panel.html")));
  assert.ok(existsSync(join(ext.path, "command-panel.js")));
  assert.ok(existsSync(join(ext.path, "open-space.html")));
  assert.ok(!existsSync(join(ext.path, "open-space.js")));
  assert.ok(existsSync(join(ext.openSpacePath, "manifest.json")));
  assert.ok(existsSync(join(ext.openSpacePath, "spaces-grid.html")));
  assert.ok(existsSync(join(ext.openSpacePath, "spaces-grid.js")));
  assert.ok(existsSync(join(ext.openSpacePath, "space-home.html")));
  assert.ok(existsSync(join(ext.openSpacePath, "icons", "32.png")));
  assert.ok(existsSync(join(ext.path, "icons", "32.png")));
  const manifest = JSON.parse(readFileSync(join(ext.path, "manifest.json"), "utf8"));
  assert.equal(manifest.name, "ELDO · 작업지시");
  assert.equal(manifest.side_panel?.default_path, "command-panel.html");
  assert.ok(!manifest.content_scripts.some((c) => c.js?.includes("open-space.js")));
  const gridManifest = JSON.parse(readFileSync(join(ext.openSpacePath, "manifest.json"), "utf8"));
  assert.equal(gridManifest.name, "ELDO · Open Space (스페이스 전환 · 새 스페이스)");
  assert.equal(gridManifest.action?.default_popup, undefined);
  assert.equal(ext.workspacePatch?.patched, true);
  assert.match(readFileSync(join(bridgeDir, "panel.html"), "utf8"), /id="eldoCmdBtn"/);
  assert.match(readFileSync(join(bridgeDir, "panel.html"), "utf8"), /id="eldoSpaceBtn"/);
  assert.match(readFileSync(join(bridgeDir, "panel.js"), "utf8"), /command-panel\.html/);
  assert.match(readFileSync(join(bridgeDir, "panel.js"), "utf8"), /spaces-grid\.html/);

  const srv = await startMobileServer({
    host: "127.0.0.1",
    port: 0,
    home: browserHome,
    assistantHome,
    pin: "112233",
    voiceVerifierOverride: async ({ threshold }) => ({
      ok: true,
      verified: false,
      score: 0.1,
      threshold,
      reason: "SPEAKER_MISMATCH",
    }),
  });
  try {
    const base = `http://127.0.0.1:${srv.port}`;
    const extOrigin = "chrome-extension://abcdefghijklmnopabcdefghijklmnop";
    const dummyWav = Buffer.from("RIFF0000WAVE").toString("base64");

    // 1) PC Quick Voice Command mode works via local extension header without PIN & without wake-word
    const quickRes = await fetch(`${base}/api/voice/pc-command`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        origin: extOrigin,
        "x-eldo-extension": "eldo-command-panel",
      },
      body: JSON.stringify({
        audioBase64: dummyWav,
        transcriptHint: "내일 오후 4시 PC 음성 회의 일정 추가해줘",
        requireSpeakerVerify: false,
      }),
    });
    assert.equal(quickRes.status, 200);
    assert.equal(quickRes.headers.get("access-control-allow-origin"), extOrigin);
    const quickJson = await quickRes.json();
    assert.equal(quickJson.ok, true);
    assert.equal(quickJson.intent, "calendar_add");

    // 2) Speaker Verify ON blocks imposter voice (403)
    const secRes = await fetch(`${base}/api/voice/pc-command`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        origin: extOrigin,
        "x-eldo-extension": "eldo-command-panel",
      },
      body: JSON.stringify({
        audioBase64: dummyWav,
        transcriptHint: "엘도, 오늘 일정 지워줘",
        requireSpeakerVerify: true,
      }),
    });
    assert.equal(secRes.status, 403);
  } finally {
    await srv.close();
    rmSync(tmpRoot, { recursive: true, force: true });
  }
});
