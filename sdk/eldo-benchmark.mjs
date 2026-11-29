/**
 * ELDO 21-Platform Monetization Automation Benchmark Runner
 * Zero external npm dependencies · Node.js 20+
 *
 * Visits each platform honestly through the user's running ELDO Browser (`ext` or `cdp` mode)
 * with ZERO CAPTCHA/WAF bypassing or password entry, classifying each platform as:
 * - PASS              : Loaded real content cleanly (0 anti-bot blocks)
 * - HANDOFF_LOGIN     : Redirected to login or requires 1-time user login (HITL)
 * - BLOCKED_CHALLENGE : Gated by anti-bot challenge / CAPTCHA / WAF (stopped respectfully)
 * - ERROR             : Network error or timeout
 */
import { readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { resolveEldoHome, probeEldo } from "./eldo-client.mjs";
import { findCabRuntime, startBrowser } from "./eldo-browser.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const BENCH_FILE = join(ROOT, "registry", "benchmarks.json");

export function listBenchmarkPlatforms({ category = null, ids = null } = {}) {
  const data = JSON.parse(readFileSync(BENCH_FILE, "utf8"));
  let list = data.platforms || [];
  if (category) {
    const cat = String(category).toLowerCase();
    list = list.filter((p) => p.category.toLowerCase() === cat);
  }
  if (Array.isArray(ids) && ids.length) {
    const set = new Set(ids.map((i) => String(i).toLowerCase()));
    list = list.filter((p) => set.has(p.id.toLowerCase()));
  }
  return list;
}

const CHALLENGE_RE = /access denied|attention required|verify you are human|just a moment|cloudflare|akamai|captcha|robot check|are you a robot|security check|blocked|비정상적인 접근|보안 문자|자동입력 방지/i;
const LOGIN_URL_RE = /accounts\.google\.com\/(v3\/signin|ServiceLogin|InteractiveLogin)|nid\.naver\.com\/nidlogin|x\.com\/i\/flow\/login|instagram\.com\/accounts\/login|threads\.(net|com)\/login|github\.com\/login/i;
const LOGIN_TEXT_RE = /로그인하세요|sign in to continue|log in to see|계정에 로그인/i;

/**
 * Pure deterministic classifier for a visited benchmark page observation.
 */
export function classifyBenchmarkPage({ url = "", title = "", textPreview = "", textLength = 0, linkCount = 0, error = null } = {}, spec = {}) {
  if (error) {
    return { outcome: "ERROR", reason: String(error).slice(0, 120) };
  }
  const combined = `${title}\n${textPreview}`;
  if (LOGIN_URL_RE.test(url)) {
    return { outcome: "HANDOFF_LOGIN", reason: "1회 로그인 필요 (로그인 페이지 이동)" };
  }
  if (CHALLENGE_RE.test(combined) && textLength < 2500) {
    return { outcome: "BLOCKED_CHALLENGE", reason: "봇 차단/보안 확인 페이지 감지 (우회 금지)" };
  }
  if (spec.requiresLogin && LOGIN_TEXT_RE.test(textPreview) && textLength < 1200) {
    return { outcome: "HANDOFF_LOGIN", reason: "1회 로그인 필요 (비로그인 화면)" };
  }
  if (textLength >= 150 || linkCount >= 5) {
    return { outcome: "PASS", reason: `정상 수집 (${textLength}자 · 링크 ${linkCount}개)` };
  }
  return { outcome: "ERROR", reason: `콘텐츠 부족 (${textLength}자)` };
}

/** Format benchmark run report into a clean Markdown table for README/reports. */
export function formatBenchmarkMarkdown(report) {
  const icon = (o) => (o === "PASS" ? "✅ 통과" : o === "HANDOFF_LOGIN" ? "🔐 1회 로그인 필요" : o === "BLOCKED_CHALLENGE" ? "🛡️ 봇 차단/인증" : "⚠️ 오류");
  const lines = [
    `| # | 분류 | 플랫폼 | 결과 | 응답(ms) | 비고 |`,
    `| :--- | :--- | :--- | :--- | ---: | :--- |`,
  ];
  report.results.forEach((r, idx) => {
    lines.push(
      `| ${idx + 1} | ${r.categoryKo} | **${r.nameKo}** | ${icon(r.outcome)} | ${r.ms ?? "-"} | ${String(r.reason || "").replace(/\|/g, "/")} |`,
    );
  });
  return lines.join("\n");
}

/**
 * Execute the live benchmark through ELDO Browser (`connect-ai-browser` runtime).
 * Runs in one isolated gold-framed taskSpace and cleans up afterward.
 */
export async function runLiveBenchmark({
  home,
  connectAiHome,
  category = null,
  ids = null,
  mode = "ext",
  waitMs = 2800,
  settleTimeoutMs = 5500,
  onProgress = null,
} = {}) {
  const dir = resolveEldoHome(home);
  const platforms = listBenchmarkPlatforms({ category, ids });
  if (!platforms.length) throw new Error("No matching benchmark platforms selected.");

  const runtime = findCabRuntime({ connectAiHome });
  if (!runtime) {
    throw new Error("connect-ai-browser runtime not found. Install/start ELDO first.");
  }

  let probe = await probeEldo({ home: dir, timeout: 2500 });
  if (!probe.reachable) {
    await startBrowser({ home: dir, connectAiHome, mode, silent: true, autoInstall: true });
    probe = await probeEldo({ home: dir, timeout: 3000 });
  }
  if (!probe.reachable) {
    throw new Error(`ELDO browser is not reachable (${probe.reason || "NOT_RUNNING"}).`);
  }

  const results = [];
  const startedAt = new Date().toISOString();
  const tAll = Date.now();

  // Run in small batches of 3 sites per cab nodejs call so progress streams frequently (<20s per batch)
  const batchSize = 3;
  for (let i = 0; i < platforms.length; i += batchSize) {
    const batch = platforms.slice(i, i + batchSize);
    const script = `
const items = ${JSON.stringify(batch)};
const waitMs = ${Number(waitMs) || 2500};
const settleTimeoutMs = ${Number(settleTimeoutMs) || 5500};
const task = await taskSpace("eldo-benchmark-21");
const page = task.page("p1");
const out = [];

async function snapshotDom() {
  return page.evaluate(() => {
    const txt = (document.body?.innerText || "").replace(/\\s+/g, " ").trim();
    const links = document.querySelectorAll("a[href]").length;
    return {
      url: location.href,
      title: (document.title || "").trim(),
      readyState: document.readyState,
      textLength: txt.length,
      textPreview: txt.slice(0, 500),
      linkCount: links,
    };
  });
}

for (const item of items) {
  const t0 = Date.now();
  let lastErr = null;
  let obs = null;
  try {
    if (item.warmupUrl) {
      try {
        await page.goto(item.warmupUrl);
        await page.waitForTimeout(1600);
      } catch {}
    }
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        await page.goto(item.url);
      } catch (e) {
        const msg = String(e?.message || e).split("\\n")[0];
        if (!/ERR_ABORTED|Navigation interrupted/i.test(msg)) {
          lastErr = msg;
          break;
        }
        // Redirects (e.g., Amazon /Best-Sellers -> /gp/bestsellers) may emit ERR_ABORTED even as target loads
        await page.waitForTimeout(1800);
      }
      await page.waitForTimeout(Math.min(waitMs, 1800));
      const deadline = Date.now() + settleTimeoutMs;
      obs = await snapshotDom();
      while (Date.now() < deadline && obs.textLength < 80) {
        await page.waitForTimeout(650);
        obs = await snapshotDom();
      }
      if (obs && obs.textLength >= 40) {
        lastErr = null;
        break;
      }
      if (attempt === 0) await page.waitForTimeout(1200);
    }
  } catch (e) {
    lastErr = String(e?.message || e).split("\\n")[0];
  }
  out.push({ id: item.id, ms: Date.now() - t0, obs, error: lastErr });
}
await task.finish({ keep: [] });
console.log("__ELDO_BENCH_BATCH__" + JSON.stringify(out));
`;
    const r = spawnSync(process.execPath, [runtime.cabBin, "nodejs"], {
      input: script,
      encoding: "utf8",
      env: { ...process.env, CAB_AGENT: "eldo-bench", CAB_SHOW: "0", ELDO_HOME: dir, CAB_HOME: dir },
      timeout: 60000,
    });

    const line = (r.stdout || "").split(/\r?\n/).find((l) => l.includes("__ELDO_BENCH_BATCH__"));
    let batchOut = [];
    if (line) {
      try {
        batchOut = JSON.parse(line.slice(line.indexOf("__ELDO_BENCH_BATCH__") + "__ELDO_BENCH_BATCH__".length));
      } catch {}
    }

    for (const spec of batch) {
      const raw = batchOut.find((x) => x.id === spec.id) || {
        id: spec.id,
        ms: null,
        obs: null,
        error: (r.stderr || "batch_timeout_or_error").trim().slice(0, 120),
      };
      const cls = classifyBenchmarkPage(
        raw.obs ? { ...raw.obs, error: raw.error } : { error: raw.error || "no observation" },
        spec,
      );
      const entry = {
        id: spec.id,
        category: spec.category,
        categoryKo: spec.categoryKo,
        name: spec.name,
        nameKo: spec.nameKo,
        url: spec.url,
        finalUrl: raw.obs?.url || null,
        title: raw.obs?.title || "",
        textLength: raw.obs?.textLength || 0,
        linkCount: raw.obs?.linkCount || 0,
        ms: raw.ms,
        outcome: cls.outcome,
        reason: cls.reason,
      };
      results.push(entry);
      if (typeof onProgress === "function") {
        onProgress(entry, results.length, platforms.length);
      }
    }
  }

  const counts = {
    total: results.length,
    pass: results.filter((r) => r.outcome === "PASS").length,
    handoffLogin: results.filter((r) => r.outcome === "HANDOFF_LOGIN").length,
    blockedChallenge: results.filter((r) => r.outcome === "BLOCKED_CHALLENGE").length,
    error: results.filter((r) => r.outcome === "ERROR").length,
  };

  return {
    ok: true,
    startedAt,
    durationMs: Date.now() - tAll,
    browserMode: probe.mode,
    bridgeConnected: Boolean(probe.health?.bridge),
    counts,
    results,
  };
}
