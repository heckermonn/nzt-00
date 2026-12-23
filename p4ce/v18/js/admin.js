// PR6 / Institute: the staff page. Review applications, issue invitations, confirm e-Transfers, move orders on, answer
// support. Everything here is a call the database allows only for people listed in public.staff; the page itself
// grants nothing. Not linked from the site.
import * as R from './remote.js';
import { SUPABASE } from './config.js';
import { DESC } from './institution.js';
import { ORDER_STATE } from './institution.js';
import { cad } from './catalog.js';

const $ = (s, el = document) => el.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const when = (s) => (s ? new Date(s).toLocaleString('en-CA', { dateStyle: 'medium', timeStyle: 'short' }) : '');
const day = (s) => (s ? new Date(s).toLocaleDateString('en-CA', { dateStyle: 'medium' }) : '');
const code4 = (c) => c.replace(/(.{4})(.{4})/, '$1 $2');
const main = $('#main'), tabs = $('#tabs'), who = $('#who');
let sb = null, tab = 'applications', me = null;

const TABS = [['applications', 'Applications'], ['invitations', 'Invitations'], ['orders', 'Orders'], ['members', 'Members'], ['support', 'Support'], ['audit', 'Log']];
const msg = (el, text, err) => { el.textContent = text || ''; el.className = 'msg' + (err ? ' err' : ''); };
async function call(fn, args, out) {
  const { data, error } = await sb.rpc(fn, args);
  if (error) { if (out) msg(out, R.words(error), true); return { error }; }
  return { data };
}

// ------------------------------------------------------------------------------------------------ sign in
function signInView(note = '') {
  tabs.hidden = true; who.textContent = '';
  main.innerHTML = `<form class="signin" id="f">
    <h1>Staff sign-in</h1>
    <p class="lead">For people PR6 has listed as staff. Members sign in on the site.</p>
    <label class="f">Email<input type="email" id="em" autocomplete="username" required></label>
    <label class="f">Password<input type="password" id="pw" autocomplete="current-password" required></label>
    <div class="bar"><button class="btn" type="submit">Sign in</button><button class="link" type="button" id="new">First time: create my staff account</button><button class="link" type="button" id="forgot">Forgot password</button></div>
    <p class="msg" id="m">${esc(note)}</p>
  </form>`;
  const m = $('#m'), em = $('#em'), pw = $('#pw');
  $('#f').addEventListener('submit', async (e) => {
    e.preventDefault(); msg(m, 'Signing in');
    const { error } = await sb.auth.signInWithPassword({ email: em.value.trim(), password: pw.value });
    if (error) return msg(m, /invalid login/i.test(error.message) ? 'That email and password do not match.' : R.words(error), true);
    start();
  });
  $('#new').addEventListener('click', async () => {
    if (!em.value.trim() || pw.value.length < 10) return msg(m, 'Enter the email PR6 listed you under and a password of at least 10 characters, then choose this again.', true);
    const { data, error } = await sb.auth.signUp({ email: em.value.trim(), password: pw.value, options: { emailRedirectTo: location.href.split('#')[0] } });
    if (error) return msg(m, /invitation only|Database error saving new user/i.test(error.message) ? 'That email is not on the staff list. The owner adds it in Supabase (table: staff).' : R.words(error), true);
    if (data.session) return start();
    msg(m, 'Account created. Open the confirmation link we emailed you, then sign in here.');
  });
  $('#forgot').addEventListener('click', async () => {
    if (!em.value.trim()) return msg(m, 'Enter your email first.', true);
    const { error } = await sb.auth.resetPasswordForEmail(em.value.trim(), { redirectTo: location.href.split('#')[0] });
    msg(m, error ? R.words(error) : 'If that email is on the staff list, a reset link is on its way.', !!error);
  });
}

