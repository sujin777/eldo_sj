/**
 * ELDO · 작업지시 (Side Panel & Full Tab)
 * - PC real-time WAV voice capture (`getUserMedia` -> 16kHz PCM WAV -> Gemini Audio / SpeechBrain)
 *   Works 100% natively inside ELDO (ungoogled-chromium) on Windows/macOS without Google Speech API dependency!
 * - Direct text task instructions with local ELDO Assistant + Calendar backend (`http://127.0.0.1:8765`)
 *   and seamless built-in Chrome tab/storage fallback when the local server is stopped.
 */
const SERVER_BASE = "http://127.0.0.1:8765";
const EXT_HEADERS = {
  "content-type": "application/json",
  "x-eldo-extension": "eldo-command-panel",
};

let serverOnline = false;
let pcRec = null;

function esc(s) {
  return String(s ?? "").replace(/[&<>"']/g, (m) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[m]));
}

function appendLog(role, text, isErr = false) {
  const box = document.getElementById("cmdLog");
  const div = document.createElement("div");
  div.className = "msg " + (role === "user" ? "user" : "bot") + (isErr ? " err" : "");
  div.textContent = text;
  box.appendChild(div);
  box.scrollTop = box.scrollHeight;
}

async function serverFetch(path, opts = {}) {
  const res = await fetch(SERVER_BASE + path, {
    ...opts,
    headers: { ...EXT_HEADERS, ...(opts.headers || {}) },
  });
  const data = await res.json().catch(() => ({}));
  return { status: res.status, ok: res.ok, data };
}

async function checkServerStatus() {
  const badge = document.getElementById("serverBadge");
  try {
    const r = await fetch(SERVER_BASE + "/api/health", { signal: AbortSignal.timeout(1500) });
    if (r.ok) {
      serverOnline = true;
      badge.textContent = "● 비서 서버 연결됨";
      badge.className = "pill on";
      return true;
    }
  } catch {}
  serverOnline = false;
  badge.textContent = "○ 브라우저 단독 모드";
  badge.className = "pill";
  return false;
}

async function refreshActiveTabHint() {
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    const el = document.getElementById("activeTabHint");
    if (el && tab?.title) el.textContent = "현재 탭: " + tab.title.slice(0, 22);
  } catch {}
}

/* ---------------- Built-in Browser Tab Action Handler (works even if local server is OFF) ---------------- */

function tryLocalBrowserAction(text) {
  const t = String(text || "").trim();
  const urlMatch = /(https?:\/\/[^\s]+)/i.exec(t);
  if (urlMatch && /열어|이동|접속|가줘|open|go/i.test(t)) {
    chrome.tabs.create({ url: urlMatch[1] });
    return `🌐 ELDO 브라우저에서 ${urlMatch[1]} 페이지를 열었습니다.`;
  }
  const shortcuts = [
    [/유튜브|youtube/i, "https://www.youtube.com/", "YouTube"],
    [/구글\s*캘린더|캘린더\s*열|google\s*calendar/i, "https://calendar.google.com/", "Google 캘린더"],
    [/네이버\s*블로그/i, "https://section.blog.naver.com/", "네이버 블로그"],
    [/네이버|naver/i, "https://www.naver.com/", "네이버"],
    [/지메일|gmail|메일/i, "https://mail.google.com/", "Gmail"],
    [/구글\s*문서|docs/i, "https://docs.google.com/", "Google Docs"],
    [/쿠팡|coupang/i, "https://www.coupang.com/", "쿠팡"],
    [/인스타|instagram/i, "https://www.instagram.com/", "Instagram"],
    [/쓰레드|threads/i, "https://www.threads.net/", "Threads"],
    [/깃허브|github/i, "https://github.com/sujin777/eldo_sj", "GitHub (eldo_sj)"],
  ];
  if (/열어|켜줘|이동|접속|보여줘|open/i.test(t) && !/북마크|일정|상태|기억/i.test(t)) {
    for (const [re, url, label] of shortcuts) {
      if (re.test(t)) {
        chrome.tabs.create({ url });
        return `🌐 ${label} 페이지를 새 탭으로 열었습니다.`;
      }
    }
  }
  const searchMatch = /(?:구글|네이버)?(?:에서)?\s*(.+?)\s*(?:검색해\s*줘|검색해줘|검색|찾아줘)/i.exec(t);
  if (searchMatch && !/북마크|기억|일정/i.test(t)) {
    const q = searchMatch[1].trim();
    if (q) {
      const isNaver = /네이버/i.test(t);
      const url = isNaver
        ? `https://search.naver.com/search.naver?query=${encodeURIComponent(q)}`
        : `https://www.google.com/search?q=${encodeURIComponent(q)}`;
      chrome.tabs.create({ url });
      return `🔍 ${isNaver ? "네이버" : "Google"}에서 "${q}" 검색 결과를 열었습니다.`;
    }
  }
  return null;
}

/* ---------------- Execute Text Task Command ---------------- */

async function executeTextCommand(rawText) {
  const text = String(rawText || "").trim();
  if (!text) return;
  appendLog("user", text);

  // Instant browser tab actions (open site / search) work immediately right inside ELDO
  const localReply = tryLocalBrowserAction(text);
  if (localReply) {
    appendLog("bot", localReply);
    return;
  }

  const online = await checkServerStatus();
  if (!online) {
    appendLog(
      "bot",
      "ℹ️ 현재 로컬 AI 비서 서버(127.0.0.1:8765)가 꺼져 있어 브라우저 열기/검색만 바로 동작합니다.\n일정 등록·기억·AI 비서 대화를 쓰려면 PC에서 `Run.bat` 또는 `eldo mobile`을 실행해 주세요.",
      true,
    );
    return;
  }

  try {
    const { ok, data } = await serverFetch("/api/chat", {
      method: "POST",
      body: JSON.stringify({ topic: "eldo-command", message: text }),
    });
    if (ok && data?.reply) {
      appendLog("bot", data.reply);
      await loadMiniCalendar();
    } else {
      appendLog("bot", "⚠️ 실행 오류: " + (data?.error || "알 수 없는 오류"), true);
    }
  } catch (err) {
    appendLog("bot", "⚠️ 서버 통신 오류: " + err.message, true);
  }
}

/* ---------------- PC Microphone -> 16kHz Mono PCM WAV Capture ---------------- */

function downsampleTo16k(float32Buf, inputRate) {
  const targetRate = 16000;
  if (inputRate === targetRate) return float32Buf;
  const ratio = inputRate / targetRate;
  const newLen = Math.max(1, Math.round(float32Buf.length / ratio));
  const out = new Float32Array(newLen);
  for (let i = 0; i < newLen; i++) {
    const pos = i * ratio;
    const idx = Math.floor(pos);
    const frac = pos - idx;
    const s0 = float32Buf[idx] || 0;
    const s1 = float32Buf[Math.min(idx + 1, float32Buf.length - 1)] || 0;
    out[i] = s0 + (s1 - s0) * frac;
  }
  return out;
}

function encodeWavBase64(samples, sampleRate = 16000) {
  const numBytes = samples.length * 2;
  const buf = new ArrayBuffer(44 + numBytes);
  const view = new DataView(buf);
  const writeStr = (off, str) => {
    for (let i = 0; i < str.length; i++) view.setUint8(off + i, str.charCodeAt(i));
  };
  writeStr(0, "RIFF");
  view.setUint32(4, 36 + numBytes, true);
  writeStr(8, "WAVE");
  writeStr(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeStr(36, "data");
  view.setUint32(40, numBytes, true);
  let offset = 44;
  for (let i = 0; i < samples.length; i++, offset += 2) {
    const s = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(offset, s < 0 ? s * 0x8000 : s * 0x7fff, true);
  }
  const bytes = new Uint8Array(buf);
  let bin = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    bin += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
  }
  return btoa(bin);
}

async function togglePcVoiceCommand() {
  const btn = document.getElementById("pcVoiceBtn");
  const statusEl = document.getElementById("pcVoiceStatus");
  const bar = document.getElementById("pcMicBar");

  // Stop & send captured PC audio
  if (pcRec) {
    const rec = pcRec;
    pcRec = null;
    btn.classList.remove("recording");
    btn.textContent = "🎙️ 눌러서 PC 마이크로 작업 지시하기";
    statusEl.textContent = "🔍 PC 음성 인식 및 작업 실행 중...";
    bar.style.width = "0%";

    try {
      if (rec.speechRec) rec.speechRec.stop();
    } catch {}
    try {
      rec.proc.disconnect();
      rec.source.disconnect();
    } catch {}
    rec.stream.getTracks().forEach((t) => t.stop());
    const sr = rec.ctx.sampleRate || 44100;
    try {
      await rec.ctx.close();
    } catch {}

    const total = rec.chunks.reduce((a, c) => a + c.length, 0);
    const merged = new Float32Array(total);
    let pos = 0;
    for (const c of rec.chunks) {
      merged.set(c, pos);
      pos += c.length;
    }
    const pcm16k = downsampleTo16k(merged, sr);
    const dur = +(pcm16k.length / 16000).toFixed(2);
    const audioBase64 = encodeWavBase64(pcm16k, 16000);
    const requireSpeakerVerify = Boolean(document.getElementById("speakerVerifyToggle").checked);

    const online = await checkServerStatus();
    if (!online) {
      if (rec.captionHint) {
        statusEl.textContent = `인식됨: "${rec.captionHint}"`;
        await executeTextCommand(rec.captionHint);
      } else {
        statusEl.textContent = "⚠️ PC 음성인식 서버(127.0.0.1:8765)가 꺼져 있습니다. `Run.bat` 또는 `eldo mobile`을 먼저 켜 주세요.";
        appendLog("bot", "⚠️ PC 음성인식(Gemini 오디오/SpeechBrain)을 쓰려면 `Run.bat` 또는 `eldo mobile`을 실행해 주세요.", true);
      }
      return;
    }

    try {
      const { ok, data } = await serverFetch("/api/voice/pc-command", {
        method: "POST",
        body: JSON.stringify({
          audioBase64,
          transcriptHint: rec.captionHint || "",
          requireSpeakerVerify,
          topic: "eldo-command",
        }),
      });
      if (data?.transcript) {
        appendLog("user", `🎙️ "${data.transcript}"`);
        // Also execute direct browser open/search actions if the spoken command asks to open a site
        const quickBrowser = tryLocalBrowserAction(data.transcript);
        if (quickBrowser && data.intent === "assistant_command") {
          appendLog("bot", quickBrowser);
          statusEl.textContent = `✅ PC 음성 지시 완료 (${dur}초)`;
          return;
        }
      }
      if (ok && !data?.blocked) {
        appendLog("bot", data?.reply || "✅ 음성 지시를 실행했습니다.");
        statusEl.textContent = `✅ 인식 완료 (${dur}초${requireSpeakerVerify ? " · 본인 인증 통과" : ""})`;
        await loadMiniCalendar();
      } else {
        appendLog("bot", data?.reply || data?.error || "🚫 음성 명령이 차단되었습니다.", true);
        statusEl.textContent = `🚫 ${data?.stage || "차단됨"}`;
      }
    } catch (err) {
      statusEl.textContent = "⚠️ 음성 전송 오류: " + err.message;
      appendLog("bot", "⚠️ 음성 전송 오류: " + err.message, true);
    }
    return;
  }

  // Start capturing from PC microphone
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    const ctx = new AudioCtx();
    const source = ctx.createMediaStreamSource(stream);
    const proc = ctx.createScriptProcessor(4096, 1, 1);
    const chunks = [];
    let captionHint = "";
    let speechRec = null;

    // Optional live caption preview when Web Speech API is supported
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (SR) {
      try {
        speechRec = new SR();
        speechRec.lang = "ko-KR";
        speechRec.continuous = true;
        speechRec.interimResults = true;
        speechRec.onresult = (ev) => {
          captionHint = Array.from(ev.results).map((r) => r[0]?.transcript || "").join(" ").trim();
          if (captionHint) statusEl.textContent = "🎙️ 듣는 중: " + captionHint;
        };
        speechRec.start();
      } catch {}
    }

    proc.onaudioprocess = (ev) => {
      const ch = ev.inputBuffer.getChannelData(0);
      chunks.push(new Float32Array(ch));
      let sum = 0;
      for (let i = 0; i < ch.length; i++) sum += ch[i] * ch[i];
      bar.style.width = Math.min(100, Math.round(Math.sqrt(sum / ch.length) * 360)) + "%";
    };
    source.connect(proc);
    proc.connect(ctx.destination);

    pcRec = { stream, ctx, source, proc, chunks, speechRec, get captionHint() { return captionHint; } };
    btn.classList.add("recording");
    btn.textContent = "⏹️ 말씀 끝나면 클릭 (음성 지시 실행)";
    statusEl.textContent = "🎙️ PC 마이크 녹음 중... 말씀 후 버튼을 다시 누르세요.";
  } catch (err) {
    statusEl.textContent =
      "⚠️ 마이크 권한을 허용해 주세요. 사이드 패널에서 권한 창이 안 뜨면 오른쪽 위 '새 탭 ↗' 버튼을 눌러 1회 허용해 주세요. (" +
      err.message +
      ")";
  }
}

