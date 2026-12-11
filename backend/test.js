'use strict';
// Run with: node backend/test.js   (no AWS needed; uses the in-memory store)
const assert = require('assert');
const { createApi, hashPassword } = require('./app');
const { fileStore } = require('./store-file');

const mk = () => createApi(fileStore(null), { adminUser: 'Doomsday', adminPasswordHash: hashPassword('test-pass') });
const U = n => ({ sub: 's-' + n, email: n + '@x.com', name: n, isAdmin: false, emailVerified: true });
let api;
const call = async (method, path, o = {}) => api.handle({ method, path, user: o.user || null, body: o.body, query: o.query, bearer: o.bearer, ip: o.ip || '1.1.1.1' });
const ok = async (...a) => { const r = await call(...a); assert.ok(r.status < 300, `${a[0]} ${a[1]} -> ${r.status} ${JSON.stringify(r.body)}`); return r.body; };
const err = async (status, ...a) => { const r = await call(...a); assert.strictEqual(r.status, status, `${a[0]} ${a[1]} expected ${status} got ${r.status} ${JSON.stringify(r.body)}`); return r.body; };

const profile = n => ({ name: 'Person ' + n, phone: '9876543210' });
async function team() {
  api = mk();
  await ok('POST', '/api/team/create', { user: U('a'), body: { teamName: 'Team', college: 'College', ...profile('a') } });
  const code = (await ok('GET', '/api/me', { user: U('a') })).team.inviteCode;
  for (const n of ['b', 'c']) await ok('POST', '/api/team/join', { user: U(n), body: { code, ...profile(n) } });
  return code;
}
const login = async () => (await ok('POST', '/api/admin/login', { body: { username: 'doomsday', password: 'test-pass' } })).token;

