import axios from 'axios';
import { AtomicLedger, RemediationItem } from './ledger';

export interface ScoutConfig {
  sonarHostUrl: string;
  sonarToken: string;
  organization: string;
  projectKey: string;
  ledgerPath: string;
}

export class ScoutAgent {
  private config: ScoutConfig;
  private ledger: AtomicLedger;

  constructor(config: ScoutConfig) {
    this.config = config;
    this.ledger = new AtomicLedger(config.ledgerPath);
  }

  public async pollAndPrioritize(): Promise<RemediationItem[]> {
    console.log(`[Scout] Polling SonarQube Cloud API for projectKey: ${String(this.config.projectKey).replace(/[\r\n]/g, "")}...`);
    let rawIssues: any[] = [];
    let fetchedLive = false;

    try {
      if (this.config.sonarToken && this.config.sonarToken !== 'your_sonar_token_here') {
        const response = await axios.get(`${this.config.sonarHostUrl}/api/issues/search`, {
          params: {
            projectKeys: this.config.projectKey,
            resolved: false,
            ps: 50
          },
          auth: {
            username: this.config.sonarToken,
            password: ''
          },
          timeout: 10000
        });
        if (response.data && response.data.issues) {
          rawIssues = response.data.issues;
          fetchedLive = true;
          console.log(`[Scout] Successfully pulled ${rawIssues.length} live issues from SonarQube Cloud for ${String(this.config.projectKey).replace(/[\r\n]/g, "")}`);
        }
      }
    } catch (error: any) {
      console.warn('[Scout] SonarQube Cloud API poll error:', error.message);
    }

    // If no live issues pulled and no token, fall back only when offline simulation is needed
    if (!fetchedLive && (!this.config.sonarToken || this.config.sonarToken === 'your_sonar_token_here')) {
      console.log('[Scout] No valid SONAR_TOKEN provided. Using fallback deterministic queue for offline test / simulation.');
      rawIssues = this.getFallbackIssues();
    }

    const items: RemediationItem[] = rawIssues.map((issue: any) => {
      const id = issue.key || `issue-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`;
      const type = issue.type || 'CODE_SMELL';
      const severity = issue.severity || 'MAJOR';
      const message = issue.message || 'SonarQube detected code issue';
      
      // Preserve exact filePath and line from SonarQube component format (e.g. "projectKey:target-app/src/index.ts")
      let filePath = 'target-app/src/index.ts';
      if (issue.component) {
        const parts = issue.component.split(':');
        if (parts.length > 1) {
          filePath = parts.slice(1).join(':');
        } else {
          filePath = issue.component;
        }
      }
      const line = issue.line || 1;

      return {
        id,
        component: this.config.projectKey,
        message,
        severity,
        type,
        filePath,
        line,
        status: 'QUEUED' as const,
        idempotencyKey: `${id}-${message.substring(0, 20)}`,
        retryCount: 0
      };
    });

    const severityWeight: Record<string, number> = { BLOCKER: 5, CRITICAL: 4, MAJOR: 3, MINOR: 2, INFO: 1 };
    items.sort((a, b) => (severityWeight[b.severity] || 0) - (severityWeight[a.severity] || 0));

    // Deduplicate strictly by issue key / id and upsert into state/ledger.json
    const currentState = this.ledger.read();
    for (const item of items) {
      const existing = currentState.items.find(i => i.id === item.id || i.idempotencyKey === item.idempotencyKey);
      if (existing) {
        if (existing.status === 'DONE' || existing.status === 'NEEDS_HUMAN') {
          continue; // Preserve terminal states
        }
      } else {
        this.ledger.upsert(item);
      }
    }

    console.log(`[Scout] Prioritized ${items.length} issues into state/ledger.json`);
    return this.ledger.read().items.filter(i => i.status === 'QUEUED');
  }

  private getFallbackIssues() {
    return [
      {
        key: 'SQ-BUG-001',
        type: 'BUG',
        severity: 'CRITICAL',
        message: 'Fix potential payment timeout edge case in processPayment',
        component: 'Parameshwar42_sonarward:target-app/src/index.ts',
        line: 85
      },
      {
        key: 'SQ-SMELL-002',
        type: 'CODE_SMELL',
        severity: 'MAJOR',
        message: 'Simplify cognitive complexity in calculateTotalInCurrency loop',
        component: 'Parameshwar42_sonarward:target-app/src/index.ts',
        line: 55
      }
    ];
  }
}
