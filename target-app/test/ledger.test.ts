import { describe, it, expect, beforeEach } from 'vitest';
import { ExpenseLedger } from '../src/index';

describe('ExpenseLedger', () => {
  let ledger: ExpenseLedger;

  beforeEach(() => {
    ledger = new ExpenseLedger();
  });

  it('initializes with seed expenses and gets all', () => {
    const expenses = ledger.getAll();
    expect(expenses.length).toBe(2);
    expect(expenses[0].title).toBe('Server Hosting');
  });

  it('adds a new expense', () => {
    const added = ledger.add({
      title: 'Cloud Database',
      amount: 80.00,
      currency: 'USD',
      category: 'Infrastructure',
      date: '2025-02-03'
    });
    expect(added.id).toBeDefined();
    expect(added.title).toBe('Cloud Database');
    expect(ledger.getAll().length).toBe(3);
  });

  it('gets an expense by id and deletes it', () => {
    const expenses = ledger.getAll();
    const id = expenses[0].id;
    const found = ledger.getById(id);
    expect(found).toBeDefined();
    expect(found?.id).toBe(id);

    const deleted = ledger.delete(id);
    expect(deleted).toBe(true);
    expect(ledger.getById(id)).toBeUndefined();
    expect(ledger.delete('non-existent')).toBe(false);
  });

  it('calculates total in currency correctly', () => {
    const totalUSD = ledger.calculateTotalInCurrency('USD');
    expect(totalUSD).toBe(195.50);

    const totalEUR = ledger.calculateTotalInCurrency('EUR');
    expect(totalEUR).toBeGreaterThan(0);
  });

  it('processes payment successfully and handles edge cases', async () => {
    const expenses = ledger.getAll();
    const result = await ledger.processPayment(expenses[0].id, 10);
    expect(result.success).toBe(true);

    const badResult = await ledger.processPayment('unknown', 10);
    expect(badResult.success).toBe(false);

    const invalidTimeout = await ledger.processPayment(expenses[0].id, -1);
    expect(invalidTimeout.success).toBe(false);
  });
});
