/**
 * Modularized CLI command handlers for `eldo voice` and `eldo calendar`.
 */
import { readFileSync, existsSync } from "node:fs";
import { basename } from "node:path";
import { spawnSync } from "node:child_process";
import { startBrowser } from "../../sdk/eldo-browser.mjs";
import {
  VOICE_BACKEND_SCRIPT,
  resolveVoicePythonBin,
  setupVoiceVenv,
  getVoiceGuardStatus,
  saveVoiceGuardConfig,
  enrollOwnerVoice,
  resetOwnerVoice,
  verifySpeakerVoice,
  listCalendarEvents,
  addCalendarEvent,
  deleteCalendarEvent,
  exportCalendarIcs,
  syncCalendarWithGoogle,
} from "../../sdk/eldo-voice.mjs";
import {
  getGoogleCalendarStatus,
  disconnectGoogleCalendar,
  startGoogleCalendarOAuthFlow,
} from "../../sdk/eldo-gcal.mjs";

export async function runVoiceCommand({ rest, VALUE_FLAGS, hasFlag, flagVal, CLI_CMD, ui }) {
  const { header, sectionHeader, railLine, padRight, ok, amber, gold, goldHi, white, dim, bold } = ui;
  const pos = rest.filter((a, i) => !a.startsWith("-") && !VALUE_FLAGS.has(rest[i - 1]));
  const sub = pos[0] || "status";
  const json = hasFlag("--json");

  if (sub === "setup") {
    const useVenv = !hasFlag("--global-python");
    if (useVenv) {
      console.log(`${gold("❯")} Setting up isolated Python venv (~/.connect-ai/voice-venv) with SpeechBrain ECAPA-TDNN...`);
      const res = setupVoiceVenv({ skipWarmup: hasFlag("--skip-warmup") });
      if (json) {
        console.log(JSON.stringify(res, null, 2));
        return;
      }
      console.log(`${ok("✓")} Isolated venv ready: ${white(res.venvDir)}`);
      console.log(`  Python: ${dim(res.pythonBin)}`);
      return;
    }
    const pyBin = resolveVoicePythonBin();
    const warm = spawnSync(pyBin, [VOICE_BACKEND_SCRIPT, "warmup"], { stdio: "inherit" });
    process.exit(warm.status || 0);
  }

  if (sub === "serve") {
    const host = flagVal("--host") || "127.0.0.1";
    const port = flagVal("--port") || "8766";
    const pyBin = resolveVoicePythonBin();
    console.log(`${ok("✓")} Starting SpeechBrain (ECAPA-TDNN) Voice Guard on http://${host}:${port} (${pyBin}) ...`);
    const srv = spawnSync(pyBin, [VOICE_BACKEND_SCRIPT, "serve", "--host", host, "--port", port], { stdio: "inherit" });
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
    if (json) {
      console.log(JSON.stringify(res, null, 2));
      return;
    }
    console.log(
      res.ok
        ? `${ok("✓")} Owner voiceprint enrolled (${res.model}, samples=${res.sampleCount}, dim=${res.embeddingDim})`
        : `× Enroll failed: ${res.error}`,
    );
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
    if (json) {
      console.log(JSON.stringify(res, null, 2));
      return;
    }
    console.log(
      res.verified
        ? `${ok("✓ VERIFIED")} score=${res.score} >= ${res.threshold}`
        : `${amber("✗ BLOCKED")} score=${res.score} < ${res.threshold} (${res.reason})`,
    );
    return;
  }

  if (sub === "reset") {
    const res = await resetOwnerVoice();
    if (json) {
      console.log(JSON.stringify(res, null, 2));
      return;
    }
    console.log(`${ok("✓")} Owner voiceprint reset.`);
    return;
  }

  if (sub === "config") {
    const patch = {};
    if (flagVal("--threshold")) patch.threshold = Number(flagVal("--threshold"));
    if (hasFlag("--dynamic-challenge")) patch.requireDynamicChallenge = true;
    if (hasFlag("--no-dynamic-challenge")) patch.requireDynamicChallenge = false;
    const cfg = saveVoiceGuardConfig(patch);
    console.log(JSON.stringify(cfg, null, 2));
    return;
  }

  const st = await getVoiceGuardStatus();
  if (json) {
    console.log(JSON.stringify(st, null, 2));
    return;
  }
  header();
  console.log(sectionHeader("ELDO OWNER VOICE GUARD (SPEECHBRAIN ECAPA-TDNN)", { accent: true }));
  console.log(railLine(`${padRight(dim("Engine / Model"), 18)} ${bold(goldHi(st.config.model))}`, { accent: true }));
  console.log(
    railLine(
      `${padRight(dim("SpeechBrain"), 18)} ${st.speechbrainInstalled ? ok("✓ installed") : amber("○ not installed (eldo voice setup)")}${st.venvInstalled ? ok(" (isolated venv)") : ""}`,
      { accent: true },
    ),
  );
  console.log(
    railLine(
      `${padRight(dim("Owner Enrolled"), 18)} ${st.enrolled ? ok(`✓ yes (${st.backend?.owner?.sampleCount || 1} sample)`) : dim("○ not enrolled yet")}`,
      { accent: true },
    ),
  );
  console.log(
    railLine(
      `${padRight(dim("Security Guard"), 18)} ${white(`threshold=${st.config.threshold}`)}  ${dim(`wake=${st.config.requireWakeWord ? "on" : "off"} · 1-time-nonce=${st.config.requireDynamicChallenge ? "on" : "off"}`)}`,
      { accent: true },
    ),
  );
  console.log(
    railLine(
      `${padRight(dim("Gemini Audio"), 18)} ${st.geminiReady ? ok("✓ GEMINI_API_KEY ready") : dim("○ offline Korean parser fallback")}`,
      { accent: true },
    ),
  );
  console.log(
    railLine(
      `${padRight(dim("Google Calendar"), 18)} ${st.googleCalendar?.connected ? ok("✓ OAuth bidirectional sync connected") : dim(`○ local + 1-click link (${CLI_CMD} calendar connect)`)}`,
      { accent: true },
    ),
  );
  console.log(
    railLine(
      `${padRight(dim("FastAPI Service"), 18)} ${st.serviceRunning ? ok(`● ${st.serviceUrl}`) : dim(`○ auto-started with "${CLI_CMD} mobile"`)}`,
      { accent: true },
    ),
  );
  console.log("");
}