/* ---------------- Mini Calendar Review ---------------- */

async function loadMiniCalendar() {
  const el = document.getElementById("miniCalList");
  const online = await checkServerStatus();
  if (!online) {
    el.innerHTML = '<div class="sub">로컬 비서 서버(Run.bat / eldo mobile)가 켜지면 등록·수정된 일정이 여기에 표시됩니다.</div>';
    return;
  }
  try {
    const { ok, data } = await serverFetch("/api/calendar", { method: "GET" });
    const events = ok && Array.isArray(data?.events) ? data.events : [];
    if (!events.length) {
      el.innerHTML = '<div class="sub">등록된 일정이 없습니다. 위에서 음성이나 텍스트로 일정을 등록해 보세요!</div>';
      return;
    }
    el.innerHTML = events
      .slice(0, 8)
      .map(
        (e) =>
          '<div class="item"><div style="min-width:0;flex:1;"><div><strong>' +
          esc(e.title) +
          "</strong>" +
          (e.updatedAt ? ' <span class="pill on" style="font-size:10px;">수정됨</span>' : "") +
          '</div><div class="sub">📅 ' +
          esc(e.date) +
          (e.startTime ? " " + esc(e.startTime) : "") +
          (e.location ? " · " + esc(e.location) : "") +
          '</div></div><button class="sec sm" data-gurl="' +
          esc(e.googleCalendarUrl) +
          '">↗</button></div>',
      )
      .join("");
    for (const btn of el.querySelectorAll("button[data-gurl]")) {
      btn.addEventListener("click", () => chrome.tabs.create({ url: btn.dataset.gurl }));
    }
  } catch {
    el.innerHTML = '<div class="sub">일정 불러오기 실패</div>';
  }
}

