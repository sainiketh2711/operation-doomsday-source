const json = (data, status = 200, headers = {}) =>
  new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      ...headers
    }
  });

const clean = v => typeof v === 'string' ? v.trim() : '';

const admin = (request, env) =>
  !!env.ADMIN_TOKEN &&
  request.headers.get('Authorization') === 'Bearer ' + env.ADMIN_TOKEN;

const cors = (origin, env) => {
  const allowed = String(env.ALLOWED_ORIGIN || '')
    .split(',')
    .map(value => value.trim())
    .filter(Boolean);

  const permitted = allowed.includes('*') || allowed.includes(origin);
  const allowOrigin = allowed.includes('*') ? '*' : origin;

  return {
    ...(permitted ? { 'Access-Control-Allow-Origin': allowOrigin } : {}),
    'Access-Control-Allow-Methods': 'GET,POST,OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type,Authorization',
    'Access-Control-Max-Age': '86400',
    'Vary': 'Origin'
  };
};

const norm = s =>
  String(s || '').normalize('NFKC').trim().replace(/\s+/g, ' ').toLocaleLowerCase();

function validEmail(v) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v);
}

function validPhone(v) {
  return /^[+\d][\d\s()-]{7,17}$/.test(v);
}

async function sha256Hex(value) {
  const digest = await crypto.subtle.digest(
    'SHA-256',
    new TextEncoder().encode(value)
  );

  return [...new Uint8Array(digest)]
    .map(b => b.toString(16).padStart(2, '0'))
    .join('');
}

function makeTrackingCode() {
  const bytes = crypto.getRandomValues(new Uint8Array(9));
  return [...bytes]
    .map(b => b.toString(16).padStart(2, '0'))
    .join('')
    .toUpperCase();
}

async function settings(env) {
  const row = await env.DB.prepare(
    'SELECT event_date, venue, registration_status, updated_at FROM event_settings WHERE id=1'
  ).first();

  return row || {
    event_date: '',
    venue: '',
    registration_status: 'closed',
    updated_at: null
  };
}

function publicSettings(row) {
  return {
    eventDate: row.event_date || '',
    venue: row.venue || '',
    registrationStatus: row.registration_status || 'closed',
    updatedAt: row.updated_at || null
  };
}

async function registrations(env) {
  const r = await env.DB.prepare(
    'SELECT * FROM registrations ORDER BY created_at DESC'
  ).all();

  return r.results || [];
}

function shape(row) {
  let members = [], payers = [], paid = [];

  try {
    members = JSON.parse(row.members_json || '[]');
  } catch {}

  try {
    payers = JSON.parse(row.payers_json || '[]');
  } catch {}

  try {
    paid = JSON.parse(row.paid_members_json || '[]');
  } catch {}

  const { tracking_code_hash, ...safeRow } = row;

  return {
    ...safeRow,
    members,
    payers,
    paidMembers: paid,
    verifiedPaymentCount: paid.length,
    teamConfirmed:
      members.length >= 3 &&
      members.length <= 4 &&
      payers.length === 2 &&
      payers.every(n => paid.some(p => norm(p) === norm(n)))
  };
}

