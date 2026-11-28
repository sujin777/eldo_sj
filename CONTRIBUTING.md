# Contributing to ELDO

We welcome community **AI Employee skills**, **SDK integrations**, and **ecosystem improvements**!

## How to Submit a Community AI Employee

1. Fork `sujin777/eldo_sj`.
2. Add your open-source AI Employee skill entry to [`registry/employees.json`](registry/employees.json) following the existing schema:
   - Must be public, MIT / Apache-2.0 / BSD licensed, and runnable via `npx` or standard `SKILL.md`.
   - Must **never** auto-type passwords, 2FA/OTP codes, or payment card numbers — use ELDO's human-in-the-loop hand-off for authentication and checkout.
3. Run `npm test` to validate the registry schema and CLI.
4. Open a Pull Request describing what your AI Employee automates and link a short demo.

## Reporting Issues

- For **ELDO Desktop Browser** (`https://eldobrowser.com`) feedback, bug reports, or macOS/Windows installer issues, please open an Issue right here in `sujin777/eldo_sj`.
- For individual AI Employee bugs, open an Issue in that employee's repository listed in [`registry/employees.json`](registry/employees.json).
