import { AtomicLedger } from '../src/ledger';
import * as fs from 'fs';

const ledgerPath = 'state/ledger.json';
if (fs.existsSync(ledgerPath)) {
  const ledger = new AtomicLedger(ledgerPath);
  const state = ledger.read();
  state.items = state.items.filter((i: any) => !i.id.startsWith('SQ-'));
  ledger.write(state);
  console.log('Cleaned state/ledger.json of legacy fake SQ items.');
} else {
  console.log('No ledger file found to clean.');
}
