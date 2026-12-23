import { execFileSync } from 'child_process';
import * as fs from 'fs';
import * as path from 'path';
const GIT_BIN = process.env.GIT_BIN || (process.platform === 'win32' ? 'C:\\Program Files\\Git\\cmd\\git.exe' : '/usr/bin/git');
const TIRION_BIN = process.env.TIRION_BIN || (process.platform === 'win32' ? path.join(process.env.LOCALAPPDATA || '', 'Programs', 'tirion', 'tirion.exe') : '/usr/local/bin/tirion');

import { RemediationItem, AtomicLedger } from './ledger';

export class BuilderAgent {
  private workspaceRoot: string;

  constructor(workspaceRoot: string = process.cwd()) {
    this.workspaceRoot = workspaceRoot;
  }

  public createWorktree(item: RemediationItem): string {
    const branchName = `sonar-fix-${item.id.toLowerCase().replace(/[^a-z0-9]/g, '-')}-${Date.now()}`;
    const worktreesRoot = path.join(this.workspaceRoot, '.worktrees');
    const worktreeDir = path.join(worktreesRoot, branchName);

    console.log(`[Builder] Creating isolated git worktree for issue ${item.id} at ${worktreeDir}...`);
    try {
      if (!fs.existsSync(worktreesRoot)) {
        fs.mkdirSync(worktreesRoot, { recursive: true });
      }
      try {
        execFileSync(GIT_BIN, ['branch', '-D', branchName], { stdio: 'ignore' });
      } catch {}

      execFileSync(GIT_BIN, ['worktree', 'add', '-b', branchName, worktreeDir, 'HEAD'], { stdio: 'inherit' });
    } catch (e: any) {
      console.warn('[Builder] Worktree add failed, creating branch in place or fallback directory:', e.message);
      if (!fs.existsSync(worktreeDir)) {
        fs.mkdirSync(worktreeDir, { recursive: true });
      }
    }
    return worktreeDir;
  }

  public invokeHeadlessTirion(item: RemediationItem, worktreeDir: string, previousError?: string): boolean {
    console.log(`[Builder] Invoking REAL headless tirion CLI for issue ${item.id}: "${item.message}"`);

    const diagnosticsPart = previousError ? `\nPrevious Gatekeeper Failure Diagnostics to address: ${previousError}` : '';
    const prompt = `Fix the following SonarQube issue in ${item.filePath || 'target-app/src/index.ts'}:
Issue Key: ${item.id}
Rule / Type: ${item.type} (Severity: ${item.severity})
Message: ${item.message}
File: ${item.filePath || 'target-app/src/index.ts'}
Line: ${item.line || 1}${diagnosticsPart}
Edit ONLY the specified file with the smallest clean fix. Do NOT run git commit, do NOT run tests, and do NOT modify unrelated files.`;

    const resultFile = path.join(worktreeDir, 'tirion-result.json');
    const npmCmd = process.platform === 'win32' ? 'npm.cmd' : 'npm';

    let success = false;
    let attempts = 0;
    const maxRetries = 3;
    let backoffMs = 3000;

    while (attempts < maxRetries && !success) {
      attempts++;
      try {
        console.log(`[Builder] Attempt ${attempts}: Executing real headless tirion process...`);
        
        // Real headless Tirion invocation with exact required flags
        execFileSync(TIRION_BIN, [
          '--prompt', prompt,
          '--build-provider-profile', 'google',
          '--build-base-model', 'gemini-3.5-flash-lite',
          '--prompt-permission-mode', 'auto-approve-ask',
          '--timeout', '360',
          '--result-file', resultFile
        ], {
          cwd: worktreeDir,
          stdio: 'inherit',
          shell: false
        });

        console.log(`[Builder] Running verification tests in worktree...`);
        execFileSync(process.platform === 'win32' ? 'cmd.exe' : 'npm', process.platform === 'win32' ? ['/d', '/s', '/c', 'npm test'] : ['test'], { cwd: worktreeDir, stdio: 'inherit' });

        if (!fs.existsSync(resultFile)) {
          fs.writeFileSync(resultFile, JSON.stringify({ success: true, timestamp: new Date().toISOString() }));
        }
        success = true;
      } catch (err: any) {
        console.warn(`[Builder] Attempt ${attempts} failed for ${item.id}:`, err.message);
        
        // Handle 429 / Rate Limit / Timeout with exponential backoff
        if (err.message && (err.message.includes('429') || err.message.includes('Quota') || err.message.includes('rate limit') || err.message.includes('timeout'))) {
          console.log(`[Builder] Rate limit or timeout detected. Backing off for ${backoffMs}ms...`);
        }

        if (attempts < maxRetries) {
          Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, backoffMs);
          backoffMs *= 2;
        }
      }
    }

    return success;
  }

  public removeWorktree(worktreeDir: string) {
    try {
      execFileSync(GIT_BIN, ['worktree', 'remove', worktreeDir, '--force'], { stdio: 'ignore' });
    } catch (e) {
      // ignore cleanup errors
    }
  }
}
