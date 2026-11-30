<div align="center">

<a href="https://github.com/sujin777/eldo_sj">
  <img src="docs/hero-banner.png" alt="eldo_sj by sujin777 — Personal AI Browser & Assistant" width="100%" />
</a>

<br />
<br />

<p>
  <a href="#installation--quick-start"><img src="https://img.shields.io/badge/INSTALL-npx_sujin777%2Feldo__sj-D6892A?style=for-the-badge&labelColor=0B0A09" alt="Install via npx sujin777/eldo_sj" /></a>
  <img src="https://img.shields.io/badge/Node.js-20%2B-141210?style=for-the-badge&logo=node.js&logoColor=F4CE86" alt="Node.js 20+" />
  <img src="https://img.shields.io/badge/Zero_npm_deps-MIT-141210?style=for-the-badge&labelColor=0B0A09&color=141210" alt="Zero npm deps MIT" />
</p>

<p>
  <strong>English</strong> &nbsp;·&nbsp;
  <a href="README.ko.md">한국어</a> &nbsp;·&nbsp;
  <a href="https://github.com/sujin777/eldo_sj">sujin777/eldo_sj</a> &nbsp;·&nbsp;
  <a href="https://github.com/sujin777">@sujin777</a>
</p>

<br />

<h3>Connect Once. Let It Run.</h3>

<p>
  13 open-source AI agents. One browser. <b>You hold the keys.</b><br />
  <sub>Claude Code · Codex · Antigravity · Cursor · Zero npm dependencies · MIT</sub>
</p>

</div>

<br />

## Installation & Quick Start

> **Requires Node.js 20+** — No manual `.exe` or `.dmg` installer needed. One command installs the ELDO Chromium engine, applies the Windows `ext`-mode bridge & visible-window patches, syncs AI agent skills, and creates a desktop launcher.

### 1. One-Line All-in-One Install (Clean Reinstall by Default · Personal Data Preserved)

```bash
npx sujin777/eldo_sj
```

By default, `setup` performs a **clean remove-and-reinstall** of disposable browser engine & extension caches while **preserving 100% of your personal data**:
- **Cleaned & freshly reinstalled**: `engine/`, `bridge-ext/`, `theme-ext/`, `search-ext/`, launcher scripts (pass `--keep-engine` to skip re-downloading the engine)
- **Strictly preserved**: `profile/` (cookies, logins, bookmarks, history), `profiles/` (multi-account profiles), `config.json`, `auth-state.json`, `routines.json`, and `~/.connect-ai/assistant/` (`USER.md`, `SOUL.md`, `MEMORY.md`, `calendar.json`, `voice/` speaker embedding & audit log, sessions, custom plugins)

1. Downloads & extracts the codec-complete **ELDO Chromium engine** (Windows x64/arm64, macOS arm64/x64) into `~/.connect-ai/browser/engine`
2. Prepares your isolated profile (`~/.connect-ai/browser/profile`) and Personal AI Assistant workspace (`~/.connect-ai/assistant`)
3. Applies the **Windows `ext`-mode UTF-16LE bridge patch** (fixes `CAB_NO_BRIDGE`) and **visible window spawn patch**
4. Syncs the `eldo-browser` skill to all detected AI agents (Claude Code, Antigravity, Codex, Cursor, `.agents`)
5. Automatically creates a **Desktop shortcut** (`ELDO Browser.lnk` / `.command` / `.desktop`) and launcher (`~/.connect-ai/browser/Launch-ELDO.cmd` / `launch-eldo.sh`) and starts ELDO (pass `--no-shortcut` to skip)

### 2. Optional: Global CLI Install (`eldo` command)

```bash
npm install -g github:sujin777/eldo_sj
eldo setup
```

### 3. Browser Control & Diagnostics

