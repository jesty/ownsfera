import { homedir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

const root = process.env.WATCH_DATA_DIR || process.env.VINTED_WATCH_DATA_DIR ||
  process.env.RAILWAY_VOLUME_MOUNT_PATH || join(homedir(), '.vinted-ink-monitor');
const path = process.argv[2] || join(root, 'secondwatch.db');

try {
  const db = new DatabaseSync(path, { readOnly: true });
  try {
    db.exec('BEGIN');
    const summary = db.prepare(`SELECT COALESCE(SUM(anonymous), 0) AS anonymous,
      COALESCE(SUM(passkey), 0) AS passkey,
      COALESCE(SUM(anonymous + passkey), 0) AS total,
      COALESCE(MAX(peak_active), 0) AS peak_active,
      (SELECT count(*) FROM records WHERE kind = 'demo-account'
        AND json_extract(data, '$.expires') > ?) AS active
      FROM demo_registration_daily`).get(Date.now());
    const daily = db.prepare(`SELECT day, anonymous, passkey,
      anonymous + passkey AS total, peak_active
      FROM demo_registration_daily ORDER BY day DESC`).all();
    db.exec('COMMIT');
    console.log('Demo registrations (lifetime since tracking began)');
    console.table([summary]);
    console.log('Daily registrations (UTC)');
    console.table(daily);
  } finally {
    db.close();
  }
} catch (error) {
  console.error(`Cannot read demo statistics from ${path}: ${error.message}`);
  process.exitCode = 1;
}
