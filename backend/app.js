'use strict';
/*
 * Operation Doomsday — core API logic.
 * Pure business rules: no AWS code in here. A store (DynamoDB or local file)
 * is injected, so the same rules run on Lambda and in the local dev server.
 */
const crypto = require('crypto');

const PAY_URL = 'https://ruasportal.msruas.ac.in/asd_EventPublicUserMaster.htm?eventID=233';
const MIN_MEMBERS = 3;
const MAX_MEMBERS = 4;
const PAYERS_REQUIRED = 2;
const CONTACT_NAME = 'Sainiketh';
const CONTACT_PHONE = '+91 98803 84740';
const FEE_INR = 25;
const INVITE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}
const fail = (status, message) => { throw new HttpError(status, message); };

// ---------- input helpers ----------
const clean = (v, max = 200) =>
  typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max) : '';
const validPhone = v => /^[+\d][\d\s()-]{7,17}$/.test(v);
const validEmail = v => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v);
const slug = s => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

function newTeamId() { return 'OD-' + crypto.randomBytes(4).toString('hex').toUpperCase(); }
function newInviteCode() {
  let out = '';
  for (let i = 0; i < 8; i++) out += INVITE_ALPHABET[crypto.randomInt(INVITE_ALPHABET.length)];
  return out;
}

// ---------- organiser login (one shared username + password) ----------
const ADMIN_SESSION_MS = 12 * 60 * 60 * 1000;
const LOCK_AFTER = 5, LOCK_MS = 15 * 60 * 1000;

function hashPassword(password) {
  const salt = crypto.randomBytes(16);
  return 'scrypt$' + salt.toString('hex') + '$' + crypto.scryptSync(password, salt, 32).toString('hex');
}
function verifyPassword(password, stored) {
  const [kind, saltHex, hashHex] = String(stored || '').split('$');
  if (kind !== 'scrypt' || !saltHex || !hashHex) return false;
  const want = Buffer.from(hashHex, 'hex');
  const got = crypto.scryptSync(String(password), Buffer.from(saltHex, 'hex'), want.length);
  return got.length === want.length && crypto.timingSafeEqual(got, want);
}
const b64u = b => Buffer.from(b).toString('base64url');
function signToken(payload, secret) {
  const body = b64u(JSON.stringify(payload));
  return 'adm.' + body + '.' + crypto.createHmac('sha256', secret).update(body).digest('base64url');
}
function readToken(token, secret) {
  const [tag, body, sig] = String(token || '').split('.');
  if (tag !== 'adm' || !body || !sig) return null;
  const want = crypto.createHmac('sha256', secret).update(body).digest();
  const got = Buffer.from(sig, 'base64url');
  if (got.length !== want.length || !crypto.timingSafeEqual(got, want)) return null;
  try {
    const p = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
    return p.exp > Date.now() ? p : null;
  } catch { return null; }
}

// ---------- derived state ----------
function teamStatus(members) {
  const payers = members.filter(m => m.isPayer);
  if (members.length >= MIN_MEMBERS && payers.length === PAYERS_REQUIRED &&
      payers.every(p => p.payStatus === 'VERIFIED')) return 'CONFIRMED';
  if (payers.length === PAYERS_REQUIRED && payers.some(p => p.payStatus === 'CLAIMED')) return 'PAYMENT_REVIEW';
  if (payers.length === PAYERS_REQUIRED) return 'AWAITING_PAYMENT';
  return 'FORMING';
}

function sortedMembers(members) {
  return [...members].sort((a, b) =>
    (b.isLeader ? 1 : 0) - (a.isLeader ? 1 : 0) || String(a.joinedAt).localeCompare(String(b.joinedAt)));
}

// What a signed-in team member may see (no emails or phone numbers of others).
function memberView(team, viewerId) {
  const members = sortedMembers(team.members);
  const status = teamStatus(members);
  return {
    teamId: team.meta.teamId,
    teamName: team.meta.teamName,
    college: team.meta.college,
    inviteCode: team.meta.inviteCode,
    leaderId: team.meta.leaderId,
    status,
    verifiedCount: members.filter(m => m.isPayer && m.payStatus === 'VERIFIED').length,
    minMembers: MIN_MEMBERS, maxMembers: MAX_MEMBERS, payersRequired: PAYERS_REQUIRED, feeInr: FEE_INR,
    payUrl: PAY_URL,
    contactName: CONTACT_NAME, contactPhone: CONTACT_PHONE,
    me: viewerId,
    members: members.map(m => ({
      memberId: m.memberId, name: m.name, isLeader: !!m.isLeader, isPayer: !!m.isPayer,
      payStatus: m.isPayer ? m.payStatus : 'NONE',
      payRef: m.memberId === viewerId ? (m.payRef || '') : undefined
    }))
  };
}

