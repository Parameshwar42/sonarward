import { describe, it, expect, beforeEach } from 'vitest';
import * as fs from 'fs';
import * as path from 'path';
import { AtomicLedger, RemediationItem } from '../src/ledger';
import { ScoutAgent } from '../src/scout';
import { ChroniclerAgent } from '../src/chronicler';

describe('SonarWard Autonomous Core & Ledger', () => {
  const testLedgerPath = 'state/test-ledger.json';

  beforeEach(() => {
    if (fs.existsSync(testLedgerPath)) {
      fs.unlinkSync(testLedgerPath);
    }
  });

  it('performs atomic ledger persistence and updates status', () => {
    const ledger = new AtomicLedger(testLedgerPath);
    const item: RemediationItem = {
      id: 'TEST-001',
      component: 'proj',
      message: 'Test issue',
      severity: 'MAJOR',
      type: 'BUG',
      status: 'QUEUED',
      idempotencyKey: 'test-key-1',
      retryCount: 0
    };

    ledger.upsert(item);
    const state = ledger.read();
    expect(state.items.length).toBe(1);
    expect(state.items[0].status).toBe('QUEUED');

    ledger.updateStatus('TEST-001', 'DONE');
    const updatedState = ledger.read();
    expect(updatedState.items[0].status).toBe('DONE');
  });

  it('handles crash recovery and detects interrupted jobs', () => {
    const ledger = new AtomicLedger(testLedgerPath);
    const item: RemediationItem = {
      id: 'TEST-002',
      component: 'proj',
      message: 'Interrupted issue',
      severity: 'CRITICAL',
      type: 'VULNERABILITY',
      status: 'PATCHING',
      idempotencyKey: 'test-key-2',
      retryCount: 1
    };

    ledger.upsert(item);
    let state = ledger.read();
    expect(state.items[0].status).toBe('PATCHING');

    // Simulate recovery check
    const interrupted = state.items.filter(i => i.status === 'BRANCHED' || i.status === 'PATCHING' || i.status === 'VERIFYING');
    expect(interrupted.length).toBe(1);

    for (const inter of interrupted) {
      ledger.updateStatus(inter.id, 'QUEUED');
    }

    state = ledger.read();
    expect(state.items[0].status).toBe('QUEUED');
  });

  it('scouts and prioritizes issues correctly', async () => {
    const scout = new ScoutAgent({
      sonarHostUrl: 'https://sonarcloud.io',
      sonarToken: '',
      organization: 'parameshwar42',
      projectKey: 'Parameshwar42_sonarward',
      ledgerPath: testLedgerPath
    });

    const queued = await scout.pollAndPrioritize();
    expect(queued.length).toBeGreaterThan(0);
    // Highest severity (CRITICAL) should be first
    expect(queued[0].severity).toBe('CRITICAL');
  });

  it('generates morning reports correctly', () => {
    const chronicler = new ChroniclerAgent('runs-test', 'reports-test', testLedgerPath);
    chronicler.logEvent('INFO', 'Test log event');
    chronicler.generateMorningReport();

    expect(fs.existsSync('reports-test/morning-report.md')).toBe(true);
    expect(fs.existsSync('reports-test/morning-report.html')).toBe(true);
  });
});