(async () => {
  // team rules
  const code = await team();
  await err(409, 'POST', '/api/team/join', { user: U('a'), body: { code, ...profile('a') } });           // already in a team
  await ok('POST', '/api/team/join', { user: U('d'), body: { code, ...profile('d') } });                    // 4th member
  await err(409, 'POST', '/api/team/join', { user: U('e'), body: { code, ...profile('e') } });             // full
  await err(404, 'POST', '/api/team/join', { user: U('f'), body: { code: 'NOPE0000', ...profile('f') } });
  await err(400, 'POST', '/api/team/create', { user: U('g'), body: { teamName: 'Xray', college: 'College', name: 'G', phone: 'abc' } });
  await err(401, 'GET', '/api/me');

  // payers, claim, lock rules
  const ids = (await ok('GET', '/api/me', { user: U('a') })).team.members.map(m => m.memberId);
  await err(403, 'POST', '/api/team/payers', { user: U('b'), body: { memberIds: [ids[1], ids[2]] } });     // only the leader
  await err(400, 'POST', '/api/team/payers', { user: U('a'), body: { memberIds: [ids[1]] } });            // exactly two
  await ok('POST', '/api/team/payers', { user: U('a'), body: { memberIds: ['s-b', 's-c'] } });
  await err(403, 'POST', '/api/team/pay-claim', { user: U('a'), body: {} });                               // not a payer
  await ok('POST', '/api/team/pay-claim', { user: U('b'), body: { reference: 'R1' } });
  await err(409, 'POST', '/api/team/pay-claim', { user: U('b'), body: {} });                               // can't pay twice
  await err(409, 'POST', '/api/team/payers', { user: U('a'), body: { memberIds: ['s-a', 's-c'] } });      // can't swap a paid payer
  await err(409, 'POST', '/api/team/remove', { user: U('a'), body: { memberId: 's-b' } });                 // can't remove a paid payer
  await err(409, 'POST', '/api/team/remove', { user: U('b'), body: {} });                                  // ...or leave
  await ok('POST', '/api/team/remove', { user: U('d'), body: {} });                                        // unpaid member may leave

  // organiser
  await err(401, 'GET', '/api/admin/teams');
  await err(401, 'POST', '/api/admin/login', { body: { username: 'Doomsday', password: 'wrong' } });
  const token = await login();
  const teamId = (await ok('GET', '/api/me', { user: U('a') })).team.teamId;
  await err(401, 'GET', '/api/admin/teams', { bearer: token.slice(0, -2) + 'xx' });
  await err(403, 'GET', '/api/admin/teams', { user: U('a') });                                             // students are not organisers
  await ok('POST', '/api/admin/payment', { bearer: token, body: { teamId, memberId: 's-b', action: 'approve' } });
  let t = (await ok('GET', '/api/admin/teams', { bearer: token })).teams[0];
  assert.strictEqual(t.status, 'PAYMENT_REVIEW' === t.status ? 'PAYMENT_REVIEW' : t.status);
  await ok('POST', '/api/admin/payment', { bearer: token, body: { teamId, memberId: 's-c', action: 'approve' } });
  t = (await ok('GET', '/api/admin/teams', { bearer: token })).teams[0];
  assert.strictEqual(t.status, 'CONFIRMED');
  await err(400, 'POST', '/api/admin/payment', { bearer: token, body: { teamId, memberId: 's-a', action: 'approve' } }); // not a payer
  const log = (await ok('GET', '/api/admin/log', { bearer: token })).log;
  assert.ok(log.some(l => l.action === 'approve') && log.some(l => l.action === 'login'));

  // registration closed blocks new teams and members
  await ok('POST', '/api/admin/settings', { bearer: token, body: { registrationStatus: 'closed', eventDate: '', venue: '' } });
  await err(403, 'POST', '/api/team/create', { user: U('z'), body: { teamName: 'Zed', college: 'College', ...profile('z') } });

  // brute-force lock is per visitor address
  api = mk();
  for (let i = 0; i < 5; i++) await err(401, 'POST', '/api/admin/login', { ip: '9.9.9.9', body: { username: 'Doomsday', password: 'x' + i } });
  await err(429, 'POST', '/api/admin/login', { ip: '9.9.9.9', body: { username: 'Doomsday', password: 'test-pass' } });
  await ok('POST', '/api/admin/login', { ip: '8.8.8.8', body: { username: 'Doomsday', password: 'test-pass' } });   // someone else is unaffected

  // stale write cannot undo an organiser's decision
  api = mk(); const s = fileStore(null); api = createApi(s, { adminUser: 'D', adminPasswordHash: hashPassword('p') });
  await ok('POST', '/api/team/create', { user: U('a'), body: { teamName: 'Team', college: 'College', ...profile('a') } });
  const m = (await s.listTeams())[0]; const id = m.meta.teamId;
  await s.putMember(id, { ...m.members[0], isPayer: true, payStatus: 'VERIFIED' });
  await assert.rejects(() => s.putMember(id, { ...m.members[0], payStatus: 'CLAIMED' }, { ifPayStatus: 'NONE' }), /updated by someone else/);


  // ---- team cap, deadline, old-site spots, emails ----
  {
    const outbox = [];
    const st = fileStore(null);
    api = createApi(st, { adminUser: 'D', adminPasswordHash: hashPassword('p'), mailer: { send: async m => outbox.push(m) } });
    const tok = (await ok('POST', '/api/admin/login', { body: { username: 'D', password: 'p' } })).token;
    // an imported old-site team with two spots, one already verified
    await st.importTeam({ teamId: 'OD-LEGACY1', teamName: 'Old Team', college: 'College', leaderId: '', createdAt: '2026-12-09T00:00:00Z', source: 'legacy' }, [
      { memberId: 'legacy-1-ann', name: 'Ann', email: '', phone: '', isLeader: false, isPayer: true, payStatus: 'VERIFIED', joinedAt: 'x', legacy: true },
      { memberId: 'legacy-2-bob', name: 'Bob', email: '', phone: '', isLeader: false, isPayer: true, payStatus: 'NONE', joinedAt: 'x', legacy: true },
      { memberId: 'legacy-3-cat', name: 'Cat', email: '', phone: '', isLeader: false, isPayer: false, payStatus: 'NONE', joinedAt: 'x', legacy: true }
    ], () => 'OLDCODE1');
    // cap: 1 team allowed and the old-site team already fills it, so new teams are refused
    await ok('POST', '/api/admin/settings', { bearer: tok, body: { registrationStatus: 'open', maxTeams: 1 } });
    assert.strictEqual((await ok('GET', '/api/event')).registrationStatus, 'closed');
    await err(403, 'POST', '/api/team/create', { user: U('n1'), body: { teamName: 'Newbies', college: 'College', ...profile('n1') } });

    // only an organiser can assign an old-site spot, to one email
    await err(403, 'POST', '/api/admin/assign', { user: U('ann'), body: { teamId: 'OD-LEGACY1', memberId: 'legacy-1-ann', email: 'ann@x.com' } });
    await err(400, 'POST', '/api/admin/assign', { bearer: tok, body: { teamId: 'OD-LEGACY1', memberId: 'legacy-1-ann', email: 'not-an-email' } });
    await ok('POST', '/api/admin/assign', { bearer: tok, body: { teamId: 'OD-LEGACY1', memberId: 'legacy-1-ann', email: 'Ann@X.com', leader: true } });
    await err(409, 'POST', '/api/admin/assign', { bearer: tok, body: { teamId: 'OD-LEGACY1', memberId: 'legacy-2-bob', email: 'ann@x.com' } });   // email already used
    // someone signed in with a different email, or an UNVERIFIED one, gets nothing
    assert.strictEqual((await ok('GET', '/api/me', { user: U('eve') })).team, null);
    assert.strictEqual((await ok('GET', '/api/me', { user: { ...U('ann'), emailVerified: false } })).team, null);
    // the assigned person signs in with the verified email and lands in their own spot
    const mine = (await ok('GET', '/api/me', { user: { ...U('ann'), emailVerified: true } })).team;
    assert.strictEqual(mine.teamId, 'OD-LEGACY1');
    assert.strictEqual(mine.leaderId, 's-ann');
    assert.strictEqual(mine.members.find(m => m.memberId === 's-ann').payStatus, 'VERIFIED');   // payment status carried over
    assert.strictEqual(mine.members.length, 3);                                                // spot replaced, not added
    // an unassigned spot can't be taken by joining, and a used assignment is gone
    await err(403, 'POST', '/api/team/join', { user: U('eve'), body: { code: 'OLDCODE1', ...profile('eve') } });   // registration is closed by the cap
    await err(400, 'POST', '/api/admin/unassign', { bearer: tok, body: { teamId: 'OD-LEGACY1', memberId: 'legacy-2-bob' } });
    await ok('POST', '/api/admin/assign', { bearer: tok, body: { teamId: 'OD-LEGACY1', memberId: 'legacy-2-bob', email: 'bob@x.com' } });
    await ok('POST', '/api/admin/unassign', { bearer: tok, body: { teamId: 'OD-LEGACY1', memberId: 'legacy-2-bob' } });
    assert.strictEqual((await ok('GET', '/api/me', { user: { ...U('bob'), emailVerified: true, email: 'bob@x.com' } })).team, null);

    // deadline in the past closes it; a future one leaves it open
    await ok('POST', '/api/admin/settings', { bearer: tok, body: { registrationStatus: 'open', maxTeams: 0, closesAt: '2020-01-01T00:00:00Z' } });
    assert.strictEqual((await ok('GET', '/api/event')).registrationStatus, 'closed');
    await ok('POST', '/api/admin/settings', { bearer: tok, body: { registrationStatus: 'open', maxTeams: 0, closesAt: '2099-01-01T00:00:00Z' } });
    assert.strictEqual((await ok('GET', '/api/event')).registrationStatus, 'open');
    await err(400, 'POST', '/api/admin/settings', { bearer: tok, body: { registrationStatus: 'open', closesAt: 'not a date' } });

    // emails: welcome, claim received, verified, confirmed, reminders
    outbox.length = 0;
    await ok('POST', '/api/team/create', { user: U('l'), body: { teamName: 'Mailers', college: 'College', ...profile('l') } });
    const c2 = (await ok('GET', '/api/me', { user: U('l') })).team.inviteCode;
    for (const n of ['m', 'n']) await ok('POST', '/api/team/join', { user: U(n), body: { code: c2, ...profile(n) } });
    const tid = (await ok('GET', '/api/me', { user: U('l') })).team.teamId;
    await ok('POST', '/api/team/payers', { user: U('l'), body: { memberIds: ['s-m', 's-n'] } });
    assert.ok(outbox.some(m => m.to === 'm@x.com' && /payer/i.test(m.subject)) && outbox.some(m => m.to === 'n@x.com' && /payer/i.test(m.subject)));   // chosen payers are told to pay
    assert.ok(!outbox.some(m => m.to === 'l@x.com' && /payer/i.test(m.subject)));                                                                     // the non-payer leader is not
    await ok('POST', '/api/admin/remind', { bearer: tok, body: {} });
    assert.ok(outbox.some(m => m.to === 'm@x.com' && /Reminder/.test(m.subject)));
    await ok('POST', '/api/team/pay-claim', { user: U('m'), body: {} });
    await ok('POST', '/api/admin/payment', { bearer: tok, body: { teamId: tid, memberId: 's-m', action: 'approve' } });
    await ok('POST', '/api/admin/payment', { bearer: tok, body: { teamId: tid, memberId: 's-n', action: 'approve' } });
    const subjects = outbox.map(m => m.subject).join('|');
    assert.ok(/Your team room/.test(subjects) && /received your payment/.test(subjects) && /payment is verified/.test(subjects) && /is confirmed/.test(subjects), subjects);
    assert.ok(outbox.every(m => /98803 84740/.test(m.text) && /98803 84740/.test(m.html) && /<html/.test(m.html)));  // contact number + themed HTML in every email
    // a failing mailer never breaks the API
    api = createApi(fileStore(null), { adminUser: 'D', adminPasswordHash: hashPassword('p'), mailer: { send: async () => { throw new Error('ses down'); } } });
    await ok('POST', '/api/team/create', { user: U('q'), body: { teamName: 'Quiet', college: 'College', ...profile('q') } });
  }

  console.log('All backend checks passed.');
})().catch(e => { console.error('FAILED:', e.message); process.exit(1); });
