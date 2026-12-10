#!/usr/bin/env node
//
// Cohort email sequence sender — CLI wrapper. The real work lives in
// lib/sequence-emails.js so this script and the POST /admin/run-sequence-emails
// route (and the hourly daily-reminders cron) share one code path.
//
// The sequence is DARK BY DEFAULT: an actual send only happens when the
// `sequence_emails_enabled` setting is '1'. Use --dry-run to see what WOULD
// send regardless of the switch.
//
// Usage:
//   node bin/send-sequence-emails.js --dry-run   # log decisions, send nothing (forces past the switch)
//   node bin/send-sequence-emails.js             # real run (still no-ops unless the switch is on)

const { runSequenceEmails } = require('../lib/sequence-emails');

const dryRun = process.argv.includes('--dry-run');

runSequenceEmails({ dryRun, force: dryRun })
  .then(s => {
    console.log('Summary:', JSON.stringify(s));
    process.exit(0);
  })
  .catch(err => {
    console.error('[sequence-emails] fatal:', err);
    process.exit(1);
  });
