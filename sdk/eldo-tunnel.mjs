/**
 * ELDO Remote Access Tunnel Manager — Tailscale (Primary, Zero-Config Private HTTPS VPN)
 * & Optional Cloudflare Quick Tunnel fallback · Zero external npm dependencies · Node.js 20+
 *
 * Lets you keep your home PC running and safely control ELDO Browser, Personal AI Assistant,
 * SpeechBrain Voice Guard, and Calendar from the office, cafe, or LTE/5G smartphone via
 * a trusted private HTTPS URL (`https://<hostname>.tailxxxx.ts.net`).
 */
import { existsSync } from "node:fs";
import { spawn, spawnSync } from "node:child_process";

export function findTailscaleBin(customBin = null) {
  const candidates = [
    customBin,
    process.env.ELDO_TAILSCALE_BIN,
    "tailscale",
    ...(process.platform === "win32"
      ? [
          "C:\\Program Files\\Tailscale\\tailscale.exe",
          "C:\\Program Files (x86)\\Tailscale\\tailscale.exe",
        ]
      : [
          "/Applications/Tailscale.app/Contents/MacOS/Tailscale",
          "/usr/local/bin/tailscale",
          "/usr/bin/tailscale",
        ]),
  ].filter(Boolean);

  for (const bin of candidates) {
    if ((bin.includes("\\") || bin.startsWith("/")) && !existsSync(bin)) continue;
    const res = spawnSync(bin, ["version"], { encoding: "utf8", timeout: 4000, windowsHide: true });
    if (res.status === 0) return bin;
  }
  return null;
}

export function findCloudflaredBin(customBin = null) {
  const candidates = [
    customBin,
    process.env.ELDO_CLOUDFLARED_BIN,
    "cloudflared",
    ...(process.platform === "win32"
      ? [
          "C:\\Program Files (x86)\\cloudflared\\cloudflared.exe",
          "C:\\Program Files\\cloudflared\\cloudflared.exe",
        ]
      : ["/usr/local/bin/cloudflared", "/opt/homebrew/bin/cloudflared"]),
  ].filter(Boolean);

  for (const bin of candidates) {
    if ((bin.includes("\\") || bin.startsWith("/")) && !existsSync(bin)) continue;
    const res = spawnSync(bin, ["--version"], { encoding: "utf8", timeout: 4000, windowsHide: true });
    if (res.status === 0) return bin;
  }
  return null;
}

/** Pure parser for `tailscale status --json` output (unit-testable without live daemon). */
export function parseTailscaleStatus(rawJson) {
  let data = rawJson;
  if (typeof rawJson === "string") {
    try {
      data = JSON.parse(rawJson);
    } catch {
      return { ok: false, running: false, loggedIn: false, backendState: "ParseError", dnsName: null, tailscaleIps: [], httpsUrl: null };
    }
  }
  if (!data || typeof data !== "object") {
    return { ok: false, running: false, loggedIn: false, backendState: "Unknown", dnsName: null, tailscaleIps: [], httpsUrl: null };
  }

  const backendState = String(data.BackendState || "Unknown");
  const self = data.Self || {};
  const rawDns = String(self.DNSName || "").replace(/\.$/, "").trim();
  const dnsName = rawDns || null;
  const tailscaleIps = Array.isArray(self.TailscaleIPs)
    ? self.TailscaleIPs.filter((ip) => typeof ip === "string")
    : [];
  const ipv4 = tailscaleIps.find((ip) => /^\d+\.\d+\.\d+\.\d+$/.test(ip)) || tailscaleIps[0] || null;
  const running = backendState === "Running";
  const loggedIn = running && Boolean(dnsName || ipv4);
  const authUrl = data.AuthURL || null;

  return {
    ok: true,
    running,
    loggedIn,
    backendState,
    hostName: self.HostName || null,
    dnsName,
    tailscaleIps,
    ipv4,
    authUrl,
    httpsUrl: dnsName ? `https://${dnsName}` : null,
  };
}

