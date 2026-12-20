# SonarWard

Autonomous Night Shift code quality remediation crew powered by **Omega** and headless **Tirion**, continuously policing, patching, and verifying SonarQube Cloud findings.

---

## Architecture Diagram

```mermaid
graph TD
    SQ[SonarQube Cloud API] -->|Polls Issues| Scout[Scout Agent]
    Scout -->|Prioritizes & Writes| Ledger[(Atomic state/ledger.json)]
    Ledger -->|Queued Items| Builder[Builder Agent]
    Builder -->|Isolated Git Worktree| Tirion[Headless Tirion CLI --prompt]
    Tirion -->|Patch & Fix| Worktree[Git Worktree / Branch]
    Worktree -->|Run Tests & Quality Gate| Gatekeeper[Gatekeeper Agent]
    Gatekeeper -->|PASS| Merge[Clean Commit & Merge]
    Gatekeeper -->|FAIL (Max 2 Retries)| Retry[Feedback Loop / NEEDS_HUMAN]
    Chronicler[Chronicler Agent] -->|Logs & Morning Report| Reports[reports/morning-report.md & html]
```

---

## Setup & Installation

1. **Clone the repository:**
   ```bash
   git clone https://github.com/Parameshwar42/sonarward.git
   cd sonarward
   ```

2. **Install dependencies:**
   ```bash
   npm install
   ```

3. **Configure Environment Variables:**
   Copy `.env.example` to `.env` and fill in your SonarQube Token and settings:
   ```bash
   cp .env.example .env
   ```

---

## Run Commands

- **Build TypeScript:**
  ```bash
  npm run build
  ```

- **Run Unit Tests & Coverage:**
  ```bash
  npm test
  ```

- **Run SonarWard Night Shift Crew (Dry Run):**
  ```bash
  node dist/src/cli.js --dry-run
  ```

- **Run SonarWard Once (Single iteration):**
  ```bash
  node dist/src/cli.js --once
  ```

- **Run Continuous Daemon (Max 7 hours, 3 min poll interval):**
  ```bash
  node dist/src/cli.js --max-hours 7 --poll-interval-sec 180
  ```

---

## Pull-the-Plug Crash-Safety Test

SonarWard guarantees crash safety through atomic ledger writes (`temp file -> fsync -> rename`) and idempotency keys.

1. Start a remediation job or daemon run.
2. Abruptly kill the process (`Ctrl+C` or kill PID).
3. Inspect `state/ledger.json` to verify state is preserved (`PATCHING` or `BRANCHED`).
4. Restart SonarWard:
   ```bash
   node dist/src/cli.js --once
   ```
5. Observe the log `[RECOVERY]` noting interrupted jobs recovered and resumed without redoing completed work.

---

## AI Tools Used

- **Tirion** — Primary autonomous coding agent and engine driving code creation, debugging, testing, and remediation workflows.
- **Omega Core / SDK / Memory** — Multi-agent orchestration and memory management infrastructure.
- **SonarQube Cloud** — Continuous code quality and security scanning platform.
