let currentTopic = "general";
let activeRec = null;
let currentChallenge = null;
let dynamicChallengeEnabled = false;
let cachedCalendarEvents = [];
let editingCalId = null;

function callAssistantNow() {
  switchTab("chat");
  const inp = document.getElementById("chatInput");
  if (inp) {
    inp.focus();
    inp.scrollIntoView({ behavior: "smooth", block: "center" });
  }
}

async function openCalendarReview() {
  switchTab("voice");
  await checkCalendarChanges();
  const card = document.getElementById("calendarCard");
  if (card) card.scrollIntoView({ behavior: "smooth", block: "start" });
}

function openVoiceNow() {
  switchTab("voice");
  const btn = document.getElementById("cmdVoiceBtn");
  if (btn) btn.scrollIntoView({ behavior: "smooth", block: "center" });
}

async function api(path, opts = {}) {
  const res = await fetch(path, {
    headers: { "content-type": "application/json" },
    credentials: "same-origin",
    ...opts,
  });
  if (res.status === 401) {
    document.getElementById("pairGate").classList.add("show");
    throw new Error("PAIR_REQUIRED");
  }
  return res.json();
}

async function submitPair() {
  const code = document.getElementById("pinInput").value.trim();
  const res = await fetch("/api/pair", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ code }),
    credentials: "same-origin",
  });
  if (res.ok) {
    document.getElementById("pairGate").classList.remove("show");
    document.getElementById("pairErr").textContent = "";
    await refreshAll();
  } else {
    document.getElementById("pairErr").textContent = "PIN 또는 토큰이 올바르지 않습니다.";
  }
}

function switchTab(id, btn) {
  document.querySelectorAll(".panel").forEach((p) => p.classList.remove("active"));
  document.getElementById("tab-" + id).classList.add("active");
  document.querySelectorAll("nav button").forEach((b) => b.classList.remove("active"));
  const targetBtn = btn || document.querySelector('nav button[data-tab="' + id + '"]');
  if (targetBtn) targetBtn.classList.add("active");
  if (id === "voice") loadVoiceAndCalendar();
  if (id === "browser") {
    loadBookmarks();
    loadAuthAndProfiles();
  }
  if (id === "memory") loadMemoryAndConfig();
  if (id === "approvals") loadStatus();
}

async function loadStatus() {
  try {
    const s = await api("/api/status");
    const b = document.getElementById("browserBadge");
    if (s.browser?.reachable) {
      b.textContent = "● ELDO 연결됨 (" + (s.browser.mode || "ext") + ")";
      b.className = "pill ok";
    } else {
      b.textContent = "○ ELDO 꺼짐";
      b.className = "pill";
    }
    const apEl = document.getElementById("approvalList");
    const list = s.approvals || [];
    if (!list.length) {
      apEl.innerHTML = '<div class="sub">현재 승인 대기 중인 작업이 없습니다.</div>';
    } else {
      apEl.innerHTML = list
        .map(
          (a) =>
            '<div class="item"><div><div>' +
            esc(a.reason || a.id) +
            '</div><div class="sub">' +
            esc(a.id) +
            '</div></div><div class="row"><button class="sm" onclick="ansApproval(\'' +
            esc(a.id) +
            '\', true)">승인</button><button class="danger sm" onclick="ansApproval(\'' +
            esc(a.id) +
            '\', false)">거절</button></div></div>',
        )
        .join("");
    }
  } catch {}
}

async function ansApproval(id, ok) {
  await api("/api/approvals", { method: "POST", body: JSON.stringify({ id, ok }) });
  await loadStatus();
}

async function loadTopicsAndChat() {
  const t = await api("/api/topics");
  const sel = document.getElementById("topicSelect");
  sel.innerHTML = t.topics
    .map(
      (x) =>
        '<option value="' +
        esc(x.topic) +
        '"' +
        (x.topic === currentTopic ? " selected" : "") +
        ">" +
        esc(x.topic) +
        " (" +
        x.messageCount +
        ")</option>",
    )
    .join("");
  sel.onchange = () => {
    currentTopic = sel.value;
    loadMessages();
  };
  await loadMessages();
}