/** Inspect local Tailscale installation, login state, MagicDNS hostname, and Tailscale IP. */
export function getTailscaleStatus({ bin: customBin = null } = {}) {
  const bin = findTailscaleBin(customBin);
  if (!bin) {
    return {
      ok: false,
      installed: false,
      bin: null,
      running: false,
      loggedIn: false,
      backendState: "NotInstalled",
      dnsName: null,
      tailscaleIps: [],
      ipv4: null,
      httpsUrl: null,
      installHint:
        process.platform === "win32"
          ? "winget install -e --id Tailscale.Tailscale"
          : process.platform === "darwin"
            ? "brew install --cask tailscale"
            : "curl -fsSL https://tailscale.com/install.sh | sh",
    };
  }

  const res = spawnSync(bin, ["status", "--json"], { encoding: "utf8", timeout: 8000, windowsHide: true });
  const parsed = parseTailscaleStatus(res.stdout || "");
  return {
    ...parsed,
    installed: true,
    bin,
    stderr: res.status === 0 ? "" : String(res.stderr || "").trim(),
  };
}

/** Install Tailscale via native OS package manager (winget on Windows, brew on macOS). */
export function installTailscale() {
  const existing = findTailscaleBin();
  if (existing) {
    return { ok: true, alreadyInstalled: true, bin: existing };
  }
  if (process.platform === "win32") {
    const res = spawnSync(
      "winget",
      [
        "install",
        "-e",
        "--id",
        "Tailscale.Tailscale",
        "--accept-package-agreements",
        "--accept-source-agreements",
      ],
      { stdio: "inherit", windowsHide: false },
    );
    const bin = findTailscaleBin();
    return { ok: res.status === 0 || Boolean(bin), alreadyInstalled: false, exitCode: res.status, bin };
  }
  if (process.platform === "darwin") {
    const res = spawnSync("brew", ["install", "--cask", "tailscale"], { stdio: "inherit" });
    const bin = findTailscaleBin();
    return { ok: res.status === 0 || Boolean(bin), alreadyInstalled: false, exitCode: res.status, bin };
  }
  return {
    ok: false,
    error: "Please install Tailscale from https://tailscale.com/download",
  };
}

/**
 * Expose local ELDO Mobile PWA over private trusted HTTPS using `tailscale serve`.
 * Falls back gracefully to direct Tailscale IP URL if HTTPS Serve is not yet enabled in Tailscale Admin.
 */
