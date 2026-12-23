// PR6 / Institute: the services the blueprint names (invitation, identity, membership, compass, commerce, nominations,
// support), as one object the screens call.
//
// Two modes. Prototype (js/config.js empty): everything lives in this browser's localStorage, and the prototype panel
// plays the reviewer and the payments desk. Live (js/config.js names a Supabase project): invitations, applications,
// members, saved items, orders, nominations and support live in the database, and this file keeps a copy of the
// signed-in person's record for the screens to read. In live mode the page never decides whether an invitation is
// valid, an application is approved, a price is right or an order is paid: the database does (supabase/migrations).
// The door ritual (which door, the Keeper) stays in the browser in both modes; it is a ritual, not a lock.
import { ORDER as LINEAGES } from './insignia.js';
import * as R from './remote.js';
import { PAY } from './pay.js';

const KEY = 'pr6.v18';
const now = () => Date.now();
const DAY = 86400000;
const rnd = (n) => { const a = new Uint32Array(n); crypto.getRandomValues(a); return a; };
const pick = (arr) => arr[rnd(1)[0] % arr.length];
const ALPHA = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
const code8 = () => Array.from(rnd(8), (v) => ALPHA[v % ALPHA.length]).join('');
export const fmtCode = (c) => (c || '').replace(/(.{4})(.{4})/, '$1 $2');
export const normCode = (s) => (s || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
export const fmtId = (id) => String(id).replace(/(\d{3})(\d{3})(\d{3})/, '$1 $2 $3');

// Demo invitations. One per founding lineage. The code never encodes the insignia.
const SEED = () => ({
  '0047RSRV': { symbol: 'ouroboros' },
  '7K2MQ9DX': { symbol: 'djed' },
  'R4VN81TC': { symbol: 'scarab' },
  'H6PZ3W5L': { symbol: 'shen' },
});
export const DEMO_CODES = Object.keys(SEED());
/** The seal on each sample invitation's card (for the prototype panel only: there are no real cards for them). */
export const DEMO_SEALS = Object.fromEntries(Object.entries(SEED()).map(([c, o]) => [c, o.symbol]));

const fresh = () => ({
  v: 3,
  invitations: Object.fromEntries(Object.entries(SEED()).map(([c, o]) => [c, { code: c, symbol: o.symbol, state: 'issued', sponsor: null, issued: now() }])),
  current: null,          // invitation code being used in this browser (pre-membership)
  applications: {},       // by invitation code
  members: {},            // by member id
  session: null,          // member id signed in
  prefs: { motion: 'auto', sound: false },
  log: [],
});

let db;
function read() {
  try { const o = JSON.parse(localStorage.getItem(KEY)); if (o && o.v === 3) return o; } catch (e) { /* fall through */ }
  return fresh();
}
function write() {
  try {
    // live: the record belongs to the database; only the door ritual and preferences stay in this browser
    const keep = R.ON ? { ...db, members: {}, applications: {}, session: null, log: [] } : db;
    localStorage.setItem(KEY, JSON.stringify(keep));
  } catch (e) { /* private mode: keep in memory */ }
}
db = read();
const audit = (what, detail = {}) => { db.log.push({ t: now(), what, ...detail }); if (db.log.length > 200) db.log.shift(); };

async function digest(s) {
  try {
    const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
    return Array.from(new Uint8Array(b), (x) => x.toString(16).padStart(2, '0')).join('');
  } catch (e) { let h = 0; for (const ch of s) h = (h * 31 + ch.charCodeAt(0)) | 0; return 'x' + h; }
}

// ------------------------------------------------------------------ live mode: the database
let recovery = false, saveT = 0, savedJSON = '';
const sbx = () => R.client();
/** Fetch the signed-in person's record and lay it into the local copy the screens read. */
async function refresh() {
  const { data: rec, error } = await sbx().rpc('my_record');
  db.members = {}; db.applications = {}; db.session = null;
  if (error || !rec) { write(); return null; }
  if (rec.pay) { Object.assign(PAY.tax, rec.pay.tax || {}); Object.assign(PAY.shipping, rec.pay.shipping || {}); if (rec.pay.holdHours) PAY.etransfer.holdHours = rec.pay.holdHours; }
  const iv = rec.invitation, ap = rec.application;
  if (iv) {
    const local = db.invitations[iv.code] || {};
    const state = rec.member ? 'accepted' : ap && ap.status === 'approved' ? 'approved' : ap && ap.status === 'accepted' ? 'approved' : 'applied';
    db.invitations[iv.code] = { ...local, code: iv.code, symbol: iv.symbol, state };
  }
  if (rec.member) {
    const m = R.mapMember(rec); db.members[m.id] = m; db.session = m.id;
    if (iv) db.invitations[iv.code].member = m.id;
    if (db.current === (iv && iv.code)) db.current = null;
    savedJSON = JSON.stringify([R.prefsOf(m), m.saved]);
  } else if (ap && iv) {
    db.applications[iv.code] = R.mapApplication(ap); db.current = iv.code;
  }
  db.staff = !!rec.staff;
  write();
  return rec;
}
async function pushState() {
  const m = store.member(); if (!m) return;
  const prefs = R.prefsOf(m), saved = m.saved.map(({ k, id, t }) => ({ k, id, t }));
  const j = JSON.stringify([prefs, saved]); if (j === savedJSON) return;
  savedJSON = j;
  const { error } = await sbx().rpc('save_my_state', { p_prefs: prefs, p_saved: saved });
  if (error) { savedJSON = ''; console.warn('PR6: could not save', error.message); }
}
const fail = (error) => ({ ok: false, reason: 'server', message: R.words(error) });

export const store = {
  /** True when the site runs on the member database rather than this browser. */
  remote: R.ON,
  /** Live: set when the visitor arrived from a password-reset email and has to choose a new password. */
  get recovering() { return recovery; },
  get isStaff() { return !!db.staff; },
  async boot() {
    if (!R.ON) return;
    try {
      const session = await R.connect((ev) => { if (ev === 'PASSWORD_RECOVERY') { recovery = true; location.hash = '#/sign-in'; } });
      if (session) await refresh();
      else { db.members = {}; db.applications = {}; db.session = null; }
    } catch (e) { console.warn('PR6: database unavailable', e); }
  },
  get prefs() { return db.prefs; },
  setPref(k, v) { db.prefs[k] = v; write(); },
  reset() { const p = db.prefs; db = fresh(); db.prefs = p; write(); if (R.ON && sbx()) sbx().auth.signOut(); },
  exportAll() { return JSON.parse(JSON.stringify(db)); },

  // ------------------------------------------------------------ invitation service
  invitation() { return db.current ? db.invitations[db.current] : null; },
  /** Validate an invitation credential. Returns {ok, reason, inv}. */
  async validate(raw) {
    const code = normCode(raw);
    if (R.ON) {
      // the database says whether the code is real and unused; the door ritual that follows stays here
      const { data: r, error } = await sbx().rpc('invitation_check', { p_code: code });
      if (error) return { ok: false, reason: 'server', message: R.words(error) };
      if (!r.ok) return { ok: false, reason: r.reason };
      if (r.needsAuth) return { ok: true, needsAuth: true, code: r.code };
      const was = db.invitations[code];
      if (!was || was.symbol !== r.symbol || !['issued', 'validated', 'door', 'keeper'].includes(was.state)) db.invitations[code] = { code, symbol: r.symbol, state: 'issued', sponsor: null, issued: now() };
    }
    const inv = db.invitations[code];
    if (!inv) { audit('invite.unknown'); return { ok: false, reason: 'unknown' }; }
    if (inv.state === 'revoked') return { ok: false, reason: 'revoked' };
    if (inv.state === 'accepted') return { ok: false, reason: 'used' };
    // an invitation that already carries an application belongs to the applicant: opening it again takes their sign-in
    if ((inv.state === 'applied' || inv.state === 'approved') && db.current !== code) return { ok: true, needsAuth: true, code };
    if (inv.lockUntil && inv.lockUntil > now()) { db.current = code; write(); return { ok: true, locked: true, inv }; }
    if (inv.state === 'issued') {
      inv.state = 'validated';
      // the other door: one alternative insignia, and which side the right door is on, drawn fresh per validation
      inv.alt = pick(LINEAGES.filter((s) => s !== inv.symbol));
      inv.side = pick(['L', 'R']);
    }
    db.current = code; audit('invite.validated', { code }); write();
    return { ok: true, inv };
  },
  async openApplication(code, email, password) {
    if (R.ON) {
      const { error } = await sbx().auth.signInWithPassword({ email: (email || '').trim(), password });
      if (error) return { ok: false, message: R.words(error) };
      await refresh();
      if (store.member()) return { ok: true, member: true };
      if (!db.applications[code]) { await sbx().auth.signOut(); db.current = null; return { ok: false }; }
      return { ok: true, inv: db.invitations[code] };
    }
    const a = db.applications[code];
    if (!a || a.email !== (email || '').trim().toLowerCase() || a.pass !== await digest(code + '|' + password)) { audit('application.signin.failed'); return { ok: false }; }
    db.current = code; write(); return { ok: true, inv: db.invitations[code] };
  },
  leaveInvitation() { db.current = null; write(); },
  /** Back to the blank entry before an application is sent: the door is walked again on the next visit. */
  rewind() { const inv = this.invitation(); if (inv && ['door', 'keeper'].includes(inv.state)) { inv.state = 'validated'; delete inv.doorSide; write(); } db.current = null; write(); },
  /** The two doors for this visit: [{side, symbol}]. Sides can swap between visits. */
  doors(reshuffle = false) {
    const inv = this.invitation(); if (!inv) return null;
    if (reshuffle) { inv.side = pick(['L', 'R']); write(); }
    return inv.side === 'L' ? { L: inv.symbol, R: inv.alt } : { L: inv.alt, R: inv.symbol };
  },
  /** The confirmed door choice. The comparison happens here ("on the server"), never in the animation. */
  chooseDoor(side) {
    const inv = this.invitation(); if (!inv) return { ok: false };
    if (inv.lockUntil && inv.lockUntil > now()) return { ok: false, locked: true, until: inv.lockUntil };
    const chosen = this.doors()[side];
    const ok = chosen === inv.symbol;
    audit('door.choice', { code: inv.code, ok });
    if (ok) { inv.state = 'door'; inv.doorSide = side; delete inv.lockUntil; }
    else { inv.lockUntil = now() + DAY; inv.wrong = (inv.wrong || 0) + 1; }
    write();
    return { ok, until: inv.lockUntil };
  },
  lock() { const inv = this.invitation(); return inv && inv.lockUntil && inv.lockUntil > now() ? inv.lockUntil : 0; },
  clearLock() { const inv = this.invitation(); if (inv) { delete inv.lockUntil; inv.side = pick(['L', 'R']); audit('door.lock.cleared'); write(); } },
  keeperAnswer(a) { const inv = this.invitation(); if (inv) { inv.pursuit = a; if (inv.state === 'door') inv.state = 'keeper'; write(); } },

  // ------------------------------------------------------------ application + review
  application() { return db.current ? db.applications[db.current] || null : null; },
  async apply(f) {
    const inv = this.invitation(); if (!inv) return { ok: false };
    if (R.ON) {
      // one call: the sign-up carries the invitation and the application, and the database checks both
      const application = {
        name: f.name.trim(), inst_name: f.inst.name, inst_type: f.inst.type, inst_dept: f.inst.dept, inst_role: f.inst.role, inst_site: f.inst.site,
        inst_contact: f.inst.ref, research_use: f.inst.use, interests: f.interests || '', keeper_answer: inv.pursuit || '', passkey_wanted: !!f.passkey,
        consents: { terms: !!f.consents.terms, ruo: !!f.consents.ruo, compass: !!f.consents.compass },
      };
      const { data, error } = await sbx().auth.signUp({ email: f.email.trim(), password: f.password, options: { emailRedirectTo: R.back('#/status'), data: { invitation: inv.code, application } } });
      if (error) return fail(error);
      if (data.session) await refresh();
      if (!db.applications[inv.code]) {
        // waiting on the email confirmation: show the status page from what was just sent
        db.applications[inv.code] = { ref: '', name: application.name, email: f.email.trim().toLowerCase(), inst: { ...f.inst, verified: null }, status: 'review', confirmed: false, signedOut: !data.session, updates: [{ t: now(), what: 'Application received' }] };
      }
      inv.state = 'applied'; db.current = inv.code; write();
      return { ok: true, ref: db.applications[inv.code].ref };
    }
    const ref = 'A-26-' + String(rnd(1)[0] % 1000000).padStart(6, '0');
    db.applications[inv.code] = {
      ref, name: f.name.trim(), email: f.email.trim().toLowerCase(), pass: await digest(inv.code + '|' + f.password), passkey: !!f.passkey,
      interests: f.interests || '', inst: f.inst || null, consents: f.consents, submitted: now(), status: 'review', updates: [{ t: now(), what: 'Application received' }, { t: now(), what: 'Institution verification opened' }],
    };
    inv.state = 'applied'; audit('application.submitted', { ref }); write();
    return { ok: true, ref };
  },
  async updateContact(email) {
    if (R.ON) { const { error } = await sbx().rpc('applicant_update_contact', { p_email: email.trim() }); if (error) return fail(error); await refresh(); return { ok: true }; }
    const a = this.application(); if (a) { a.email = email.trim().toLowerCase(); a.updates.push({ t: now(), what: 'Contact email updated' }); write(); }
    return { ok: true };
  },
  /** Live: look again for a decision (the status page's "check again"). */
  async reload() { if (R.ON && sbx()) { const { data } = await sbx().auth.getSession(); if (data.session) await refresh(); } },
  /** Live: is someone signed in to the database (an applicant or a member)? */
  async signedIn() { if (!R.ON || !sbx()) return false; const { data } = await sbx().auth.getSession(); return !!data.session; },
  /** Live: a document that shows the applicant works where they say (a letter, a staff card). Private to them and staff. */
  async uploadDocument(file) {
    if (!R.ON) return { ok: false };
    const { data: u } = await sbx().auth.getUser(); if (!u || !u.user) return { ok: false, message: 'Sign in to add a document.' };
    const safe = file.name.replace(/[^A-Za-z0-9._-]+/g, '-').slice(-80);
    const { error } = await sbx().storage.from('verification').upload(`${u.user.id}/${Date.now()}-${safe}`, file, { contentType: file.type, upsert: false });
    return error ? fail(error) : { ok: true };
  },
  async documents() {
    if (!R.ON) return [];
    const { data: u } = await sbx().auth.getUser(); if (!u || !u.user) return [];
    const { data } = await sbx().storage.from('verification').list(u.user.id, { sortBy: { column: 'created_at', order: 'desc' } });
    return (data || []).filter((f) => f.name !== '.emptyFolderPlaceholder').map((f) => ({ name: f.name.replace(/^\d+-/, ''), t: Date.parse(f.created_at) }));
  },
  /** Prototype stand-in for the human review. */
  decide(decision) {
    if (R.ON) return;                      // live: a reviewer decides in admin.html
    const a = this.application(), inv = this.invitation(); if (!a) return;
    // fail closed: an application with no institution on it cannot be approved
    if (decision === 'approved' && !a.inst) decision = 'declined';
    a.status = decision; a.decided = now();
    if (a.inst) a.inst.verified = decision === 'approved' ? now() : null;
    a.updates.push({ t: now(), what: decision === 'approved' ? 'Institution verified. Review complete: an offer of membership has been made' : 'Review complete: not approved at this time' });
    if (decision === 'approved') { a.offerUntil = now() + 7 * DAY; inv.state = 'approved'; }
    audit('application.decided', { ref: a.ref, decision }); write();
  },
  async acceptOffer() {
    const a = this.application(), inv = this.invitation(); if (!a || a.status !== 'approved') return null;
    if (R.ON) {
      const { error } = await sbx().rpc('accept_offer');
      if (error) { console.warn('PR6:', error.message); return null; }
      await refresh();
      const m = this.member(); if (m && inv) { const local = db.invitations[inv.code]; if (local) { local.doorSide = inv.doorSide; write(); } }
      return m;
    }
    let id; do { id = String(100000000 + (rnd(1)[0] % 900000000)); } while (db.members[id]);
    const initials = a.name.split(/\s+/).filter(Boolean).map((w) => w[0]).slice(0, 3).join('').toUpperCase() || 'M';
    db.members[id] = {
      id, name: a.name, initials, email: a.email, inst: a.inst, pass: a.pass, passSalt: inv.code, passkey: a.passkey, lineage: inv.symbol, generation: 1, standing: 'Member',
      admitted: now(), tokens: [{ id: 'threshold', t: now() }], card: 'not-issued', nominationsOpen: false, nominations: [],
      orders: [], cart: [], saved: [], compass: null, compassConsent: !!(a.consents && a.consents.compass), sponsor: inv.sponsor || null,
      filmSeen: false, tickets: [], rights: 'active',
    };
    a.status = 'accepted'; inv.state = 'accepted'; inv.member = id;
    db.session = id; db.current = null; audit('member.accepted', { id }); write();
    return db.members[id];
  },

  /**
   * Prototype shortcut (the panel's "Skip to the intro film"): carry an invitation straight through the door, the
   * Keeper, the application, its review and the offer, so that the film can be seen at once. It uses the invitation
   * in hand, or else the first sample invitation that is still unused; a sample member made this way before is
   * simply signed back in.
   */
  async admitSample() {
    if (this.member()) return this.member();
    if (R.ON) return null;                 // live: nobody is admitted without a review
    const was = Object.values(db.members).find((m) => m.sample);
    if (!db.current && was) { db.session = was.id; write(); return was; }
    if (!db.current) {
      const code = DEMO_CODES.find((c) => db.invitations[c] && !['accepted', 'revoked'].includes(db.invitations[c].state));
      if (!code) { const any = Object.values(db.members).pop(); if (any) { db.session = any.id; write(); } return any || null; }
      if (db.invitations[code].state === 'issued') await this.validate(code); else db.current = code;
    }
    const inv = this.invitation(); delete inv.lockUntil;
    if (inv.state === 'issued' || inv.state === 'validated') { inv.side = inv.side || 'L'; inv.alt = inv.alt || LINEAGES.find((x) => x !== inv.symbol); inv.state = 'door'; inv.doorSide = inv.side; }
    if (inv.state === 'door') inv.state = 'keeper';
    if (!this.application()) await this.apply({ name: 'Sample Member', email: 'sample.member@example.com', password: 'sample-' + rnd(1)[0], passkey: false, interests: '', consents: { terms: true, compass: true, ruo: true }, inst: { name: 'Sample Institute of Cell Biology', type: 'University or college', dept: 'Analytical Core', role: 'Laboratory manager', site: 'https://example.org', ref: 'Dr A. Sample, a.sample@example.org', use: 'Sample entry. In vitro assays and analytical method work in a teaching laboratory.' } });
    if (this.application().status !== 'approved') this.decide('approved');
    const m = this.acceptOffer(); if (m) { m.sample = true; write(); }
    return m;
  },

  // ------------------------------------------------------------ identity
  // fail closed: nobody is a member here without an institution a reviewer has verified
  member() { const m = db.session ? db.members[db.session] : null; return m && m.inst && m.inst.verified ? m : null; },
  hasMembers() { return R.ON || Object.keys(db.members).length > 0; },
  async signIn(email, password) {
    const e = (email || '').trim().toLowerCase();
    if (/^\d[\d\s]{7,}$/.test(e)) return { ok: false, reason: 'member-number' };
    if (R.ON) {
      const { error } = await sbx().auth.signInWithPassword({ email: e, password });
      if (error) return /invalid login/i.test(error.message) ? { ok: false, reason: 'no-match' } : fail(error);
      await refresh();
      if (this.member()) return { ok: true, member: this.member() };
      if (this.application()) return { ok: true, applicant: true, inv: this.invitation() };
      if (db.staff) return { ok: true, staff: true };
      return { ok: false, reason: 'no-match' };
    }
    const m = Object.values(db.members).find((x) => x.email === e);
    if (!m) return { ok: false, reason: 'no-match' };
    if (m.pass !== await digest(m.passSalt + '|' + password)) { audit('signin.failed'); return { ok: false, reason: 'no-match' }; }
    db.session = m.id; audit('signin.ok', { id: m.id }); write();
    return { ok: true, member: m };
  },
  signOut() { db.session = null; if (R.ON) { db.members = {}; db.applications = {}; db.current = null; db.staff = false; if (sbx()) sbx().auth.signOut(); } write(); },
  /** Live: send a password-reset link to this address. */
  async forgot(email) {
    if (!R.ON) return { ok: false };
    const { error } = await sbx().auth.resetPasswordForEmail((email || '').trim(), { redirectTo: R.back('#/sign-in') });
    return error ? fail(error) : { ok: true };
  },
  /** Live: after a reset link, the new password. */
  async finishRecovery(password) {
    const { error } = await sbx().auth.updateUser({ password }); if (error) return fail(error);
    recovery = false; await refresh(); return { ok: true, member: this.member(), applicant: !!this.application() };
  },
  /** Prototype only: the codes a nominee would receive by post. */
  issuedCodes() { if (R.ON) return []; return Object.values(db.invitations).filter((i) => i.sponsor && i.state !== 'revoked' && i.state !== 'accepted').map((i) => i.code); },
  lastLog(n = 12) { return db.log.slice(-n).reverse(); },
  async setPassword(password) { if (R.ON) { const { error } = await sbx().auth.updateUser({ password }); return error ? fail(error) : { ok: true }; } const m = this.member(); m.pass = await digest(m.passSalt + '|' + password); audit('password.changed'); write(); },
  save() { write(); if (R.ON) { clearTimeout(saveT); saveT = setTimeout(pushState, 500); } },

  // ------------------------------------------------------------ commerce
  // `q` is the quote from pay.js (subtotal, shipping, tax, total); `pay` is { method, ref }. An order waits for
  // payment until a person confirms it (in the prototype, the panel's "mark payment received").
  async placeOrder(lines, q, address, pay) {
    const m = this.member(); if (!m) return null; if (address) m.address = address;
    if (R.ON) {
      // the database prices the order (its own price list, shipping and tax) and gives it its reference
      clearTimeout(saveT);
      const { data, error } = await sbx().rpc('place_order', { p_lines: lines.map((l) => ({ id: l.id, q: l.q, qty: l.qty })), p_address: address });
      if (error) return { error: R.words(error) };
      const o = R.mapOrder(data.order);
      m.orders.unshift(o); m.cart = []; savedJSON = JSON.stringify([R.prefsOf(m), m.saved]);
      return { id: o.id, first: data.first, order: o };
    }
    const id = pay.ref;
    const first = m.orders.length === 0;
    const o = { id, placed: now(), lines, subtotal: q.subtotal, ship: q.ship, tax: q.tax, taxName: q.taxName, total: q.total, inst: m.inst.name, po: (address && address.po) || '', address: { ...address }, state: 0, track: 'SAMPLE-' + code8(), pay: { ...pay, status: 'awaiting', sent: null } };
    m.orders.unshift(o);
    m.cart = [];
    audit('order.placed', { id }); write();
    return { id, first, order: o };
  },
  orderSent(id, how) { const o = this.member().orders.find((x) => x.id === id); if (o && o.pay) { o.pay.sent = how; o.pay.sentAt = now(); write(); if (R.ON) sbx().rpc('order_sent', { p_id: id, p_how: how }); } },
  // a first qualifying order is the first one that is paid for: only then are the card and the nominations made
  markPaid(id) {
    if (R.ON) return;                      // live: the payments desk confirms in admin.html
    const m = this.member(), o = m.orders.find((x) => x.id === id); if (!o || !o.pay) return;
    const firstPaid = !m.orders.some((x) => x !== o && (!x.pay || x.pay.status === 'received'));
    o.pay.status = 'received'; o.pay.paidAt = now(); o.qualifying = firstPaid;
    if (firstPaid) { m.card = 'processing'; m.nominationsOpen = true; }
    audit('order.paid', { id }); write();
  },
  advanceOrder(id) { if (R.ON) return; const o = this.member().orders.find((x) => x.id === id); if (o && o.pay && o.pay.status === 'awaiting') return this.markPaid(id); if (o && o.state < 4) { o.state++; if (o.state === 4 && this.member().card === 'processing') this.member().card = 'active'; write(); } },

  // ------------------------------------------------------------ nominations
  async nominate(name, email, physical) {
    const m = this.member();
    if (R.ON) { const { data, error } = await sbx().rpc('nominate', { p_name: name, p_email: email, p_physical: !!physical }); if (error) return null; await refresh(); return data; }
    if (!m.nominationsOpen || m.nominations.filter((n) => n.state !== 'revoked-unused').length >= 5) return null;
    let code; do { code = code8(); } while (db.invitations[code]);
    db.invitations[code] = { code, symbol: pick(LINEAGES), state: 'issued', sponsor: m.id, issued: now() };
    const n = { id: 'N-' + (m.nominations.length + 1), name, email, physical: !!physical, code, state: 'issued', t: now() };
    m.nominations.push(n); audit('nomination.issued', { by: m.id }); write();
    return n;
  },
  nominationState(n) {
    if (R.ON) {
      if (n.state === 'revoked-unused') return 'withdrawn, returned to your allowance';
      if (n.state === 'revoked' || n.inv === 'revoked') return 'revoked';
      if (n.inv === 'accepted') return 'admitted';
      return n.inv === 'issued' ? 'issued' : 'in progress';
    }
    const inv = db.invitations[n.code];
    if (n.state === 'revoked-unused') return 'withdrawn, returned to your allowance';
    if (!inv) return 'revoked';
    if (inv.state === 'revoked') return 'revoked';
    if (inv.state === 'accepted') return 'admitted';
    if (inv.state === 'issued') return 'issued';
    return 'in progress';
  },
  async revoke(nid) {
    const m = this.member(); const n = m.nominations.find((x) => x.id === nid); if (!n) return;
    if (R.ON) { await sbx().rpc('withdraw_nomination', { p_seq: +nid.replace(/\D/g, '') }); await refresh(); return; }
    const inv = db.invitations[n.code];
    // an invitation withdrawn before anyone opened it goes back to the allowance; once opened it stays counted
    if (inv && inv.state !== 'accepted') { n.state = inv.state === 'issued' ? 'revoked-unused' : 'revoked'; inv.state = 'revoked'; audit('nomination.revoked'); write(); }
  },

  // ------------------------------------------------------------ support
  async ticket(topic, message, email) {
    const m = this.member(); const who = m || this.application() || {};
    if (R.ON) {
      const { data, error } = await sbx().rpc('submit_ticket', { p_topic: topic, p_message: message, p_email: email || who.email || null });
      if (error) return { error: R.words(error) };
      const t = { ...data, t: Date.parse(data.t) }; if (m) m.tickets.unshift(t); return t;
    }
    const ref = 'S-' + String(rnd(1)[0] % 100000).padStart(5, '0');
    const t = { ref, topic, message, t: now(), state: 'open' };
    if (m) { m.tickets.unshift(t); }
    audit('support.ticket', { ref, by: who.email || 'visitor' }); write();
    return t;
  },
};
