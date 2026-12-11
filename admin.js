(() => {
  const view = document.getElementById('view');
  const modal = document.getElementById('modal'), modalBody = document.getElementById('modalBody');
  const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  // Organiser session: a signed token from POST /api/admin/login, kept in this browser only.
  const SKEY = 'od_admin_v1';
  const session = () => { try { const s = JSON.parse(localStorage.getItem(SKEY) || 'null'); return s && s.exp > Date.now() ? s : null; } catch { return null; } };
  async function api(path, { method = 'GET', body } = {}) {
    const s = session();
    const r = await fetch(path, {
      method, cache: 'no-store',
      headers: { ...(body ? { 'Content-Type': 'application/json' } : {}), ...(s ? { Authorization: 'Bearer ' + s.token } : {}) },
      body: body ? JSON.stringify(body) : undefined
    });
    const data = await r.json().catch(() => ({}));
    if (r.status === 401 && path !== '/api/admin/login') localStorage.removeItem(SKEY);
    if (!r.ok) { const e = new Error(data.error || 'Request failed.'); e.status = r.status; throw e; }
    return data;
  }
  let data = null;                    // { teams, event, fee }
  const filters = { q: '', status: 'all' };
  let csvSuggestions = [];            // [{teamId, memberId, who, team, hit}]

  const STATUS = { FORMING: ['Forming', ''], AWAITING_PAYMENT: ['Awaiting payment', 'wait'], PAYMENT_REVIEW: ['Needs review', 'wait'], CONFIRMED: ['Confirmed', 'ok'] };
  const PAY = { NONE: ['Not paid', ''], CLAIMED: ['Claimed', 'wait'], VERIFIED: ['Verified', 'ok'], REJECTED: ['Rejected', 'bad'] };
  // ISO time -> value for <input type=datetime-local>, shown in IST
  const istInput = iso => iso ? new Date(iso).toLocaleString('sv-SE', { timeZone: 'Asia/Kolkata' }).replace(' ', 'T').slice(0, 16) : '';
  const ist = iso => iso ? new Date(iso).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit', hour12: true }) : '';
  const istFull = iso => iso ? new Date(iso).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', dateStyle: 'medium', timeStyle: 'short' }) : '';
  const norm = s => String(s || '').normalize('NFKC').trim().replace(/\s+/g, ' ').toLowerCase();

  function toast(msg, bad) {
    const t = document.getElementById('toast');
    t.textContent = msg; t.className = 'msg ' + (bad ? 'err' : 'ok'); t.style.display = 'block';
    clearTimeout(toast.id); toast.id = setTimeout(() => t.style.display = 'none', 3200);
  }

  // ---------- data ----------
  async function load() {
    data = await api('/api/admin/teams');
    render();
  }
  const upsert = team => { const i = data.teams.findIndex(t => t.teamId === team.teamId); if (i >= 0) data.teams[i] = team; render(); };

  async function payment(teamId, memberId, action) {
    try { const r = await api('/api/admin/payment', { method: 'POST', body: { teamId, memberId, action } }); upsert(r.team);
      toast({ approve: 'Payment approved', reject: 'Payment rejected', undo: 'Payment reset' }[action]); }
    catch (e) { toast(e.message, true); }
  }

  // ---------- helpers: duplicates + WhatsApp reminders ----------
  function duplicateIndex() {
    const names = new Map(), teamKeys = new Map();
    for (const t of data.teams) {
      const tk = norm(t.teamName) + '|' + norm(t.college);
      (teamKeys.get(tk) || teamKeys.set(tk, []).get(tk)).push(t.teamId);
      for (const m of t.members) { const k = norm(m.name); (names.get(k) || names.set(k, new Set()).get(k)).add(t.teamId); }
    }
    return { names, teamKeys };
  }
  const waPhone = raw => { const d = String(raw || '').replace(/\D/g, ''); return d.length === 10 ? '91' + d : (d.length >= 11 ? d : ''); };
  const waLink = (phone, text) => waPhone(phone) ? `https://wa.me/${waPhone(phone)}?text=${encodeURIComponent(text)}` : '';

  // ---------- derived ----------
  function stats() {
    const T = data.teams, members = T.flatMap(t => t.members);
    const payers = members.filter(m => m.isPayer);
    return {
      teams: T.length, confirmed: T.filter(t => t.status === 'CONFIRMED').length,
      review: payers.filter(m => m.payStatus === 'CLAIMED').length,
      people: members.length, verified: payers.filter(m => m.payStatus === 'VERIFIED').length
    };
  }
  function visible() {
    const q = norm(filters.q);
    return data.teams.filter(t => (filters.status === 'all' || t.status === filters.status) &&
      (!q || [t.teamId, t.teamName, t.college, ...t.members.flatMap(m => [m.name, m.email, m.phone])].some(x => norm(x).includes(q))));
  }

  // ---------- rendering ----------
  function payCell(t, m) {
    const [l, c] = PAY[m.payStatus] || PAY.NONE;
    return `<div class="pm"><span class="who2">${esc(m.name)}</span><span class="chip ${c}">${l}</span>
      ${m.payRef ? `<span class="hint" title="Reference given by the payer">ref: ${esc(m.payRef)}</span>` : ''}
      ${m.payStatus !== 'VERIFIED' ? `<button class="btn sm" data-pay="approve" data-t="${esc(t.teamId)}" data-m="${esc(m.memberId)}" type="button">Approve</button>` : ''}
      ${m.payStatus === 'CLAIMED' ? `<button class="btn danger sm" data-pay="reject" data-t="${esc(t.teamId)}" data-m="${esc(m.memberId)}" type="button">Reject</button>` : ''}
      ${(m.payStatus === 'NONE' || m.payStatus === 'REJECTED') && waLink(m.phone, '') ? `<a class="btn ghost sm" target="_blank" rel="noopener" href="${esc(waLink(m.phone, `Hi ${m.name}, your Operation Doomsday team "${t.teamName}" is waiting for your ₹${data.fee} payment on the RUAS portal. Please pay and then mark "I've paid" in your team room.`))}">Remind</a>` : ''}
      ${m.payStatus === 'VERIFIED' || m.payStatus === 'REJECTED' ? `<button class="btn ghost sm" data-pay="undo" data-t="${esc(t.teamId)}" data-m="${esc(m.memberId)}" type="button">Undo</button>` : ''}</div>`;
  }

  function render() {
    document.getElementById('who').hidden = false;
    const s = stats(), rows = visible(), dup = duplicateIndex();
    const queue = data.teams.flatMap(t => t.members.filter(m => m.isPayer && m.payStatus === 'CLAIMED').map(m => ({ t, m })));
    view.innerHTML = `
      <div class="row between" style="margin-bottom:14px">
        <div><p class="eyebrow">ORGANISER</p><h1 style="margin:6px 0 0">Control room</h1></div>
        <div class="row">
          <span class="chip ${data.event.registrationStatus === 'open' ? 'ok' : 'bad'}">Registration ${esc(data.event.registrationStatus)}</span>
          ${data.mailEnabled ? '<button class="btn ghost sm" id="remindBtn" type="button">Email reminders</button>' : ''}
          <button class="btn ghost sm" id="activityBtn" type="button">Activity</button>
          <button class="btn ghost sm" id="settingsBtn" type="button">Event settings</button>
          <button class="btn sm" id="exportBtn" type="button">Download Excel ↓</button>
        </div>
      </div>
      <div class="stats">
        <div class="stat"><b>${s.teams}</b><span>Teams</span></div>
        <div class="stat"><b>${s.confirmed}</b><span>Confirmed</span></div>
        <div class="stat"><b style="color:${s.review ? 'var(--warn)' : 'var(--lime)'}">${s.review}</b><span>Payments to review</span></div>
        <div class="stat"><b>${s.verified}</b><span>Payments verified</span></div>
        <div class="stat"><b>₹${s.verified * data.fee}</b><span>Verified total</span></div>
        <div class="stat"><b>${s.people}</b><span>People in teams</span></div>
      </div>

      ${queue.length ? `<div class="card glow"><h2>Payments to review (${queue.length})</h2>
        <p class="muted small" style="margin-top:0">These payers say they've paid. Check the RUAS payment list or transaction history, then approve.</p>
        <div class="scroll"><table class="tbl"><tbody>${queue.map(({ t, m }) => `<tr>
          <td><b>${esc(m.name)}</b><br><span class="hint">${esc(m.email)} ${esc(m.phone)}</span></td>
          <td>${esc(t.teamName)}<br><span class="hint">${esc(t.teamId)}</span></td>
          <td>${m.payRef ? `ref: ${esc(m.payRef)}` : '<span class="hint">no reference</span>'}<br><span class="hint">${ist(m.claimedAt)}</span></td>
          <td style="white-space:nowrap"><button class="btn sm" data-pay="approve" data-t="${esc(t.teamId)}" data-m="${esc(m.memberId)}" type="button">Approve</button>
            <button class="btn danger sm" data-pay="reject" data-t="${esc(t.teamId)}" data-m="${esc(m.memberId)}" type="button">Reject</button></td></tr>`).join('')}</tbody></table></div></div>` : ''}

      <div class="card">
        <div class="toolbar">
          <input class="grow" id="q" type="search" placeholder="Search team, name, email, phone or ID" value="${esc(filters.q)}">
          <select id="statusFilter">
            ${[['all', 'All statuses'], ['FORMING', 'Forming'], ['AWAITING_PAYMENT', 'Awaiting payment'], ['PAYMENT_REVIEW', 'Needs review'], ['CONFIRMED', 'Confirmed']]
              .map(([v, l]) => `<option value="${v}" ${filters.status === v ? 'selected' : ''}>${l}</option>`).join('')}
          </select>
          <button class="btn ghost sm" id="refreshBtn" type="button">Refresh</button>
          <button class="btn ghost sm" id="csvBtn" type="button">Match RUAS CSV</button>
          <input id="csvFile" type="file" accept=".csv,text/csv" hidden>
        </div>
        <div class="scroll"><table class="tbl">
          <thead><tr><th>Team</th><th>College</th><th>Members</th><th>Payers (₹${data.fee} each)</th><th>Status</th><th>Created (IST)</th><th></th></tr></thead>
          <tbody>${rows.map(t => {
            const [sl, sc] = STATUS[t.status] || ['', ''];
            const payers = t.members.filter(m => m.isPayer);
            return `<tr>
              <td><span class="tid">${esc(t.teamId)}</span><br>${esc(t.teamName)}${t.source === 'legacy' ? '<br><span class="chip">Old site</span>' : ''}
                ${(dup.teamKeys.get(norm(t.teamName) + '|' + norm(t.college)) || []).length > 1 ? `<br><span class="chip bad" title="Another team has the same name and college">Same name as ${esc(dup.teamKeys.get(norm(t.teamName) + '|' + norm(t.college)).filter(x => x !== t.teamId).join(', '))}</span>` : ''}</td>
              <td>${esc(t.college)}</td>
              <td><div class="mini">${t.members.map(m => `<div>${esc(m.name)}${m.isLeader ? ' <span class="chip ok">Leader</span>' : ''}${m.legacy ? (m.assignedEmail ? ` <span class="chip wait" title="Will be linked when they sign in with this email">assigned: ${esc(m.assignedEmail)}</span>` : ' <span class="chip" title="Has not signed in yet">no account</span>') : ''}${(() => { const o = [...(dup.names.get(norm(m.name)) || [])].filter(x => x !== t.teamId); return o.length ? ` <span class="chip bad" title="This name is also in another team">also in ${esc(o.join(', '))}</span>` : ''; })()}${m.email ? `<br><span class="hint">${esc(m.email)}${m.phone ? ' · ' + esc(m.phone) : ''}</span>` : ''}</div>`).join('')}</div>
                <span class="chip" style="margin-top:6px">${t.members.length}/4 members</span>
                ${t.members.length < 3 && (t.members.find(m => m.isLeader) || {}).phone ? `<a class="btn ghost sm" style="margin-top:6px" target="_blank" rel="noopener" href="${esc(waLink(t.members.find(m => m.isLeader).phone, `Hi, your Operation Doomsday team "${t.teamName}" has ${t.members.length} member(s). A team needs 3-4 members. Share your team link with friends to complete it.`))}">Remind leader</a>` : ''}</td>
              <td><div class="mini">${payers.length ? payers.map(m => payCell(t, m)).join('') : '<span class="hint">Not chosen yet</span>'}</div></td>
              <td><span class="chip ${sc}">${sl}</span></td>
              <td class="small muted">${ist(t.createdAt)}</td>
              <td><button class="btn ghost sm" data-edit="${esc(t.teamId)}" type="button">Edit</button></td></tr>`;
          }).join('') || '<tr><td colspan="7" class="muted" style="text-align:center;padding:30px">No teams match.</td></tr>'}</tbody>
        </table></div>
        <p class="hint" style="margin-bottom:0">${rows.length} of ${data.teams.length} teams shown.</p>
      </div>
      <div id="csvOut"></div>`;
    wire(); renderCsv();
  }

  function wire() {
    view.querySelectorAll('[data-pay]').forEach(b => b.addEventListener('click', () => payment(b.dataset.t, b.dataset.m, b.dataset.pay)));
    view.querySelectorAll('[data-edit]').forEach(b => b.addEventListener('click', () => openEdit(b.dataset.edit)));
    const q = document.getElementById('q');
    q.addEventListener('input', () => { filters.q = q.value; const p = q.selectionStart; render(); const n = document.getElementById('q'); n.focus(); n.setSelectionRange(p, p); });
    document.getElementById('statusFilter').addEventListener('change', e => { filters.status = e.target.value; render(); });
    document.getElementById('refreshBtn').addEventListener('click', () => load().then(() => toast('Refreshed')).catch(e => toast(e.message, true)));
    document.getElementById('exportBtn').addEventListener('click', exportExcel);
    document.getElementById('settingsBtn').addEventListener('click', openSettings);
    document.getElementById('activityBtn').addEventListener('click', openActivity);
    document.getElementById('remindBtn')?.addEventListener('click', async () => {
      if (!confirm('Email every unpaid payer and every team with fewer than 3 members?')) return;
      try { const r = await api('/api/admin/remind', { method: 'POST', body: {} }); toast(`${r.sent} reminder email(s) sent`); }
      catch (e) { toast(e.message, true); }
    });
    const file = document.getElementById('csvFile');
    document.getElementById('csvBtn').addEventListener('click', () => file.click());
    file.addEventListener('change', () => file.files[0] && file.files[0].text().then(matchCsv));
  }

  // ---------- Excel export ----------
  function exportExcel() {
    const T = data.teams;
    const teams = [['Team ID', 'Team name', 'College', 'Status', 'Members', 'Leader', 'Leader email', 'Leader phone', 'Payer 1', 'Payer 1 status', 'Payer 2', 'Payer 2 status', 'Verified payments', 'Verified amount (₹)', 'Invite code', 'Source', 'Created (IST)']];
    const members = [['Team ID', 'Team name', 'College', 'Member', 'Email', 'Phone', 'Role', 'Pays ₹' + data.fee, 'Payment status', 'Payment reference', 'Claimed (IST)', 'Verified (IST)', 'Verified by']];
    const payments = [['Team ID', 'Team name', 'Payer', 'Email', 'Phone', 'Amount (₹)', 'Status', 'Reference', 'Claimed (IST)', 'Verified (IST)', 'Verified by']];
    for (const t of T) {
      const L = t.members.find(m => m.isLeader) || {}, P = t.members.filter(m => m.isPayer);
      const ver = P.filter(m => m.payStatus === 'VERIFIED').length;
      teams.push([t.teamId, t.teamName, t.college, (STATUS[t.status] || [t.status])[0], t.members.length, L.name || '', L.email || '', L.phone || '',
        P[0]?.name || '', P[0] ? (PAY[P[0].payStatus] || [''])[0] : '', P[1]?.name || '', P[1] ? (PAY[P[1].payStatus] || [''])[0] : '',
        ver, ver * data.fee, t.inviteCode, t.source === 'legacy' ? 'Old site' : 'New portal', istFull(t.createdAt)]);
      for (const m of t.members) {
        members.push([t.teamId, t.teamName, t.college, m.name, m.email, m.phone, m.isLeader ? 'Leader' : 'Member', m.isPayer ? 'Yes' : 'No',
          m.isPayer ? (PAY[m.payStatus] || [''])[0] : '', m.payRef, istFull(m.claimedAt), istFull(m.verifiedAt), m.verifiedBy]);
        if (m.isPayer) payments.push([t.teamId, t.teamName, m.name, m.email, m.phone, data.fee, (PAY[m.payStatus] || [''])[0], m.payRef, istFull(m.claimedAt), istFull(m.verifiedAt), m.verifiedBy]);
      }
    }
    const blob = makeXlsx([{ name: 'Teams', rows: teams }, { name: 'Members', rows: members }, { name: 'Payments', rows: payments }]);
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `operation-doomsday-teams-${new Date().toISOString().slice(0, 10)}.xlsx`;
    document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    toast('Excel downloaded');
  }

  // ---------- CSV matcher (suggestions only; the organiser still clicks Approve) ----------
  function parseCsv(text) {
    const rows = []; let row = [], cell = '', q = false;
    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      if (q) { if (c === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += c; }
      else if (c === '"') q = true;
      else if (c === ',') { row.push(cell); cell = ''; }
      else if (c === '\n') { row.push(cell); rows.push(row); row = []; cell = ''; }
      else if (c !== '\r') cell += c;
    }
    row.push(cell); rows.push(row);
    return rows;
  }
  function matchCsv(text) {
    const rows = parseCsv(text);
    const cells = new Map();
    rows.forEach((r, ri) => r.forEach(c => { const k = norm(c); if (k) { (cells.get(k) || cells.set(k, []).get(k)).push(ri + 1); } }));
    csvSuggestions = [];
    for (const t of data.teams) for (const m of t.members) {
      if (!m.isPayer || m.payStatus === 'VERIFIED') continue;
      const hit = cells.get(norm(m.name));
      if (hit) csvSuggestions.push({ teamId: t.teamId, memberId: m.memberId, who: m.name, team: t.teamName, rows: hit });
    }
    renderCsv(true);
  }
  function renderCsv(scroll) {
    const out = document.getElementById('csvOut');
    if (!out) return;
    if (!csvSuggestions.length && !scroll) { out.innerHTML = ''; return; }
    csvSuggestions = csvSuggestions.filter(s => data.teams.find(t => t.teamId === s.teamId)?.members.find(m => m.memberId === s.memberId)?.payStatus !== 'VERIFIED');
    out.innerHTML = `<div class="card"><h2>RUAS list matches</h2>
      <p class="muted small" style="margin-top:0">Exact name matches between the CSV and unverified payers. These are only suggestions: check the amount and date in the official record before approving. Two people with the same name need a manual check.</p>
      ${csvSuggestions.length ? `<table class="tbl"><tbody>${csvSuggestions.map(s => `<tr><td><b>${esc(s.who)}</b></td><td>${esc(s.team)} <span class="hint">${esc(s.teamId)}</span></td><td class="hint">CSV row${s.rows.length > 1 ? 's' : ''} ${s.rows.join(', ')}${s.rows.length > 1 ? ' (name appears more than once)' : ''}</td>
        <td><button class="btn sm" data-pay="approve" data-t="${esc(s.teamId)}" data-m="${esc(s.memberId)}" type="button">Approve</button></td></tr>`).join('')}</tbody></table>` : '<div class="empty">No unverified payer names were found in that file.</div>'}</div>`;
    out.querySelectorAll('[data-pay]').forEach(b => b.addEventListener('click', () => payment(b.dataset.t, b.dataset.m, b.dataset.pay)));
    if (scroll) out.scrollIntoView({ behavior: 'smooth' });
  }

  // ---------- modals ----------
  const openModal = html => { modalBody.innerHTML = html; modal.hidden = false; };
  const closeModal = () => { modal.hidden = true; modalBody.innerHTML = ''; };
  modal.addEventListener('click', e => { if (e.target === modal) closeModal(); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape') closeModal(); });

  async function openActivity() {
    openModal('<h2>Activity</h2><p class="muted">Loading…</p>');
    try {
      const { log } = await api('/api/admin/log');
      const label = { assign: 'Assigned old-site spot', unassign: 'Unassigned old-site spot', remind: 'Sent reminder emails', approve: 'Approved payment', reject: 'Rejected payment', undo: 'Reset payment', login: 'Signed in', settings: 'Changed settings', 'edit-team': 'Edited team', 'delete-team': 'Deleted team', 'change-payers': 'Changed payers' };
      modalBody.innerHTML = `<h2>Activity</h2><p class="hint" style="margin-top:0">Everything done in the control room (newest first). All organisers share one login, so this shows what was done and when, plus the network address.</p>
        <div class="scroll"><table class="tbl"><thead><tr><th>When (IST)</th><th>What</th><th>Details</th><th>From</th></tr></thead><tbody>
        ${log.map(l => `<tr><td class="small">${istFull(l.at)}</td><td><b>${esc(label[l.action] || l.action)}</b></td><td class="small">${esc(l.detail)}</td><td class="hint">${esc(l.ip)}</td></tr>`).join('') || '<tr><td colspan="4" class="muted">Nothing yet.</td></tr>'}
        </tbody></table></div><div class="row" style="margin-top:14px"><button class="btn ghost" id="cx" type="button">Close</button></div>`;
      document.getElementById('cx').onclick = closeModal;
    } catch (e) { modalBody.innerHTML = `<h2>Activity</h2><div class="msg err">${esc(e.message)}</div>`; }
  }

  function openSettings() {
    const e = data.event;
    openModal(`<h2>Event settings</h2>
      <form id="sf" class="stack">
        <label>Event date<input name="eventDate" value="${esc(e.eventDate)}" placeholder="e.g. 20 December 2026, 10:00 AM"></label>
        <label>Venue<input name="venue" value="${esc(e.venue)}" placeholder="Venue"></label>
        <div class="grid2">
          <label>Registration closes at (IST)<input type="datetime-local" name="closesLocal" value="${esc(istInput(e.closesAt))}"></label>
          <label>Max number of teams (0 = no limit)<input type="number" name="maxTeams" min="0" max="5000" value="${esc(e.maxTeams || 0)}"></label>
        </div>
        <p class="hint" style="margin:0">Registration closes by itself at that time, or when the team limit is reached (old-site teams count). The switch below still works as a manual override.</p>
        <label>Team registration<select name="registrationStatus">${['open', 'paused', 'closed'].map(v => `<option ${(e.manualStatus || e.registrationStatus) === v ? 'selected' : ''}>${v}</option>`).join('')}</select></label>
        <div id="sErr"></div>
        <div class="row"><button class="btn" type="submit">Save</button><button class="btn ghost" id="cx" type="button">Cancel</button></div>
      </form>`);
    document.getElementById('cx').onclick = closeModal;
    document.getElementById('sf').addEventListener('submit', async ev => {
      ev.preventDefault();
      try {
        const f = Object.fromEntries(new FormData(ev.target));
        f.closesAt = f.closesLocal ? new Date(f.closesLocal + ':00+05:30').toISOString() : ''; delete f.closesLocal;
        await api('/api/admin/settings', { method: 'POST', body: f });
        closeModal(); await load(); toast('Settings saved');
      }
      catch (x) { document.getElementById('sErr').innerHTML = `<div class="msg err">${esc(x.message)}</div>`; }
    });
  }

  function openEdit(teamId) {
    const t = data.teams.find(x => x.teamId === teamId);
    openModal(`<h2>${esc(t.teamId)} · edit</h2>
      <form id="ef" class="stack">
        <div class="grid2"><label>Team name<input name="teamName" value="${esc(t.teamName)}" required></label>
        <label>College<input name="college" value="${esc(t.college)}" required></label></div>
        <h3 style="margin-top:6px">Members</h3>
        ${t.members.map(m => `<div class="card" style="margin:0;padding:14px"><div class="grid2">
          <label>Name<input data-f="name" data-id="${esc(m.memberId)}" value="${esc(m.name)}"></label>
          <label>Email<input data-f="email" data-id="${esc(m.memberId)}" value="${esc(m.email)}" type="email"></label>
          <label>Phone<input data-f="phone" data-id="${esc(m.memberId)}" value="${esc(m.phone)}"></label>
          <label class="pickpay" style="align-self:end;padding-bottom:12px"><input type="checkbox" data-payer="${esc(m.memberId)}" ${m.isPayer ? 'checked' : ''}> Pays ₹${data.fee}</label></div>
          ${m.legacy ? `<div style="margin-top:12px;padding-top:12px;border-top:1px solid var(--line2)">
            <div class="row"><b class="small">Old-site spot${m.assignedEmail ? ` · assigned to ${esc(m.assignedEmail)}` : ' · no sign-in assigned'}</b></div>
            <p class="hint" style="margin:6px 0 10px">Type this person's sign-in email in the Email box above, then assign. When they sign in with that exact (verified) email, they land in this spot and see their team and payment status. Nobody else can take it.</p>
            <div class="row"><label class="pickpay"><input type="checkbox" data-leader="${esc(m.memberId)}" ${m.assignedLeader ? 'checked' : ''}> Make team leader</label>
              <button class="btn sm" type="button" data-assign="${esc(m.memberId)}">${m.assignedEmail ? 'Update assignment' : 'Assign to this email'}</button>
              ${m.assignedEmail ? `<button class="btn ghost sm" type="button" data-unassign="${esc(m.memberId)}">Unassign</button>` : ''}</div></div>` : ''}</div>`).join('')}
        <p class="hint" style="margin:0">Changing who pays resets the payment status of the people swapped. Tick exactly two payers.</p>
        <div id="eErr"></div>
        <div class="row between"><div class="row"><button class="btn" type="submit">Save changes</button><button class="btn ghost" id="cx" type="button">Cancel</button></div>
          <button class="btn danger sm" id="del" type="button">Delete team</button></div>
      </form>`);
    document.getElementById('cx').onclick = closeModal;
    const err = m => document.getElementById('eErr').innerHTML = `<div class="msg err">${esc(m)}</div>`;
    document.getElementById('ef').addEventListener('submit', async ev => {
      ev.preventDefault();
      const f = new FormData(ev.target);
      const members = t.members.map(m => ({ memberId: m.memberId,
        name: modalBody.querySelector(`[data-f=name][data-id="${CSS.escape(m.memberId)}"]`).value,
        email: modalBody.querySelector(`[data-f=email][data-id="${CSS.escape(m.memberId)}"]`).value,
        phone: modalBody.querySelector(`[data-f=phone][data-id="${CSS.escape(m.memberId)}"]`).value }));
      const chosen = [...modalBody.querySelectorAll('[data-payer]')].filter(b => b.checked).map(b => b.dataset.payer);
      const before = t.members.filter(m => m.isPayer).map(m => m.memberId).sort().join();
      try {
        let r = await api('/api/admin/team-edit', { method: 'POST', body: { teamId, teamName: f.get('teamName'), college: f.get('college'), members } });
        if (chosen.slice().sort().join() !== before) {
          if (chosen.length !== 2) return err('Tick exactly two payers.');
          r = await api('/api/admin/payers', { method: 'POST', body: { teamId, memberIds: chosen } });
        }
        closeModal(); await load(); toast('Saved');
      } catch (x) { err(x.message); }
    });
    modalBody.querySelectorAll('[data-assign]').forEach(b => b.addEventListener('click', async () => {
      const id = b.dataset.assign;
      const email = modalBody.querySelector(`[data-f=email][data-id="${CSS.escape(id)}"]`).value;
      const leader = modalBody.querySelector(`[data-leader="${CSS.escape(id)}"]`).checked;
      try { await api('/api/admin/assign', { method: 'POST', body: { teamId, memberId: id, email, leader } }); closeModal(); await load(); toast('Assigned'); }
      catch (x) { err(x.message); }
    }));
    modalBody.querySelectorAll('[data-unassign]').forEach(b => b.addEventListener('click', async () => {
      try { await api('/api/admin/unassign', { method: 'POST', body: { teamId, memberId: b.dataset.unassign } }); closeModal(); await load(); toast('Unassigned'); }
      catch (x) { err(x.message); }
    }));
    document.getElementById('del').addEventListener('click', async () => {
      if (!confirm(`Delete team "${t.teamName}" (${t.teamId}) and all its member records? This cannot be undone.`)) return;
      try { await api('/api/admin/team-delete', { method: 'POST', body: { teamId } }); closeModal(); await load(); toast('Team deleted'); }
      catch (x) { err(x.message); }
    });
  }

  // ---------- boot ----------
  function signIn(note) {
    document.getElementById('who').hidden = true;
    view.innerHTML = `<section class="card glow stack" style="max-width:440px;margin:40px auto">
      <p class="eyebrow">ORGANISERS ONLY</p><h1 style="font-size:50px">Control room</h1>
      <form id="lf" class="stack">
        <label>Username<input name="username" required autocomplete="username" autocapitalize="none" spellcheck="false"></label>
        <label>Password<input name="password" type="password" required autocomplete="current-password"></label>
        <div id="lErr">${note ? `<div class="msg err">${esc(note)}</div>` : ''}</div>
        <button class="btn" type="submit">Sign in</button>
      </form></section>`;
    const form = document.getElementById('lf');
    form.username.focus();
    form.addEventListener('submit', async e => {
      e.preventDefault();
      const btn = form.querySelector('button'); btn.disabled = true;
      try {
        const r = await api('/api/admin/login', { method: 'POST', body: { username: form.username.value, password: form.password.value } });
        localStorage.setItem(SKEY, JSON.stringify({ token: r.token, exp: r.expiresAt, username: r.username }));
        start();
      } catch (x) { document.getElementById('lErr').innerHTML = `<div class="msg err">${esc(x.message)}</div>`; btn.disabled = false; form.password.select(); }
    });
  }
  document.getElementById('signOut').addEventListener('click', () => { localStorage.removeItem(SKEY); location.reload(); });

  async function start() {
    const s = session();
    if (!s) return signIn();
    try {
      document.getElementById('whoEmail').textContent = s.username;
      await load();
      if (!start.timer) start.timer = setInterval(() => { if (!document.hidden && modal.hidden && !/^(INPUT|SELECT)$/.test(document.activeElement?.tagName || '')) load().catch(e => { if (e.status === 401) signIn('Your session ended. Please sign in again.'); }); }, 30000);
    } catch (e) {
      if (e.status === 401 || e.status === 403) return signIn(e.status === 401 ? 'Your session ended. Please sign in again.' : '');
      document.getElementById('who').hidden = false;
      view.innerHTML = `<div class="card"><h2>Could not load</h2><p class="muted">${esc(e.message)}</p></div>`;
    }
  }
  start();
})();
