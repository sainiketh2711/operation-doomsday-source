(() => {
  const cfg = window.EVENT_CONFIG || {};
  const api = String(cfg.apiBaseUrl || '').replace(/\/$/, '');
  const set = (id, value) => { const el = document.getElementById(id); if (el) el.textContent = value; };
  const form = document.getElementById('registrationForm');
  const submit = document.getElementById('submitBtn');
  const stamp = document.getElementById('registrationStampLive');
  const notice = document.getElementById('registrationNoticeLive');
  const statusEl = document.getElementById('registrationStatusLive');
  function apply(data) {
    set('eventDateLive', data.eventDate || 'TO BE ANNOUNCED');
    set('eventVenueLive', data.venue || 'TO BE ANNOUNCED');
    set('eventFaqLive', `Event date: ${data.eventDate || 'To be announced'}. Venue: ${data.venue || 'To be announced'}.`);
    const status = data.registrationStatus || 'closed';
    const labels = {open:'OPEN', paused:'PAUSED', closed:'CLOSED'};
    set('registrationStatusLive', labels[status] || 'CLOSED');
    if (stamp) stamp.textContent = labels[status] || 'CLOSED';
    const canRegister = status === 'open';
    if (submit) { submit.disabled = !canRegister; submit.dataset.registrationClosed = canRegister ? 'false' : 'true'; }
    if (form) form.querySelectorAll('input, textarea, button').forEach(el => { if (el.id !== 'submitBtn' && el.type !== 'button') el.disabled = !canRegister; });
    if (notice) notice.textContent = status === 'open' ? 'TEAM REGISTRATION IS OPEN. Sign in, create your team room and invite your teammates. Every member must also register individually through RUAS.' : status === 'paused' ? 'REGISTRATION IS TEMPORARILY PAUSED. Please check again shortly.' : (data.note ? data.note.toUpperCase() + ' ' : 'REGISTRATION IS CLOSED. ') + 'Follow the event announcements for updates.';
  }
  if (!api) { apply({registrationStatus:'closed'}); if (notice) notice.textContent = 'The organiser is configuring the live registration service. Registration is not accepting entries yet.'; return; }
  fetch(api + '/api/event', {cache:'no-store'}).then(r => { if (!r.ok) throw new Error('Event settings unavailable'); return r.json(); }).then(apply).catch(() => { apply({registrationStatus:'closed'}); if (notice) notice.textContent = 'Live event information is temporarily unavailable. Please try again later.'; });
  // Refresh event status periodically so an organiser's changes appear without a page rebuild.
  setInterval(() => fetch(api + '/api/event', {cache:'no-store'}).then(r=>r.ok?r.json():null).then(d=>d&&apply(d)).catch(()=>{}), 30000);
})();
