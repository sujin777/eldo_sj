/**
 * ELDO Mobile Web Workbench & Smartphone Remote Control Server (PWA)
 * Inspired by HKUDS/nanobot Mobile WebUI + Remote Pairing · Zero npm dependencies · Node.js 20+
 *
 * Lets you control ELDO Browser and chat with your Personal AI Assistant from any smartphone
 * on your Wi-Fi (or localhost via Ego Lite / desktop browser) with 6-digit PIN / token pairing.
 */
import http from "node:http";
import { randomBytes, timingSafeEqual } from "node:crypto";
import { networkInterfaces } from "node:os";
import { probeEldo, createEldoClient } from "./eldo-client.mjs";
import { startBrowser, stopBrowser } from "./eldo-browser.mjs";
import { checkAuthStatus, loginService, listProfiles, useProfile, detectLiveGoogleAccount } from "./eldo-auth.mjs";
import {
  ensureAssistantWorkspace,
  loadAssistantConfig,
  saveAssistantConfig,
  appendMemory,
  searchMemory,
  listTopics,
  readSession,
  listSchedules,
  addSchedule,
  searchEldoBookmarks,
  loadAssistantTools,
  runAssistantTurn,
} from "./eldo-assistant.mjs";
import {
  getVoiceGuardStatus,
  saveVoiceGuardConfig,
  enrollOwnerVoice,
  resetOwnerVoice,
  verifyAndExecuteVoiceCommand,
  listCalendarEvents,
  addCalendarEvent,
  deleteCalendarEvent,
  exportCalendarIcs,
} from "./eldo-voice.mjs";

function safeEq(a, b) {
  if (!a || !b) return false;
  const x = Buffer.from(String(a));
  const y = Buffer.from(String(b));
  return x.length === y.length && timingSafeEqual(x, y);
}

/** Return non-internal IPv4 addresses on this machine for smartphone LAN pairing. */
export function getLanAddresses() {
  const out = [];
  const ifaces = networkInterfaces();
  for (const [name, entries] of Object.entries(ifaces)) {
    for (const info of entries || []) {
      if (info.family === "IPv4" && !info.internal) {
        out.push({ interface: name, address: info.address });
      }
    }
  }
  return out;
}

function parseCookies(header = "") {
  const map = {};
  for (const part of String(header).split(";")) {
    const idx = part.indexOf("=");
    if (idx > 0) {
      map[part.slice(0, idx).trim()] = decodeURIComponent(part.slice(idx + 1).trim());
    }
  }
  return map;
}

async function readJsonBody(req, maxBytes = 256 * 1024) {
  const chunks = [];
  let total = 0;
  for await (const chunk of req) {
    total += chunk.length;
    if (total > maxBytes) throw new Error("Request body too large");
    chunks.push(chunk);
  }
  if (!chunks.length) return {};
  return JSON.parse(Buffer.concat(chunks).toString("utf8"));
}

const MANIFEST_JSON = JSON.stringify(
  {
    name: "ELDO AI Assistant & Browser Remote",
    short_name: "ELDO AI",
    start_url: "/",
    display: "standalone",
    background_color: "#0b0a09",
    theme_color: "#d6892a",
    orientation: "portrait-primary",
    icons: [],
  },
  null,
  2,
);

