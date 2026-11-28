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
  patchConnectAiBrowser,
  writeBrowserLauncher,
} from "../sdk/eldo-browser.mjs";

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

test("registry has 7 browser-powered + 7 studio AI employees, 2 companions, verified prompts, and valid teams", () => {
  assert.equal(REG.employees.length, 14);
  assert.equal(REG.companions.length, 2);
  assert.equal(REG.website, "https://eldobrowser.com");
  assert.equal(REG.employees.filter((e) => e.usesBrowser).length, 7);
  assert.equal(REG.employees.filter((e) => !e.usesBrowser).length, 7);

  const hq = REG.employees.find((e) => e.id === "hq");
  assert.equal(hq.skillName, "aihq-employee");
  assert.ok(hq.skillAliases.includes("aihq-employee"));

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

test("CLI list --json, info, prompts, and hire --dry-run --json return verified data cleanly", () => {
  const r = runCli(["list", "--json"]);
  assert.equal(r.status, 0, r.stderr);
  const out = JSON.parse(r.stdout);
  assert.equal(out.employees.length, 14);
  assert.equal(out.teams.length, 6);
  assert.equal(out.website, "https://eldobrowser.com");

  const info = runCli(["info", "hq", "--json"]);
  assert.equal(info.status, 0, info.stderr);
  const hqInfo = JSON.parse(info.stdout);
  assert.equal(hqInfo.skillName, "aihq-employee");
  assert.ok(hqInfo.promptKo.length > 5);

  const prompts = runCli(["prompts", "--browser", "--json"]);
  assert.equal(prompts.status, 0, prompts.stderr);
  assert.equal(JSON.parse(prompts.stdout).length, 7);

  const hirePlan = runCli(["hire", "--team", "browser-crew", "--dry-run", "--ref", "v1.0.0", "--json"]);
  assert.equal(hirePlan.status, 0, hirePlan.stderr);
  const plan = JSON.parse(hirePlan.stdout);
  assert.equal(plan.dryRun, true);
  assert.equal(plan.count, 7);
  assert.ok(plan.items.every((i) => i.command[1].endsWith("#v1.0.0")));
});

test("CLI hire --team browser-crew --dry-run previews all 7 browser employees without executing", () => {
  const r = runCli(["hire", "--team", "browser-crew", "--dry-run"]);
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /HIRE PLAN \(DRY RUN\)/);
  assert.match(r.stdout, /7 selected/);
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
    assert.equal(parsed.totalCatalogEmployees, 14);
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
      const setupCli = runCli(["setup", "--no-launch", "--skip-skill", "--json"], {
        ELDO_HOME: tmpHome,
        CONNECT_AI_HOME: tmpConnectAi,
      });
      assert.equal(setupCli.status, 0, setupCli.stderr);
      const out = JSON.parse(setupCli.stdout);
      assert.equal(out.ok, true);
      assert.equal(out.engine.installed, true);
      assert.equal(out.engine.downloaded, false);
      assert.ok(existsSync(out.launcherPath));
    }
  } finally {
    rmSync(tmpHome, { recursive: true, force: true });
    rmSync(tmpConnectAi, { recursive: true, force: true });
  }
});