async function newTopic() {
  const name = prompt("새 토픽 이름 (영문/숫자):", "topic-" + Date.now().toString().slice(-4));
  if (!name) return;
  currentTopic = name.trim();
  await sendChat("안녕!");
}

async function loadMessages() {
  const d = await api("/api/session?topic=" + encodeURIComponent(currentTopic));
  const box = document.getElementById("chatMsgs");
  if (!d.messages.length) {
    box.innerHTML =
      '<div class="msg assistant">안녕하세요! 스마트폰에서 PC의 ELDO 브라우저와 AI 비서를 바로 제어할 수 있어요. 위 빠른 버튼을 눌러 시작해 보세요.</div>';
    return;
  }
  box.innerHTML = d.messages
    .map((m) => '<div class="msg ' + (m.role === "user" ? "user" : "assistant") + '">' + esc(m.content) + "</div>")
    .join("");
  box.scrollTop = box.scrollHeight;
}

function quickAsk(text) {
  document.getElementById("chatInput").value = text;
  sendChat();
}

async function sendChat(override) {
  const inp = document.getElementById("chatInput");
  const message = (override !== undefined ? override : inp.value).trim();
  if (!message) return;
  inp.value = "";
  const box = document.getElementById("chatMsgs");
  box.innerHTML += '<div class="msg user">' + esc(message) + "</div>";
  await api("/api/chat", { method: "POST", body: JSON.stringify({ topic: currentTopic, message }) });
  await loadTopicsAndChat();
}

async function openInEldo(mobile) {
  const url = document.getElementById("openUrl").value.trim() || "https://www.youtube.com";
  await api("/api/browser/open", { method: "POST", body: JSON.stringify({ url, mobile }) });
  await loadStatus();
}

async function stopEldo() {
  await api("/api/browser/stop", { method: "POST", body: "{}" });
  await loadStatus();
}

async function loadBookmarks() {
  const q = document.getElementById("bmQuery").value.trim();
  const r = await api("/api/bookmarks?q=" + encodeURIComponent(q));
  const el = document.getElementById("bmList");
  if (!r.items.length) {
    el.innerHTML = '<div class="sub">검색된 북마크가 없습니다.</div>';
    return;
  }
  el.innerHTML = r.items
    .map(
      (b) =>
        '<div class="item"><div style="min-width:0;flex:1;"><div>' +
        esc(b.name) +
        '</div><div class="sub">' +
        esc(b.url) +
        '</div></div><button class="sec sm" onclick="openBm(\'' +
        esc(b.url) +
        '\')">열기</button></div>',
    )
    .join("");
}

async function openBm(url) {
  document.getElementById("openUrl").value = url;
  await openInEldo(false);
}

async function loadAuthAndProfiles() {
  const [auth, prof] = await Promise.all([api("/api/auth"), api("/api/profiles")]);
  const gEl = document.getElementById("googleEmailDisplay");
  const gSub = document.getElementById("googleAcctSub");
  if (auth.googleAccount?.email) {
    gEl.textContent = "✅ " + auth.googleAccount.email;
    gSub.textContent = auth.googleAccount.email;
  } else {
    gEl.textContent = "미로그인 (로그인 후 이메일 확인을 눌러주세요)";
    gSub.textContent = "myaccount.google.com";
  }
  document.getElementById("profileList").innerHTML = prof.profiles
    .map(
      (p) =>
        '<button class="' +
        (p.active ? "" : "sec ") +
        'sm" onclick="switchProf(\'' +
        esc(p.name) +
        "')\">" +
        esc(p.name) +
        " (" +
        p.bookmarksCount +
        ")</button>",
    )
    .join("");
  document.getElementById("authList").innerHTML = auth.services
    .map(
      (s) =>
        '<div class="item"><div>' +
        (s.status === "logged_in" ? "✅ " : "⚪ ") +
        esc(s.nameKo) +
        '<div class="sub">' +
        esc(s.email || s.status) +
        '</div></div><button class="sec sm" onclick="loginSvc(\'' +
        esc(s.id) +
        '\')">로그인 열기</button></div>',
    )
    .join("");
}

async function refreshGoogleEmail() {
  document.getElementById("googleEmailDisplay").textContent = "ELDO에서 확인 중...";
  await api("/api/google/refresh", { method: "POST", body: "{}" });
  await loadAuthAndProfiles();
}

