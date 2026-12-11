(() => {
  const view = document.getElementById('view');
  const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const api = odAuth.api;
  let state = null;          // /api/me response
  let tab = 'create';        // create | join
  let busy = false;

  function toast(msg) {
    const t = document.getElementById('toast');
    t.textContent = msg; t.style.display = 'block';
    clearTimeout(toast.id); toast.id = setTimeout(() => t.style.display = 'none', 3500);
  }
  const pendingJoin = () => sessionStorage.getItem('od_join') || '';
  const inviteLink = code => `${location.origin}${location.pathname.replace(/[^/]*$/, '')}portal.html?join=${code}`;

  const STATUS = {
    FORMING: ['Forming your team', 'wait'],
    AWAITING_PAYMENT: ['Awaiting payment', 'wait'],
    PAYMENT_REVIEW: ['Payment under review', 'wait'],
    CONFIRMED: ['Confirmed', 'ok']
  };
  const PAY = { NONE: ['Not paid', ''], CLAIMED: ['Under review', 'wait'], VERIFIED: ['Verified', 'ok'], REJECTED: ['Rejected', 'bad'] };

  // ---------- views ----------
  function renderSignIn(note) {
    const join = pendingJoin();
    view.innerHTML = `
      <section class="card glow stack" style="max-width:520px;margin:30px auto">
        <p class="eyebrow">STEP 1</p>
        <h1 style="font-size:54px">Sign in to<br>build your team</h1>
        ${join ? `<div class="msg ok">You've been invited to join a team. Sign in and you'll land straight in it.</div>` : ''}
        ${note ? `<div class="msg err">${esc(note)}</div>` : ''}
        <p class="muted" style="margin:0">One account per person. Create a team room, share the team link with your friends, and your leader picks the two people who pay ₹25 each.</p>
        ${odAuth.mode === 'dev' || odAuth.hasGoogle ? `<button class="btn google" id="gBtn" type="button">Continue with Google</button>` : ''}
        <button class="btn ${odAuth.mode === 'dev' || odAuth.hasGoogle ? 'ghost' : ''}" id="eBtn" type="button">${odAuth.mode === 'dev' ? 'Continue (dev sign-in)' : 'Continue with email'}</button>
        <p class="hint" style="margin:0">Email sign-up sends you a verification code. We only use your details for this event.</p>
      </section>`;
    document.getElementById('gBtn')?.addEventListener('click', () => odAuth.login('Google'));
    document.getElementById('eBtn').addEventListener('click', () => odAuth.login());
  }

  function eventBanner() {
    const e = state.event;
    if (e.registrationStatus === 'open') return '';
    return `<div class="msg err" style="margin-bottom:16px">Team registration is ${esc(e.registrationStatus)} right now. You can still see your team, but new teams and new members can't be added.</div>`;
  }

  async function renderNoTeam() {
    const code = pendingJoin();
    if (code) tab = 'join';
    const name = state.user.name || '';
    view.innerHTML = `
      ${eventBanner()}
      <p class="eyebrow">STEP 2</p>
      <h1>Your team room</h1>
      <p class="muted">Start a new team, or join your friend's team with their team code or link.</p>
      <div class="tabs" role="tablist">
        <button class="tab" role="tab" data-tab="create" aria-selected="${tab === 'create'}">Create a team</button>
        <button class="tab" role="tab" data-tab="join" aria-selected="${tab === 'join'}">Join with a code</button>
      </div>
      <div class="card glow">
        <form id="form" class="stack" novalidate>
          ${tab === 'create' ? `
            <label>Team name<input name="teamName" required maxlength="60" placeholder="Give your squad a name"></label>
            <label>College / institution<input name="college" required maxlength="120" placeholder="M. S. Ramaiah University of Applied Sciences" autocomplete="organization"></label>`
          : `
            <label>Team code<input name="code" required maxlength="12" value="${esc(code)}" placeholder="e.g. K7M2QX9A" autocapitalize="characters" autocomplete="off" style="letter-spacing:.2em;font-weight:800"></label>
            <div id="preview" class="hint"></div>`}
          <div class="grid2">
            <label>Your full name<input name="name" required maxlength="80" value="${esc(name)}" autocomplete="name"></label>
            <label>Phone number<input name="phone" required type="tel" maxlength="18" placeholder="10-digit mobile" autocomplete="tel"></label>
          </div>
          <p class="hint" style="margin:0">Signed in as ${esc(state.user.email)}. Teams have 3–4 members.</p>
          <div id="err"></div>
          <button class="btn" type="submit" ${state.event.registrationStatus !== 'open' ? 'disabled' : ''}>${tab === 'create' ? 'Create team' : 'Join team'} ↗</button>
        </form>
      </div>`;
    view.querySelectorAll('.tab').forEach(b => b.addEventListener('click', () => { tab = b.dataset.tab; renderNoTeam(); }));
    const form = document.getElementById('form');
    form.addEventListener('submit', async e => {
      e.preventDefault();
      const d = Object.fromEntries(new FormData(form));
      const err = document.getElementById('err');
      err.innerHTML = '';
      if (busy) return; busy = true;
      try {
        const r = await api(tab === 'create' ? '/api/team/create' : '/api/team/join', { method: 'POST', body: tab === 'create' ? d : { ...d, code: String(d.code).trim() } });
        sessionStorage.removeItem('od_join');
        history.replaceState({}, '', location.pathname);
        state.team = r.team; render();
        toast(tab === 'create' ? 'Team created. Share your link!' : 'You joined the team.');
      } catch (ex) { err.innerHTML = `<div class="msg err">${esc(ex.message)}</div>`; }
      finally { busy = false; }
    });
    if (tab === 'join') {
      const input = form.elements.code, prev = document.getElementById('preview');
      let timer;
      const check = async () => {
        const c = input.value.trim();
        if (c.length < 6) { prev.textContent = ''; return; }
        try {
          const p = await api('/api/team/preview?code=' + encodeURIComponent(c));
          prev.innerHTML = p.full ? `<span style="color:var(--bad)">${esc(p.teamName)} is already full.</span>`
            : `Joining <b style="color:var(--lime)">${esc(p.teamName)}</b> · ${esc(p.college)} · ${p.memberCount}/4 members`;
        } catch (ex) { prev.innerHTML = `<span style="color:var(--bad)">${esc(ex.message)}</span>`; }
      };
      input.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(check, 350); });
      if (input.value) check();
    }
  }

  function renderTeam() {
    const t = state.team, me = t.members.find(m => m.memberId === t.me);
    const isLeader = t.leaderId === t.me;
    const full = t.members.length >= t.maxMembers;
    const payers = t.members.filter(m => m.isPayer);
    const [stLabel, stCls] = STATUS[t.status] || ['', ''];
    const link = inviteLink(t.inviteCode);
    const step = (done, title, sub) => `<li class="${done ? 'done' : ''}"><span class="dot">${done ? '✓' : ''}</span><span><b>${title}</b><br><span class="small">${sub}</span></span></li>`;

    const memberRows = t.members.map(m => {
      const [pl, pc] = PAY[m.payStatus] || PAY.NONE;
      const locked = m.isPayer && m.payStatus === 'VERIFIED';
      const canRemove = (isLeader && !m.isLeader) || (!isLeader && m.memberId === t.me);
      return `<div class="member">
        <div><div class="nm">${esc(m.name)}${m.memberId === t.me ? ' <span class="muted">(you)</span>' : ''}</div>
          <div class="tags">${m.isLeader ? '<span class="chip ok">Leader</span>' : ''}${m.isPayer ? `<span class="chip ${pc}">Pays ₹${t.feeInr} · ${pl}</span>` : ''}</div></div>
        <div class="acts">
          ${isLeader ? `<label class="pickpay"><input type="checkbox" data-payer="${esc(m.memberId)}" ${m.isPayer ? 'checked' : ''} ${locked ? 'disabled' : ''}> Pays</label>` : ''}
          ${canRemove ? `<button class="btn danger sm" data-remove="${esc(m.memberId)}" type="button">${m.memberId === t.me ? 'Leave' : 'Remove'}</button>` : ''}
        </div></div>`;
    }).join('');

    let pay = '';
    if (payers.length !== t.payersRequired) {
      pay = `<div class="empty">${isLeader ? `Tick the <b>${t.payersRequired}</b> teammates who will pay ₹${t.feeInr} each (any two, including you), then press Save payers.` : 'Your team leader will choose which two teammates pay ₹' + t.feeInr + ' each.'}</div>`;
    } else if (me && me.isPayer) {
      if (me.payStatus === 'VERIFIED') pay = `<div class="msg ok">Your ₹${t.feeInr} payment is verified. Thank you!</div>`;
      else if (me.payStatus === 'CLAIMED') pay = `
        <div class="msg">
          <b>Payment under process: verifying.</b><br>
          You've told us you've paid${me.payRef ? ` (ref: ${esc(me.payRef)})` : ''}. The organisers are checking it, so there's no need to pay again.<br>
          <span class="muted">For further details, contact <b style="color:var(--text)">${esc(t.contactName)}</b> on <a href="tel:${esc(t.contactPhone.replace(/\s/g, ''))}">${esc(t.contactPhone)}</a>.</span>
        </div>`;
      else pay = `
        <div class="stack">
          ${me.payStatus === 'REJECTED' ? `<div class="msg err">The organisers couldn't match your payment. Please check and try again, or contact ${esc(t.contactName)} on <a href="tel:${esc(t.contactPhone.replace(/\s/g, ''))}">${esc(t.contactPhone)}</a>.</div>` : ''}
          <ol style="margin:0;padding-left:20px;display:grid;gap:12px">
            <li>Pay <b>₹${t.feeInr}</b> on the official RUAS portal.<br>
              <a class="btn sm" style="margin-top:8px" href="${esc(t.payUrl)}" target="_blank" rel="noopener">Open RUAS payment page ↗</a></li>
            <li>After paying, come back and tell us. Add your RUAS receipt / transaction number if you have one. <b>You can only do this once</b>, so pay first.
              <div class="row" style="margin-top:8px"><input id="ref" maxlength="60" placeholder="Receipt / transaction no. (optional)" value="${esc(me.payRef || '')}" style="max-width:320px">
              <button class="btn" id="claim" type="button">I've paid</button></div></li>
          </ol>
        </div>`;
    } else {
      pay = `<div class="empty">You're not one of the two payers, so you don't need to pay. Just make sure you complete your own RUAS registration.</div>`;
    }

    view.innerHTML = `
      ${eventBanner()}
      <div class="row between" style="margin-bottom:6px">
        <div><p class="eyebrow">YOUR TEAM ROOM · ${esc(t.teamId)}</p><h1 style="margin:6px 0 0">${esc(t.teamName)}</h1>
        <p class="muted" style="margin:4px 0 0">${esc(t.college)}</p>
        ${state.event.eventDate || state.event.venue ? `<p class="small" style="margin:8px 0 0;color:var(--lime)">${esc([state.event.eventDate, state.event.venue].filter(Boolean).join(' · '))}</p>` : ''}</div>
        <span class="chip ${stCls}" style="font-size:12px;padding:7px 14px">${stLabel}</span>
      </div>

      <div class="card" style="margin-top:22px">
        <h2>Progress</h2>
        <ol class="steps">
          ${step(t.members.length >= t.minMembers, `Team has ${t.minMembers}–${t.maxMembers} members`, `${t.members.length} of ${t.maxMembers} joined`)}
          ${step(payers.length === t.payersRequired, 'Two payers chosen', `The leader picks which ${t.payersRequired} teammates pay ₹${t.feeInr} each (₹${t.feeInr * t.payersRequired} per team)`)}
          ${step(t.verifiedCount === t.payersRequired, 'Both payments verified', `${t.verifiedCount} of ${t.payersRequired} verified by the organisers`)}
        </ol>
      </div>

      ${full ? '' : `<div class="card glow">
        <h2>Invite your teammates</h2>
        <p class="muted" style="margin-top:0">Send them this link, or tell them the code. They sign in, enter their name and phone, and they're in. (${t.maxMembers - t.members.length} spot${t.maxMembers - t.members.length === 1 ? '' : 's'} left)</p>
        <div class="invite">
          <div class="code">${esc(t.inviteCode)}</div>
          <input class="link" id="link" readonly value="${esc(link)}">
        </div>
        <div class="row" style="margin-top:12px">
          <button class="btn sm" id="copy" type="button">Copy link</button>
          <a class="btn ghost sm" target="_blank" rel="noopener" href="https://wa.me/?text=${encodeURIComponent(`Join my team "${t.teamName}" for Operation Doomsday: ${link}`)}">Share on WhatsApp</a>
        </div>
      </div>`}

      <div class="card">
        <h2>Members</h2>
        <div class="members">${memberRows}</div>
        ${isLeader ? `<div class="row" style="margin-top:14px"><button class="btn" id="savePayers" type="button" disabled>Save payers</button><span class="hint" id="payerHint"></span></div>` : ''}
        <div id="memberErr"></div>
      </div>

      <div class="card">
        <h2>Payment</h2>
        ${pay}
        <div id="payErr" style="margin-top:12px"></div>
      </div>

      <div class="notice">Each member must <b>also complete their own registration</b> on the official RUAS portal:
        <a href="${esc(t.payUrl)}" target="_blank" rel="noopener">ruasportal.msruas.ac.in ↗</a>. This team room only organises your team and tracks the ₹${t.feeInr} payments.</div>`;

    // wire up
    document.getElementById('copy')?.addEventListener('click', async () => {
      try { await navigator.clipboard.writeText(link); toast('Link copied'); }
      catch { document.getElementById('link').select(); document.execCommand('copy'); toast('Link copied'); }
    });
    document.getElementById('link')?.addEventListener('focus', e => e.target.select());

    const saved = payers.map(p => p.memberId).sort().join();
    const boxes = [...view.querySelectorAll('[data-payer]')];
    const sync = () => {
      const chosen = boxes.filter(b => b.checked).map(b => b.dataset.payer);
      const btn = document.getElementById('savePayers'), hint = document.getElementById('payerHint');
      if (!btn) return;
      btn.disabled = !(chosen.length === t.payersRequired && chosen.slice().sort().join() !== saved);
      hint.textContent = `${chosen.length} of ${t.payersRequired} payers selected`;
    };
    boxes.forEach(b => b.addEventListener('change', sync)); sync();
    document.getElementById('savePayers')?.addEventListener('click', () => act('/api/team/payers',
      { memberIds: boxes.filter(b => b.checked).map(b => b.dataset.payer) }, 'memberErr', 'Payers saved'));
    document.getElementById('claim')?.addEventListener('click', () => {
      if (!confirm(`Only press OK if you have ALREADY paid ₹${t.feeInr} on the RUAS portal.\n\nAfter this you can't pay again from here; the organisers will verify your payment.`)) return;
      act('/api/team/pay-claim', { reference: document.getElementById('ref').value }, 'payErr', 'Thanks! The organisers will verify your payment.');
    });
    view.querySelectorAll('[data-remove]').forEach(b => b.addEventListener('click', () => {
      const self = b.dataset.remove === t.me;
      if (!confirm(self ? 'Leave this team?' : 'Remove this member from the team?')) return;
      act('/api/team/remove', { memberId: b.dataset.remove }, 'memberErr', self ? 'You left the team' : 'Member removed');
    }));
  }

  async function act(path, body, errId, okMsg) {
    if (busy) return; busy = true;
    const errEl = document.getElementById(errId); if (errEl) errEl.innerHTML = '';
    try {
      const r = await api(path, { method: 'POST', body });
      state.team = r.team; render(); toast(okMsg);
    } catch (e) {
      const el = document.getElementById(errId);
      if (el) el.innerHTML = `<div class="msg err">${esc(e.message)}</div>`; else toast(e.message);
    } finally { busy = false; }
  }

  function render() {
    document.getElementById('who').hidden = false;
    document.getElementById('whoEmail').textContent = state.user.email;
    if (state.team) renderTeam(); else renderNoTeam();
  }

  async function refresh(quiet) {
    try {
      state = await api('/api/me');
      const typing = document.activeElement && /^(INPUT|TEXTAREA)$/.test(document.activeElement.tagName);
      if (!quiet || !typing) render();
    } catch (e) {
      if (e.status === 401) { document.getElementById('who').hidden = true; renderSignIn(); return; }
      if (!quiet) view.innerHTML = `<div class="msg err">${esc(e.message)}</div>`;
    }
  }

  document.getElementById('signOut').addEventListener('click', () => odAuth.logout());

  (async () => {
    let note = '';
    try { await odAuth.init(); } catch (e) { note = e.message; }
    const j = new URLSearchParams(location.search).get('join');
    if (j) sessionStorage.setItem('od_join', j.trim().toUpperCase());
    if (!(await odAuth.token())) return renderSignIn(note);
    await refresh(false);
    setInterval(() => { if (!document.hidden && state && state.team) refresh(true); }, 20000);
  })();
})();