function mobileHtml() {
  return `<!doctype html>
<html lang="ko">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover, maximum-scale=1" />
<meta name="theme-color" content="#0b0a09" />
<meta name="apple-mobile-web-app-capable" content="yes" />
<meta name="apple-mobile-web-app-status-bar-style" content="black-translucent" />
<link rel="manifest" href="/manifest.json" />
<title>ELDO AI · Mobile Assistant</title>
<style>
  :root {
    --bg: #0b0a09; --card: #161412; --card2: #1f1b17; --border: #2e271e;
    --gold: #f4ce86; --amber: #d6892a; --ok: #34d399; --err: #f87171;
    --text: #f8f5ee; --muted: #a69e92;
  }
  * { box-sizing: border-box; -webkit-tap-highlight-color: transparent; }
  html, body { margin: 0; padding: 0; background: var(--bg); color: var(--text); font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", "Malgun Gothic", sans-serif; height: 100%; }
  body { display: flex; flex-direction: column; max-width: 760px; margin: 0 auto; }
  header {
    display: flex; align-items: center; justify-content: space-between;
    padding: 12px 16px; border-bottom: 1px solid var(--border); background: rgba(11,10,9,.94);
    position: sticky; top: 0; z-index: 20;
  }
  .brand { font-weight: 800; letter-spacing: .06em; color: var(--gold); font-size: 16px; display: flex; align-items: center; gap: 8px; }
  .pill { font-size: 11px; padding: 3px 9px; border-radius: 999px; background: var(--card2); color: var(--gold); border: 1px solid var(--border); }
  .pill.ok { color: var(--ok); border-color: rgba(52,211,153,.35); }
  main { flex: 1; overflow-y: auto; padding: 14px 14px 86px; }
  .panel { display: none; }
  .panel.active { display: block; }
  .card { background: var(--card); border: 1px solid var(--border); border-radius: 14px; padding: 14px; margin-bottom: 12px; }
  .card h3 { margin: 0 0 10px; font-size: 14px; color: var(--gold); }
  .row { display: flex; gap: 8px; align-items: center; flex-wrap: wrap; }
  input, select, textarea {
    width: 100%; background: var(--card2); color: var(--text); border: 1px solid var(--border);
    border-radius: 10px; padding: 11px 12px; font-size: 15px; outline: none;
  }
  input:focus, textarea:focus { border-color: var(--amber); }
  button {
    background: linear-gradient(135deg, #e7b766, #d6892a); color: #0b0a09; border: 0;
    border-radius: 10px; padding: 11px 14px; font-weight: 700; font-size: 14px; cursor: pointer;
  }
  button.sec { background: var(--card2); color: var(--gold); border: 1px solid var(--border); }
  button.danger { background: rgba(248,113,113,.15); color: var(--err); border: 1px solid rgba(248,113,113,.35); }
  button.sm { padding: 7px 11px; font-size: 12px; }
  .chips { display: flex; gap: 6px; overflow-x: auto; padding-bottom: 6px; margin-bottom: 8px; }
  .chip { flex: 0 0 auto; background: var(--card2); color: var(--gold); border: 1px solid var(--border); border-radius: 999px; padding: 6px 12px; font-size: 12px; cursor: pointer; }
  .msgs { display: flex; flex-direction: column; gap: 10px; margin-bottom: 12px; min-height: 220px; }
  .msg { padding: 11px 13px; border-radius: 14px; line-height: 1.5; font-size: 14px; white-space: pre-wrap; word-break: break-word; }
  .msg.user { align-self: flex-end; background: linear-gradient(135deg, #d6892a, #a8681c); color: #0b0a09; font-weight: 600; max-width: 86%; }
  .msg.assistant { align-self: flex-start; background: var(--card); border: 1px solid var(--border); max-width: 94%; }
  .composer { display: flex; gap: 8px; position: sticky; bottom: 72px; background: var(--bg); padding-top: 6px; }
  .item { display: flex; align-items: center; justify-content: space-between; gap: 8px; padding: 9px 0; border-bottom: 1px solid rgba(255,255,255,.06); font-size: 13px; }
  .item:last-child { border-bottom: 0; }
  .sub { font-size: 11px; color: var(--muted); word-break: break-all; }
  nav {
    position: fixed; bottom: 0; left: 0; right: 0; max-width: 760px; margin: 0 auto;
    display: grid; grid-template-columns: repeat(5, 1fr); background: #12100e;
    border-top: 1px solid var(--border); padding: 6px 4px calc(6px + env(safe-area-inset-bottom)); z-index: 30;
  }
  nav button { background: transparent; color: var(--muted); padding: 8px 2px; font-size: 11px; font-weight: 600; border-radius: 8px; }
  nav button.active { color: var(--gold); background: rgba(214,137,42,.12); }
  .meter { height: 8px; background: var(--card2); border-radius: 999px; overflow: hidden; border: 1px solid var(--border); margin: 8px 0; }
  .meter > div { height: 100%; width: 0%; background: linear-gradient(90deg, #34d399, #f4ce86, #d6892a); transition: width .08s linear; }
  .voice-btn {
    width: 100%; padding: 15px 16px; font-size: 15px; border-radius: 14px;
    background: linear-gradient(135deg, #f4ce86, #d6892a); color: #0b0a09; font-weight: 800;
  }
  .voice-btn.recording {
    background: linear-gradient(135deg, #f87171, #dc2626); color: #fff;
    box-shadow: 0 0 18px rgba(248,113,113,.45);
  }
  .gate-box { background: var(--card2); border: 1px solid var(--border); border-radius: 10px; padding: 10px 12px; font-size: 13px; line-height: 1.5; margin-top: 8px; white-space: pre-wrap; }
  .gate-box.pass { border-color: rgba(52,211,153,.45); }
  .gate-box.block { border-color: rgba(248,113,113,.55); color: #fecaca; }
  #pairGate {
    position: fixed; inset: 0; background: rgba(11,10,9,.96); display: none;
    align-items: center; justify-content: center; padding: 20px; z-index: 50;
  }
  #pairGate.show { display: flex; }
  .gateBox { width: 100%; max-width: 360px; background: var(--card); border: 1px solid var(--border); border-radius: 16px; padding: 20px; }
</style>
</head>
<body>
<header>
  <div class="brand">◆ ELDO AI <span class="pill" id="modeBadge">Mobile PWA</span></div>
  <span class="pill" id="browserBadge">확인 중...</span>
</header>

<main>
  <!-- Tab 1: AI Assistant -->
  <section id="tab-chat" class="panel active">
    <div class="row" style="margin-bottom:8px;">
      <select id="topicSelect" style="flex:1;"></select>
      <button class="sec sm" onclick="newTopic()">+ 새 토픽</button>
    </div>
    <div class="chips">
      <div class="chip" onclick="quickAsk('브라우저 상태 확인해 줘')">브라우저 상태</div>
      <div class="chip" onclick="quickAsk('로그인 상태 확인해 줘')">로그인 상태</div>
      <div class="chip" onclick="quickAsk('북마크에서 유튜브 찾아줘')">유튜브 북마크</div>
      <div class="chip" onclick="quickAsk('기억 목록 보여줘')">장기 기억</div>
      <div class="chip" onclick="quickAsk('예약 목록 보여줘')">예약 작업</div>
    </div>
    <div class="msgs" id="chatMsgs"></div>
    <div class="composer">
      <button class="sec" id="chatMicBtn" onclick="toggleQuickVoiceCmd()" title="본인 목소리 인증 명령">🎙️</button>
      <input id="chatInput" placeholder="AI 비서에게 말해보세요 (또는 🎙️ 본인 음성 지시)..." onkeydown="if(event.key==='Enter')sendChat()" />
      <button onclick="sendChat()">전송</button>
    </div>
  </section>

  <!-- Tab 2: Owner Voice Guard (SpeechBrain ECAPA-TDNN) & Calendar -->
  <section id="tab-voice" class="panel">
    <div class="card">
      <div class="row" style="justify-content:space-between;margin-bottom:8px;">
        <h3 style="margin:0;">🛡️ 본인 목소리 보안 인증 (SpeechBrain ECAPA-TDNN)</h3>
        <span class="pill" id="voiceStatusPill">확인 중...</span>
      </div>
      <div class="sub" id="voiceEngineMeta" style="margin-bottom:8px;">모델: speechbrain/spkrec-ecapa-voxceleb · 성문 벡터 검증 통과 시에만 Gemini·일정·브라우저 실행</div>
      <div class="meter"><div id="micLevelBar"></div></div>

      <div style="margin:10px 0 6px;font-size:12px;color:var(--gold);font-weight:700;">1단계 · 본인 목소리 사전 등록 (5~10초 녹음)</div>
      <div class="sub" style="margin-bottom:8px;">권장 문장: "엘도, 내 목소리를 등록합니다. 오늘의 일정 관리와 브라우저 지시를 본인 음성으로만 실행해 줘."</div>
      <div class="row" style="margin-bottom:10px;">
        <button id="enrollBtn" onclick="toggleVoiceEnroll(false)">🎙️ 본인 목소리 등록 시작</button>
        <button class="sec sm" id="enrollMoreBtn" onclick="toggleVoiceEnroll(true)">➕ 샘플 추가 보강</button>
        <button class="danger sm" onclick="resetVoicePrint()">초기화</button>
      </div>
      <div id="enrollResult" class="sub"></div>

      <div style="border-top:1px solid var(--border);margin-top:12px;padding-top:10px;">
        <div style="font-size:12px;color:var(--gold);font-weight:700;margin-bottom:6px;">보안 임계값 & 리플레이 공격(녹음 우회) 방어</div>
        <div class="row" style="margin-bottom:8px;">
          <label class="sub" style="flex:1;">유사도 기준치 (Cosine Similarity): <strong id="thrVal" style="color:var(--gold);">0.35</strong></label>
          <input id="voiceThreshold" type="range" min="0.20" max="0.75" step="0.05" value="0.35" style="width:160px;padding:0;" oninput="document.getElementById('thrVal').textContent=Number(this.value).toFixed(2)" />
        </div>
        <div class="row" style="margin-bottom:8px;">
          <label class="sub" style="display:flex;align-items:center;gap:6px;cursor:pointer;">
            <input id="voiceWakeReq" type="checkbox" checked style="width:auto;" />
            호출어 필수 (녹음 파일 우회 방지)
          </label>
        </div>
        <div class="row">
          <input id="voiceWakeWords" placeholder="호출어 (쉼표 구분: 엘도, eldo, 오늘)" style="flex:1;" />
          <button class="sec sm" onclick="saveVoiceCfg()">보안 저장</button>
        </div>
      </div>
    </div>

    <div class="card">
      <h3>🎙️ 2단계 · 본인 음성 지시 & 일정 관리</h3>
      <div class="sub" style="margin-bottom:10px;">
        예시: "엘도, 내일 오후 3시에 팀 미팅 일정 추가해줘" · "엘도, 오늘 일정 보여줘" · "엘도, 치과 일정 지워줘" · "엘도, 유튜브 열어줘"
      </div>
      <button class="voice-btn" id="cmdVoiceBtn" onclick="toggleVoiceCommand()">🎙️ 눌러서 본인 목소리로 지시하기</button>
      <div id="liveCaptionHint" class="sub" style="margin-top:6px;"></div>
      <div id="voiceGateResult"></div>
    </div>

    <div class="card">
      <div class="row" style="justify-content:space-between;margin-bottom:8px;">
        <h3 style="margin:0;">📅 일정 관리 (ELDO · Google 캘린더 연동)</h3>
        <div class="row">
          <button class="sec sm" onclick="openBm('https://calendar.google.com/')">Google 캘린더 ↗</button>
          <a class="pill" href="/api/calendar.ics" download="eldo-calendar.ics" style="text-decoration:none;">⬇ .ics</a>
        </div>
      </div>
      <div class="row" style="margin-bottom:8px;">
        <input id="calTitle" placeholder="일정 제목 (예: 팀 미팅, 치과 예약)" style="flex:2;min-width:150px;" />
        <input id="calDate" type="date" style="flex:1;min-width:130px;" />
        <input id="calTime" type="time" style="width:110px;" />
      </div>
      <div class="row" style="margin-bottom:10px;">
        <input id="calLocation" placeholder="장소 또는 메모 (선택)" style="flex:1;" />
        <button class="sm" onclick="addCalendarManual()">+ 일정 추가</button>
      </div>
      <div id="calendarList"><div class="sub">등록된 일정이 없습니다.</div></div>
    </div>

    <div class="card">
      <h3>🔒 최근 음성 보안 감사 로그</h3>
      <div id="voiceAuditList"><div class="sub">기록이 없습니다.</div></div>
    </div>
  </section>

  <!-- Tab 2: ELDO Browser Remote -->
  <section id="tab-browser" class="panel">
    <div class="card">
      <h3>ELDO 브라우저 원격 제어</h3>
      <div class="row" style="margin-bottom:8px;">
        <input id="openUrl" placeholder="https://www.youtube.com" style="flex:1;" />
      </div>
      <div class="row">
        <button onclick="openInEldo(false)">PC 창으로 열기</button>
        <button class="sec" onclick="openInEldo(true)">📱 모바일 화면으로 열기</button>
        <button class="danger sm" onclick="stopEldo()">종료</button>
      </div>
    </div>

    <div class="card">
      <h3>가져온 크롬/ELDO 북마크 검색</h3>
      <div class="row" style="margin-bottom:8px;">
        <input id="bmQuery" placeholder="북마크 검색어 (예: 유튜브, 노션)" style="flex:1;" oninput="loadBookmarks()" />
      </div>
      <div id="bmList"></div>
    </div>

    <div class="card">
      <h3>관련 Google 서비스 설정</h3>
      <div class="item" style="padding-top:2px;">
        <div>
          <div style="font-size:12px;color:var(--muted);">로그인된 Google 계정</div>
          <div id="googleEmailDisplay" style="font-size:15px;font-weight:700;color:var(--gold);">확인 중...</div>
        </div>
        <button class="sec sm" onclick="refreshGoogleEmail()">이메일 확인</button>
      </div>
      <div class="item">
        <div><div>🔑 비밀번호 관리자</div><div class="sub">passwords.google.com</div></div>
        <button class="sec sm" onclick="openBm('https://passwords.google.com/')">열기</button>
      </div>
      <div class="item">
        <div><div>💳 Google 월렛</div><div class="sub">wallet.google.com</div></div>
        <button class="sec sm" onclick="openBm('https://wallet.google.com/')">열기</button>
      </div>
      <div class="item">
        <div><div>G Google 계정</div><div class="sub" id="googleAcctSub">myaccount.google.com</div></div>
        <button class="sec sm" onclick="openBm('https://myaccount.google.com/')">열기</button>
      </div>
    </div>

    <div class="card">
      <h3>서비스 로그인 & 멀티 프로필</h3>
      <div class="row" id="profileList" style="margin-bottom:10px;"></div>
      <div id="authList"></div>
    </div>
  </section>

  <!-- Tab 3: Memory & Plugins -->
  <section id="tab-memory" class="panel">
    <div class="card">
      <h3>장기 기억 (MEMORY.md · 재설치 시 보존)</h3>
      <div class="row" style="margin-bottom:8px;">
        <input id="memInput" placeholder="비서가 기억할 내용을 입력하세요..." style="flex:1;" />
        <button onclick="saveMem()">저장</button>
      </div>
      <div id="memList"></div>
    </div>
    <div class="card">
      <h3>AI 모델 공급자 설정 (nanobot 스타일)</h3>
      <div class="row" style="margin-bottom:8px;">
        <select id="cfgProvider">
          <option value="offline">offline (무료 로컬 도구 전용)</option>
          <option value="ollama">ollama (무료 로컬 LLM)</option>
          <option value="openai">openai</option>
          <option value="openrouter">openrouter</option>
        </select>
        <input id="cfgModel" placeholder="모델명 (예: llama3.2, gpt-4o-mini)" />
        <input id="cfgBaseUrl" placeholder="Base URL (예: http://127.0.0.1:11434/v1)" />
      </div>
      <button onclick="saveCfg()">모델 설정 저장</button>
    </div>
    <div class="card">
      <h3>로드된 도구 & 확장 플러그인</h3>
      <div id="toolList"></div>
    </div>
  </section>

  <!-- Tab 4: HITL Approvals -->
  <section id="tab-approvals" class="panel">
    <div class="card">
      <h3>실시간 승인 대기 (로그인 · 2FA · 결제)</h3>
      <button class="sec sm" onclick="refreshAll()" style="margin-bottom:8px;">새로고침</button>
      <div id="approvalList"><div class="sub">승인 대기 항목이 없습니다.</div></div>
    </div>
  </section>
</main>

<nav>
  <button class="active" data-tab="chat" onclick="switchTab('chat', this)">💬 AI 비서</button>
  <button data-tab="voice" onclick="switchTab('voice', this)">🎙️ 음성·일정</button>
  <button data-tab="browser" onclick="switchTab('browser', this)">🌐 브라우저</button>
  <button data-tab="memory" onclick="switchTab('memory', this)">🧠 기억·설정</button>
  <button data-tab="approvals" onclick="switchTab('approvals', this)">✅ 승인</button>
</nav>

<div id="pairGate">
  <div class="gateBox">
    <h3 style="margin-top:0;color:var(--gold);">🔐 ELDO 스마트폰 페어링</h3>
    <p class="sub" style="margin-bottom:12px;">PC 터미널에 표시된 6자리 PIN 또는 페어링 토큰을 입력하세요.</p>
    <input id="pinInput" placeholder="6자리 PIN 또는 토큰" style="margin-bottom:10px;" />
    <button style="width:100%;" onclick="submitPair()">연결하기</button>
    <div id="pairErr" class="sub" style="color:var(--err);margin-top:8px;"></div>
  </div>
</div>

<script>
let currentTopic = 'general';

async function api(path, opts = {}) {
  const res = await fetch(path, {
    headers: { 'content-type': 'application/json' },
    credentials: 'same-origin',
    ...opts,
  });
  if (res.status === 401) {
    document.getElementById('pairGate').classList.add('show');
    throw new Error('PAIR_REQUIRED');
  }
  return res.json();
}

async function submitPair() {
  const code = document.getElementById('pinInput').value.trim();
  const res = await fetch('/api/pair', {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ code }), credentials: 'same-origin',
  });
  if (res.ok) {
    document.getElementById('pairGate').classList.remove('show');
    document.getElementById('pairErr').textContent = '';
    await refreshAll();
  } else {
    document.getElementById('pairErr').textContent = 'PIN 또는 토큰이 올바르지 않습니다.';
  }
}

function switchTab(id, btn) {
  document.querySelectorAll('.panel').forEach(p => p.classList.remove('active'));
  document.getElementById('tab-' + id).classList.add('active');
  document.querySelectorAll('nav button').forEach(b => b.classList.remove('active'));
  const targetBtn = btn || document.querySelector('nav button[data-tab="' + id + '"]');
  if (targetBtn) targetBtn.classList.add('active');
  if (id === 'voice') { loadVoiceAndCalendar(); }
  if (id === 'browser') { loadBookmarks(); loadAuthAndProfiles(); }
  if (id === 'memory') { loadMemoryAndConfig(); }
  if (id === 'approvals') { loadStatus(); }
}

async function loadStatus() {
  try {
    const s = await api('/api/status');
    const b = document.getElementById('browserBadge');
    if (s.browser?.reachable) {
      b.textContent = '● ELDO 연결됨 (' + (s.browser.mode || 'ext') + ')';
      b.className = 'pill ok';
    } else {
      b.textContent = '○ ELDO 꺼짐';
      b.className = 'pill';
    }
    const apEl = document.getElementById('approvalList');
    const list = s.approvals || [];
    if (!list.length) {
      apEl.innerHTML = '<div class="sub">현재 승인 대기 중인 작업이 없습니다.</div>';
    } else {
      apEl.innerHTML = list.map(a =>
        '<div class="item"><div><div>' + esc(a.reason || a.id) + '</div><div class="sub">' + esc(a.id) + '</div></div>' +
        '<div class="row"><button class="sm" onclick="ansApproval(\\'' + esc(a.id) + '\\', true)">승인</button>' +
        '<button class="danger sm" onclick="ansApproval(\\'' + esc(a.id) + '\\', false)">거절</button></div></div>'
      ).join('');
    }
  } catch {}
}

async function ansApproval(id, ok) {
  await api('/api/approvals', { method: 'POST', body: JSON.stringify({ id, ok }) });
  await loadStatus();
}

async function loadTopicsAndChat() {
  const t = await api('/api/topics');
  const sel = document.getElementById('topicSelect');
  sel.innerHTML = t.topics.map(x => '<option value="' + esc(x.topic) + '"' + (x.topic === currentTopic ? ' selected' : '') + '>' + esc(x.topic) + ' (' + x.messageCount + ')</option>').join('');
  sel.onchange = () => { currentTopic = sel.value; loadMessages(); };
  await loadMessages();
}

async function newTopic() {
  const name = prompt('새 토픽 이름 (영문/숫자):', 'topic-' + Date.now().toString().slice(-4));
  if (!name) return;
  currentTopic = name.trim();
  await sendChat('안녕!');
}

async function loadMessages() {
  const d = await api('/api/session?topic=' + encodeURIComponent(currentTopic));
  const box = document.getElementById('chatMsgs');
  if (!d.messages.length) {
    box.innerHTML = '<div class="msg assistant">안녕하세요! 스마트폰에서 PC의 ELDO 브라우저와 AI 비서를 바로 제어할 수 있어요. 위 빠른 버튼을 눌러 시작해 보세요.</div>';
    return;
  }
  box.innerHTML = d.messages.map(m => '<div class="msg ' + (m.role === 'user' ? 'user' : 'assistant') + '">' + esc(m.content) + '</div>').join('');
  box.scrollTop = box.scrollHeight;
}

function quickAsk(text) { document.getElementById('chatInput').value = text; sendChat(); }

async function sendChat(override) {
  const inp = document.getElementById('chatInput');
  const message = (override !== undefined ? override : inp.value).trim();
  if (!message) return;
  inp.value = '';
  const box = document.getElementById('chatMsgs');
  box.innerHTML += '<div class="msg user">' + esc(message) + '</div>';
  const r = await api('/api/chat', { method: 'POST', body: JSON.stringify({ topic: currentTopic, message }) });
  await loadTopicsAndChat();
}

async function openInEldo(mobile) {
  const url = document.getElementById('openUrl').value.trim() || 'https://www.youtube.com';
  await api('/api/browser/open', { method: 'POST', body: JSON.stringify({ url, mobile }) });
  await loadStatus();
}

async function stopEldo() {
  await api('/api/browser/stop', { method: 'POST', body: '{}' });
  await loadStatus();
}

async function loadBookmarks() {
  const q = document.getElementById('bmQuery').value.trim();
  const r = await api('/api/bookmarks?q=' + encodeURIComponent(q));
  const el = document.getElementById('bmList');
  if (!r.items.length) { el.innerHTML = '<div class="sub">검색된 북마크가 없습니다.</div>'; return; }
  el.innerHTML = r.items.map(b =>
    '<div class="item"><div style="min-width:0;flex:1;"><div>' + esc(b.name) + '</div><div class="sub">' + esc(b.url) + '</div></div>' +
    '<button class="sec sm" onclick="openBm(\\'' + esc(b.url) + '\\')">열기</button></div>'
  ).join('');
}

async function openBm(url) {
  document.getElementById('openUrl').value = url;
  await openInEldo(false);
}

async function loadAuthAndProfiles() {
  const [auth, prof] = await Promise.all([api('/api/auth'), api('/api/profiles')]);
  const gEl = document.getElementById('googleEmailDisplay');
  const gSub = document.getElementById('googleAcctSub');
  if (auth.googleAccount?.email) {
    gEl.textContent = '✅ ' + auth.googleAccount.email;
    gSub.textContent = auth.googleAccount.email;
  } else {
    gEl.textContent = '미로그인 (로그인 후 이메일 확인을 눌러주세요)';
    gSub.textContent = 'myaccount.google.com';
  }
  document.getElementById('profileList').innerHTML = prof.profiles.map(p =>
    '<button class="' + (p.active ? '' : 'sec ') + 'sm" onclick="switchProf(\\'' + esc(p.name) + '\\')">' + esc(p.name) + ' (' + p.bookmarksCount + ')</button>'
  ).join('');
  document.getElementById('authList').innerHTML = auth.services.map(s =>
    '<div class="item"><div>' + (s.status === 'logged_in' ? '✅ ' : '⚪ ') + esc(s.nameKo) + '<div class="sub">' + esc(s.email || s.status) + '</div></div>' +
    '<button class="sec sm" onclick="loginSvc(\\'' + esc(s.id) + '\\')">로그인 열기</button></div>'
  ).join('');
}

async function refreshGoogleEmail() {
  document.getElementById('googleEmailDisplay').textContent = 'ELDO에서 확인 중...';
  await api('/api/google/refresh', { method: 'POST', body: '{}' });
  await loadAuthAndProfiles();
}

async function switchProf(name) {
  await api('/api/profiles/use', { method: 'POST', body: JSON.stringify({ name }) });
  await loadAuthAndProfiles();
  await loadBookmarks();
}

async function loginSvc(id) {
  await api('/api/login', { method: 'POST', body: JSON.stringify({ service: id }) });
  await loadStatus();
}

async function loadMemoryAndConfig() {
  const [mem, cfg, tools] = await Promise.all([api('/api/memory'), api('/api/config'), api('/api/tools')]);
  document.getElementById('memList').innerHTML = mem.matches.length
    ? mem.matches.map(l => '<div class="item"><div>' + esc(l) + '</div></div>').join('')
    : '<div class="sub">저장된 장기 기억이 없습니다.</div>';
  document.getElementById('cfgProvider').value = cfg.provider || 'offline';
  document.getElementById('cfgModel').value = cfg.model || '';
  document.getElementById('cfgBaseUrl').value = cfg.baseUrl || '';
  document.getElementById('toolList').innerHTML = tools.tools.map(t =>
    '<div class="item"><div><strong>' + esc(t.name) + '</strong> <span class="sub">(' + esc(t.source) + ')</span><div class="sub">' + esc(t.description) + '</div></div></div>'
  ).join('');
}

async function saveMem() {
  const note = document.getElementById('memInput').value.trim();
  if (!note) return;
  document.getElementById('memInput').value = '';
  await api('/api/memory', { method: 'POST', body: JSON.stringify({ note }) });
  await loadMemoryAndConfig();
}

async function saveCfg() {
  await api('/api/config', {
    method: 'POST',
    body: JSON.stringify({
      provider: document.getElementById('cfgProvider').value,
      model: document.getElementById('cfgModel').value.trim(),
      baseUrl: document.getElementById('cfgBaseUrl').value.trim(),
    }),
  });
  alert('모델 설정이 저장되었습니다.');
}

function esc(s) { return String(s ?? '').replace(/[&<>"']/g, m => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[m])); }

/* ---------------- Browser PCM -> 16kHz Mono WAV Recorder (SpeechBrain Ready) ---------------- */
let activeRec = null;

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
  const writeStr = (off, str) => { for (let i = 0; i < str.length; i++) view.setUint8(off + i, str.charCodeAt(i)); };
  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + numBytes, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeStr(36, 'data');
  view.setUint32(40, numBytes, true);
  let offset = 44;
  for (let i = 0; i < samples.length; i++, offset += 2) {
    const s = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(offset, s < 0 ? s * 0x8000 : s * 0x7fff, true);
  }
  const bytes = new Uint8Array(buf);
  let bin = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    bin += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
  }
  return btoa(bin);
}

async function startWavCapture({ withCaptionHint = false, onCaption = null } = {}) {
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    throw new Error('이 브라우저 환경에서는 마이크 녹음(getUserMedia)을 지원하지 않습니다. localhost 또는 HTTPS로 접속해 주세요.');
  }
  const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
  const AudioCtx = window.AudioContext || window.webkitAudioContext;
  const ctx = new AudioCtx();
  const source = ctx.createMediaStreamSource(stream);
  const proc = ctx.createScriptProcessor(4096, 1, 1);
  const chunks = [];
  let caption = '';
  let speechRec = null;

  if (withCaptionHint) {
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (SR) {
      try {
        speechRec = new SR();
        speechRec.lang = 'ko-KR';
        speechRec.continuous = true;
        speechRec.interimResults = true;
        speechRec.onresult = (ev) => {
          caption = Array.from(ev.results).map(r => r[0]?.transcript || '').join(' ').trim();
          if (onCaption) onCaption(caption);
        };
        speechRec.start();
      } catch {}
    }
  }

  const levelEl = document.getElementById('micLevelBar');
  proc.onaudioprocess = (ev) => {
    const data = ev.inputBuffer.getChannelData(0);
    chunks.push(new Float32Array(data));
    let sum = 0;
    for (let i = 0; i < data.length; i++) sum += data[i] * data[i];
    const rms = Math.sqrt(sum / data.length);
    if (levelEl) levelEl.style.width = Math.min(100, Math.round(rms * 360)) + '%';
  };
  source.connect(proc);
  proc.connect(ctx.destination);

  return {
    stop: async () => {
      try { if (speechRec) speechRec.stop(); } catch {}
      try { proc.disconnect(); source.disconnect(); } catch {}
      stream.getTracks().forEach(t => t.stop());
      const sampleRate = ctx.sampleRate || 44100;
      try { await ctx.close(); } catch {}
      if (levelEl) levelEl.style.width = '0%';
      const total = chunks.reduce((a, c) => a + c.length, 0);
      const merged = new Float32Array(total);
      let pos = 0;
      for (const c of chunks) { merged.set(c, pos); pos += c.length; }
      const pcm16k = downsampleTo16k(merged, sampleRate);
      return { audioBase64: encodeWavBase64(pcm16k, 16000), durationSec: +(pcm16k.length / 16000).toFixed(2), transcriptHint: caption };
    },
  };
}

async function loadVoiceAndCalendar() {
  try {
    const [vs, cal] = await Promise.all([api('/api/voice/status'), api('/api/calendar')]);
    const pill = document.getElementById('voiceStatusPill');
    if (vs.enrolled) {
      pill.textContent = '✅ 등록 완료 (' + (vs.backend?.owner?.sampleCount || 1) + '샘플)';
      pill.className = 'pill ok';
    } else {
      pill.textContent = '○ 목소리 미등록';
      pill.className = 'pill';
    }
    const meta = document.getElementById('voiceEngineMeta');
    meta.textContent = '모델: ' + (vs.config?.model || 'speechbrain/spkrec-ecapa-voxceleb') +
      ' · SpeechBrain: ' + (vs.speechbrainInstalled ? '설치됨' : '미설치') +
      ' · Gemini 오디오: ' + (vs.geminiReady ? '연결됨' : '로컬 한국어 파서 폴백') +
      (vs.serviceRunning ? ' · 고속 서비스 ON' : '');

    if (vs.config) {
      document.getElementById('voiceThreshold').value = vs.config.threshold ?? 0.35;
      document.getElementById('thrVal').textContent = Number(vs.config.threshold ?? 0.35).toFixed(2);
      document.getElementById('voiceWakeReq').checked = Boolean(vs.config.requireWakeWord);
      document.getElementById('voiceWakeWords').value = (vs.config.wakeWords || []).join(', ');
    }

    const auditEl = document.getElementById('voiceAuditList');
    const audits = vs.recentAudit || [];
    auditEl.innerHTML = audits.length
      ? audits.map(a => '<div class="item"><div>' + (a.allowed === false ? '🚫 차단' : '✅ ' + esc(a.action || 'verify')) +
          (a.score !== undefined ? ' (유사도 ' + esc(a.score) + ')' : '') +
          '<div class="sub">' + esc((a.ts || '').replace('T', ' ').slice(0, 19)) + (a.transcript ? ' · ' + esc(a.transcript) : '') + '</div></div></div>').join('')
      : '<div class="sub">아직 음성 인증 기록이 없습니다.</div>';

    renderCalendarList(cal.events || []);
    const dateEl = document.getElementById('calDate');
    if (dateEl && !dateEl.value) dateEl.value = new Date().toISOString().slice(0, 10);
  } catch {}
}

function renderCalendarList(events) {
  const el = document.getElementById('calendarList');
  if (!events.length) {
    el.innerHTML = '<div class="sub">등록된 일정이 없습니다. 위 폼이나 본인 음성으로 일정을 추가해 보세요.</div>';
    return;
  }
  el.innerHTML = events.map(e =>
    '<div class="item"><div style="min-width:0;flex:1;"><div><strong>' + esc(e.title) + '</strong></div>' +
    '<div class="sub">📅 ' + esc(e.date) + (e.startTime ? ' ' + esc(e.startTime) : '') + (e.location ? ' · 📍 ' + esc(e.location) : '') + ' · ' + esc(e.source || 'manual') + '</div></div>' +
    '<div class="row"><button class="sec sm" onclick="openBm(\\'' + esc(e.googleCalendarUrl) + '\\')">Google ↗</button>' +
    '<button class="danger sm" onclick="deleteCalItem(\\'' + esc(e.id) + '\\')">삭제</button></div></div>'
  ).join('');
}

async function saveVoiceCfg() {
  await api('/api/voice/config', {
    method: 'POST',
    body: JSON.stringify({
      threshold: Number(document.getElementById('voiceThreshold').value),
      requireWakeWord: document.getElementById('voiceWakeReq').checked,
      wakeWords: document.getElementById('voiceWakeWords').value,
    }),
  });
  await loadVoiceAndCalendar();
  document.getElementById('enrollResult').textContent = '✅ 보안 설정이 저장되었습니다.';
}

async function toggleVoiceEnroll(append) {
  const btn = document.getElementById('enrollBtn');
  const out = document.getElementById('enrollResult');
  if (activeRec && activeRec.mode === 'enroll') {
    const rec = activeRec;
    activeRec = null;
    btn.textContent = '🎙️ 본인 목소리 등록 시작';
    btn.classList.remove('danger');
    out.textContent = 'SpeechBrain (ECAPA-TDNN) 성문 벡터 추출 중...';
    const captured = await rec.handle.stop();
    const res = await api('/api/voice/enroll', {
      method: 'POST',
      body: JSON.stringify({ audioBase64: captured.audioBase64, label: 'owner', append: rec.append }),
    });
    out.textContent = res.ok
      ? '✅ 본인 목소리 등록 완료! (' + captured.durationSec + '초 · ECAPA-TDNN ' + (res.embeddingDim || 192) + '차원 · 누적 ' + (res.sampleCount || 1) + '샘플)'
      : '⚠️ 등록 실패: ' + (res.error || '알 수 없는 오류');
    await loadVoiceAndCalendar();
    return;
  }
  try {
    const handle = await startWavCapture();
    activeRec = { mode: 'enroll', append, handle };
    btn.textContent = '⏹️ 녹음 완료 (5~10초 후 클릭)';
    btn.classList.add('danger');
    out.textContent = '🎙️ 녹음 중... 자연스럽게 5~10초 동안 말한 뒤 버튼을 다시 눌러주세요.';
  } catch (err) {
    out.textContent = '⚠️ 마이크 오류: ' + err.message;
  }
}

async function resetVoicePrint() {
  if (!confirm('등록된 본인 목소리 성문을 초기화할까요?')) return;
  await api('/api/voice/reset', { method: 'POST', body: '{}' });
  document.getElementById('enrollResult').textContent = '초기화 완료. 다시 본인 목소리를 등록해 주세요.';
  await loadVoiceAndCalendar();
}

async function runVoiceCommandCapture(btnEl, resultEl, fromChatTab = false) {
  if (activeRec && activeRec.mode === 'command') {
    const rec = activeRec;
    activeRec = null;
    btnEl.classList.remove('recording');
    btnEl.textContent = fromChatTab ? '🎙️' : '🎙️ 눌러서 본인 목소리로 지시하기';
    if (resultEl) resultEl.innerHTML = '<div class="gate-box">🔍 1차 관문: SpeechBrain ECAPA-TDNN 본인 목소리 검증 중...</div>';
    const captured = await rec.handle.stop();
    const resRaw = await fetch('/api/voice/command', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      credentials: 'same-origin',
      body: JSON.stringify({
        audioBase64: captured.audioBase64,
        transcriptHint: captured.transcriptHint,
        topic: currentTopic,
      }),
    });
    const res = await resRaw.json();
    const v = res.verification || {};
    const cls = res.ok && !res.blocked ? 'pass' : 'block';
    const html =
      '<div class="gate-box ' + cls + '">' +
      '<strong>' + (res.ok && !res.blocked ? '✅ 1차 관문 통과 (본인 목소리)' : '🚫 보안 차단 (' + esc(res.stage || 'blocked') + ')') + '</strong>\n' +
      'SpeechBrain 유사도: ' + esc(v.score ?? '-') + ' / 기준 ' + esc(v.threshold ?? '-') + ' (' + esc(captured.durationSec) + '초)\n' +
      (res.transcript ? '인식된 명령: "' + esc(res.transcript) + '"\n' : '') +
      esc(res.reply || res.error || '') +
      '</div>';
    if (resultEl) resultEl.innerHTML = html;
    if (fromChatTab) {
      const box = document.getElementById('chatMsgs');
      box.innerHTML += '<div class="msg assistant">' + esc((res.ok ? '🎙️ [본인 음성 인증 ✅] ' : '🚫 [음성 차단] ') + (res.reply || res.error || '')) + '</div>';
      box.scrollTop = box.scrollHeight;
    }
    await loadVoiceAndCalendar();
    return;
  }
  try {
    const hintEl = document.getElementById('liveCaptionHint');
    if (hintEl) hintEl.textContent = '🎙️ 듣는 중... 말씀이 끝나면 버튼을 다시 누르세요.';
    const handle = await startWavCapture({
      withCaptionHint: true,
      onCaption: (txt) => { if (hintEl) hintEl.textContent = '인식 미리보기: ' + txt; },
    });
    activeRec = { mode: 'command', handle };
    btnEl.classList.add('recording');
    btnEl.textContent = fromChatTab ? '⏹️' : '⏹️ 녹음 중지 및 본인 인증 실행';
  } catch (err) {
    if (resultEl) resultEl.innerHTML = '<div class="gate-box block">⚠️ 마이크 오류: ' + esc(err.message) + '</div>';
  }
}

function toggleVoiceCommand() {
  runVoiceCommandCapture(document.getElementById('cmdVoiceBtn'), document.getElementById('voiceGateResult'), false);
}

function toggleQuickVoiceCmd() {
  runVoiceCommandCapture(document.getElementById('chatMicBtn'), null, true);
}

async function addCalendarManual() {
  const title = document.getElementById('calTitle').value.trim();
  if (!title) return;
  await api('/api/calendar', {
    method: 'POST',
    body: JSON.stringify({
      title,
      date: document.getElementById('calDate').value,
      startTime: document.getElementById('calTime').value,
      location: document.getElementById('calLocation').value.trim(),
      source: 'browser-ui',
    }),
  });
  document.getElementById('calTitle').value = '';
  document.getElementById('calLocation').value = '';
  await loadVoiceAndCalendar();
}

async function deleteCalItem(id) {
  await api('/api/calendar/delete', { method: 'POST', body: JSON.stringify({ query: id }) });
  await loadVoiceAndCalendar();
}

async function refreshAll() {
  await Promise.all([loadStatus(), loadTopicsAndChat()]);
}

(async () => {
  const params = new URLSearchParams(location.search);
  const pairToken = params.get('pair');
  if (pairToken) {
    await fetch('/api/pair', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ code: pairToken }), credentials: 'same-origin' });
    history.replaceState({}, '', '/' + location.hash);
  }
  await refreshAll();
  if (location.hash === '#voice') {
    switchTab('voice');
  }
  setInterval(loadStatus, 10000);
})();
</script>
</body>
</html>`;
}