function recoveryView() {
  sb = R.client();
  main.innerHTML = `<form class="signin" id="f"><h1>Choose a new password</h1>
    <label class="f">New password<input type="password" id="pw" autocomplete="new-password" minlength="10" required></label>
    <div class="bar"><button class="btn" type="submit">Save</button></div><p class="msg" id="m"></p></form>`;
  $('#f').addEventListener('submit', async (e) => {
    e.preventDefault(); const pw = $('#pw').value;
    if (pw.length < 10) return msg($('#m'), 'Use at least 10 characters.', true);
    const { error } = await sb.auth.updateUser({ password: pw });
    if (error) return msg($('#m'), R.words(error), true);
    start();
  });
}

// ------------------------------------------------------------------------------------------------ shell
async function counts() {
  const [a, o, t] = await Promise.all([
    sb.from('applications').select('id', { count: 'exact', head: true }).eq('status', 'review'),
    sb.from('orders').select('id', { count: 'exact', head: true }).eq('pay_status', 'awaiting'),
    sb.from('support_tickets').select('ref', { count: 'exact', head: true }).eq('state', 'open'),
  ]);
  return { applications: a.count, orders: o.count, support: t.count };
}
async function drawTabs() {
  const n = await counts();
  tabs.hidden = false;
  tabs.innerHTML = TABS.map(([k, t]) => `<button type="button" data-t="${k}"${k === tab ? ' aria-current="page"' : ''}>${t}${n[k] ? `<span class="n">${n[k]}</span>` : ''}</button>`).join('');
}
tabs.addEventListener('click', (e) => { const b = e.target.closest('[data-t]'); if (b) { location.hash = '#' + b.dataset.t; } });
addEventListener('hashchange', () => route());

async function start() {
  const { data: { user } } = await sb.auth.getUser();
  if (!user) return signInView();
  const { data: staff } = await sb.rpc('is_staff');
  if (!staff) { await sb.auth.signOut(); return signInView('That account is not on the staff list.'); }
  me = user;
  who.innerHTML = `${esc(user.email)} · <button class="link" id="out">Sign out</button>`;
  $('#out').addEventListener('click', async () => { await sb.auth.signOut(); signInView(); });
  route();
}

