/**
 * Modularized CLI command handler for `eldo remote` (Tailscale private HTTPS remote access).
 */
import { spawnSync } from "node:child_process";
import {
  getTailscaleStatus,
  installTailscale,
  startTailscaleServe,
  stopTailscaleServe,
} from "../../sdk/eldo-tunnel.mjs";

export async function runRemoteCommand({ rest, VALUE_FLAGS, hasFlag, flagVal, CLI_CMD, ui }) {
  const { header, sectionHeader, railLine, padRight, ok, amber, gold, goldHi, white, soft, dim, bold } = ui;
  const pos = rest.filter((a, i) => !a.startsWith("-") && !VALUE_FLAGS.has(rest[i - 1]));
  const sub = pos[0] || "status";
  const json = hasFlag("--json");

  if (sub === "setup" || sub === "install") {
    console.log(`${gold("❯")} Installing Tailscale for private HTTPS remote access (home PC ↔ office/LTE smartphone)...`);
    const res = installTailscale();
    if (json) {
      console.log(JSON.stringify(res, null, 2));
      return;
    }
    if (res.ok) {
      console.log(`${ok("✓")} Tailscale is installed (${res.bin || "tailscale"}).`);
      console.log(`  Next: Sign in once in the Tailscale app (PC & Smartphone with same account), then run:`);
      console.log(`  ${bold(goldHi(`${CLI_CMD} mobile --tailscale`))}`);
    } else {
      console.log(`${amber("!")} Automatic install did not finish. Download from: https://tailscale.com/download`);
    }
    return;
  }

  if (sub === "login" || sub === "up") {
    const st = getTailscaleStatus();
    if (!st.installed) {
      console.error(`Tailscale is not installed. Run "${CLI_CMD} remote setup" first.`);
      process.exit(1);
    }
    console.log(`${gold("❯")} Opening Tailscale sign-in (HITL: complete login yourself in browser)...`);
    const r = spawnSync(st.bin, ["login"], { stdio: "inherit" });
    process.exit(r.status || 0);
  }

  if (sub === "connect" || sub === "serve" || sub === "on") {
    const port = Number(flagVal("--port")) || 8765;
    const res = startTailscaleServe({ port, targetProtocol: hasFlag("--https") ? "https" : "http" });
    if (json) {
      console.log(JSON.stringify({ ...res, stop: undefined }, null, 2));
      return;
    }
    if (!res.ok) {
      console.log(`${amber("!")} ${res.message || "Could not start Tailscale serve."}`);
      if (res.adminEnableUrl) console.log(`  Enable Serve here: ${goldHi(res.adminEnableUrl)}`);
      return;
    }
    console.log(`${ok("✓")} Tailscale remote access ready!`);
    console.log(`  Remote HTTPS URL: ${bold(ok(res.url))}`);
    if (res.adminEnableUrl) {
      console.log(`  ${amber("Tip")}: Enable trusted HTTPS Serve once at: ${goldHi(res.adminEnableUrl)}`);
    }
    return;
  }

  if (sub === "off" || sub === "stop" || sub === "reset") {
    const res = stopTailscaleServe();
    if (json) {
      console.log(JSON.stringify(res, null, 2));
      return;
    }
    console.log(res.ok ? `${ok("✓")} Tailscale serve disabled.` : `${amber("!")} ${res.error || res.output}`);
    return;
  }

  const st = getTailscaleStatus();
  if (json) {
    console.log(JSON.stringify(st, null, 2));
    return;
  }

  header();
  console.log(sectionHeader("ELDO REMOTE ACCESS (TAILSCALE PRIVATE HTTPS VPN)", { accent: true }));
  console.log(railLine(`${padRight(dim("Tailscale"), 18)} ${st.installed ? ok(`✓ installed (${st.bin})`) : amber(`○ not installed (${CLI_CMD} remote setup)`)}`, { accent: true }));
  console.log(railLine(`${padRight(dim("State"), 18)} ${st.loggedIn ? ok(`● ${st.backendState}`) : amber(`○ ${st.backendState}`)}`, { accent: true }));
  if (st.dnsName) {
    console.log(railLine(`${padRight(dim("MagicDNS HTTPS"), 18)} ${bold(ok(st.httpsUrl))}`, { accent: true }));
  }
  if (st.ipv4) {
    console.log(railLine(`${padRight(dim("Tailscale IP"), 18)} ${white(st.ipv4)}`, { accent: true }));
  }
  console.log(railLine("", { accent: true }));
  console.log(railLine(soft(`집 PC를 켜두고 회사·외부(LTE/5G) 스마트폰에서 접속하려면:`), { accent: true }));
  console.log(railLine(`${gold("❯")} ${bold(goldHi(`${CLI_CMD} mobile --tailscale`))}`, { accent: true }));
  console.log("");
}