export default {
  async fetch(request, env) {
    const origin = request.headers.get('Origin') || '';
    const headers = cors(origin, env);

    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers });
    }

    const url = new URL(request.url);

    if (url.pathname === '/api/health' && request.method === 'GET') {
      return json({
        ok: true,
        service: 'operation-doomsday-registration'
      }, 200, headers);
    }

    if (url.pathname === '/api/event' && request.method === 'GET') {
      try {
        return json(publicSettings(await settings(env)), 200, headers);
      } catch {
        return json({
          error: 'Event settings are not initialised. Run worker/schema.sql in D1.'
        }, 503, headers);
      }
    }

    if (url.pathname === '/api/admin/event' && request.method === 'GET') {
      if (!admin(request, env)) {
        return json({ error: 'Unauthorised' }, 401, headers);
      }

      try {
        return json(publicSettings(await settings(env)), 200, headers);
      } catch {
        return json({
          error: 'Event settings are not initialised. Run worker/schema.sql in D1.'
        }, 503, headers);
      }
    }

    if (url.pathname === '/api/admin/event' && request.method === 'POST') {
      if (!admin(request, env)) {
        return json({ error: 'Unauthorised' }, 401, headers);
      }

      try {
        const d = await request.json();
        const eventDate = clean(d.eventDate);
        const venue = clean(d.venue);
        const status = clean(d.registrationStatus);

        if (
          eventDate.length > 100 ||
          venue.length > 200 ||
          !['open', 'paused', 'closed'].includes(status)
        ) {
          return json({
            error: 'Check date, venue and registration status.'
          }, 400, headers);
        }

        await env.DB.prepare(`
          INSERT INTO event_settings
            (id,event_date,venue,registration_status,updated_at)
          VALUES (1,?,?,?,?)
          ON CONFLICT(id) DO UPDATE SET
            event_date=excluded.event_date,
            venue=excluded.venue,
            registration_status=excluded.registration_status,
            updated_at=excluded.updated_at
        `).bind(
          eventDate,
          venue,
          status,
          new Date().toISOString()
        ).run();

        return json({
          ok: true,
          ...publicSettings(await settings(env))
        }, 200, headers);
      } catch {
        return json({
          error: 'Could not save event settings. Check the D1 schema.'
        }, 500, headers);
      }
    }

    if (url.pathname === '/api/register' && request.method === 'POST') {
      try {
        if (!env.DB) {
          return json({
            error: 'Registration database is not connected. Contact the organiser.'
          }, 503, headers);
        }

        const live = await settings(env);

        if (live.registration_status !== 'open') {
          return json({
            error: live.registration_status === 'paused'
              ? 'Team registration is temporarily paused.'
              : 'Team registration is closed.'
          }, 403, headers);
        }

        const d = await request.json();

        const teamName = clean(d.teamName);
        const college = clean(d.college);
        const leaderName = clean(d.leaderName);
        const email = clean(d.email).toLowerCase();
        const phone = clean(d.phone);
        const notes = clean(d.notes);

        const members = Array.isArray(d.members)
          ? d.members.map(clean).filter(Boolean)
          : [];

        const payers = Array.isArray(d.payers)
          ? d.payers.map(clean).filter(Boolean)
          : [];

        if (
          !teamName ||
          !college ||
          !leaderName ||
          !validEmail(email) ||
          !validPhone(phone) ||
          members.length < 3 ||
          members.length > 4 ||
          payers.length !== 2 ||
          !d.consent
        ) {
          return json({
            error: 'A team must have 3–4 members and exactly two selected ₹25 payers. Check all required fields.'
          }, 400, headers);
        }

        const unique = members.map(norm);

        if (new Set(unique).size !== members.length) {
          return json({
            error: 'Duplicate member names are not allowed.'
          }, 400, headers);
        }

        if (!members.some(n => norm(n) === norm(leaderName))) {
          return json({
            error: 'The team leader must also be listed as a team member.'
          }, 400, headers);
        }

        if (
          !payers.every(p => members.some(m => norm(m) === norm(p))) ||
          new Set(payers.map(norm)).size !== 2
        ) {
          return json({
            error: 'The two paying members must be selected from this team.'
          }, 400, headers);
        }

        if (
          [teamName, college, leaderName, email, phone, notes, ...members, ...payers]
            .some(v => v.length > 200)
        ) {
          return json({
            error: 'One or more fields are too long.'
          }, 400, headers);
        }

        const registrationId =
          'OD-' + crypto.randomUUID().slice(0, 8).toUpperCase();

        const trackingCode = makeTrackingCode();
        const trackingHash = await sha256Hex(trackingCode);

        await env.DB.prepare(`
          INSERT INTO registrations (
            registration_id,team_name,college,leader_name,email,phone,
            members_json,payers_json,paid_members_json,tracking_code_hash,
            notes,consent,created_at,status
          )
          VALUES (?,?,?,?,?,?,?,?,?,?,?,1,?,'TEAM_ENTRY_SAVED')
        `).bind(
          registrationId,
          teamName,
          college,
          leaderName,
          email,
          phone,
          JSON.stringify(members),
          JSON.stringify(payers),
          '[]',
          trackingHash,
          notes,
          new Date().toISOString()
        ).run();

        return json({
          ok: true,
          registrationId,
          trackingCode,
          officialRegistrationUrl:
            'https://ruasportal.msruas.ac.in/asd_EventPublicUserMaster.htm?eventID=233'
        }, 201, headers);
      } catch {
        return json({
          error: 'Unable to save team details. Please try again or contact the organisers.'
        }, 500, headers);
      }
    }

    if (url.pathname === '/api/status' && request.method === 'POST') {
      try {
        if (!env.DB) {
          return json({
            error: 'Status service is unavailable.'
          }, 503, headers);
        }

        const d = await request.json();
        const id = clean(d.registrationId).toUpperCase();
        const code = clean(d.trackingCode).toUpperCase();

        if (
          !/^OD-[A-F0-9]{8}$/.test(id) ||
          !/^[A-F0-9]{18}$/.test(code)
        ) {
          return json({
            error: 'Enter the team reference and private tracking code exactly as provided.'
          }, 400, headers);
        }

        const row = await env.DB.prepare(`
          SELECT registration_id,team_name,members_json,payers_json,
          paid_members_json,tracking_code_hash
          FROM registrations WHERE registration_id=?
        `).bind(id).first();

        if (
          !row ||
          !row.tracking_code_hash ||
          !(await sha256Hex(code) === row.tracking_code_hash)
        ) {
          return json({
            error: 'We could not verify those details. Check the reference and tracking code.'
          }, 404, headers);
        }

        let members = [], payers = [], paid = [];

        try {
          members = JSON.parse(row.members_json || '[]');
        } catch {}

        try {
          payers = JSON.parse(row.payers_json || '[]');
        } catch {}

        try {
          paid = JSON.parse(row.paid_members_json || '[]');
        } catch {}

        const payerStatuses = payers.map(name => ({
          name,
          verified: paid.some(p => norm(p) === norm(name))
        }));

        const confirmed =
          members.length >= 3 &&
          members.length <= 4 &&
          payers.length === 2 &&
          payerStatuses.every(p => p.verified);

        return json({
          ok: true,
          registrationId: row.registration_id,
          teamName: row.team_name,
          memberCount: members.length,
          payers: payerStatuses,
          verifiedPaymentCount: payerStatuses.filter(p => p.verified).length,
          teamStatus: confirmed ? 'CONFIRMED' : 'PENDING'
        }, 200, headers);
      } catch {
        return json({
          error: 'Unable to check status right now. Please try again later.'
        }, 500, headers);
      }
    }

    if (url.pathname === '/api/registrations' && request.method === 'GET') {
      if (!admin(request, env)) {
        return json({ error: 'Unauthorised' }, 401, headers);
      }

      try {
        return json({
          results: (await registrations(env)).map(shape)
        }, 200, headers);
      } catch {
        return json({
          error: 'Could not load teams. Check that the latest D1 schema has been applied.'
        }, 500, headers);
      }
    }

    if (url.pathname === '/api/admin/payment' && request.method === 'POST') {
      if (!admin(request, env)) {
        return json({ error: 'Unauthorised' }, 401, headers);
      }

      try {
        const d = await request.json();
        const id = clean(d.registrationId);
        const member = clean(d.memberName);
        const paid = !!d.paid;

        const row = await env.DB.prepare(
          'SELECT payers_json,paid_members_json FROM registrations WHERE registration_id=?'
        ).bind(id).first();

        if (!row) {
          return json({
            error: 'Team reference not found.'
          }, 404, headers);
        }

        const payers = JSON.parse(row.payers_json || '[]');

        if (!payers.some(p => norm(p) === norm(member))) {
          return json({
            error: 'Only one of the two nominated paying members can be verified.'
          }, 400, headers);
        }

        let list = JSON.parse(row.paid_members_json || '[]');

        list = list.filter(p => norm(p) !== norm(member));

        if (paid) {
          list.push(member);
        }

        await env.DB.prepare(
          'UPDATE registrations SET paid_members_json=? WHERE registration_id=?'
        ).bind(JSON.stringify(list), id).run();

        const updated = await env.DB.prepare(
          'SELECT * FROM registrations WHERE registration_id=?'
        ).bind(id).first();

        return json({
          ok: true,
          team: shape(updated)
        }, 200, headers);
      } catch {
        return json({
          error: 'Could not update payment verification.'
        }, 500, headers);
      }
    }

    if (url.pathname === '/api/admin/payment-matches' && request.method === 'POST') {
      if (!admin(request, env)) {
        return json({ error: 'Unauthorised' }, 401, headers);
      }

      try {
        const d = await request.json();

        const names = Array.isArray(d.paidNames)
          ? d.paidNames.map(clean).filter(Boolean)
          : [];

        if (!names.length) {
          return json({
            error: 'No names found in uploaded payment list.'
          }, 400, headers);
        }

        const paidSet = new Set(names.map(norm));
        const teams = (await registrations(env)).map(shape);
        const matches = [];

        for (const t of teams) {
          for (const payer of t.payers) {
            if (
              paidSet.has(norm(payer)) &&
              !t.paidMembers.some(p => norm(p) === norm(payer))
            ) {
              matches.push({
                registrationId: t.registration_id,
                teamName: t.team_name,
                memberName: payer
              });
            }
          }
        }

        return json({
          matches,
          uploadedNameCount: names.length,
          note: 'Matches are suggestions only. Review each name and confirm it manually.'
        }, 200, headers);
      } catch {
        return json({
          error: 'Could not compare payment list.'
        }, 500, headers);
      }
    }

    return json({ error: 'Not found' }, 404, headers);
  }
};