export async function runCalendarCommand({ rest, VALUE_FLAGS, hasFlag, flagVal, CLI_CMD, ui }) {
  const { header, sectionHeader, railLine, padRight, ok, gold, goldHi, white, dim, bold } = ui;
  const pos = rest.filter((a, i) => !a.startsWith("-") && !VALUE_FLAGS.has(rest[i - 1]));
  const sub = pos[0] || "list";
  const json = hasFlag("--json");

  if (sub === "connect") {
    const flow = await startGoogleCalendarOAuthFlow({
      clientId: flagVal("--client-id") || undefined,
      clientSecret: flagVal("--client-secret") || undefined,
    });
    console.log(`${gold("❯")} Opening Google Calendar OAuth consent in ELDO Browser...`);
    console.log(`  URL: ${goldHi(flow.authUrl)}`);
    try {
      await startBrowser({ url: flow.authUrl, silent: true });
    } catch {}
    const done = await flow.waitForCompletion();
    if (json) {
      console.log(JSON.stringify(done, null, 2));
      return;
    }
    console.log(`${ok("✓")} Google Calendar bidirectional OAuth sync connected! Run "${CLI_CMD} calendar sync".`);
    return;
  }

  if (sub === "disconnect") {
    const res = disconnectGoogleCalendar();
    console.log(json ? JSON.stringify(res, null, 2) : `${ok("✓")} Disconnected Google Calendar OAuth.`);
    return;
  }

  if (sub === "sync") {
    const res = await syncCalendarWithGoogle();
    if (json) {
      console.log(JSON.stringify(res, null, 2));
      return;
    }
    if (!res.ok) {
      console.log(`ℹ️ ${res.error}`);
      return;
    }
    console.log(`${ok("✓")} Google Calendar synced (pulled=${res.pulled}, updated=${res.updated}, pushed=${res.pushed}, total=${res.total}).`);
    return;
  }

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
    if (json) {
      console.log(JSON.stringify(res, null, 2));
      return;
    }
    console.log(`${ok("✓")} Added event: ${bold(white(res.event.title))} (${res.event.date}${res.event.startTime ? ` ${res.event.startTime}` : ""})`);
    console.log(`  Google Calendar: ${gold(res.event.googleCalendarUrl)}`);
    return;
  }

  if (sub === "delete" || sub === "rm" || sub === "remove") {
    const q = pos.slice(1).join(" ").trim();
    const res = deleteCalendarEvent(q, { date: flagVal("--date") || "" });
    if (json) {
      console.log(JSON.stringify(res, null, 2));
      return;
    }
    console.log(res.deletedCount > 0 ? `${ok("✓")} Deleted ${res.deletedCount} event(s).` : "No matching event found.");
    return;
  }

  if (sub === "export") {
    process.stdout.write(exportCalendarIcs());
    return;
  }

  const gcal = getGoogleCalendarStatus();
  const res = listCalendarEvents({ date: flagVal("--date") || "", query: pos[0] === "list" ? pos.slice(1).join(" ") : "" });
  if (json) {
    console.log(JSON.stringify({ ...res, googleCalendar: gcal }, null, 2));
    return;
  }
  header();
  console.log(sectionHeader(`ELDO CALENDAR (${res.count} EVENTS · Google: ${gcal.connected ? "Connected" : "Local"})`, { accent: true }));
  if (!res.events.length) {
    console.log(railLine(dim(`No events yet. Add one with: ${CLI_CMD} calendar add "팀 미팅" --time 15:00`), { accent: true }));
  } else {
    for (const e of res.events) {
      const syncTag = e.googleEventId ? ok(" [G-Sync]") : "";
      console.log(railLine(`${goldHi(e.date)} ${padRight(dim(e.startTime || "all-day"), 8)} ${bold(white(e.title))}${syncTag} ${dim(`[${e.id}]`)}`, { accent: true }));
    }
  }
  console.log("");
}