async function switchProf(name) {
  await api("/api/profiles/use", { method: "POST", body: JSON.stringify({ name }) });
  await loadAuthAndProfiles();
  await loadBookmarks();
}

async function loginSvc(id) {
  await api("/api/login", { method: "POST", body: JSON.stringify({ service: id }) });
  await loadStatus();
}

async function loadMemoryAndConfig() {
  const [mem, cfg, tools] = await Promise.all([api("/api/memory"), api("/api/config"), api("/api/tools")]);
  document.getElementById("memList").innerHTML = mem.matches.length
    ? mem.matches.map((l) => '<div class="item"><div>' + esc(l) + "</div></div>").join("")
    : '<div class="sub">저장된 장기 기억이 없습니다.</div>';
  document.getElementById("cfgProvider").value = cfg.provider || "offline";
  document.getElementById("cfgModel").value = cfg.model || "";
  document.getElementById("cfgBaseUrl").value = cfg.baseUrl || "";
  document.getElementById("toolList").innerHTML = tools.tools
    .map(
      (t) =>
        '<div class="item"><div><strong>' +
        esc(t.name) +
        '</strong> <span class="sub">(' +
        esc(t.source) +
        ')</span><div class="sub">' +
        esc(t.description) +
        "</div></div></div>",
    )
    .join("");
}

async function saveMem() {
  const note = document.getElementById("memInput").value.trim();
  if (!note) return;
  document.getElementById("memInput").value = "";
  await api("/api/memory", { method: "POST", body: JSON.stringify({ note }) });
  await loadMemoryAndConfig();
}

async function saveCfg() {
  await api("/api/config", {
    method: "POST",
    body: JSON.stringify({
      provider: document.getElementById("cfgProvider").value,
      model: document.getElementById("cfgModel").value.trim(),
      baseUrl: document.getElementById("cfgBaseUrl").value.trim(),
    }),
  });
  alert("모델 설정이 저장되었습니다.");
}