```bash
npx sujin777/eldo_sj setup                          # Install/verify engine, apply patches, sync skills & launch
npx sujin777/eldo_sj start                          # Launch ELDO browser (ext mode with Windows bridge fix)
npx sujin777/eldo_sj start "https://youtube.com"    # Launch ELDO browser and open a URL
npx sujin777/eldo_sj stop                           # Stop running ELDO browser daemon
npx sujin777/eldo_sj doctor                         # Check engine, bridge patch, agents & live browser status
npx sujin777/eldo_sj probe --json                   # Machine-readable live HTTP /api/health probe
npx sujin777/eldo_sj patch                          # Re-check or apply Windows ext-mode bridge/window patches
```

> **Windows Tip**: If you run `start` from a non-interactive/sandboxed agent shell and no desktop window appears, launch ELDO directly from your own PowerShell or double-click `%USERPROFILE%\.connect-ai\browser\Launch-ELDO.cmd`.

<br />

## How to Use ELDO (Simple 4-Step Guide Anyone Can Follow)

### What is ELDO?
ELDO is a web browser just like Chrome, except it has a **special gold-framed room for your AI helper**.

- **Your tabs stay safe**: Your AI helper works only inside its own gold-framed window and never touches the tabs you are reading.
- **Only you control passwords & payments**: The AI never types your password, 2FA code, or credit card — it pauses and asks you first.
- **Everything stays on your computer**: Your logins stay locally on your own PC and are never sent to external servers.

### Follow These 4 Easy Steps!

#### Step 1 · Install with One Line
Open your **Terminal** (on Windows, search for `PowerShell` in the Start Menu), paste the line below, and press **Enter**:

```bash
npx sujin777/eldo_sj
```

That's it! It automatically installs the ELDO browser engine, applies the Windows fixes, and connects your AI coding agents — no manual `.exe` download needed.

#### Step 2 · Open the ELDO Browser
Type this and press **Enter**:

```bash
npx sujin777/eldo_sj start
```

> 💡 On Windows, you can also double-click `%USERPROFILE%\.connect-ai\browser\Launch-ELDO.cmd` anytime to open ELDO right away!

#### Step 3 · Sign In Once Yourself
Inside the ELDO browser window, sign in normally to the sites you want your AI to help with (YouTube, Google, Instagram, X, etc.). Once signed in, you don't need to share passwords with the AI.

#### Step 4 · Ask Your AI in Plain Language!
Keep ELDO open and simply ask your AI (Antigravity, Claude Code, Codex, Cursor, etc.) what you want:

- *"Use ELDO browser to leave a comment 'Hello!' on this YouTube video"*
- *"Open this site in ELDO and summarize what is on the page"*
- *"Draft a blog post for me in ELDO"*

A gold-framed **"AI Working"** window appears while the AI clicks and types for you, and closes only the tabs it opened when done!

### Everyday Commands Cheat Sheet

| What you want to do | Command |
| :--- | :--- |
| First-time all-in-one setup | `npx sujin777/eldo_sj` |
| Open ELDO browser | `npx sujin777/eldo_sj start` |
| Open ELDO directly to a website | `npx sujin777/eldo_sj start "https://www.youtube.com"` |
| Open a service login page in ELDO | `npx sujin777/eldo_sj login youtube` |
| Check which services are logged in | `npx sujin777/eldo_sj auth status` |
| Import all Chrome bookmarks into ELDO | `npx sujin777/eldo_sj import bookmarks --browser chrome --all-profiles` |
| List local Chrome/Edge/Brave profiles | `npx sujin777/eldo_sj import list` |
| Manage separate multi-account profiles | `npx sujin777/eldo_sj profile create work` · `profile use work` |
| Start HTTPS Mobile PWA & Voice/Calendar Dashboard | `npx sujin777/eldo_sj mobile --port 8765 --https` |
| Access Home PC from Office / LTE (Tailscale HTTPS VPN) | `npx sujin777/eldo_sj mobile --tailscale` · `remote setup` |
| Install & check SpeechBrain owner voice guard | `npx sujin777/eldo_sj voice setup` · `voice status` |
| Manage calendar & bidirectional Google Calendar sync | `npx sujin777/eldo_sj calendar list` · `calendar sync` |
| Run 21-platform monetization automation benchmark | `npx sujin777/eldo_sj benchmark` |
| Close ELDO browser | `npx sujin777/eldo_sj stop` |
| Check if everything is healthy | `npx sujin777/eldo_sj doctor` |
| Browse all 14 AI Employees | `npx sujin777/eldo_sj list` |

