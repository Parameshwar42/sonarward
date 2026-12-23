import { runNightShift } from './crew';

async function main() {
  const args = process.argv.slice(2);
  let maxHours = 8;
  let pollIntervalSec = 180;
  let dryRun = false;
  let once = false;
  let resetState = false;

  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--max-hours' && args[i + 1]) {
      maxHours = Number.parseFloat(args[++i]);
    } else if (args[i] === '--poll-interval-sec' && args[i + 1]) {
      pollIntervalSec = Number.parseInt(args[++i], 10);
    } else if (args[i] === '--dry-run') {
      dryRun = true;
    } else if (args[i] === '--once') {
      once = true;
    } else if (args[i] === '--reset-state') {
      resetState = true;
    }
  }

  console.log(`[SonarWard CLI] Starting with maxHours=${maxHours}, pollIntervalSec=${pollIntervalSec}, dryRun=${dryRun}, once=${once}, resetState=${resetState}`);
  await runNightShift({ maxHours, pollIntervalSec, dryRun, once, resetState });
}

if (require.main === module) {
  main().catch(err => {
    console.error('Fatal CLI Error:', err);
    process.exit(1);
  });
}
