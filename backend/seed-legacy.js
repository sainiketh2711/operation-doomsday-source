'use strict';
/*
 * Import the teams that registered on the old website (see seed/legacy-teams.json,
 * which is git-ignored because it holds participant names).
 *
 *   node backend/seed-legacy.js --local               -> into dev/data.json (local testing)
 *   node backend/seed-legacy.js --table <TableName>   -> into DynamoDB (uses your AWS credentials)
 *
 * Safe to run more than once: teams that already exist are skipped, never overwritten.
 */
const fs = require('fs');
const path = require('path');
const { newInviteCode, slug } = require('./app');

async function main() {
  const args = process.argv.slice(2);
  const file = path.join(__dirname, '..', 'seed', 'legacy-teams.json');
  if (!fs.existsSync(file)) { console.error('Missing ' + file); process.exit(1); }
  const teams = JSON.parse(fs.readFileSync(file, 'utf8'));

  let store;
  if (args.includes('--local')) {
    store = require('./store-file').fileStore(path.join(__dirname, '..', 'dev', 'data.json'));
  } else if (args.includes('--table')) {
    const table = args[args.indexOf('--table') + 1];
    if (!table) { console.error('--table needs a table name'); process.exit(1); }
    const region = process.env.AWS_REGION || process.env.AWS_DEFAULT_REGION || 'ap-southeast-2';
    store = require('./store-dynamo').dynamoStore(table, { region });
  } else {
    console.error('Use --local or --table <name>'); process.exit(1);
  }

  let added = 0, skipped = 0;
  for (const t of teams) {
    const members = t.members.map((name, i) => {
      const isPayer = t.payers.includes(name);
      const verified = (t.verified || []).includes(name);
      return {
        memberId: 'legacy-' + (i + 1) + '-' + slug(name),
        name,
        // the old form only recorded the team leader's contact details
        email: t.leaderName === name ? (t.leaderEmail || '').toLowerCase() : '',
        phone: t.leaderName === name ? (t.leaderPhone || '') : '',
        isLeader: false, isPayer,
        payStatus: isPayer ? (verified ? 'VERIFIED' : 'NONE') : 'NONE',
        payRef: '', claimedAt: '',
        verifiedAt: verified ? (t.verifiedAt || t.createdAt) : '',
        verifiedBy: verified ? 'imported from old site' : '',
        joinedAt: t.createdAt, legacy: true
      };
    });
    const meta = {
      teamId: t.teamId, teamName: t.teamName, college: t.college,
      leaderId: '', createdAt: t.createdAt, source: 'legacy',
      note: t.note || ''
    };
    const ok = await store.importTeam(meta, members, newInviteCode);
    console.log((ok ? 'added   ' : 'skipped ') + t.teamId + '  ' + t.teamName);
    ok ? added++ : skipped++;
  }
  console.log(`Done: ${added} added, ${skipped} already present.`);
}
main().catch(e => { console.error(e); process.exit(1); });
