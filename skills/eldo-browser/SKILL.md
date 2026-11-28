---
name: eldo-browser
description: ELDO — The Browser for AI Agents (by CONNECT AI LAB, https://eldobrowser.com). Use when an AI agent needs to work inside real logged-in web apps (Hometax, YouTube Studio, Naver Blog, Threads, X, Instagram, SaaS dashboards) while keeping the human's tabs untouched. One login in the human window; isolated gold-framed agent spaces with human-in-the-loop hand-off for 2FA, CAPTCHA, and payments.
---

# ELDO — The Browser for AI Agents

One browser for AI-native & autonomous companies. The human signs in once inside their normal Gallery White window. Each AI agent operates inside its own gold-framed task space (`AI Agents Working`), sharing authenticated sessions without ever touching the human's tabs.

## Setup (Once)

1. Download **ELDO** for macOS (Apple Notarized `.dmg`) or Windows (`.exe`) at **https://eldobrowser.com**.
2. Open ELDO once — it installs its isolated Chromium engine and registers the local browser skill automatically.
3. Hire any of the **14 open-source AI employees** with:
   ```bash
   eldo list
   eldo probe --json
   ```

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
