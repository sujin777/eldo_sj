---
name: eldo-browser
description: ELDO (`sujin777/eldo_sj`) — The Browser for AI Agents & Personal AI Assistant. Use when an AI agent needs to work inside real logged-in web apps (Hometax, YouTube Studio, Naver Blog, Threads, X, Instagram, SaaS dashboards) while keeping the human's tabs untouched, check Google/service auth status, import Chrome bookmarks, manage multi-account profiles, or control ELDO via smartphone Mobile PWA.
---

# ELDO (`eldo_sj`) — The Browser for AI Agents & Personal Assistant

One browser for AI-native & autonomous companies. The human signs in once inside their normal Gallery White window. Each AI agent operates inside its own gold-framed task space (`AI Agents Working`), sharing authenticated sessions without ever touching the human's tabs.

## Setup (All-in-One Clean Reinstall · Preserves Personal Data)

```bash
npx sujin777/eldo_sj            # First run auto-installs ELDO Chromium engine, Desktop shortcut, Windows fixes & skills
npx sujin777/eldo_sj setup      # Clean reinstall engine/caches while strictly preserving profiles, cookies, bookmarks & memory
npx sujin777/eldo_sj start      # Start ELDO browser (ext mode with Windows UTF-16LE bridge + 9oo91e.qjz9zk -> google.com fix)
npx sujin777/eldo_sj probe --json
```

## Key CLI Commands for Agents & Users

- **Browser & Diagnostics**: `eldo start [url] [--mobile]`, `eldo stop`, `eldo doctor [--json]`, `eldo probe [--json]`, `eldo patch`
- **Auth & Google Account**: `eldo auth status [--json]`, `eldo google --refresh [--json]`, `eldo login <youtube|naver|google|...>`
- **Profiles & Chrome Bookmarks**: `eldo profile list|create|use|delete`, `eldo import list`, `eldo import bookmarks --browser chrome --all-profiles`
- **Personal AI Assistant & Smartphone PWA**: `eldo assistant init|chat|memory|plugins|schedule`, `eldo mobile --port 8765`
- **14 AI Employees**: `eldo list`, `eldo hire --team solo-founder --dry-run`, `eldo update`, `eldo remove`

## Core Principles

- **Official APIs first**: Use official CLIs or APIs when available (GitHub `gh`, Gmail, Drive, Slack). Use ELDO for real web apps without APIs.
- **Human-in-the-loop safety**: Never type passwords, OTP codes, or payment card numbers. Pause and hand off to the human (`askHuman` / `handOff` / `waitForApproval`) for logins, 2FA, CAPTCHAs, and final checkout confirmation.
- **Isolated Agent Spaces**: Always work in your own named `taskSpace`, never modify human-opened tabs, and finish cleanly (`task.finish({ keep: [] })`).
- **Local-only security**: The ELDO Control Plane binds strictly to `127.0.0.1` with a `0600` per-machine bearer token. Use `policy: { readOnly: true }` or `blockedPaths` when running read-only monitoring agents.

## Quick Local Control Plane SDK (`sdk/eldo-client.mjs`)

```js
import { probeEldo, createEldoClient } from "eldo-ai/sdk";

const status = await probeEldo();
if (status.reachable) {
  const eldo = createEldoClient({
    retries: 2,
    policy: { readOnly: false },
  });
  const { spaces } = await eldo.spaces();
  console.log("Active AI agent spaces:", spaces.length);

  // Resilient SSE subscription with CRLF handling and Last-Event-ID reconnect
  const sub = await eldo.subscribe(
    (ev) => console.log("Event:", ev.event, ev.data),
    { reconnect: true, onError: (err) => console.error(err) },
  );
  // Later: await sub.close();
}
```