/* ---------------- Wire Events ---------------- */

document.getElementById("pcVoiceBtn").addEventListener("click", togglePcVoiceCommand);
document.getElementById("speakerVerifyToggle").addEventListener("change", (e) => {
  document.getElementById("voiceModeLabel").textContent = e.target.checked
    ? "SpeechBrain 본인 목소리 인증"
    : "Gemini 오디오 직접 인식";
});
document.getElementById("sendCmdBtn").addEventListener("click", () => {
  const inp = document.getElementById("cmdInput");
  const val = inp.value;
  inp.value = "";
  executeTextCommand(val);
});
document.getElementById("cmdInput").addEventListener("keydown", (e) => {
  if (e.key === "Enter") {
    const val = e.target.value;
    e.target.value = "";
    executeTextCommand(val);
  }
});
for (const chip of document.querySelectorAll(".chip[data-cmd]")) {
  chip.addEventListener("click", () => executeTextCommand(chip.dataset.cmd));
}
document.getElementById("clipCurrentTabBtn").addEventListener("click", async () => {
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (tab?.url) {
      await executeTextCommand(`기억해: ${tab.title || "웹페이지"} (${tab.url})`);
    }
  } catch {}
});
document.getElementById("clearLogBtn").addEventListener("click", () => {
  document.getElementById("cmdLog").innerHTML = "";
});
document.getElementById("refreshCalBtn").addEventListener("click", loadMiniCalendar);
document.getElementById("openSpaceHeaderBtn").addEventListener("click", () => {
  chrome.runtime.sendMessage({ type: "ELDO_OPEN_SPACE_HUB" }).catch(() => {
    chrome.tabs.create({ url: chrome.runtime.getURL("open-space.html") });
  });
});
document.getElementById("openFullBtn").addEventListener("click", () => {
  chrome.tabs.create({ url: SERVER_BASE + "/" });
});
document.getElementById("openCalFullBtn").addEventListener("click", () => {
  chrome.tabs.create({ url: SERVER_BASE + "/#calendar" });
});
document.getElementById("openTabVoiceBtn").addEventListener("click", () => {
  chrome.tabs.create({ url: chrome.runtime.getURL("command-panel.html") });
});

(async () => {
  await checkServerStatus();
  await refreshActiveTabHint();
  await loadMiniCalendar();
  setInterval(checkServerStatus, 8000);
})();