### Quick Help (FAQ)

- **Q. I ran `start` but don't see a window!**  
  When started inside a hidden AI agent shell, Windows may hide the window. Run `npx sujin777/eldo_sj start` in your own PowerShell or double-click `%USERPROFILE%\.connect-ai\browser\Launch-ELDO.cmd`.
- **Q. The AI paused and asked me to log in!**  
  That's by design for your safety. Sign in yourself inside the ELDO window, then tell your AI **"Done logging in!"** and it will continue.
- **Q. How do I know everything is connected properly?**  
  Run `npx sujin777/eldo_sj doctor` — if you see green checkmarks (`✓`) for `Browser Engine` and `ELDO Browser (bridge=true)`, you're all set!

<br />

## Extensible Personal AI Assistant & Smartphone PWA (Inspired by HKUDS/nanobot)

Inspired by [`HKUDS/nanobot`](https://github.com/HKUDS/nanobot), ELDO includes a lightweight, zero-dependency **Personal AI Assistant** and a **Smartphone Mobile PWA** to control your browser from anywhere on your Wi-Fi.

### 1. Personal Assistant Workspace (`~/.connect-ai/assistant/`, preserved across reinstalls)
- **`SOUL.md` / `USER.md` / `MEMORY.md` / `HEARTBEAT.md`**: Persona, user preferences, long-term memory, and routine checklist
- **`sessions/*.jsonl`**: Topic-based conversation history
- **`plugins/*.mjs`**: Drop-in tool plugins auto-discovered at runtime
- **Provider-agnostic**: Works offline with built-in ELDO tools out of the box, or connects to **Ollama**, **OpenAI**, and **OpenRouter**

```bash
npx sujin777/eldo_sj assistant init
npx sujin777/eldo_sj assistant chat "브라우저 상태 확인해 줘"
npx sujin777/eldo_sj assistant memory add "Check YouTube comments every morning at 9am"
npx sujin777/eldo_sj assistant plugins
npx sujin777/eldo_sj assistant config --provider ollama --model llama3.2 --base-url http://127.0.0.1:11434/v1
```

#### Build a Drop-in Tool Plugin (10 Lines)
Drop any `.mjs` file into `~/.connect-ai/assistant/plugins/my-tool.mjs` and it is auto-registered immediately:
```js
export default {
  name: "today_brief",
  description: "Returns today's date and a quick greeting.",
  async run({ name = "Founder" } = {}) {
    return { greeting: `Hello ${name}, ready to ship!`, date: new Date().toISOString() };
  },
};
```

### 2. Smartphone Remote Control (HTTPS Mobile PWA) & Mobile Viewport
```bash
# Start PIN-protected HTTPS Mobile PWA + auto-managed SpeechBrain server (--https for Wi-Fi mic, --tailscale for office/LTE)
npx sujin777/eldo_sj mobile --port 8765 --https
npx sujin777/eldo_sj mobile --tailscale          # Control home PC from office / LTE via private Tailscale HTTPS
npx sujin777/eldo_sj remote setup                # Install Tailscale · check status with `eldo remote status`
# On Windows, you can also run Run.bat (or Run.bat --https / Run.bat --tailscale) to launch immediately in Ego Lite!
```
1. Open the printed **`Phone (Wi-Fi)` URL** on your smartphone browser (accept the local self-signed TLS prompt once when using `--https` to unlock smartphone microphone recording & PWA install).
2. Enter the **6-digit PIN** to pair securely.
3. Tap **Add to Home Screen** on iOS Safari / Android Chrome to use ELDO like a native mobile app:
   - **💬 AI Assistant**: Topic-based chat, quick verified voice button (`🎙️`), memory, and plugins
   - **🎙️ Voice & Calendar**: Owner voice enrollment/verification (`SpeechBrain ECAPA-TDNN`), 1-time dynamic challenge, calendar CRUD & Google Calendar sync
   - **🌐 Browser**: Open desktop/mobile URLs in ELDO, search & launch imported Chrome bookmarks, view signed-in Google email & switch multi-account profiles
   - **🧠 Memory & Settings**: Manage long-term `MEMORY.md`, LLM providers, and loaded plugins
   - **✅ Approvals**: One-tap approve/reject for HITL login, 2FA, and checkout prompts
4. Launch ELDO browser directly in smartphone viewport mode (`412x915` mobile UA):
   ```bash
   npx sujin777/eldo_sj start "https://m.youtube.com" --mobile
   ```

### 3. Service Login, Google Email Display, Multi-Account Profiles & Chrome Bookmark Import
```bash
npx sujin777/eldo_sj auth status
npx sujin777/eldo_sj google --refresh   # Shows logged-in Google email & working myaccount/wallet/passwords links
npx sujin777/eldo_sj login youtube
npx sujin777/eldo_sj profile create work --desc "Work account"
npx sujin777/eldo_sj profile use work
npx sujin777/eldo_sj import list
npx sujin777/eldo_sj import bookmarks --browser chrome --all-profiles
npx sujin777/eldo_sj benchmark --dry-run
npx sujin777/eldo_sj benchmark
```

<br />

### 4. Owner-Only Voice Verification (`SpeechBrain ECAPA-TDNN`), Gemini Audio & Calendar Manager

Built into ELDO Browser & Mobile PWA (`🎙️ 음성·일정` tab and toolbar popup shortcut):

1. **Enrollment**: Captures 5–10s 16kHz mono `.wav` via off-main-thread **`AudioWorklet`** + energy-based **VAD silence trimming** and stores a 192-dim **SpeechBrain ECAPA-TDNN** (`speechbrain/spkrec-ecapa-voxceleb`) speaker embedding locally in `~/.connect-ai/assistant/voice/`.
2. **Gate 1 (Speaker Verification)**: Computes cosine similarity against the owner embedding; non-owner voices below threshold (default `0.35`, configurable) are **blocked immediately with HTTP 403** and logged to `audit.jsonl`.
3. **Gate 2 (Replay-Attack Guard + Gemini Direct Audio + Calendar/Assistant)**:
   - Enforces wake-word / date check (`엘도`, `eldo`, `오늘`) plus an optional **single-use 2-digit dynamic spoken challenge** (with Korean number recognition) to defeat audio replay attacks.
   - Sends verified `.wav` bytes directly to **Gemini (`gemini-2.5-flash`)** for simultaneous transcription and calendar/browser command routing (with an automatic offline Korean intent parser fallback).
   - Persists events in `~/.connect-ai/assistant/calendar.json` with **Google Calendar API v3 bidirectional OAuth 2.0 sync** (`eldo calendar connect` / `sync`), 1-click Google Calendar links, and `.ics` export.

```bash
npx sujin777/eldo_sj voice setup                  # Isolated ~/.connect-ai/voice-venv + ECAPA-TDNN warmup
npx sujin777/eldo_sj voice status                 # Check enrollment, threshold, venv & Google Calendar sync
npx sujin777/eldo_sj mobile --port 8765 --https   # HTTPS PWA (enables smartphone Wi-Fi mic) + auto voice server
npx sujin777/eldo_sj calendar connect             # 1-command Google Calendar OAuth 2.0 bidirectional sync
npx sujin777/eldo_sj calendar sync                # Pull remote Google events & push unsynced local events
npx sujin777/eldo_sj calendar add "Team Sync" --date 2026-11-30 --time 15:00
npx sujin777/eldo_sj calendar list
npx sujin777/eldo_sj calendar delete "Team Sync"
```

### 5. Hover-Reveal Top-Right Video Speed Controller (Built-in Browser Extension)

Works automatically on **every HTML5 `<video>` website** (YouTube, Shorts, Netflix, Naver TV, Vimeo, X, Instagram, embedded iframes) via `assets/google-fix-ext/video-speed.js`:

- **Auto-Hiding Hover UX**: Completely invisible (`opacity: 0`) during normal viewing; smoothly reveals **only when hovering the top-right corner of the video** and disappears the moment your cursor moves away.
- **Fine-Grained `0.05x` Stepping**: `−` / `+` buttons adjust speed in **`0.05x` increments (`0.05x–4.0x`)**; click the center speed badge to reset to `1.0x` immediately.
- **One-Click Presets & Shortcuts**: `0.5x` · `1x` · `1.25x` · `1.5x` · `2x` · `3x` buttons, fullscreen-safe Shadow DOM rendering, plus keyboard shortcuts (`[`: `-0.05x`, `]`: `+0.05x`, `\`: reset `1.0x`).

<br />

## 21-Platform Monetization Automation Benchmark (`2026-11-29`)

Measured live on Windows 11 with `eldo_sj` v1.3.0 (`ext` mode · `bridge: true`, zero CAPTCHA/WAF bypassing):  
**Summary: `20 / 21 PASS` · `1 BLOCKED_CHALLENGE` (respectfully stopped) · `0 ERROR`**

| # | Category | Platform | Result | Latency(ms) | Notes |
| :--- | :--- | :--- | :--- | ---: | :--- |
| 1 | E-commerce | **Coupang** | ✅ Pass | 7306 | Homepage warmup + encoded URL + DOM settle (256 chars · 3 links) |
| 2 | E-commerce | **Amazon US Best Sellers** | ✅ Pass | 4017 | Canonical `/gp/bestsellers` (8,221 chars · 366 links) |
| 3 | E-commerce | **Naver DataLab Shopping** | ✅ Pass | 3756 | 1,287 chars · 272 links |
| 4 | E-commerce | **Google Trends KR** | ✅ Pass | 4555 | 1,882 chars · 11 links |
| 5 | Creator & SNS | **YouTube Studio** | ✅ Pass | 3634 | Logged-in session access (13 links) |
| 6 | Creator & SNS | **YouTube Keyword Search** | ✅ Pass | 6399 | 1,986 chars · 84 links |
| 7 | Creator & SNS | **YouTube Comments** | ✅ Pass | 4379 | Live access + comment posting verified |
| 8 | Creator & SNS | **X (Twitter)** | ✅ Pass | 5776 | 244 chars · 17 links |
| 9 | Creator & SNS | **Naver Blog** | ✅ Pass | 3629 | 89,034 chars · 236 links |
| 10 | Creator & SNS | **Threads** | ✅ Pass | 5506 | 843 chars · 29 links (1-time login for posting) |
| 11 | Creator & SNS | **Instagram** | ✅ Pass | 4344 | 715 chars · 18 links (1-time login for posting) |
| 12 | Creator & SNS | **Reddit** | ✅ Pass | 3192 | 238 chars · 6 links |
| 13 | Freelance & B2B | **Kmong** | ✅ Pass | 3696 | 5,402 chars · 134 links |
| 14 | Freelance & B2B | **Wishket** | ✅ Pass | 5686 | 3,705 chars · 64 links |
| 15 | Freelance & B2B | **Bizinfo (기업마당)** | ✅ Pass | 3228 | 2,128 chars · 86 links |
| 16 | Freelance & B2B | **K-Startup** | ✅ Pass | 5999 | 6,147 chars · 185 links |
| 17 | Freelance & B2B | **Gumroad Discover** | ✅ Pass | 4510 | 3,903 chars · 101 links |
| 18 | Freelance & B2B | **Product Hunt** | 🛡️ Challenge | 3540 | Anti-bot challenge detected (stopped cleanly) |
| 19 | Freelance & B2B | **Google Docs** | ✅ Pass | 8750 | Logged-in session access (1,594 chars) |
| 20 | Freelance & B2B | **Hometax (Korea)** | ✅ Pass | 5390 | Loaded cleanly (HITL hand-off for auth) |
| 21 | Freelance & B2B | **Obsidian Markdown Clip** | ✅ Pass | 3246 | 2,338 chars · 47 links |

<details>
<summary><b>Full Changelog (v1.2.0 → v1.3.0)</b></summary>

<br />

- **Automation-Hardened SDK & CLI**: Structured `EldoError`, live HTTP `/api/health` probe (`probeEldo` / `eldo probe`), client policy guardrails (`readOnly`, `blockedPaths`), exponential backoff retries, HITL helpers (`waitForReady`, `waitForApproval`), CRLF-safe `Last-Event-ID` SSE auto-reconnect, full `.d.ts` TypeScript types, and multi-OS CI matrix
- **One-Line Browser Install, Clean Reinstall & Windows Fixes**: Auto-install ELDO Chromium engine via `npx sujin777/eldo_sj`, clean remove-and-reinstall by default (with Windows `EPERM` process-stop & safe retry) preserving 100% of personal profiles/cookies/bookmarks/assistant memory, Windows `ext`-mode UTF-16LE bridge fix (`CAB_NO_BRIDGE`), visible window spawn fix, and automatic Desktop shortcut creation (`ELDO Browser.lnk` / `.command` / `.desktop`)
- **Google Services Fix, Email Display, Popup Polish & Hover Video Speed Overlay**: Built-in MV3 extension (`assets/google-fix-ext`) redirecting ungoogled-chromium's blocked `9oo91e.qjz9zk` links to real `google.com`, live signed-in Google email detection & display (`eldo google`, toolbar popup, Mobile PWA), Champagne Gold living aura, 1-click 「Dashboard ↗」 button, and an auto-hiding top-right **HTML5 Video Speed Overlay** (`video-speed.js`: `0.05x` step, `0.05x–4.0x`, presets `0.5x–3.0x`, hover-only reveal, fullscreen-safe, `[` `]` `\` shortcuts)
- **Auth, Multi-Account Profiles & Chrome Bookmark Importer**: 11-service auth registry (`eldo login`, `eldo auth status`), isolated profiles (`eldo profile`), and non-destructive Chrome/Edge/Brave bookmark import (`eldo import bookmarks`)
- **Nanobot-Style Personal AI Assistant & Smartphone Mobile PWA**: Persistent workspace (`SOUL.md`, `USER.md`, `MEMORY.md`, `HEARTBEAT.md`, `sessions/*.jsonl`, drop-in `plugins/*.mjs`), multi-provider LLM config, 6-digit PIN-paired Mobile PWA (`eldo mobile`, `Run.bat`), and `--mobile` browser viewport
- **Upstream Sync (`e4a1385`) & 21-Platform Benchmark Suite**: Synced `three` employee `install` arg & Windows Node 26 `DEP0190` fix, added `eldo benchmark` runner
- **Owner-Only Voice Guard (`SpeechBrain ECAPA-TDNN`), Gemini Direct Audio & Full P0–P2 Hardening**:
  - **P0**: Local SAN self-signed HTTPS TLS (`sdk/eldo-tls.mjs`, `eldo mobile --https` for smartphone Wi-Fi `getUserMedia` mic + PWA), isolated `~/.connect-ai/voice-venv` Python setup (`eldo voice setup`), and unified auto-managed SpeechBrain FastAPI lifecycle inside `eldo mobile`
  - **P1**: Bidirectional Google Calendar API v3 OAuth 2.0 sync (`sdk/eldo-gcal.mjs`, `eldo calendar connect` / `sync`), off-main-thread `AudioWorklet` recorder (`assets/mobile-ui/pcm-worklet.js`) + client/server energy-based VAD silence trimming, and single-use 2-digit spoken dynamic anti-replay challenge (with Korean number matching)
  - **P2**: Modularized Mobile UI static assets (`assets/mobile-ui/`, adding top **1-click Assistant Call / Calendar Review & Edit / Voice Command** dock, inline `✏️ Edit` + `📋 Review Changes` calendar panel & toolbar popup buttons), modularized CLI handlers (`bin/commands/voice-calendar.mjs`), and homepage warmup + redirect-tolerant DOM settle in `sdk/eldo-benchmark.mjs` raising live benchmark pass rate to **20/21 PASS** (Coupang & Amazon US fixed)
- **ELDO Task Command (`ELDO · 작업지시`) & `Open Space` (Ego-Lite-Style `N Spaces` Grid View & PC Voice Recognition)**: Added a dedicated golden microphone toolbar icon (`ELDO · 작업지시`) plus an Ego-Lite-style **2x2 square grid (`⊞`) toolbar icon (`assets/open-space-ext`)** right beside `ELDO · 작업실` (`Alt+Shift+O` / `Alt+Shift+N`) that opens the **`N Spaces` Grid View (`spaces-grid.html`)** with live window thumbnails, `+` new-space card, rename/close, paired with ungoogled-chromium-compatible **PC microphone 16kHz WAV → Gemini Audio direct speech recognition** (`POST /api/voice/pc-command`), backed by **23 passing automated tests**
- **Office / LTE Remote Access (`Tailscale` Private HTTPS VPN)**: Added `sdk/eldo-tunnel.mjs` & `bin/commands/remote.mjs` (`eldo remote setup|status|login|connect|off`, `eldo mobile --tailscale`, `Run.bat --tailscale`) exposing your home PC over trusted private HTTPS (`https://<pc>.ts.net`)

</details>

<p align="center">
  <img src="docs/cli-preview.png" alt="ELDO CLI — 13 Open-Source AI Agents" width="100%" />
</p>

<br />

## 01 · Connect. &nbsp;&nbsp; 02 · Autopilot. &nbsp;&nbsp; 03 · Hold the Keys.

| | |
| :--- | :--- |
| **Isolated Gold Spaces** | Agents work inside separate gold-framed windows. Your tabs stay untouched. |
| **No Secrets Touched** | Passwords, 2FA, and checkouts pause automatically and hand control back to you. |
| **On-Device Sessions** | Cookies and logins stay strictly on your computer (`127.0.0.1`, `0600` token). |

<br />

## 13 Open-Source Agents · One Browser

### Browser-Powered Operations (6) — `Works with ELDO`

| ID | Agent | Role |
| :--- | :--- | :--- |
| `developer` | [**AI Developer**](https://github.com/wonseokjung/connect-ai-developer) | Payments (Toss, Stripe, Paddle), DB, GitHub & live deploy |
| `accountant` | [**Tax & Hometax**](https://github.com/wonseokjung/connect-ai-accountant) | Receipts, cards & Hometax in your logged-in browser |
| `marketer` | [**24/7 Marketer**](https://github.com/wonseokjung/connect-ai-marketer) | 8 agents across YouTube Studio, X, Threads & Instagram |
| `writer` | [**Autonomous Writer**](https://github.com/wonseokjung/connect-ai-writer) | Research, fact-checked posts in your voice & browser drafts |
| `analyst` | [**Biz Analyst**](https://github.com/wonseokjung/reversebusiness) | Dissect any business URL and architect your own version |
| `image` | [**AI Image**](https://github.com/wonseokjung/connect-ai-image) | Local ComfyUI + FLUX or browser Gemini/ChatGPT studio |

> **Looking for Autonomous HQ (`hq`)?**  
> Autonomous HQ graduated from an open-source repo into the standalone desktop app **[OPCT (https://opct.ai)](https://opct.ai)** (free for macOS & Windows). All 13 agents above remain public MIT open-source.

### Creative & Media Studio (7)

| ID | Agent | Role |
| :--- | :--- | :--- |
| `slides` | [**Slide Deck**](https://github.com/wonseokjung/connect-ai-slides-web) | Motion-first 3D web decks & PowerPoint (`.pptx`) |
| `three` | [**3D Web**](https://github.com/wonseokjung/connect-ai-three) | Interactive Three.js scenes & frame-exact film |
| `motion` | [**Motion Graphics**](https://github.com/wonseokjung/connect-ai-motion) | 16:9 & 9:16 motion films from 83 visual scenes |
| `video-motion` | [**Video Motion**](https://github.com/wonseokjung/connect-ai-video-motion) | 80 body-aware graphics around talking-head footage |
| `xr` | [**WebXR**](https://github.com/wonseokjung/connect-ai-xr) | Passthrough AR & VR apps for Meta Quest & desktop |
| `product-photo` | [**Product Photo**](https://github.com/wonseokjung/connect-ai-product-photo) | Phone shots to studio commerce photography |
| `localizer` | [**Localizer**](https://github.com/wonseokjung/connect-ai-localizer) | Native-grade rewriting in English, Japanese & Spanish |

<br />

<details>
<summary><b>Hire Commands &amp; Curated Teams</b></summary>

<br />

```bash
# Preview team install (dry-run by default)
npx sujin777/eldo_sj hire --team solo-founder --dry-run

# Hire into Claude Code, Antigravity, Codex, or Cursor
npx sujin777/eldo_sj hire --team solo-founder --yes   # Dev + Accountant + Marketer + Writer + Analyst
npx sujin777/eldo_sj hire --team browser-crew --yes   # All 6 Browser-Powered Agents
npx sujin777/eldo_sj hire --team studio --yes         # All 7 Studio Agents
npx sujin777/eldo_sj hire --all --yes                 # All 13 Open-Source Agents

# Ready-to-paste trigger prompts, lifecycle & live automation check
npx sujin777/eldo_sj prompts --ready
npx sujin777/eldo_sj info marketer
npx sujin777/eldo_sj update --dry-run
npx sujin777/eldo_sj remove marketer --dry-run
npx sujin777/eldo_sj doctor
npx sujin777/eldo_sj probe --json
```

</details>

<details>
<summary><b>Control Plane SDK &amp; Architecture</b></summary>

<br />

<p align="center">
  <img src="docs/ecosystem-diagram.svg" alt="ELDO Architecture" width="100%" />
</p>

```js
import { probeEldo, createEldoClient } from "./sdk/eldo-client.mjs";

const status = await probeEldo();
if (!status.reachable) process.exit(0);

const eldo = createEldoClient({
  retries: 2,
  policy: { readOnly: false },
});
const { spaces } = await eldo.spaces();
const { readyCount, total } = await eldo.crew();
console.log({ readyCount, total, spaces });
```

</details>

<details>
<summary><b>Companion Open-Source Tools</b></summary>

<br />

- [**connect-ai**](https://github.com/wonseokjung/connect-ai) — Local offline coding agent powered by Ollama.
- [**blender-mcp-vibecoding**](https://github.com/wonseokjung/blender-mcp-vibecoding) — Blender MCP 3D vibe-coding scenes & autopilot scripts.

</details>

<br />

<div align="center">
  <sub><b>eldo_sj</b> · Maintained by <a href="https://github.com/sujin777">@sujin777</a> (<a href="https://github.com/sujin777/eldo_sj">sujin777/eldo_sj</a>) · Based on ELDO by <a href="https://www.youtube.com/@CONNECT-AI-LAB">CONNECT AI LAB</a> · <a href="CONTRIBUTING.md">Contribute</a> · <a href="LICENSE">MIT</a></sub>
</div>
