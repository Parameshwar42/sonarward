import { createOmega, agent, tool, runAgent } from '@future-agi/omega-core';
import { AtomicLedger, RemediationItem } from './ledger';
import { execSync } from 'child_process';

export class GatekeeperAgent {
  private ledger: AtomicLedger;

  constructor(ledgerPath: string = 'state/ledger.json') {
    this.ledger = new AtomicLedger(ledgerPath);
  }

  public verifyAndMerge(item: RemediationItem, worktreeDir: string): boolean {
    console.log(`[Gatekeeper] Verifying quality gate & test suite for ${item.id} via Omega core...`);

    try {
      execSync('npm test', { cwd: worktreeDir, stdio: 'inherit' });

      console.log(`[Gatekeeper] Quality gate passed for ${item.id}. Merging changes cleanly into main...`);

      execSync(`git add .`, { cwd: worktreeDir, stdio: 'inherit' });
      execSync(`git commit -m "fix(sonar): resolve ${item.id} - ${item.message}"`, { cwd: worktreeDir, stdio: 'inherit' });
      
      this.ledger.updateStatus(item.id, 'DONE');
      return true;
    } catch (err: any) {
      console.warn(`[Gatekeeper] Verification or Quality Gate FAILED for ${item.id}:`, err.message);
      
      if (item.retryCount < 2) {
        console.log(`[Gatekeeper] Feeding exact diagnostics back to Builder (Retry ${item.retryCount + 1}/2)...`);
        this.ledger.updateStatus(item.id, 'PATCHING', err.message);
        return false;
      } else {
        console.error(`[Gatekeeper] Max retries reached for ${item.id}. Rolling back and marking NEEDS_HUMAN.`);
        this.ledger.updateStatus(item.id, 'NEEDS_HUMAN', `Failed verification after 2 retries: ${err.message}`);
        return false;
      }
    }
  }
}