/**
 * Start the ELDO Mobile Web Workbench & Smartphone Remote Server.
 */
export async function startMobileServer({
  host = "0.0.0.0",
  port = 8765,
  home,
  connectAiHome,
  assistantHome,
  voiceDir,
  voiceVerifierOverride = null,
  voiceGeminiOverride = null,
  token: customToken = null,
  pin: customPin = null,
} = {}) {
  const ws = ensureAssistantWorkspace({ assistantHome, connectAiHome });
  const token = customToken || randomBytes(24).toString("hex");
  const pin = customPin || String(100000 + (randomBytes(4).readUInt32BE(0) % 900000));

  function isAuthed(req) {
    const hdr = req.headers["x-eldo-mobile-token"];
    if (hdr && safeEq(hdr, token)) return true;
    const cookies = parseCookies(req.headers.cookie || "");
    if (cookies.eldo_pair && safeEq(cookies.eldo_pair, token)) return true;
    return false;
  }

  function sendJson(res, status, data, extraHeaders = {}) {
    res.writeHead(status, {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
      ...extraHeaders,
    });
    res.end(JSON.stringify(data));
  }

  const server = http.createServer(async (req, res) => {
    try {
      const urlObj = new URL(req.url || "/", "http://127.0.0.1");
      const pathname = urlObj.pathname;

      if (pathname === "/manifest.json") {
        res.writeHead(200, { "content-type": "application/manifest+json; charset=utf-8" });
        res.end(MANIFEST_JSON);
        return;
      }
      if (pathname === "/" || pathname === "/index.html") {
        res.writeHead(200, { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" });
        res.end(mobileHtml());
        return;
      }
      if (pathname === "/api/health") {
        sendJson(res, 200, { ok: true, service: "eldo-mobile-assistant" });
        return;
      }
      if (pathname === "/api/pair" && req.method === "POST") {
        const body = await readJsonBody(req);
        const code = String(body.code || "").trim();
        if (safeEq(code, token) || safeEq(code, pin)) {
          sendJson(
            res,
            200,
            { ok: true, paired: true },
            { "set-cookie": `eldo_pair=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=2592000` },
          );
          return;
        }
        sendJson(res, 401, { ok: false, error: "Invalid PIN or pairing token" });
        return;
      }

      if (!isAuthed(req)) {
        sendJson(res, 401, { ok: false, error: "PAIR_REQUIRED" });
        return;
      }

      if (pathname === "/api/status" && req.method === "GET") {
        const browser = await probeEldo({ home, timeout: 1500 });
        let approvals = [];
        if (browser.reachable) {
          try {
            const client = createEldoClient({ home, timeout: 2000 });
            const ap = await client.approvals();
            approvals = Array.isArray(ap) ? ap : (ap.approvals || []);
          } catch {}
        }
        sendJson(res, 200, { ok: true, browser, approvals });
        return;
      }

      if (pathname === "/api/topics" && req.method === "GET") {
        sendJson(res, 200, { ok: true, topics: listTopics({ assistantHome: ws.dir }) });
        return;
      }

      if (pathname === "/api/session" && req.method === "GET") {
        const topic = urlObj.searchParams.get("topic") || "general";
        sendJson(res, 200, { ok: true, topic, messages: readSession(topic, { assistantHome: ws.dir }) });
        return;
      }

      if (pathname === "/api/chat" && req.method === "POST") {
        const body = await readJsonBody(req);
        const result = await runAssistantTurn(body.message || "", {
          topic: body.topic || "general",
          home,
          connectAiHome,
          assistantHome: ws.dir,
        });
        sendJson(res, 200, result);
        return;
      }

      if (pathname === "/api/browser/open" && req.method === "POST") {
        const body = await readJsonBody(req);
        const result = await startBrowser({
          home,
          connectAiHome,
          url: body.url,
          mobile: Boolean(body.mobile),
          silent: true,
        });
        sendJson(res, 200, result);
        return;
      }

      if (pathname === "/api/browser/stop" && req.method === "POST") {
        sendJson(res, 200, await stopBrowser({ home, connectAiHome }));
        return;
      }

      if (pathname === "/api/bookmarks" && req.method === "GET") {
        const q = urlObj.searchParams.get("q") || "";
        const limit = Number(urlObj.searchParams.get("limit")) || 30;
        sendJson(res, 200, searchEldoBookmarks(q, { home, limit }));
        return;
      }

      if (pathname === "/api/auth" && req.method === "GET") {
        sendJson(res, 200, checkAuthStatus({ home }));
        return;
      }

      if (pathname === "/api/google/refresh" && req.method === "POST") {
        sendJson(res, 200, await detectLiveGoogleAccount({ home, connectAiHome }));
        return;
      }

      if (pathname === "/api/login" && req.method === "POST") {
        const body = await readJsonBody(req);
        sendJson(res, 200, await loginService(body.service, { home, connectAiHome, silent: true }));
        return;
      }

      if (pathname === "/api/profiles" && req.method === "GET") {
        sendJson(res, 200, listProfiles({ home }));
        return;
      }

      if (pathname === "/api/profiles/use" && req.method === "POST") {
        const body = await readJsonBody(req);
        sendJson(res, 200, useProfile(body.name, { home, connectAiHome }));
        return;
      }

      if (pathname === "/api/memory" && req.method === "GET") {
        sendJson(res, 200, searchMemory(urlObj.searchParams.get("q") || "", { assistantHome: ws.dir }));
        return;
      }

      if (pathname === "/api/memory" && req.method === "POST") {
        const body = await readJsonBody(req);
        sendJson(res, 200, appendMemory(body.note || "", { tag: body.tag || "mobile", assistantHome: ws.dir }));
        return;
      }

      if (pathname === "/api/config" && req.method === "GET") {
        sendJson(res, 200, loadAssistantConfig({ assistantHome: ws.dir }));
        return;
      }

      if (pathname === "/api/config" && req.method === "POST") {
        const body = await readJsonBody(req);
        sendJson(res, 200, saveAssistantConfig(body, { assistantHome: ws.dir }));
        return;
      }

      if (pathname === "/api/schedules" && req.method === "GET") {
        sendJson(res, 200, { schedules: listSchedules({ assistantHome: ws.dir }) });
        return;
      }

      if (pathname === "/api/schedules" && req.method === "POST") {
        const body = await readJsonBody(req);
        sendJson(res, 200, addSchedule(body, { assistantHome: ws.dir }));
        return;
      }

      if (pathname === "/api/tools" && req.method === "GET") {
        const { tools, pluginErrors, pluginsDir } = await loadAssistantTools({ home, connectAiHome, assistantHome: ws.dir });
        sendJson(res, 200, {
          pluginsDir,
          pluginErrors,
          tools: [...tools.values()].map(({ name, source, description }) => ({ name, source, description })),
        });
        return;
      }

      if (pathname === "/api/approvals" && req.method === "POST") {
        const body = await readJsonBody(req);
        const client = createEldoClient({ home, timeout: 4000 });
        sendJson(res, 200, await client.answerApproval(body.id, Boolean(body.ok)));
        return;
      }

      /* ---------------- SpeechBrain (ECAPA-TDNN) Voice Guard & Calendar APIs ---------------- */

      if (pathname === "/api/voice/status" && req.method === "GET") {
        sendJson(res, 200, await getVoiceGuardStatus({ assistantHome: ws.dir, connectAiHome, voiceDir }));
        return;
      }

      if (pathname === "/api/voice/config" && req.method === "POST") {
        const body = await readJsonBody(req);
        sendJson(res, 200, { ok: true, config: saveVoiceGuardConfig(body, { assistantHome: ws.dir, connectAiHome, voiceDir }) });
        return;
      }

      if (pathname === "/api/voice/enroll" && req.method === "POST") {
        const body = await readJsonBody(req, 16 * 1024 * 1024);
        const audioBuffer = Buffer.from(String(body.audioBase64 || ""), "base64");
        const result = await enrollOwnerVoice(
          { audioBuffer, filename: body.filename || "owner.wav", label: body.label || "owner", append: Boolean(body.append) },
          { assistantHome: ws.dir, connectAiHome, voiceDir },
        );
        sendJson(res, result.ok ? 200 : 400, result);
        return;
      }

      if (pathname === "/api/voice/reset" && req.method === "POST") {
        sendJson(res, 200, await resetOwnerVoice({ assistantHome: ws.dir, connectAiHome, voiceDir }));
        return;
      }

      if (pathname === "/api/voice/command" && req.method === "POST") {
        const body = await readJsonBody(req, 16 * 1024 * 1024);
        const audioBuffer = Buffer.from(String(body.audioBase64 || ""), "base64");
        const result = await verifyAndExecuteVoiceCommand({
          audioBuffer,
          filename: body.filename || "command.wav",
          mimeType: body.mimeType || "audio/wav",
          transcriptHint: body.transcriptHint || "",
          topic: body.topic || "general",
          threshold: body.threshold,
          home,
          connectAiHome,
          assistantHome: ws.dir,
          voiceDir,
          verifierOverride: voiceVerifierOverride,
          geminiOverride: voiceGeminiOverride,
        });
        sendJson(res, result.statusCode || (result.blocked ? 403 : 200), result);
        return;
      }

      if (pathname === "/api/calendar" && req.method === "GET") {
        const date = urlObj.searchParams.get("date") || "";
        const query = urlObj.searchParams.get("q") || "";
        sendJson(res, 200, listCalendarEvents({ date, query, assistantHome: ws.dir }));
        return;
      }

      if (pathname === "/api/calendar" && req.method === "POST") {
        const body = await readJsonBody(req);
        sendJson(res, 200, addCalendarEvent(body, { assistantHome: ws.dir }));
        return;
      }

      if ((pathname === "/api/calendar/delete" && req.method === "POST") || (pathname === "/api/calendar" && req.method === "DELETE")) {
        const body = await readJsonBody(req);
        sendJson(res, 200, deleteCalendarEvent(body.id || body.query || "", { date: body.date || "", assistantHome: ws.dir }));
        return;
      }

      if (pathname === "/api/calendar.ics" && req.method === "GET") {
        const ics = exportCalendarIcs({ assistantHome: ws.dir });
        res.writeHead(200, {
          "content-type": "text/calendar; charset=utf-8",
          "content-disposition": 'attachment; filename="eldo-calendar.ics"',
        });
        res.end(ics);
        return;
      }

      sendJson(res, 404, { ok: false, error: "Not found" });
    } catch (err) {
      sendJson(res, 500, { ok: false, error: err?.message || String(err) });
    }
  });

  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, host, () => {
      server.removeListener("error", reject);
      resolve();
    });
  });

  const addr = server.address();
  const actualPort = typeof addr === "object" && addr ? addr.port : port;
  const lanIps = getLanAddresses();
  const localUrl = `http://127.0.0.1:${actualPort}/?pair=${token}`;
  const lanUrls = lanIps.map((i) => ({
    interface: i.interface,
    url: `http://${i.address}:${actualPort}`,
    pairUrl: `http://${i.address}:${actualPort}/?pair=${token}`,
  }));

  return {
    port: actualPort,
    host,
    token,
    pin,
    localUrl,
    lanUrls,
    workspace: ws.dir,
    close: () => new Promise((resolve) => server.close(resolve)),
  };
}
