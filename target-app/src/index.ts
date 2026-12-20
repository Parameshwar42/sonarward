import http, { IncomingMessage, ServerResponse } from 'http';
import { URL } from 'url';

export interface Expense {
  id: string;
  title: string;
  amount: number;
  currency: string;
  category: string;
  date: string;
  notes?: string;
}

export class ExpenseLedger {
  private expenses: Map<string, Expense> = new Map();

  constructor() {
    // Seed with initial data
    this.expenses.set('exp-1', {
      id: 'exp-1',
      title: 'Server Hosting',
      amount: 150.00,
      currency: 'USD',
      category: 'Infrastructure',
      date: '2025-02-01'
    });
    this.expenses.set('exp-2', {
      id: 'exp-2',
      title: 'Office Supplies',
      amount: 45.50,
      currency: 'USD',
      category: 'Supplies',
      date: '2025-02-02'
    });
  }

  public getAll(): Expense[] {
    return Array.from(this.expenses.values());
  }

  public getById(id: string): Expense | undefined {
    return this.expenses.get(id);
  }

  public add(expense: Omit<Expense, 'id'>): Expense {
    const id = `exp-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
    const newExpense: Expense = { id, ...expense };
    this.expenses.set(id, newExpense);
    return newExpense;
  }

  public delete(id: string): boolean {
    return this.expenses.delete(id);
  }

  // Intentional code smell / bug: synchronous sleep / unhandled currency conversion / unused complex calculation
  public calculateTotalInCurrency(targetCurrency: string): number {
    let total = 0;
    const rates: Record<string, number> = { USD: 1.0, EUR: 0.92, GBP: 0.79 };
    const rate = rates[targetCurrency] || 1.0;
    
    // Code smell: duplicate loop / cognitive complexity
    for (const exp of this.expenses.values()) {
      let converted = exp.amount;
      if (exp.currency !== targetCurrency) {
        if (exp.currency === 'USD' && targetCurrency === 'EUR') {
          converted = exp.amount * 0.92;
        } else if (exp.currency === 'EUR' && targetCurrency === 'USD') {
          converted = exp.amount * 1.09;
        } else {
          converted = exp.amount * rate;
        }
      }
      total += converted;
    }
    return Number(total.toFixed(2));
  }

  // Intentional payment timeout / edge case bug for SonarQube / testing
  public async processPayment(expenseId: string, timeoutMs: number = 5000): Promise<{ success: boolean; message: string }> {
    const expense = this.expenses.get(expenseId);
    if (!expense) {
      return { success: false, message: 'Expense not found' };
    }

    return new Promise((resolve) => {
      const timer = setTimeout(() => {
        resolve({ success: true, message: `Processed payment of ${expense.amount} ${expense.currency} for ${expense.title}` });
      }, timeoutMs);

      // Bug: if timeoutMs is 0 or negative, it might resolve weirdly or leak timer
      if (timeoutMs < 0) {
        clearTimeout(timer);
        resolve({ success: false, message: 'Invalid timeout' });
      }
    });
  }
}

export const ledger = new ExpenseLedger();

export const server = http.createServer(async (req: IncomingMessage, res: ServerResponse) => {
  const parsedUrl = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
  const pathname = parsedUrl.pathname;
  const method = req.method || 'GET';

  res.setHeader('Content-Type', 'application/json');

  try {
    if (pathname === '/health' && method === 'GET') {
      res.statusCode = 200;
      res.end(JSON.stringify({ status: 'ok', timestamp: new Date().toISOString() }));
      return;
    }

    if (pathname === '/expenses' && method === 'GET') {
      const expenses = ledger.getAll();
      res.statusCode = 200;
      res.end(JSON.stringify(expenses));
      return;
    }

    if (pathname === '/expenses' && method === 'POST') {
      let body = '';
      req.on('data', chunk => { body += chunk; });
      req.on('end', () => {
        try {
          const data = JSON.parse(body);
          if (!data.title || typeof data.amount !== 'number') {
            res.statusCode = 400;
            res.end(JSON.stringify({ error: 'Invalid expense payload' }));
            return;
          }
          const created = ledger.add({
            title: data.title,
            amount: data.amount,
            currency: data.currency || 'USD',
            category: data.category || 'General',
            date: data.date || new Date().toISOString().split('T')[0],
            notes: data.notes
          });
          res.statusCode = 201;
          res.end(JSON.stringify(created));
        } catch (e: any) {
          res.statusCode = 400;
          res.end(JSON.stringify({ error: 'Malformed JSON' }));
        }
      });
      return;
    }

    if (pathname.startsWith('/expenses/') && method === 'DELETE') {
      const id = pathname.split('/')[2];
      const deleted = ledger.delete(id);
      if (deleted) {
        res.statusCode = 200;
        res.end(JSON.stringify({ success: true, id }));
      } else {
        res.statusCode = 404;
        res.end(JSON.stringify({ error: 'Expense not found' }));
      }
      return;
    }

    if (pathname === '/expenses/total' && method === 'GET') {
      const currency = parsedUrl.searchParams.get('currency') || 'USD';
      const total = ledger.calculateTotalInCurrency(currency);
      res.statusCode = 200;
      res.end(JSON.stringify({ currency, total }));
      return;
    }

    if (pathname.startsWith('/expenses/') && pathname.endsWith('/pay') && method === 'POST') {
      const parts = pathname.split('/');
      const id = parts[2];
      const result = await ledger.processPayment(id, 100);
      res.statusCode = result.success ? 200 : 400;
      res.end(JSON.stringify(result));
      return;
    }

    res.statusCode = 404;
    res.end(JSON.stringify({ error: 'Not Found' }));
  } catch (err: any) {
    res.statusCode = 500;
    res.end(JSON.stringify({ error: err.message || 'Internal Server Error' }));
  }
});

if (require.main === module) {
  const PORT = process.env.PORT || 3000;
  server.listen(PORT, () => {
    console.log(`Target Expense Ledger API listening on port ${PORT}`);
  });
}
