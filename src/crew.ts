import { ScoutAgent } from './scout';
import { BuilderAgent } from './builder';
import { GatekeeperAgent } from './gatekeeper';
import { ChroniclerAgent } from './chronicler';
import { AtomicLedger } from './ledger';
import * as fs from 'fs';

export async function runNightShift(options: { maxHours: number; pollIntervalSec: number; dryRun: boolean; once: boolean; resetState: boolean }) {
  const chronicler = new ChroniclerAgent();
  chronicler.logEvent('INFO', 'Starting SonarWard Night Shift crew', options);

  const ledger = new AtomicLedger();

  if (options.resetState && fs.existsSync('state/ledger.json')) {
    chronicler.logEvent('WARN', 'Explicit --reset-state flag passed. Resetting state/ledger.json...');
    fs.unlinkSync('state/ledger.json');
  }

  const state = ledger.read();

  // Crash recovery check: detect interrupted jobs and log [RECOVERY]
  const interrupted = state.items.filter(i => i.status === 'BRANCHED' || i.status === 'PATCHING' || i.status === 'VERIFYING');
  if (interrupted.length > 0) {
    chronicler.logEvent('RECOVERY', `Detected ${interrupted.length} interrupted jobs from previous session. Resuming without redoing DONE work.`);
    for (const item of interrupted) {
      item.status = 'QUEUED';
      ledger.upsert(item);
    }
  }

  const scout = new ScoutAgent({
    sonarHostUrl: process.env.SONAR_HOST_URL || 'https://sonarcloud.io',
    sonarToken: process.env.SONAR_TOKEN || '',
    organization: process.env.SQ_ORGANIZATION || 'parameshwar42',
    projectKey: process.env.SQ_PROJECT_KEY || 'Parameshwar42_sonarward',
    ledgerPath: 'state/ledger.json'
  });

  const builder = new BuilderAgent();
  const gatekeeper = new GatekeeperAgent();

  const queuedItems = await scout.pollAndPrioritize();
  chronicler.logEvent('INFO', `Found ${queuedItems.length} queued items for remediation.`);

  if (options.dryRun) {
    chronicler.logEvent('INFO', 'Dry run enabled. Exiting before executing remediation.');
    chronicler.generateMorningReport();
    return;
  }

  for (const item of queuedItems) {
    chronicler.logEvent('INFO', `Processing item ${item.id}: ${item.message}`);
    ledger.updateStatus(item.id, 'BRANCHED');
    const worktreeDir = builder.createWorktree(item);

    ledger.updateStatus(item.id, 'PATCHING');
    const patchSuccess = builder.invokeHeadlessTirion(item, worktreeDir);

    if (patchSuccess) {
      ledger.updateStatus(item.id, 'VERIFYING');
      const verified = await gatekeeper.verifyAndMerge(item, worktreeDir);
      if (verified) {
        chronicler.logEvent('INFO', `Successfully resolved and verified item ${item.id}`);
      }
    } else {
      ledger.updateStatus(item.id, 'NEEDS_HUMAN', 'Headless Tirion failed to patch');
      chronicler.logEvent('WARN', `Item ${item.id} marked NEEDS_HUMAN after patch failure`);
    }

    builder.removeWorktree(worktreeDir);
    if (options.once) break;
  }

  chronicler.generateMorningReport();
  chronicler.logEvent('INFO', 'SonarWard Night Shift run completed successfully.');
}