async function route() {
  if (!me) return;
  const [t, id] = location.hash.replace(/^#/, '').split('/');
  tab = TABS.some(([k]) => k === t) ? t : 'applications';
  drawTabs();
  main.innerHTML = '<p class="empty">Loading.</p>';
  try { await VIEWS[tab](id ? decodeURIComponent(id) : null); } catch (e) { console.error(e); main.innerHTML = `<p class="msg err">${esc(e.message)}</p>`; }
}

// ------------------------------------------------------------------------------------------------ applications
const appTag = (a) => ({ review: a.email_confirmed_at ? '<span class="tag wait">To review</span>' : '<span class="tag no">Email not confirmed</span>', approved: '<span class="tag go">Offer made</span>', accepted: '<span class="tag go">Member</span>', declined: '<span class="tag no">Declined</span>', withdrawn: '<span class="tag no">Withdrawn</span>' }[a.status]);
async function applications(id) {
  if (id) return application(id);
  const f = sessionStorage.getItem('pr6.admin.af') || 'review';
  let q = sb.from('applications').select('*').order('submitted_at', { ascending: false }).limit(500);
  if (f !== 'all') q = q.eq('status', f);
  const { data, error } = await q; if (error) throw error;
  main.innerHTML = `<h1>Applications</h1><p class="lead">Every application waits here until a person has confirmed the institution, the applicant's role there and the research described. Approving makes a 7-day offer of membership; the applicant accepts it on the site.</p>
    <div class="bar"><label class="f">Show <select id="af">${[['review', 'To review'], ['approved', 'Offer made'], ['accepted', 'Members'], ['declined', 'Declined'], ['all', 'All']].map(([v, t]) => `<option value="${v}"${v === f ? ' selected' : ''}>${t}</option>`).join('')}</select></label></div>
    ${data.length ? `<table><thead><tr><th>Received</th><th>Name</th><th>Institution</th><th class="hide-s">Reference</th><th>State</th></tr></thead><tbody>
      ${data.map((a) => `<tr class="click" data-id="${a.id}"><td>${day(a.submitted_at)}</td><td>${esc(a.name)}<div class="dim mono">${esc(a.email)}</div></td><td>${esc(a.inst_name)}<div class="dim">${esc(a.inst_type)}</div></td><td class="mono hide-s">${esc(a.ref)}</td><td>${appTag(a)}</td></tr>`).join('')}</tbody></table>` : '<p class="empty">Nothing here.</p>'}`;
  $('#af').addEventListener('change', (e) => { sessionStorage.setItem('pr6.admin.af', e.target.value); route(); });
  main.querySelectorAll('tr[data-id]').forEach((tr) => tr.addEventListener('click', () => { location.hash = '#applications/' + tr.dataset.id; }));
}

async function application(id) {
  const [{ data: a, error }, { data: notes }] = await Promise.all([
    sb.from('applications').select('*').eq('id', id).single(),
    sb.from('review_notes').select('*').eq('application_id', id).order('at'),
  ]);
  if (error) throw error;
  const { data: files } = a.user_id ? await sb.storage.from('verification').list(a.user_id, { sortBy: { column: 'created_at', order: 'desc' } }) : { data: [] };
  const docs = (files || []).filter((f) => f.name !== '.emptyFolderPlaceholder');
  const open = a.status === 'review' || a.status === 'declined';
  main.innerHTML = `<p><a href="#applications">All applications</a></p>
    <h1>${esc(a.name)}</h1><p class="lead">${esc(a.inst_name)} · ${appTag(a)} <span class="mono dim">${esc(a.ref)}</span></p>
    <div class="cols">
      <div class="panel"><h2 style="margin-top:0">Applicant</h2><dl class="kv">
        <dt>Sign-in email</dt><dd>${esc(a.email)} ${a.email_confirmed_at ? '<span class="tag go">confirmed</span>' : '<span class="tag no">not confirmed</span>'}</dd>
        ${a.contact_email ? `<dt>Write to</dt><dd>${esc(a.contact_email)}</dd>` : ''}
        <dt>Role</dt><dd>${esc(a.inst_role)}</dd>
        <dt>Invitation</dt><dd class="mono">${esc(code4(a.invitation_code))}</dd>
        <dt>Submitted</dt><dd>${when(a.submitted_at)}</dd>
        <dt>Fields of study</dt><dd>${esc(a.interests) || '<span class="dim">None given</span>'}</dd>
        <dt>Answer to the Keeper</dt><dd>${esc(a.keeper_answer) || '<span class="dim">None</span>'} <span class="dim">(not part of the review)</span></dd>
        <dt>Consents</dt><dd>${a.consents.terms ? 'Terms' : ''}${a.consents.ruo ? ', research use only' : ''}${a.consents.compass ? ', keep Compass' : ''}</dd>
      </dl></div>
      <div class="panel"><h2 style="margin-top:0">Institution to verify</h2><dl class="kv">
        <dt>Institution</dt><dd>${esc(a.inst_name)}<div class="dim">${esc(a.inst_type)}</div></dd>
        <dt>Department</dt><dd>${esc(a.inst_dept)}</dd>
        <dt>Website</dt><dd>${/^https?:\/\//.test(a.inst_site) ? `<a href="${esc(a.inst_site)}" target="_blank" rel="noopener noreferrer">${esc(a.inst_site)}</a>` : esc(a.inst_site)}</dd>
        <dt>Confirming contact</dt><dd>${esc(a.inst_contact)}</dd>
        <dt>Research</dt><dd>${esc(a.research_use)}</dd>
        <dt>Documents</dt><dd>${docs.length ? docs.map((f) => `<div><button class="link" data-doc="${esc(f.name)}">${esc(f.name.replace(/^\d+-/, ''))}</button> <span class="dim">${day(f.created_at)}</span></div>`).join('') : '<span class="dim">None uploaded</span>'}</dd>
        ${a.inst_verified_at ? `<dt>Verified</dt><dd>${when(a.inst_verified_at)}</dd>` : ''}
        ${a.offer_until && a.status === 'approved' ? `<dt>Offer open until</dt><dd>${when(a.offer_until)}</dd>` : ''}
      </dl></div>
    </div>
    <div class="panel"><h2 style="margin-top:0">Review</h2>
      ${open ? `<p class="dim">Before approving: check the institution exists and matches the website, the email domain belongs to it, and the confirming contact has replied. Approval needs a confirmed email.</p>` : ''}
      <label class="f" style="margin-top:14px">Note for the file (staff only)<textarea id="note" placeholder="Who you spoke to, what you checked."></textarea></label>
      <div class="bar">${open ? `<button class="btn" id="ok"${a.email_confirmed_at ? '' : ' disabled title="The applicant has not confirmed their email"'}>Approve: institution verified</button><button class="btn warn" id="no">Decline</button>` : ''}<button class="btn ghost" id="addnote">Add note only</button></div>
      <p class="msg" id="m"></p>
      ${(notes || []).length ? `<h2>Notes</h2>${notes.map((n) => `<p><span class="dim">${when(n.at)}</span> ${esc(n.body)}</p>`).join('')}` : ''}
      <h2>Timeline</h2>${(a.timeline || []).map((u) => `<p><span class="dim">${when(u.t)}</span> ${esc(u.what)}</p>`).join('')}
    </div>`;
  const m = $('#m');
  main.querySelectorAll('[data-doc]').forEach((b) => b.addEventListener('click', async () => {
    const { data, error: e } = await sb.storage.from('verification').createSignedUrl(`${a.user_id}/${b.dataset.doc}`, 120);
    if (e) return msg(m, R.words(e), true);
    window.open(data.signedUrl, '_blank', 'noopener');
  }));
  const decide = async (d) => {
    const r = await call('staff_decide', { p_application: a.id, p_decision: d, p_note: $('#note').value.trim() || null }, m);
    if (!r.error) route();
  };
  if ($('#ok')) $('#ok').addEventListener('click', () => decide('approved'));
  if ($('#no')) $('#no').addEventListener('click', () => { if (confirmInline($('#no'), 'Decline this application?')) decide('declined'); });
  $('#addnote').addEventListener('click', async () => { const b = $('#note').value.trim(); if (!b) return msg(m, 'Write the note first.', true); const r = await call('staff_note', { p_application: a.id, p_body: b }, m); if (!r.error) route(); });
}
// a second press confirms (no browser dialogs)
function confirmInline(btn, text) {
  if (btn.dataset.sure) return true;
  btn.dataset.sure = '1'; const was = btn.textContent; btn.textContent = text + ' Press again';
  setTimeout(() => { delete btn.dataset.sure; btn.textContent = was; }, 4000);
  return false;
}

// ------------------------------------------------------------------------------------------------ invitations
async function invitations() {
  const { data, error } = await sb.from('invitations').select('*').order('issued_at', { ascending: false }).limit(1000);
  if (error) throw error;
  const SEALS = Object.keys(DESC);
  main.innerHTML = `<h1>Invitations</h1><p class="lead">Each code is printed inside a physical card, with its seal pressed into the wax. A code opens one application, once. Issue codes here, then print them on the cards.</p>
    <div class="panel"><h2 style="margin-top:0">Issue new codes</h2>
      <div class="bar"><label class="f">How many<input type="number" id="n" min="1" max="200" value="5" style="width:90px"></label>
        <label class="f">Seal<select id="sym"><option value="">Mixed, at random</option>${SEALS.map((s) => `<option value="${s}">${s}: ${DESC[s]}</option>`).join('')}</select></label>
        <label class="f" style="flex:1;min-width:200px">Note (who they are for)<input type="text" id="note" maxlength="400"></label>
        <button class="btn" id="go" style="align-self:end">Issue</button></div>
      <p class="msg" id="m"></p><div id="fresh"></div></div>
    <h2>All codes</h2>
    ${data.length ? `<table><thead><tr><th>Code</th><th>Seal</th><th>State</th><th class="hide-s">Issued</th><th>Note</th><th></th></tr></thead><tbody>
      ${data.map((i) => `<tr><td class="mono">${code4(i.code)}</td><td>${esc(i.symbol)}</td><td><span class="tag ${i.state === 'issued' ? 'go' : i.state === 'revoked' ? 'no' : ''}">${i.state}</span></td><td class="hide-s">${day(i.issued_at)}</td><td>${esc(i.note || '')}${i.sponsor ? ' <span class="tag">nominated</span>' : ''}</td><td>${i.state === 'issued' ? `<button class="link" data-rv="${i.code}">Revoke</button>` : ''}</td></tr>`).join('')}</tbody></table>` : '<p class="empty">No invitations yet.</p>'}`;
  const m = $('#m');
  $('#go').addEventListener('click', async () => {
    const r = await call('staff_issue_invitations', { p_count: +$('#n').value, p_symbol: $('#sym').value || null, p_note: $('#note').value.trim() || null }, m);
    if (r.error) return;
    await invitations();
    $('#fresh').innerHTML = `<p class="dim" style="margin-top:14px">New codes, with the seal for each card:</p><div class="codes">${r.data.map((i) => `${code4(i.code)} <span class="dim" style="font-size:14px">${i.symbol}</span>`).join('<br>')}</div>`;
  });
  main.querySelectorAll('[data-rv]').forEach((b) => b.addEventListener('click', async () => { if (!confirmInline(b, 'Revoke?')) return; const r = await call('staff_revoke_invitation', { p_code: b.dataset.rv }, m); if (!r.error) route(); }));
}

// ------------------------------------------------------------------------------------------------ orders
const payTag = (o) => ({ awaiting: '<span class="tag wait">Awaiting e-Transfer</span>', received: '<span class="tag go">Paid</span>', released: '<span class="tag no">Released</span>', refunded: '<span class="tag no">Refunded</span>' }[o.pay_status]);
async function orders(id) {
  if (id) return orderView(id);
  const f = sessionStorage.getItem('pr6.admin.of') || 'open';
  let q = sb.from('orders').select('*, members(name, member_number, email)').order('placed_at', { ascending: false }).limit(500);
  if (f === 'awaiting') q = q.eq('pay_status', 'awaiting');
  if (f === 'open') q = q.in('pay_status', ['awaiting', 'received']).lt('state', 4);
  const { data, error } = await q; if (error) throw error;
  main.innerHTML = `<h1>Orders</h1><p class="lead">Match each Interac e-Transfer to its order by the reference in the transfer message, then mark it paid. Nothing is packed before that.</p>
    <div class="bar"><label class="f">Show <select id="of">${[['open', 'Open'], ['awaiting', 'Awaiting payment'], ['all', 'All']].map(([v, t]) => `<option value="${v}"${v === f ? ' selected' : ''}>${t}</option>`).join('')}</select></label></div>
    ${data.length ? `<table><thead><tr><th>Reference</th><th>Placed</th><th>Member</th><th>Total</th><th>Payment</th><th class="hide-s">Fulfilment</th></tr></thead><tbody>
      ${data.map((o) => `<tr class="click" data-id="${o.id}"><td class="mono">${o.id}</td><td>${day(o.placed_at)}</td><td>${esc(o.members?.name)}<div class="dim">${esc(o.institution)}</div></td><td class="mono">${cad(o.total)}</td><td>${payTag(o)}</td><td class="hide-s">${o.pay_status === 'received' ? ORDER_STATE[o.state] : ''}</td></tr>`).join('')}</tbody></table>` : '<p class="empty">Nothing here.</p>'}`;
  $('#of').addEventListener('change', (e) => { sessionStorage.setItem('pr6.admin.of', e.target.value); route(); });
  main.querySelectorAll('tr[data-id]').forEach((tr) => tr.addEventListener('click', () => { location.hash = '#orders/' + tr.dataset.id; }));
}
async function orderView(id) {
  const { data: o, error } = await sb.from('orders').select('*, members(name, member_number, email)').eq('id', id).single();
  if (error) throw error;
  const a = o.ship_to || {};
  main.innerHTML = `<p><a href="#orders">All orders</a></p><h1 class="mono" style="font-size:26px">${o.id}</h1><p class="lead">${payTag(o)} ${o.pay_status === 'received' ? `<span class="tag">${ORDER_STATE[o.state]}</span>` : ''} ${o.qualifying ? '<span class="tag go">First paid order</span>' : ''}</p>
    <div class="cols"><div class="panel"><h2 style="margin-top:0">Order</h2>
      <table><tbody>${o.lines.map((l) => `<tr><td>${l.qty} ×</td><td>${esc(l.name)} <span class="dim">${esc(l.q)} ${esc(l.u)}</span><div class="dim mono">${esc(l.id)}</div></td><td class="mono" style="text-align:right">${cad(l.price * l.qty)}</td></tr>`).join('')}
        <tr><td></td><td>Subtotal</td><td class="mono" style="text-align:right">${cad(o.subtotal)}</td></tr><tr><td></td><td>Shipping</td><td class="mono" style="text-align:right">${cad(o.shipping)}</td></tr>
        <tr><td></td><td>${esc(o.tax_name)}</td><td class="mono" style="text-align:right">${cad(o.tax)}</td></tr><tr><td></td><td><b>Total</b></td><td class="mono" style="text-align:right"><b>${cad(o.total)}</b></td></tr></tbody></table></div>
      <div class="panel"><h2 style="margin-top:0">Member and delivery</h2><dl class="kv">
        <dt>Member</dt><dd>${esc(o.members?.name)} <span class="mono dim">${esc(o.members?.member_number)}</span><div class="dim">${esc(o.members?.email)}</div></dd>
        <dt>Institution</dt><dd>${esc(o.institution)}</dd>${o.po ? `<dt>PO / reference</dt><dd>${esc(o.po)}</dd>` : ''}
        <dt>Ship to</dt><dd>${esc([a.line, a.city, a.prov, a.postal].filter(Boolean).join(', '))}</dd>
        <dt>Placed</dt><dd>${when(o.placed_at)}</dd>${o.paid_at ? `<dt>Paid</dt><dd>${when(o.paid_at)}</dd>` : ''}
        <dt>Copy sent</dt><dd>${o.sent_how ? `${esc(o.sent_how)}, ${when(o.sent_at)}` : '<span class="dim">Not yet</span>'}</dd>
        ${o.tracking ? `<dt>Tracking</dt><dd class="mono">${esc(o.tracking)}</dd>` : ''}</dl></div></div>
    <div class="panel"><h2 style="margin-top:0">Next step</h2><div class="bar">
      ${o.pay_status === 'awaiting' ? `<button class="btn" id="paid">e-Transfer of ${cad(o.total)} received</button><button class="btn warn" id="rel">Release (unpaid)</button>` : ''}
      ${o.pay_status === 'received' && o.state < 4 ? `${o.state === 2 ? '<label class="f">Tracking number<input type="text" id="trk"></label>' : ''}<button class="btn" id="adv" style="align-self:end">Mark ${ORDER_STATE[o.state + 1].toLowerCase()}</button>` : ''}
      ${o.pay_status === 'received' && o.state >= 4 ? '<p class="dim">Delivered. Nothing more to do.</p>' : ''}${['released', 'refunded'].includes(o.pay_status) ? '<p class="dim">Closed.</p>' : ''}
    </div><p class="msg" id="m"></p></div>`;
  const m = $('#m');
  if ($('#paid')) $('#paid').addEventListener('click', async () => { const r = await call('staff_mark_paid', { p_order: o.id }, m); if (!r.error) route(); });
  if ($('#rel')) $('#rel').addEventListener('click', async () => { if (!confirmInline($('#rel'), 'Release?')) return; const r = await call('staff_release_order', { p_order: o.id }, m); if (!r.error) route(); });
  if ($('#adv')) $('#adv').addEventListener('click', async () => { const r = await call('staff_advance_order', { p_order: o.id, p_tracking: $('#trk') ? $('#trk').value.trim() : null }, m); if (!r.error) route(); });
}

// ------------------------------------------------------------------------------------------------ members, support, log
async function members() {
  const { data, error } = await sb.from('members').select('*').order('admitted_at', { ascending: false }).limit(1000);
  if (error) throw error;
  main.innerHTML = `<h1>Members</h1><p class="lead">${data.length} admitted. Suspending closes the shop and the account pages for that member at once; nothing is deleted.</p>
    ${data.length ? `<table><thead><tr><th>Number</th><th>Name</th><th>Institution</th><th class="hide-s">Admitted</th><th>Card</th><th>Account</th></tr></thead><tbody>
      ${data.map((x) => `<tr><td class="mono">${x.member_number.replace(/(\d{3})(\d{3})(\d{3})/, '$1 $2 $3')}</td><td>${esc(x.name)}<div class="dim mono">${esc(x.email)}</div></td><td>${esc(x.institution.name)}</td><td class="hide-s">${day(x.admitted_at)}</td><td>${esc(x.card)}</td>
        <td>${x.rights === 'active' ? `<button class="link" data-s="${x.id}" data-r="suspended">Suspend</button>` : `<span class="tag no">${x.rights}</span> <button class="link" data-s="${x.id}" data-r="active">Restore</button>`}</td></tr>`).join('')}</tbody></table>` : '<p class="empty">No members yet.</p>'}<p class="msg" id="m"></p>`;
  main.querySelectorAll('[data-s]').forEach((b) => b.addEventListener('click', async () => { if (b.dataset.r === 'suspended' && !confirmInline(b, 'Suspend?')) return; const r = await call('staff_set_member_rights', { p_member: b.dataset.s, p_rights: b.dataset.r }, $('#m')); if (!r.error) route(); }));
}
async function support() {
  const { data, error } = await sb.from('support_tickets').select('*').order('created_at', { ascending: false }).limit(500);
  if (error) throw error;
  main.innerHTML = `<h1>Support</h1><p class="lead">Reply by email from the PR6 inbox, then mark the request answered.</p>
    ${data.length ? `<table><thead><tr><th>Ref</th><th>Received</th><th>From</th><th>Message</th><th></th></tr></thead><tbody>
      ${data.map((t) => `<tr><td class="mono">${t.ref}</td><td>${when(t.created_at)}</td><td><a href="mailto:${esc(t.email)}?subject=${encodeURIComponent('PR6 support ' + t.ref)}">${esc(t.email)}</a>${t.member_id ? ' <span class="tag">member</span>' : ''}<div class="dim">${esc(t.topic)}</div></td><td style="max-width:420px;white-space:pre-wrap">${esc(t.message)}</td>
        <td>${t.state === 'open' ? `<button class="link" data-a="${t.ref}">Mark answered</button>` : `<span class="tag no">${t.state}</span>`}</td></tr>`).join('')}</tbody></table>` : '<p class="empty">No requests.</p>'}<p class="msg" id="m"></p>`;
  main.querySelectorAll('[data-a]').forEach((b) => b.addEventListener('click', async () => { const r = await call('staff_answer_ticket', { p_ref: b.dataset.a, p_state: 'answered' }, $('#m')); if (!r.error) route(); }));
}
async function audit() {
  const { data, error } = await sb.from('audit_log').select('*').order('at', { ascending: false }).limit(300);
  if (error) throw error;
  main.innerHTML = `<h1>Log</h1><p class="lead">Every decision, payment and change of state, newest first. The log cannot be edited from the site.</p>
    <table><thead><tr><th>When</th><th>What</th><th>Subject</th><th class="hide-s">Detail</th></tr></thead><tbody>
    ${data.map((x) => `<tr><td>${when(x.at)}</td><td class="mono">${esc(x.action)}</td><td class="mono">${esc(x.subject || '')}</td><td class="dim mono hide-s">${esc(Object.keys(x.detail || {}).length ? JSON.stringify(x.detail) : '')}</td></tr>`).join('')}</tbody></table>`;
}

const VIEWS = { applications, invitations, orders, members, support, audit };

// ------------------------------------------------------------------------------------------------ boot
if (!SUPABASE.url || !SUPABASE.key) {
  main.innerHTML = `<h1>Not connected</h1><p class="lead">This page works once the site is connected to its Supabase project. Fill in js/config.js (see supabase/README.md).</p>`;
} else {
  let recovering = false;
  try {
    await R.connect((ev) => { if (ev === 'PASSWORD_RECOVERY') { recovering = true; recoveryView(); } });
    sb = R.client();
    if (!recovering) start();
  } catch (e) { main.innerHTML = `<p class="msg err">${esc(R.words(e))}</p>`; }
}
