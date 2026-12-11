'use strict';
/*
 * Doomsday-themed email layout (table-based, inline styles, works in Gmail/Outlook/Apple Mail).
 * Logos are loaded from the website (assets/logos/*), so they need the site's public address.
 */
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const LIME = '#b7ff68', BG = '#050806', PANEL = '#0d1510', LINE = '#26392a', TEXT = '#f2f5ee', MUTED = '#9aa99b';
const HEAD_FONT = "Impact,'Arial Narrow','Helvetica Neue',Arial,sans-serif";
const BODY_FONT = "-apple-system,'Segoe UI',Helvetica,Arial,sans-serif";

function renderEmail({ heading, lines = [], facts = [], cta = null, code = '', footer = 'You received this because you registered a team for Operation Doomsday.', base = '', contactName, contactPhone }) {
  const logo = (file, alt, h) => base
    ? `<img src="${esc(base)}/assets/logos/${file}" alt="${esc(alt)}" height="${h}" style="height:${h}px;width:auto;display:inline-block;border:0;vertical-align:middle">`
    : `<span style="font:800 13px ${BODY_FONT};letter-spacing:.16em;color:${LIME}">${esc(alt)}</span>`;

  const paragraphs = lines.map(l => l === ''
    ? ''
    : `<p style="margin:0 0 14px;font:400 15px/1.6 ${BODY_FONT};color:${TEXT}">${esc(l)}</p>`).join('');

  const factRows = facts.length ? `
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:6px 0 18px;border:1px solid ${LINE};border-radius:10px;background:${BG}">
      ${facts.map(([k, v], i) => `<tr><td style="padding:10px 14px;${i ? `border-top:1px solid ${LINE};` : ''}font:700 11px ${BODY_FONT};letter-spacing:.14em;color:${MUTED};text-transform:uppercase;width:38%">${esc(k)}</td>
        <td style="padding:10px 14px;${i ? `border-top:1px solid ${LINE};` : ''}font:700 15px ${BODY_FONT};color:${TEXT}">${esc(v)}</td></tr>`).join('')}
    </table>` : '';

  const codeBox = code ? `
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:10px 0 22px"><tr><td align="center" style="background:${BG};border:1px solid ${LIME};border-radius:12px;padding:20px 10px">
      <div style="font:800 11px ${BODY_FONT};letter-spacing:.22em;color:${MUTED};margin-bottom:8px">YOUR CODE</div>
      <div style="font:800 40px/1 'SFMono-Regular',Menlo,Consolas,monospace;letter-spacing:.32em;color:${LIME};padding-left:.32em">${code}</div>
    </td></tr></table>` : '';

  const button = cta && cta.url ? `
    <table role="presentation" cellpadding="0" cellspacing="0" style="margin:8px 0 6px"><tr><td style="background:${LIME};border-radius:9px">
      <a href="${esc(cta.url)}" style="display:inline-block;padding:14px 24px;font:800 13px ${BODY_FONT};letter-spacing:.12em;color:#06100a;text-decoration:none;text-transform:uppercase">${esc(cta.label)} &rarr;</a>
    </td></tr></table>` : '';

  const html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="dark"><title>${esc(heading)}</title></head>
<body style="margin:0;padding:0;background:${BG}">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${BG}"><tr><td align="center" style="padding:24px 12px">
  <table role="presentation" width="600" cellpadding="0" cellspacing="0" style="width:100%;max-width:600px;background:${PANEL};border:1px solid ${LINE};border-radius:16px;overflow:hidden">
    <tr><td align="center" style="padding:26px 24px 18px;background:linear-gradient(180deg,#112417,${PANEL});border-bottom:1px solid ${LINE}">
      ${logo('ai-club-logo.png', 'RUAS AI CLUB', 84)}
      <span style="display:inline-block;width:1px;height:48px;background:${LINE};margin:0 18px;vertical-align:middle"></span>
      ${logo('ruas-logo.png', 'RUAS', 38)}
    </td></tr>
    <tr><td style="padding:30px 30px 8px">
      <div style="font:800 11px ${BODY_FONT};letter-spacing:.22em;color:${LIME}">OPERATION DOOMSDAY &middot; THE MULTIVERSE SHOWDOWN</div>
      <h1 style="margin:10px 0 18px;font:400 38px/1.02 ${HEAD_FONT};letter-spacing:.02em;color:${TEXT};text-transform:uppercase">${esc(heading)}</h1>
      ${paragraphs}${codeBox}${factRows}${button}
    </td></tr>
    <tr><td style="padding:18px 30px 28px">
      <div style="border-top:1px solid ${LINE};padding-top:16px;font:400 12.5px/1.6 ${BODY_FONT};color:${MUTED}">
        Questions? Contact <b style="color:${TEXT}">${esc(contactName)}</b> on <a href="tel:${esc(String(contactPhone).replace(/\s/g, ''))}" style="color:${LIME};text-decoration:none">${esc(contactPhone)}</a>.<br>
        RUAS AI Club &middot; Learn &bull; Build &bull; Belong
      </div>
    </td></tr>
  </table>
  <div style="max-width:600px;margin:14px auto 0;font:400 11px ${BODY_FONT};color:#5d6b5f;text-align:center">${esc(footer)}</div>
</td></tr></table></body></html>`;

  const text = [heading.toUpperCase(), '', ...lines, ...(facts.length ? ['', ...facts.map(([k, v]) => `${k}: ${v}`)] : []),
    ...(cta && cta.url ? ['', `${cta.label}: ${cta.url}`] : []), '', '--', 'Operation Doomsday - The Multiverse Showdown (RUAS AI Club)',
    `Questions? Contact ${contactName}: ${contactPhone}`].join('\n');

  return { html, text };
}

module.exports = { renderEmail };
