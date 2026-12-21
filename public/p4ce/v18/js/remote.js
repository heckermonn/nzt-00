// PR6 / Institute: the link to the member database (Supabase). Used by store.js when js/config.js names a project.
// This file only talks to the database and turns its rows into the shapes the screens already use. What anyone may
// see or change is decided in the database (supabase/migrations), never here.
import { SUPABASE } from './config.js';

export const ON = !!(SUPABASE.url && SUPABASE.key) && !/[?&]local\b/.test(location.search);
let sb = null;
export const client = () => sb;

function loadLib() {
  if (window.supabase && window.supabase.createClient) return Promise.resolve(window.supabase);
  return new Promise((res, rej) => {
    const s = document.createElement('script');
    s.src = new URL('../vendor/supabase.js', import.meta.url).href;
    s.onload = () => res(window.supabase); s.onerror = () => rej(new Error('could not load the database client'));
    document.head.appendChild(s);
  });
}

/** Where emails (confirmation, password reset) send people back to: this page, at a route. */
export const back = (route) => location.origin + location.pathname + route;

export async function connect(onEvent) {
  const lib = await loadLib();
  sb = lib.createClient(SUPABASE.url, SUPABASE.key, { auth: { flowType: 'pkce', persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, storageKey: 'pr6.auth' } });
  sb.auth.onAuthStateChange((ev) => onEvent && onEvent(ev));
  const { data } = await sb.auth.getSession();          // also finishes a link from an email (?code=...)
  if (/[?&]code=/.test(location.search)) history.replaceState(null, '', location.pathname + location.hash);
  return data.session;
}

const ms = (s) => (s ? Date.parse(s) : null);
const num = (x) => (x == null ? x : Number(x));

export function mapOrder(o) {
  return {
    id: o.id, placed: ms(o.placed_at), lines: (o.lines || []).map((l) => ({ ...l, price: num(l.price) })),
    subtotal: num(o.subtotal), ship: num(o.shipping), tax: num(o.tax), taxName: o.tax_name, total: num(o.total),
    inst: o.institution, po: o.po || '', address: { ...(o.ship_to || {}), po: o.po || '' }, state: o.state, track: o.tracking || '',
    qualifying: o.qualifying,
    pay: { method: o.pay_method, ref: o.id, status: o.pay_status, sent: o.sent_how || null, sentAt: ms(o.sent_at), paidAt: ms(o.paid_at) },
  };
}

export function mapApplication(a) {
  return {
    ref: a.ref, name: a.name, email: a.contact_email || a.email, signin: a.email, uid: a.user_id,
    inst: { name: a.inst_name, type: a.inst_type, dept: a.inst_dept, role: a.inst_role, site: a.inst_site, ref: a.inst_contact, use: a.research_use, verified: a.inst_verified_at },
    interests: a.interests || '', status: a.status === 'accepted' ? 'accepted' : a.status, confirmed: !!a.email_confirmed_at,
    offerUntil: ms(a.offer_until), submitted: ms(a.submitted_at), updates: (a.timeline || []).map((u) => ({ t: ms(u.t), what: u.what })),
  };
}

export const PREF_KEYS = ['cart', 'compass', 'compassConsent', 'address', 'filmSeen', 'seenAtrium', 'recordFirst'];

export function mapMember(rec) {
  const m = rec.member, p = m.prefs || {};
  return {
    id: m.member_number, uid: m.id, name: m.name, email: m.email,
    initials: m.name.split(/\s+/).filter(Boolean).map((w) => w[0]).slice(0, 3).join('').toUpperCase() || 'M',
    inst: { ...m.institution, verified: m.inst_verified_at }, lineage: m.lineage, generation: m.generation, standing: m.standing,
    admitted: ms(m.admitted_at), tokens: [{ id: 'threshold', t: ms(m.admitted_at) }], card: m.card, nominationsOpen: m.nominations_open,
    rights: m.rights, passkey: m.passkey_wanted, sponsor: m.sponsor,
    nominations: rec.nominations || [], orders: (rec.orders || []).map(mapOrder),
    saved: (rec.saved || []).map((s) => ({ k: s.k, id: s.id, t: ms(s.t) })),
    tickets: (rec.tickets || []).map((t) => ({ ...t, t: ms(t.t) })),
    cart: Array.isArray(p.cart) ? p.cart : [], compass: p.compass || null, compassConsent: !!p.compassConsent, address: p.address || null,
    filmSeen: !!p.filmSeen, seenAtrium: !!p.seenAtrium, recordFirst: p.recordFirst || null,
  };
}

/** The member's own state, as save_my_state takes it. */
export const prefsOf = (m) => Object.fromEntries(PREF_KEYS.map((k) => [k, m[k] ?? null]));

/** Errors from the database, in words a member can read. */
export function words(error) {
  const msg = (error && (error.message || error.error_description)) || '';
  if (/already registered|already exists/i.test(msg)) return 'An account already uses that email. Sign in instead, or use a different address.';
  if (/invitation only|cannot be used|Database error saving new user/i.test(msg)) return 'This invitation can no longer be used to apply.';
  if (/incomplete/i.test(msg)) return 'Something on the application is missing. Check each field and try again.';
  if (/password/i.test(msg) && /weak|short|characters|pwned|leaked/i.test(msg)) return 'Choose a longer or less common password.';
  if (/Email address .* is invalid|email_address_invalid/i.test(msg)) return 'We could not send mail to that address. Check it for typos, or use another work address.';
  if (/sending confirmation|not authori[sz]ed/i.test(msg)) return 'We could not send the confirmation email just now. Try again later, or ask a question through Help.';
  if (/rate limit|too many/i.test(msg)) return 'Too many attempts. Wait a few minutes and try again.';
  if (/Email not confirmed/i.test(msg)) return 'Confirm your email first: open the link we sent you, then sign in.';
  if (/Failed to fetch|NetworkError|load the database/i.test(msg)) return 'We could not reach PR6. Check your connection and try again.';
  return msg ? msg.replace(/^PR6: /, '').replace(/\.?$/, '.').replace(/^./, (c) => c.toUpperCase()) : 'Something went wrong. Try again.';
}