export function startTailscaleServe({
  port = 8765,
  targetProtocol = "http",
  token = "",
  bin: customBin = null,
} = {}) {
  const status = getTailscaleStatus({ bin: customBin });
  if (!status.installed) {
    return {
      ok: false,
      provider: "tailscale",
      reason: "NOT_INSTALLED",
      status,
      message: "Tailscale이 설치되어 있지 않습니다. `eldo remote setup` 또는 https://tailscale.com/download 에서 설치해 주세요.",
      stop: async () => {},
    };
  }
  if (!status.loggedIn) {
    return {
      ok: false,
      provider: "tailscale",
      reason: "LOGIN_REQUIRED",
      status,
      authUrl: status.authUrl || null,
      message: "Tailscale에 로그인이 필요합니다. PC 작업표시줄(트레이)의 Tailscale 아이콘 또는 `eldo remote login`으로 로그인해 주세요.",
      stop: async () => {},
    };
  }

  const target =
    targetProtocol === "https"
      ? `https+insecure://127.0.0.1:${port}`
      : `http://127.0.0.1:${port}`;

  const serveRes = spawnSync(status.bin, ["serve", "--bg", target], {
    encoding: "utf8",
    timeout: 15000,
    windowsHide: true,
  });

  const combined = `${serveRes.stdout || ""}\n${serveRes.stderr || ""}`.trim();
  const serveEnabled = serveRes.status === 0;
  const adminEnableMatch = /https:\/\/login\.tailscale\.com\/f\/serve[^\s]*/i.exec(combined);

  const httpsBase = status.httpsUrl;
  const directIpUrl = status.ipv4 ? `${targetProtocol}://${status.ipv4}:${port}` : null;
  const primaryUrl = serveEnabled && httpsBase ? httpsBase : directIpUrl || httpsBase;
  const pairSuffix = token ? `/?pair=${encodeURIComponent(token)}` : "/";

  return {
    ok: Boolean(primaryUrl),
    provider: "tailscale",
    serveActive: serveEnabled,
    url: primaryUrl,
    pairUrl: primaryUrl ? `${primaryUrl}${pairSuffix}` : null,
    httpsUrl: httpsBase,
    httpsPairUrl: httpsBase ? `${httpsBase}${pairSuffix}` : null,
    directIpUrl,
    directIpPairUrl: directIpUrl ? `${directIpUrl}${pairSuffix}` : null,
    adminEnableUrl: adminEnableMatch ? adminEnableMatch[0] : null,
    status,
    output: combined,
    stop: async () => {
      if (serveEnabled && status.bin) {
        try {
          spawnSync(status.bin, ["serve", "--https=443", "off"], {
            encoding: "utf8",
            timeout: 8000,
            windowsHide: true,
          });
        } catch {}
      }
    },
  };
}

export function stopTailscaleServe({ bin: customBin = null } = {}) {
  const bin = findTailscaleBin(customBin);
  if (!bin) return { ok: false, error: "Tailscale not installed" };
  const res = spawnSync(bin, ["serve", "reset"], { encoding: "utf8", timeout: 8000, windowsHide: true });
  return { ok: res.status === 0, output: `${res.stdout || ""}${res.stderr || ""}`.trim() };
}

/**
 * Optional Cloudflare Quick Tunnel fallback (`cloudflared tunnel --url http://127.0.0.1:<port>`).
 */
export async function startCloudflareTunnel({ port = 8765, targetProtocol = "http", token = "", timeoutMs = 15000 } = {}) {
  const bin = findCloudflaredBin();
  if (!bin) {
    return {
      ok: false,
      provider: "cloudflare",
      reason: "NOT_INSTALLED",
      message: "cloudflared가 설치되어 있지 않습니다. (`winget install Cloudflare.cloudflared`)",
      stop: async () => {},
    };
  }
  const target = `${targetProtocol}://127.0.0.1:${port}`;
  const args = ["tunnel", "--url", target, "--no-autoupdate"];
  if (targetProtocol === "https") args.push("--no-tls-verify");

  const child = spawn(bin, args, { stdio: ["ignore", "pipe", "pipe"], windowsHide: true });
  let foundUrl = null;
  let logs = "";

  await new Promise((resolveWait) => {
    const timer = setTimeout(resolveWait, timeoutMs);
    const onData = (chunk) => {
      const s = chunk.toString("utf8");
      logs += s;
      const m = /https:\/\/[a-z0-9-]+\.trycloudflare\.com/i.exec(s);
      if (m && !foundUrl) {
        foundUrl = m[0];
        clearTimeout(timer);
        resolveWait();
      }
    };
    child.stdout.on("data", onData);
    child.stderr.on("data", onData);
    child.once("exit", () => {
      clearTimeout(timer);
      resolveWait();
    });
  });

  const pairSuffix = token ? `/?pair=${encodeURIComponent(token)}` : "/";
  return {
    ok: Boolean(foundUrl),
    provider: "cloudflare",
    pid: child.pid || null,
    url: foundUrl,
    pairUrl: foundUrl ? `${foundUrl}${pairSuffix}` : null,
    output: logs.slice(-400),
    stop: async () => {
      try {
        if (child.exitCode === null) child.kill();
      } catch {}
    },
  };
}
