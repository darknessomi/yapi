const fs = require('node:fs');
const { parseArgs } = require('node:util');
const usage = 'npm run migrate:mongo-to-pg -- --source-config mongo.json --target-config pg.json [--dry-run | --verify-only]';

async function main() {
  const { values } = parseArgs({ options: {
    'source-config': { type: 'string' },
    'target-config': { type: 'string' },
    'dry-run': { type: 'boolean' },
    'verify-only': { type: 'boolean' },
    help: { type: 'boolean', short: 'h' }
  } });
  if (values.help) return console.log(usage);
  if (!values['source-config'] || !values['target-config'] || (values['dry-run'] && values['verify-only'])) {
    throw new Error(usage);
  }
  const load = file => JSON.parse(fs.readFileSync(file, 'utf8')).db;
  const migrate = require('../server/db/migrate');
  await migrate(load(values['source-config']), load(values['target-config']), {
    dryRun: values['dry-run'], verifyOnly: values['verify-only']
  });
}

main().catch(err => {
  console.error(err.message);
  process.exitCode = 1;
});
