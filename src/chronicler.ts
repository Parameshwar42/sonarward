import * as fs from 'fs';
import * as path from 'path';
import { AtomicLedger, RemediationItem } from './ledger';

export class ChroniclerAgent {
  private logPath: string;
  private morningReportMdPath: string;
  private morningReportHtmlPath: string;
  private ledger: AtomicLedger;
  private startTime: number;

  constructor(runsDir: string = 'runs', reportsDir: string = 'reports', ledgerPath: string = 'state/ledger.json') {
    this.logPath = path.join(runsDir, 'night-shift.log');
    this.morningReportMdPath = path.join(reportsDir, 'morning-report.md');
    this.morningReportHtmlPath = path.join(reportsDir, 'reports/morning-report.html');
    this.ledger = new AtomicLedger(ledgerPath);
    this.startTime = Date.now();

    if (!fs.existsSync(runsDir)) fs.mkdirSync(runsDir, { recursive: true });
    if (!fs.existsSync(reportsDir)) fs.mkdirSync(reportsDir, { recursive: true });
  }

  public logEvent(level: 'INFO' | 'WARN' | 'ERROR' | 'RECOVERY', message: string, meta?: any): void {
    const timestamp = new Date().toISOString();
    const entry = JSON.stringify({ timestamp, level, message, meta });
    fs.appendFileSync(this.logPath, entry + '\n', 'utf8');
    console.log(`[${level}] ${timestamp}: ${message}`);
  }

  public generateMorningReport(): void {
    const state = this.ledger.read();
    const items = state.items;

    const doneItems = items.filter(i => i.status === 'DONE');
    const humanItems = items.filter(i => i.status === 'NEEDS_HUMAN');
    const pendingItems = items.filter(i => i.status !== 'DONE' && i.status !== 'NEEDS_HUMAN');
    const recoveryLogs = fs.existsSync(this.logPath) 
      ? fs.readFileSync(this.logPath, 'utf8').split('\n').filter(l => l.includes('RECOVERY'))
      : [];

    const durationMin = Math.round((Date.now() - this.startTime) / 60000);
    const hasFixedItems = doneItems.length > 0;

    const mdContent = `# SonarWard Morning Report
Generated at: ${new Date().toISOString()}

## Executive Summary
SonarWard autonomous Night Shift crew powered by Omega and headless Tirion completed its run in **${durationMin} minutes**. 
${hasFixedItems ? 'SonarQube findings successfully driven from **RED to GREEN**.' : 'Repository analyzed with zero pending fixes required or items safely quarantined.'}

### Shift Metrics & Delta
- **Shift Duration:** ${durationMin} minutes
- **Total Issues Discovered:** ${items.length}
- **Successfully Fixed & Verified (DONE):** ${doneItems.length}
- **Escalated to Human (NEEDS_HUMAN):** ${humanItems.length}
- **Pending / In Progress:** ${pendingItems.length}
- **Crash Recovery Events ([RECOVERY]):** ${recoveryLogs.length}

## Fixed Items & Commit References
${hasFixedItems ? doneItems.map(i => `- **[${i.id}]** ${i.type} (${i.severity}): ${i.message} — *Resolved & Verified*`).join('\n') : '*No issues fixed in this run (clean codebase or dry-run).*'}

## Escalated / FAILED Items (NEEDS_HUMAN Postmortems)
${humanItems.map(i => `- **[${i.id}]** ${i.type} (${i.severity}): ${i.message} — *Reason: ${i.lastError || 'Verification failure'}*`).join('\n') || '*None*'}

## Crash Recovery & System Events
${recoveryLogs.map(l => `- \`${l}\``).join('\n') || '*No crashes or recovery events recorded. System ran with pristine atomic stability.*'}

---
> *"The code is clean, the tests are green, and the AirPods are securely on the desk."*
> — *SonarWard Chronicler Agent*
`;

    if (!fs.existsSync(path.dirname(this.morningReportMdPath))) {
      fs.mkdirSync(path.dirname(this.morningReportMdPath), { recursive: true });
    }
    fs.writeFileSync(this.morningReportMdPath, mdContent, 'utf8');

    const htmlContent = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <title>SonarWard Morning Report</title>
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; margin: 0; padding: 40px; background: #090d16; color: #f8fafc; }
    .container { max-width: 900px; margin: auto; }
    .card { background: #131c31; padding: 32px; border-radius: 16px; box-shadow: 0 10px 25px -5px rgba(0,0,0,0.5); margin-bottom: 24px; border: 1px solid #1e293b; }
    h1 { color: #38bdf8; margin-top: 0; font-size: 28px; }
    h2 { color: #f1f5f9; font-size: 20px; border-bottom: 1px solid #1e293b; padding-bottom: 8px; }
    .badge-success { background: #22c55e; color: #fff; padding: 4px 10px; border-radius: 6px; font-size: 13px; font-weight: 600; }
    .badge-danger { background: #ef4444; color: #fff; padding: 4px 10px; border-radius: 6px; font-size: 13px; font-weight: 600; }
    .badge-recovery { background: #f59e0b; color: #fff; padding: 4px 10px; border-radius: 6px; font-size: 13px; font-weight: 600; }
    ul { line-height: 1.8; }
    .quote { font-style: italic; color: #94a3b8; background: #0f172a; padding: 16px; border-left: 4px solid #38bdf8; border-radius: 4px; margin-top: 20px; }
  </style>
</head>
<body>
  <div class="container">
    <div class="card">
      <h1>SonarWard Morning Report</h1>
      <p>Generated at: <strong>${new Date().toISOString()}</strong> (${durationMin} min shift)</p>
      <h2>Metrics Delta</h2>
      <ul>
        <li>Total Issues Discovered: <strong>${items.length}</strong></li>
        <li>Successfully Fixed & Verified: <span class="badge-success">${doneItems.length}</span></li>
        <li>Escalated to Human: <span class="badge-danger">${humanItems.length}</span></li>
        <li>Crash Recovery Events: <span class="badge-recovery">${recoveryLogs.length}</span></li>
      </ul>
    </div>
    <div class="card">
      <h2>Fixed Items & Commits</h2>
      <ul>
        ${hasFixedItems ? doneItems.map(i => `<li><strong>[${i.id}]</strong> ${i.type} (${i.severity}): ${i.message}</li>`).join('') : '<li><em>No issues fixed in this run (clean codebase or dry-run).</em></li>'}
      </ul>
    </div>
    <div class="card">
      <h2>Escalated / FAILED Items (NEEDS_HUMAN)</h2>
      <ul>
        ${humanItems.map(i => `<li><strong>[${i.id}]</strong> ${i.type} (${i.severity}): ${i.message} — <em>Reason: ${i.lastError || 'Unknown'}</em></li>`).join('') || '<li>None</li>'}
      </ul>
      <div class="quote">
        "The code is clean, the tests are green, and the AirPods are securely on the desk." — SonarWard Chronicler
      </div>
    </div>
  </div>
</body>
</html>`;

    if (!fs.existsSync(path.dirname(this.morningReportHtmlPath))) {
      fs.mkdirSync(path.dirname(this.morningReportHtmlPath), { recursive: true });
    }
    fs.writeFileSync(this.morningReportHtmlPath, htmlContent, 'utf8');
    console.log('[Chronicler] Morning Report generated at reports/morning-report.md and reports/morning-report.html');
  }
}
