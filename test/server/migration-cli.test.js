import { it, expect } from 'vitest';
import { spawnSync } from 'node:child_process';

it('documents the two read-only migration modes without a database connection', () => {
  const run = spawnSync(process.execPath, ['scripts/migrate-mongo-to-pg.js', '--help'], { encoding: 'utf8' });
  expect(run.status).toBe(0);
  for (const flag of ['--source-config', '--target-config', '--verify-only', '--dry-run']) {
    expect(run.stdout).toContain(flag);
  }
});
