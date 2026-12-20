import * as fs from 'fs';
import * as path from 'path';

export interface RemediationItem {
  id: string;
  component: string;
  message: string;
  severity: 'INFO' | 'MINOR' | 'MAJOR' | 'CRITICAL' | 'BLOCKER';
  type: 'BUG' | 'VULNERABILITY' | 'CODE_SMELL' | 'HOTSPOT';
  filePath?: string;
  line?: number;
  status: 'QUEUED' | 'BRANCHED' | 'PATCHING' | 'VERIFYING' | 'DONE' | 'NEEDS_HUMAN';
  idempotencyKey: string;
  retryCount: number;
  lastError?: string;
}

export interface LedgerState {
  version: number;
  updatedAt: string;
  items: RemediationItem[];
}

export class AtomicLedger {
  private ledgerPath: string;

  constructor(ledgerPath: string = 'state/ledger.json') {
    this.ledgerPath = ledgerPath;
    this.ensureDirectory();
  }

  private ensureDirectory() {
    const dir = path.dirname(this.ledgerPath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
  }

  public read(): LedgerState {
    try {
      if (fs.existsSync(this.ledgerPath)) {
        const raw = fs.readFileSync(this.ledgerPath, 'utf8');
        return JSON.parse(raw);
      }
    } catch (e) {
      console.warn('[Ledger] Failed to read ledger, starting fresh:', e);
    }
    return { version: 1, updatedAt: new Date().toISOString(), items: [] };
  }

  public write(state: LedgerState): void {
    state.updatedAt = new Date().toISOString();
    const tempPath = `${this.ledgerPath}.${Date.now()}.tmp`;
    fs.writeFileSync(tempPath, JSON.stringify(state, null, 2), 'utf8');
    
    try {
      const fd = fs.openSync(tempPath, 'r+');
      fs.fsyncSync(fd);
      fs.closeSync(fd);
    } catch (e) {
      // fsync might fail on some platforms/filesystems; ignore or log
    }

    fs.renameSync(tempPath, this.ledgerPath);
  }

  public upsert(item: RemediationItem): void {
    const state = this.read();
    const index = state.items.findIndex(i => i.id === item.id || i.idempotencyKey === item.idempotencyKey);
    if (index >= 0) {
      state.items[index] = { ...state.items[index], ...item };
    } else {
      state.items.push(item);
    }
    this.write(state);
  }

  public updateStatus(id: string, status: RemediationItem['status'], error?: string): void {
    const state = this.read();
    const item = state.items.find(i => i.id === id);
    if (item) {
      item.status = status;
      if (error) {
        item.lastError = error;
        item.retryCount = (item.retryCount || 0) + 1;
      }
      this.write(state);
    }
  }
}