function esc(s) {
  return String(s ?? "").replace(/[&<>"']/g, (m) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[m]));
}

/* ---------------- AudioWorklet + Energy-Based VAD -> 16kHz Mono WAV ---------------- */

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

/** Client-side Energy-Based VAD: trim leading/trailing silence before SpeechBrain embedding. */
function trimSilencePcm(samples, sampleRate = 16000) {
  const frameLen = Math.floor(sampleRate * 0.03); // 30ms frames
  const numFrames = Math.floor(samples.length / frameLen);
  if (numFrames < 6) return samples;
  let peakRms = 0;
  const rmsArr = new Float32Array(numFrames);
  for (let f = 0; f < numFrames; f++) {
    let sum = 0;
    const start = f * frameLen;
    for (let i = 0; i < frameLen; i++) {
      const v = samples[start + i];
      sum += v * v;
    }
    const r = Math.sqrt(sum / frameLen);
    rmsArr[f] = r;
    if (r > peakRms) peakRms = r;
  }
  if (peakRms < 0.002) return samples;
  const thresh = Math.max(0.004, peakRms * 0.1);
  let first = -1;
  let last = -1;
  for (let f = 0; f < numFrames; f++) {
    if (rmsArr[f] >= thresh) {
      if (first === -1) first = f;
      last = f;
    }
  }
  if (first === -1) return samples;
  const pad = 4; // 120ms pad
  const sIdx = Math.max(0, (first - pad) * frameLen);
  const eIdx = Math.min(samples.length, (last + 1 + pad) * frameLen);
  const trimmed = samples.subarray(sIdx, eIdx);
  return trimmed.length >= sampleRate * 0.4 ? trimmed : samples;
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

async function startWavCapture({ withCaptionHint = false, onCaption = null } = {}) {
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    throw new Error(
      "마이크 녹음은 HTTPS 또는 localhost에서만 허용됩니다. PC에서 `eldo mobile --https`로 실행 후 https:// 주소로 접속해 주세요.",
    );
  }
  const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
  const AudioCtx = window.AudioContext || window.webkitAudioContext;
  const ctx = new AudioCtx();
  const source = ctx.createMediaStreamSource(stream);
  const chunks = [];
  let caption = "";
  let speechRec = null;
  const levelEl = document.getElementById("micLevelBar");

  let captureMode = "AudioWorklet";
  let workletNode = null;
  let legacyProc = null;

  if (ctx.audioWorklet && typeof AudioWorkletNode !== "undefined") {
    try {
      await ctx.audioWorklet.addModule("/assets/pcm-worklet.js");
      workletNode = new AudioWorkletNode(ctx, "eldo-pcm-recorder");
      workletNode.port.onmessage = (ev) => {
        if (ev.data?.samples) chunks.push(ev.data.samples);
        if (levelEl && typeof ev.data?.rms === "number") {
          levelEl.style.width = Math.min(100, Math.round(ev.data.rms * 360)) + "%";
        }
      };
      source.connect(workletNode);
      workletNode.connect(ctx.destination);
    } catch {
      captureMode = "ScriptProcessor";
    }
  } else {
    captureMode = "ScriptProcessor";
  }

  if (!workletNode) {
    legacyProc = ctx.createScriptProcessor(4096, 1, 1);
    legacyProc.onaudioprocess = (ev) => {
      const data = ev.inputBuffer.getChannelData(0);
      chunks.push(new Float32Array(data));
      let sum = 0;
      for (let i = 0; i < data.length; i++) sum += data[i] * data[i];
      if (levelEl) levelEl.style.width = Math.min(100, Math.round(Math.sqrt(sum / data.length) * 360)) + "%";
    };
    source.connect(legacyProc);
    legacyProc.connect(ctx.destination);
  }

  if (withCaptionHint) {
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (SR) {
      try {
        speechRec = new SR();
        speechRec.lang = "ko-KR";
        speechRec.continuous = true;
        speechRec.interimResults = true;
        speechRec.onresult = (ev) => {
          caption = Array.from(ev.results)
            .map((r) => r[0]?.transcript || "")
            .join(" ")
            .trim();
          if (onCaption) onCaption(caption);
        };
        speechRec.start();
      } catch {}
    }
  }

  return {
    captureMode,
    stop: async () => {
      try {
        if (speechRec) speechRec.stop();
      } catch {}
      try {
        if (workletNode) workletNode.disconnect();
        if (legacyProc) legacyProc.disconnect();
        source.disconnect();
      } catch {}
      stream.getTracks().forEach((t) => t.stop());
      const sampleRate = ctx.sampleRate || 44100;
      try {
        await ctx.close();
      } catch {}
      if (levelEl) levelEl.style.width = "0%";

      const total = chunks.reduce((a, c) => a + c.length, 0);
      const merged = new Float32Array(total);
      let pos = 0;
      for (const c of chunks) {
        merged.set(c, pos);
        pos += c.length;
      }
      const pcm16k = downsampleTo16k(merged, sampleRate);
      const trimmed = trimSilencePcm(pcm16k, 16000);
      return {
        audioBase64: encodeWavBase64(trimmed, 16000),
        durationSec: +(trimmed.length / 16000).toFixed(2),
        rawDurationSec: +(pcm16k.length / 16000).toFixed(2),
        captureMode,
        transcriptHint: caption,
      };
    },
  };
}

/* ---------------- Voice Guard, Dynamic Challenge & Calendar UI ---------------- */

async function refreshVoiceChallenge() {
  try {
    const c = await api("/api/voice/challenge");
    currentChallenge = c;
    const codeEl = document.getElementById("challengeCode");
    if (codeEl) codeEl.textContent = c.code || "--";
  } catch {}
}

async function loadVoiceAndCalendar() {
  try {
    const noticeEl = document.getElementById("micContextNotice");
    if (noticeEl) {
      if (window.isSecureContext) {
        noticeEl.textContent = "🔒 보안 컨텍스트(" + location.protocol.replace(":", "").toUpperCase() + ") 확인됨 · 브라우저 마이크 녹음 사용 가능";
        noticeEl.style.color = "var(--ok)";
      } else {
        noticeEl.textContent = "⚠️ HTTP 사설 IP 접속 감지: 스마트폰 마이크 사용 시 PC에서 `eldo mobile --https`로 실행해 주세요.";
        noticeEl.style.color = "#fbbf24";
      }
    }

    const [vs, cal] = await Promise.all([api("/api/voice/status"), api("/api/calendar")]);
    const pill = document.getElementById("voiceStatusPill");
    if (vs.enrolled) {
      pill.textContent = "✅ 등록 완료 (" + (vs.backend?.owner?.sampleCount || 1) + "샘플)";
      pill.className = "pill ok";
    } else {
      pill.textContent = "○ 목소리 미등록";
      pill.className = "pill";
    }

    const meta = document.getElementById("voiceEngineMeta");
    meta.textContent =
      "모델: " +
      (vs.config?.model || "speechbrain/spkrec-ecapa-voxceleb") +
      " · SpeechBrain: " +
      (vs.speechbrainInstalled ? "설치됨" : "미설치") +
      (vs.venvInstalled ? " (독립 venv)" : "") +
      " · Gemini 오디오: " +
      (vs.geminiReady ? "연결됨" : "로컬 폴백") +
      (vs.serviceRunning ? " · 고속 서버 ON" : "");

    if (vs.config) {
      document.getElementById("voiceThreshold").value = vs.config.threshold ?? 0.35;
      document.getElementById("thrVal").textContent = Number(vs.config.threshold ?? 0.35).toFixed(2);
      document.getElementById("voiceWakeReq").checked = Boolean(vs.config.requireWakeWord);
      dynamicChallengeEnabled = Boolean(vs.config.requireDynamicChallenge);
      document.getElementById("voiceDynamicChallenge").checked = dynamicChallengeEnabled;
      document.getElementById("voiceWakeWords").value = (vs.config.wakeWords || []).join(", ");
    }

    const chBanner = document.getElementById("challengeBanner");
    if (dynamicChallengeEnabled) {
      chBanner.classList.add("show");
      if (!currentChallenge) await refreshVoiceChallenge();
    } else {
      chBanner.classList.remove("show");
      currentChallenge = null;
    }

    const gBadge = document.getElementById("gcalBadge");
    if (vs.googleCalendar?.connected) {
      gBadge.textContent = "✅ Google 연결됨";
      gBadge.className = "pill ok";
    } else {
      gBadge.textContent = "○ 로컬 모드";
      gBadge.className = "pill";
    }

    const auditEl = document.getElementById("voiceAuditList");
    const audits = vs.recentAudit || [];
    auditEl.innerHTML = audits.length
      ? audits
          .map(
            (a) =>
              '<div class="item"><div>' +
              (a.allowed === false ? "🚫 차단" : "✅ " + esc(a.action || "verify")) +
              (a.score !== undefined ? " (유사도 " + esc(a.score) + ")" : "") +
              '<div class="sub">' +
              esc((a.ts || "").replace("T", " ").slice(0, 19)) +
              (a.transcript ? " · " + esc(a.transcript) : "") +
              "</div></div></div>",
          )
          .join("")
      : '<div class="sub">아직 음성 인증 기록이 없습니다.</div>';

    renderCalendarList(cal.events || []);
    const dateEl = document.getElementById("calDate");
    if (dateEl && !dateEl.value) dateEl.value = new Date().toISOString().slice(0, 10);
  } catch {}
}

function renderCalendarList(events) {
  cachedCalendarEvents = Array.isArray(events) ? events : [];
  const el = document.getElementById("calendarList");
  if (!cachedCalendarEvents.length) {
    el.innerHTML = '<div class="sub">등록된 일정이 없습니다. 위 폼이나 본인 음성으로 일정을 등록해 보세요.</div>';
    return;
  }
  el.innerHTML = cachedCalendarEvents
    .map((e) => {
      const isEditing = editingCalId === e.id;
      const updatedTag = e.updatedAt
        ? ' <span class="pill warn" style="font-size:10px;">수정됨 ' + esc(e.updatedAt.replace("T", " ").slice(5, 16)) + "</span>"
        : "";
      const editForm = isEditing
        ? '<div class="cal-edit-box">' +
          '<div class="row" style="margin-bottom:6px;">' +
          '<input id="editTitle" value="' + esc(e.title) + '" placeholder="일정 제목" style="flex:2;min-width:140px;" />' +
          '<input id="editDate" type="date" value="' + esc(e.date) + '" style="flex:1;min-width:120px;" />' +
          '<input id="editTime" type="time" value="' + esc(e.startTime || "") + '" style="width:105px;" />' +
          "</div>" +
          '<div class="row">' +
          '<input id="editLocation" value="' + esc(e.location || "") + '" placeholder="장소" style="flex:1;" />' +
          '<input id="editNotes" value="' + esc(e.notes || "") + '" placeholder="메모" style="flex:1;" />' +
          '<button class="sm" onclick="saveEditCal(\'' + esc(e.id) + '\')">💾 수정 저장</button>' +
          '<button class="sec sm" onclick="cancelEditCal()">취소</button>' +
          "</div></div>"
        : "";
      return (
        '<div class="item" style="flex-direction:column;align-items:stretch;">' +
        '<div style="display:flex;align-items:center;justify-content:space-between;gap:8px;">' +
        '<div style="min-width:0;flex:1;"><div><strong>' +
        esc(e.title) +
        "</strong>" +
        (e.googleEventId ? ' <span class="pill ok" style="font-size:10px;">G-Sync</span>' : "") +
        updatedTag +
        '</div><div class="sub">📅 ' +
        esc(e.date) +
        (e.startTime ? " " + esc(e.startTime) : "") +
        (e.location ? " · 📍 " + esc(e.location) : "") +
        (e.notes ? " · 📝 " + esc(e.notes) : "") +
        " · " +
        esc(e.source || "manual") +
        '</div></div><div class="row">' +
        '<button class="sec sm" onclick="startEditCal(\'' + esc(e.id) + '\')">✏️ 수정</button>' +
        '<button class="sec sm" onclick="openBm(\'' + esc(e.googleCalendarUrl) + '\')">Google ↗</button>' +
        '<button class="danger sm" onclick="deleteCalItem(\'' + esc(e.id) + '\')">삭제</button>' +
        "</div></div>" +
        editForm +
        "</div>"
      );
    })
    .join("");
}

function startEditCal(id) {
  editingCalId = id;
  renderCalendarList(cachedCalendarEvents);
}

function cancelEditCal() {
  editingCalId = null;
  renderCalendarList(cachedCalendarEvents);
}

async function saveEditCal(id) {
  const res = await api("/api/calendar/update", {
    method: "POST",
    body: JSON.stringify({
      id,
      title: document.getElementById("editTitle").value.trim(),
      date: document.getElementById("editDate").value,
      startTime: document.getElementById("editTime").value,
      location: document.getElementById("editLocation").value.trim(),
      notes: document.getElementById("editNotes").value.trim(),
    }),
  });
  editingCalId = null;
  await checkCalendarChanges(res.ok ? "✅ 일정 수정 저장 완료!" : "⚠️ 수정 실패: " + (res.error || ""));
}

async function checkCalendarChanges(bannerNote = "") {
  const cal = await api("/api/calendar");
  const events = cal.events || [];
  renderCalendarList(events);
  const box = document.getElementById("calReviewBox");
  if (!box) return;
  const editedCount = events.filter((e) => Boolean(e.updatedAt)).length;
  const lines = [
    (bannerNote ? bannerNote + "\n" : "") +
      "📋 일정 확인 결과: 총 " +
      events.length +
      "건 (수정 이력 있는 일정 " +
      editedCount +
      "건)",
  ];
  if (!events.length) {
    lines.push("• 현재 등록된 일정이 없습니다.");
  } else {
    for (const e of events) {
      const tsNote = e.updatedAt
        ? "수정 " + e.updatedAt.replace("T", " ").slice(0, 16)
        : "등록 " + (e.createdAt || "").replace("T", " ").slice(0, 16);
      lines.push(
        "• [" +
          e.date +
          (e.startTime ? " " + e.startTime : "") +
          "] " +
          e.title +
          (e.location ? " (" + e.location + ")" : "") +
          " — " +
          tsNote,
      );
    }
  }
  box.textContent = lines.join("\n");
  box.classList.add("show");
}

async function saveVoiceCfg() {
  await api("/api/voice/config", {
    method: "POST",
    body: JSON.stringify({
      threshold: Number(document.getElementById("voiceThreshold").value),
      requireWakeWord: document.getElementById("voiceWakeReq").checked,
      requireDynamicChallenge: document.getElementById("voiceDynamicChallenge").checked,
      wakeWords: document.getElementById("voiceWakeWords").value,
    }),
  });
  await loadVoiceAndCalendar();
  document.getElementById("enrollResult").textContent = "✅ 보안 설정이 저장되었습니다.";
}

async function toggleVoiceEnroll(append) {
  const btn = document.getElementById("enrollBtn");
  const out = document.getElementById("enrollResult");
  if (activeRec && activeRec.mode === "enroll") {
    const rec = activeRec;
    activeRec = null;
    btn.textContent = "🎙️ 본인 목소리 등록 시작";
    btn.classList.remove("danger");
    out.textContent = "SpeechBrain (ECAPA-TDNN) 성문 벡터 추출 중...";
    const captured = await rec.handle.stop();
    const res = await api("/api/voice/enroll", {
      method: "POST",
      body: JSON.stringify({ audioBase64: captured.audioBase64, label: "owner", append: rec.append }),
    });
    out.textContent = res.ok
      ? "✅ 본인 목소리 등록 완료! (" +
        captured.captureMode +
        " · VAD " +
        captured.durationSec +
        "초 / 원본 " +
        captured.rawDurationSec +
        "초 · ECAPA-TDNN " +
        (res.embeddingDim || 192) +
        "차원 · 누적 " +
        (res.sampleCount || 1) +
        "샘플)"
      : "⚠️ 등록 실패: " + (res.error || "알 수 없는 오류");
    await loadVoiceAndCalendar();
    return;
  }
  try {
    const handle = await startWavCapture();
    activeRec = { mode: "enroll", append, handle };
    btn.textContent = "⏹️ 녹음 완료 (5~10초 후 클릭)";
    btn.classList.add("danger");
    out.textContent = "🎙️ 녹음 중(" + handle.captureMode + ")... 자연스럽게 5~10초 동안 말한 뒤 버튼을 다시 눌러주세요.";
  } catch (err) {
    out.textContent = "⚠️ 마이크 오류: " + err.message;
  }
}

async function resetVoicePrint() {
  if (!confirm("등록된 본인 목소리 성문을 초기화할까요?")) return;
  await api("/api/voice/reset", { method: "POST", body: "{}" });
  document.getElementById("enrollResult").textContent = "초기화 완료. 다시 본인 목소리를 등록해 주세요.";
  await loadVoiceAndCalendar();
}

async function runVoiceCommandCapture(btnEl, resultEl, fromChatTab = false) {
  if (activeRec && activeRec.mode === "command") {
    const rec = activeRec;
    activeRec = null;
    btnEl.classList.remove("recording");
    btnEl.textContent = fromChatTab ? "🎙️" : "🎙️ 눌러서 본인 목소리로 지시하기";
    if (resultEl) resultEl.innerHTML = '<div class="gate-box">🔍 1차 관문: SpeechBrain ECAPA-TDNN 본인 목소리 검증 중...</div>';
    const captured = await rec.handle.stop();
    const resRaw = await fetch("/api/voice/command", {
      method: "POST",
      headers: { "content-type": "application/json" },
      credentials: "same-origin",
      body: JSON.stringify({
        audioBase64: captured.audioBase64,
        transcriptHint: captured.transcriptHint,
        challengeId: rec.challengeId || "",
        topic: currentTopic,
      }),
    });
    const res = await resRaw.json();
    const v = res.verification || {};
    const cls = res.ok && !res.blocked ? "pass" : "block";
    const html =
      '<div class="gate-box ' +
      cls +
      '"><strong>' +
      (res.ok && !res.blocked ? "✅ 1차 관문 통과 (본인 목소리)" : "🚫 보안 차단 (" + esc(res.stage || "blocked") + ")") +
      "</strong>\nSpeechBrain 유사도: " +
      esc(v.score ?? "-") +
      " / 기준 " +
      esc(v.threshold ?? "-") +
      " (" +
      esc(captured.captureMode) +
      " · VAD " +
      esc(captured.durationSec) +
      "초)\n" +
      (res.transcript ? '인식된 명령: "' + esc(res.transcript) + '"\n' : "") +
      esc(res.reply || res.error || "") +
      "</div>";
    if (resultEl) resultEl.innerHTML = html;
    if (fromChatTab) {
      const box = document.getElementById("chatMsgs");
      box.innerHTML +=
        '<div class="msg assistant">' +
        esc((res.ok ? "🎙️ [본인 음성 인증 ✅] " : "🚫 [음성 차단] ") + (res.reply || res.error || "")) +
        "</div>";
      box.scrollTop = box.scrollHeight;
    }
    currentChallenge = null;
    await loadVoiceAndCalendar();
    return;
  }
  try {
    let chId = "";
    if (dynamicChallengeEnabled) {
      if (!currentChallenge) await refreshVoiceChallenge();
      chId = currentChallenge?.challengeId || "";
    }
    const hintEl = document.getElementById("liveCaptionHint");
    if (hintEl) hintEl.textContent = "🎙️ 듣는 중... 말씀이 끝나면 버튼을 다시 누르세요.";
    const handle = await startWavCapture({
      withCaptionHint: true,
      onCaption: (txt) => {
        if (hintEl) hintEl.textContent = "인식 미리보기: " + txt;
      },
    });
    activeRec = { mode: "command", handle, challengeId: chId };
    btnEl.classList.add("recording");
    btnEl.textContent = fromChatTab ? "⏹️" : "⏹️ 녹음 중지 및 본인 인증 실행";
  } catch (err) {
    if (resultEl) resultEl.innerHTML = '<div class="gate-box block">⚠️ 마이크 오류: ' + esc(err.message) + "</div>";
  }
}

function toggleVoiceCommand() {
  runVoiceCommandCapture(document.getElementById("cmdVoiceBtn"), document.getElementById("voiceGateResult"), false);
}

function toggleQuickVoiceCmd() {
  runVoiceCommandCapture(document.getElementById("chatMicBtn"), null, true);
}

async function addCalendarManual() {
  const title = document.getElementById("calTitle").value.trim();
  if (!title) return;
  await api("/api/calendar", {
    method: "POST",
    body: JSON.stringify({
      title,
      date: document.getElementById("calDate").value,
      startTime: document.getElementById("calTime").value,
      location: document.getElementById("calLocation").value.trim(),
      notes: (document.getElementById("calNotes")?.value || "").trim(),
      source: "browser-ui",
    }),
  });
  document.getElementById("calTitle").value = "";
  document.getElementById("calLocation").value = "";
  if (document.getElementById("calNotes")) document.getElementById("calNotes").value = "";
  await loadVoiceAndCalendar();
  await checkCalendarChanges("✅ 새 일정이 등록되었습니다!");
}

async function deleteCalItem(id) {
  await api("/api/calendar/delete", { method: "POST", body: JSON.stringify({ query: id }) });
  await loadVoiceAndCalendar();
}

async function syncGoogleCal() {
  const msg = document.getElementById("gcalSyncMsg");
  msg.textContent = "🔄 Google 캘린더 양방향 동기화 중...";
  const res = await api("/api/calendar/sync", { method: "POST", body: "{}" });
  if (res.ok) {
    msg.textContent =
      "✅ 동기화 완료! (가져옴 " + res.pulled + "건 · 갱신 " + res.updated + "건 · 업로드 " + res.pushed + "건)";
    renderCalendarList(res.events || []);
  } else {
    msg.textContent = "ℹ️ " + (res.error || "Google Calendar OAuth 연결이 필요합니다 (`eldo calendar connect`).");
  }
}

async function refreshAll() {
  await Promise.all([loadStatus(), loadTopicsAndChat()]);
}

(async () => {
  const params = new URLSearchParams(location.search);
  const pairToken = params.get("pair");
  if (pairToken) {
    await fetch("/api/pair", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ code: pairToken }),
      credentials: "same-origin",
    });
    history.replaceState({}, "", "/" + location.hash);
  }
  const badge = document.getElementById("modeBadge");
  if (badge && location.protocol === "https:") {
    badge.textContent = "HTTPS PWA";
    badge.classList.add("ok");
  }
  await refreshAll();
  if (location.hash === "#voice") switchTab("voice");
  else if (location.hash === "#calendar") await openCalendarReview();
  else if (location.hash === "#chat") callAssistantNow();
  setInterval(loadStatus, 10000);
})();