// Everything an organiser needs.
function adminView(team) {
  const members = sortedMembers(team.members);
  return {
    teamId: team.meta.teamId,
    teamName: team.meta.teamName,
    college: team.meta.college,
    inviteCode: team.meta.inviteCode || '',
    leaderId: team.meta.leaderId || '',
    source: team.meta.source || 'web',
    createdAt: team.meta.createdAt,
    status: teamStatus(members),
    members: members.map(m => ({
      memberId: m.memberId, name: m.name, email: m.email || '', phone: m.phone || '',
      isLeader: !!m.isLeader, isPayer: !!m.isPayer,
      payStatus: m.isPayer ? m.payStatus : 'NONE',
      payRef: m.payRef || '', claimedAt: m.claimedAt || '', verifiedAt: m.verifiedAt || '',
      verifiedBy: m.verifiedBy || '', joinedAt: m.joinedAt || ''
    }))
  };
}

// ---------- the API ----------
function createApi(store, opts = {}) {
  const now = () => new Date().toISOString();

  async function settings() {
    const s = await store.getSettings();
    return {
      eventDate: s.eventDate || '', venue: s.venue || '',
      registrationStatus: ['open', 'paused', 'closed'].includes(s.registrationStatus) ? s.registrationStatus : 'open',
      updatedAt: s.updatedAt || null
    };
  }

  async function requireOpen() {
    const s = await settings();
    if (s.registrationStatus !== 'open') fail(403, 'Team registration is not open right now.');
  }

  const adminConfigured = !!(opts.adminUser && opts.adminPasswordHash);
  // The signing key is derived from the stored password hash, so changing the password logs everyone out.
  const sessionSecret = crypto.createHash('sha256').update('doomsday-session:' + (opts.adminPasswordHash || '')).digest();

  function requireUser(ctx) { if (!ctx.user) fail(401, 'Please sign in.'); return ctx.user; }
  function requireAdmin(ctx) {
    const u = requireUser(ctx);
    if (!u.isAdmin) fail(403, 'Organisers only.');
    return u;
  }

  async function myTeam(user) {
    const teamId = await store.getUserTeam(user.sub);
    if (!teamId) return null;
    const team = await store.getTeam(teamId);
    if (!team) { await store.clearUserTeam(user.sub); return null; }
    return team;
  }

  function profile(body, user) {
    const name = clean(body.name, 80);
    const phone = clean(body.phone, 18);
    if (name.length < 2) fail(400, 'Please enter your full name.');
    if (!validPhone(phone)) fail(400, 'Please enter a valid phone number.');
    if (!validEmail(user.email || '')) fail(400, 'Your account has no valid email address.');
    return { name, phone };
  }

  async function audit(ctx, action, detail) {
    try { await store.appendLog({ at: now(), by: ctx.user.email || 'organiser', ip: ctx.ip || '', action, detail }); }
    catch (e) { console.error('audit failed:', e.message); }
  }

  const routes = {};
  const route = (method, path, fn) => { routes[method + ' ' + path] = fn; };

  // ----- public -----
  route('GET', '/api/event', async () => ({ status: 200, body: await settings() }));

  route('POST', '/api/admin/login', async ctx => {
    if (!adminConfigured) fail(503, 'Organiser login is not set up yet.');
    const lockKey = 'adminlogin:' + (ctx.ip || 'unknown');
    const st = (await store.getKV(lockKey)) || { fails: 0, lockedUntil: 0 };
    if (st.lockedUntil > Date.now()) {
      fail(429, `Too many wrong attempts. Try again in ${Math.ceil((st.lockedUntil - Date.now()) / 60000)} minute(s).`);
    }
    const userOk = clean(ctx.body.username, 60).toLowerCase() === String(opts.adminUser).toLowerCase();
    const passOk = verifyPassword(typeof ctx.body.password === 'string' ? ctx.body.password.slice(0, 200) : '', opts.adminPasswordHash);
    if (!(userOk && passOk)) {
      st.fails = (st.fails || 0) + 1;
      if (st.fails >= LOCK_AFTER) { st.lockedUntil = Date.now() + LOCK_MS; st.fails = 0; }
      await store.putKV(lockKey, st);
      fail(401, 'Wrong username or password.');
    }
    await store.putKV(lockKey, { fails: 0, lockedUntil: 0 });
    await audit({ user: { email: opts.adminUser }, ip: ctx.ip }, 'login', 'signed in');
    const exp = Date.now() + ADMIN_SESSION_MS;
    return { status: 200, body: { token: signToken({ u: opts.adminUser, exp }, sessionSecret), expiresAt: exp, username: opts.adminUser } };
  });

  // ----- participant -----
  route('GET', '/api/me', async ctx => {
    const user = requireUser(ctx);
    const team = await myTeam(user);
    return { status: 200, body: {
      user: { email: user.email, name: user.name || '' },
      event: await settings(),
      team: team ? memberView(team, user.sub) : null
    } };
  });

  route('GET', '/api/team/preview', async ctx => {
    requireUser(ctx);
    const code = clean(ctx.query.code, 12).toUpperCase();
    const teamId = code && await store.getInvite(code);
    const team = teamId && await store.getTeam(teamId);
    if (!team) fail(404, 'That team code was not found. Check the code with your team leader.');
    return { status: 200, body: {
      teamName: team.meta.teamName, college: team.meta.college,
      memberCount: team.members.length, full: team.members.length >= MAX_MEMBERS
    } };
  });

  route('POST', '/api/team/create', async ctx => {
    const user = requireUser(ctx);
    await requireOpen();
    if (await store.getUserTeam(user.sub)) fail(409, 'You are already in a team.');
    const teamName = clean(ctx.body.teamName, 60);
    const college = clean(ctx.body.college, 120);
    if (teamName.length < 2) fail(400, 'Please give your team a name.');
    if (college.length < 2) fail(400, 'Please enter your college or institution.');
    const { name, phone } = profile(ctx.body, user);
    const meta = {
      teamId: newTeamId(), teamName, college, leaderId: user.sub, createdAt: now(), source: 'web'
    };
    const leader = {
      memberId: user.sub, name, email: user.email.toLowerCase(), phone,
      isLeader: true, isPayer: false, payStatus: 'NONE', joinedAt: now()
    };
    const team = await store.createTeam(meta, leader, newInviteCode);
    return { status: 201, body: { team: memberView(team, user.sub) } };
  });

  route('POST', '/api/team/join', async ctx => {
    const user = requireUser(ctx);
    await requireOpen();
    if (await store.getUserTeam(user.sub)) fail(409, 'You are already in a team.');
    const code = clean(ctx.body.code, 12).toUpperCase();
    const teamId = code && await store.getInvite(code);
    if (!teamId) fail(404, 'That team code was not found. Check the code with your team leader.');
    const { name, phone } = profile(ctx.body, user);
    const member = {
      memberId: user.sub, name, email: user.email.toLowerCase(), phone,
      isLeader: false, isPayer: false, payStatus: 'NONE', joinedAt: now()
    };
    const team = await store.addMember(teamId, member, MAX_MEMBERS);
    return { status: 200, body: { team: memberView(team, user.sub) } };
  });

  route('POST', '/api/team/payers', async ctx => {
    const user = requireUser(ctx);
    const team = await myTeam(user);
    if (!team) fail(404, 'You are not in a team yet.');
    if (team.meta.leaderId !== user.sub) fail(403, 'Only the team leader can choose who pays.');
    const updated = await applyPayers(team, ctx.body.memberIds);
    return { status: 200, body: { team: memberView(updated, user.sub) } };
  });

  async function applyPayers(team, ids) {
    if (!Array.isArray(ids) || ids.length !== PAYERS_REQUIRED || new Set(ids).size !== PAYERS_REQUIRED)
      fail(400, `Choose exactly ${PAYERS_REQUIRED} team members to pay.`);
    const byId = new Map(team.members.map(m => [m.memberId, m]));
    if (!ids.every(id => byId.has(id))) fail(400, 'Payers must be members of your team.');
    for (const m of team.members) {
      if (m.isPayer && !ids.includes(m.memberId) && (m.payStatus === 'VERIFIED' || m.payStatus === 'CLAIMED'))
        fail(409, `${m.name} has already paid (${m.payStatus === 'VERIFIED' ? 'verified' : 'under verification'}), so they can't be swapped out. Contact ${CONTACT_NAME} if this needs changing.`);
    }
    for (const m of team.members) {
      const shouldPay = ids.includes(m.memberId);
      if (shouldPay === !!m.isPayer) continue;
      m.isPayer = shouldPay;
      m.payStatus = 'NONE'; m.payRef = ''; m.claimedAt = ''; m.verifiedAt = ''; m.verifiedBy = '';
      await store.putMember(team.meta.teamId, m);
    }
    return team;
  }

  route('POST', '/api/team/pay-claim', async ctx => {
    const user = requireUser(ctx);
    const team = await myTeam(user);
    if (!team) fail(404, 'You are not in a team yet.');
    const me = team.members.find(m => m.memberId === user.sub);
    if (!me || !me.isPayer) fail(403, 'You were not chosen as one of the two payers.');
    if (me.payStatus === 'VERIFIED') fail(409, 'Your payment is already verified.');
    if (me.payStatus === 'CLAIMED') fail(409, 'Your payment is already under verification. No need to pay again.');
    const prevStatus = me.payStatus;
    me.payStatus = 'CLAIMED';
    me.payRef = clean(ctx.body.reference, 60);
    me.claimedAt = now();
    await store.putMember(team.meta.teamId, me, { ifPayStatus: prevStatus });
    return { status: 200, body: { team: memberView(team, user.sub) } };
  });

  route('POST', '/api/team/remove', async ctx => {
    const user = requireUser(ctx);
    const team = await myTeam(user);
    if (!team) fail(404, 'You are not in a team yet.');
    const targetId = clean(ctx.body.memberId, 100) || user.sub;
    const target = team.members.find(m => m.memberId === targetId);
    if (!target) fail(404, 'Member not found.');
    const isLeader = team.meta.leaderId === user.sub;
    if (targetId !== user.sub && !isLeader) fail(403, 'Only the team leader can remove members.');
    if (target.isLeader) {
      if (team.members.length > 1) fail(409, 'The leader cannot leave while others are in the team. Remove the others first, or ask the organisers.');
    }
    if (target.isPayer && (target.payStatus === 'VERIFIED' || target.payStatus === 'CLAIMED'))
      fail(409, `${target.name} has already paid, so they can't leave or be removed. Contact ${CONTACT_NAME} if this needs changing.`);
    if (team.members.length === 1) {
      await store.deleteTeam(team.meta.teamId);
      return { status: 200, body: { team: null } };
    }
    await store.removeMember(team.meta.teamId, targetId);
    if (targetId === user.sub) return { status: 200, body: { team: null } };
    return { status: 200, body: { team: memberView(await store.getTeam(team.meta.teamId), user.sub) } };
  });

  // ----- organiser -----
  route('GET', '/api/admin/teams', async ctx => {
    requireAdmin(ctx);
    const teams = (await store.listTeams()).map(adminView)
      .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
    return { status: 200, body: { teams, event: await settings(), fee: FEE_INR } };
  });

  route('POST', '/api/admin/payment', async ctx => {
    const admin = requireAdmin(ctx);
    const teamId = clean(ctx.body.teamId, 30);
    const memberId = clean(ctx.body.memberId, 100);
    const action = clean(ctx.body.action, 10);
    if (!['approve', 'reject', 'undo'].includes(action)) fail(400, 'Unknown action.');
    const team = await store.getTeam(teamId);
    if (!team) fail(404, 'Team not found.');
    const m = team.members.find(x => x.memberId === memberId);
    if (!m) fail(404, 'Member not found.');
    if (!m.isPayer) fail(400, 'This member is not one of the two payers.');
    const prevStatus = m.payStatus;
    if (action === 'approve') { m.payStatus = 'VERIFIED'; m.verifiedAt = now(); m.verifiedBy = admin.email; }
    if (action === 'reject') { m.payStatus = 'REJECTED'; m.verifiedAt = ''; m.verifiedBy = ''; }
    if (action === 'undo') { m.payStatus = 'NONE'; m.payRef = ''; m.claimedAt = ''; m.verifiedAt = ''; m.verifiedBy = ''; }
    await store.putMember(teamId, m, { ifPayStatus: prevStatus });
    await audit(ctx, action, `${team.meta.teamName} (${teamId}): ${m.name}`);
    return { status: 200, body: { team: adminView(team) } };
  });

  route('POST', '/api/admin/payers', async ctx => {
    requireAdmin(ctx);
    const team = await store.getTeam(clean(ctx.body.teamId, 30));
    if (!team) fail(404, 'Team not found.');
    // Organisers may swap payers even after verification (undo happens implicitly for removed payers).
    const ids = ctx.body.memberIds;
    if (!Array.isArray(ids) || ids.length !== PAYERS_REQUIRED || new Set(ids).size !== PAYERS_REQUIRED ||
        !ids.every(id => team.members.some(m => m.memberId === id))) fail(400, 'Choose exactly two members of this team.');
    for (const m of team.members) {
      const shouldPay = ids.includes(m.memberId);
      if (shouldPay === !!m.isPayer) continue;
      m.isPayer = shouldPay;
      m.payStatus = 'NONE'; m.payRef = ''; m.claimedAt = ''; m.verifiedAt = ''; m.verifiedBy = '';
      await store.putMember(team.meta.teamId, m);
    }
    await audit(ctx, 'change-payers', `${team.meta.teamName} (${team.meta.teamId})`);
    return { status: 200, body: { team: adminView(team) } };
  });

  route('GET', '/api/admin/log', async ctx => {
    requireAdmin(ctx);
    return { status: 200, body: { log: await store.listLog(150) } };
  });

  route('POST', '/api/admin/team-edit', async ctx => {
    requireAdmin(ctx);
    const team = await store.getTeam(clean(ctx.body.teamId, 30));
    if (!team) fail(404, 'Team not found.');
    const teamName = clean(ctx.body.teamName, 60), college = clean(ctx.body.college, 120);
    if (teamName.length < 2 || college.length < 2) fail(400, 'Team name and college are required.');
    team.meta.teamName = teamName; team.meta.college = college;
    await store.putMeta(team.meta);
    for (const edit of Array.isArray(ctx.body.members) ? ctx.body.members : []) {
      const m = team.members.find(x => x.memberId === edit.memberId);
      if (!m) continue;
      const name = clean(edit.name, 80);
      if (name.length < 2) fail(400, 'Member names cannot be empty.');
      m.name = name;
      m.email = clean(edit.email, 120).toLowerCase();
      m.phone = clean(edit.phone, 18);
      await store.putMember(team.meta.teamId, m);
    }
    await audit(ctx, 'edit-team', `${teamName} (${team.meta.teamId})`);
    return { status: 200, body: { team: adminView(team) } };
  });

  route('POST', '/api/admin/team-delete', async ctx => {
    requireAdmin(ctx);
    const teamId = clean(ctx.body.teamId, 30);
    const doomed = await store.getTeam(teamId);
    if (!doomed) fail(404, 'Team not found.');
    await store.deleteTeam(teamId);
    await audit(ctx, 'delete-team', `${doomed.meta.teamName} (${teamId}), ${doomed.members.length} members`);
    return { status: 200, body: { ok: true } };
  });

  route('POST', '/api/admin/settings', async ctx => {
    requireAdmin(ctx);
    const registrationStatus = clean(ctx.body.registrationStatus, 10).toLowerCase();
    if (!['open', 'paused', 'closed'].includes(registrationStatus)) fail(400, 'Invalid registration status.');
    const s = { eventDate: clean(ctx.body.eventDate, 100), venue: clean(ctx.body.venue, 160), registrationStatus, updatedAt: now() };
    await store.putSettings(s);
    await audit(ctx, 'settings', `registration ${registrationStatus}; ${s.eventDate || 'no date'}; ${s.venue || 'no venue'}`);
    return { status: 200, body: await settings() };
  });

  // ----- dispatcher -----
  async function handle(req) {
    try {
      const fn = routes[req.method + ' ' + req.path];
      if (!fn) fail(404, 'Not found.');
      let user = req.user || null;
      if (!user && req.bearer && req.bearer.startsWith('adm.')) {
        const t = readToken(req.bearer, sessionSecret);
        if (t) user = { sub: 'admin', email: t.u, name: t.u, isAdmin: true };
      }
      const res = await fn({ user, body: req.body || {}, query: req.query || {}, ip: req.ip || '' });
      return res;
    } catch (e) {
      if (e instanceof HttpError) return { status: e.status, body: { error: e.message } };
      console.error('API error:', e && e.stack || e);
      return { status: 500, body: { error: 'Something went wrong. Please try again.' } };
    }
  }

  return { handle, settings };
}

module.exports = { hashPassword, verifyPassword, createApi, HttpError, teamStatus, newTeamId, newInviteCode, clean, slug, validEmail, PAY_URL, MAX_MEMBERS };
