// Row-level security checks against a local Supabase with the migration and seed applied. Before running, add a staff
// row: insert into public.staff(email, role) values ('owner<SFX>@pr6.test', 'owner');  then: SFX=<SFX> node supabase/tests/rls.mjs
// (needs @supabase/supabase-js installed; SUPABASE_KEY = the publishable key, SUPABASE_URL defaults to the local stack).
import { createClient } from '@supabase/supabase-js';
const URL = process.env.SUPABASE_URL || 'http://127.0.0.1:54321', KEY = process.env.SUPABASE_KEY;
const mk = () => createClient(URL, KEY, { auth: { persistSession: false, autoRefreshToken: false } });
let pass = 0, fail = 0;
const t = (name, cond, extra = '') => { if (cond) { pass++; console.log('ok  ', name); } else { fail++; console.log('FAIL', name, extra); } };
const sfx = process.env.SFX;
const app = (o = {}) => ({ name: 'Ada Test', inst_name: 'Test University', inst_type: 'University or college', inst_dept: 'Chem', inst_role: 'Lab manager', inst_site: 'https://test.edu', inst_contact: 'Dr B <b@test.edu>', research_use: 'In vitro assays and analytical method development in a teaching lab setting.', consents: { terms: true, ruo: true, compass: true }, ...o });

// 1. no invitation, no sign-up
const anon = mk();
let r = await anon.auth.signUp({ email: `rand${sfx}@x.test`, password: 'longpassword1' });
t('sign-up without invitation is refused', !!r.error, JSON.stringify(r.data?.user?.id));

// 2. owner (bootstrapped in staff table via SQL) creates account
const owner = mk();
r = await owner.auth.signUp({ email: `owner${sfx}@pr6.test`, password: 'ownerpassword1' });
t('staff email can create an account', !r.error && r.data.session, r.error?.message);
r = await owner.rpc('staff_issue_invitations', { p_count: 3, p_note: 'test cards' });
t('staff issues invitations', !r.error && r.data.length === 3, r.error?.message);
const [c1, c2, c3] = r.data.map((x) => x.code);

// 3. visitor checks a code
r = await anon.rpc('invitation_check', { p_code: c1.slice(0, 4) + ' ' + c1.slice(4) });
t('invitation check accepts a spaced code', r.data?.ok && r.data.symbol, JSON.stringify(r));
r = await anon.rpc('invitation_check', { p_code: 'ZZZZZZZZ' });
t('unknown code', r.data?.ok === false && r.data.reason === 'unknown');
r = await anon.from('invitations').select('*');
t('anon cannot list invitations', !!r.error || r.data.length === 0);

// 4. incomplete application refused
r = await mk().auth.signUp({ email: `bad${sfx}@test.edu`, password: 'longpassword1', options: { data: { invitation: c1, application: app({ research_use: 'short' }) } } });
t('incomplete application refused', !!r.error);

// 5. applicant applies
const ap = mk();
r = await ap.auth.signUp({ email: `ada${sfx}@test.edu`, password: 'adapassword12', options: { data: { invitation: c1, application: app({ keeper_answer: 'Progress' }) } } });
t('applicant sign-up with invitation', !r.error && r.data.user, r.error?.message);
{ const s2 = mk(); await s2.auth.signInWithPassword({ email: `ada${sfx}@test.edu`, password: 'adapassword12' }); const u = (await s2.auth.getUser()).data.user;
  t('application payload stripped from stored user metadata', u && !u.user_metadata.application, JSON.stringify(u?.user_metadata)); }
r = await mk().auth.signUp({ email: `eve${sfx}@test.edu`, password: 'evepassword123', options: { data: { invitation: c1, application: app() } } });
t('same invitation cannot be used twice', !!r.error);
r = await anon.rpc('invitation_check', { p_code: c1 });
t('used invitation now needs sign-in', r.data?.needsAuth === true);
if (!r.data?.session) await ap.auth.signInWithPassword({ email: `ada${sfx}@test.edu`, password: 'adapassword12' });
r = await ap.rpc('my_record');
t('applicant sees own application, no member', r.data?.application?.status === 'review' && !r.data.member && r.data.invitation?.code === c1, JSON.stringify(r.error || r.data));
r = await ap.from('products').select('*');
t('applicant cannot see prices', !r.error && r.data.length === 0);
r = await ap.rpc('place_order', { p_lines: [{ id: 'PR6-C-0201', q: '5', qty: 1 }], p_address: { line: '1 Main St', city: 'Toronto', prov: 'Ontario', postal: 'M5V 1A1' } });
t('applicant cannot order', !!r.error);
r = await ap.rpc('staff_decide', { p_application: '00000000-0000-0000-0000-000000000000', p_decision: 'approved' });
t('applicant cannot use staff functions', !!r.error);
r = await ap.rpc('accept_offer');
t('cannot accept before approval', !!r.error);
r = await ap.rpc('applicant_update_contact', { p_email: 'ada.alt@test.edu' });
t('applicant updates contact email', !r.error, r.error?.message);
const uid = (await ap.auth.getUser()).data.user.id;
r = await ap.storage.from('verification').upload(`${uid}/letter.pdf`, new Blob(['%PDF-1.4 test'], { type: 'application/pdf' }), { contentType: 'application/pdf' });
t('applicant uploads verification document', !r.error, r.error?.message);
r = await ap.storage.from('verification').upload(`someoneelse/letter.pdf`, new Blob(['%PDF'], { type: 'application/pdf' }), { contentType: 'application/pdf' });
t('cannot upload into another folder', !!r.error);

// 6. a second applicant cannot see the first
const bo = mk();
r = await bo.auth.signUp({ email: `bo${sfx}@test.edu`, password: 'bopassword1234', options: { data: { invitation: c2, application: app({ name: 'Bo Test' }) } } });
t('second applicant', !r.error, r.error?.message);
r = await bo.from('applications').select('*');
t('applicant sees only own application', r.data?.length === 1 && r.data[0].name === 'Bo Test');
r = await bo.storage.from('verification').download(`${uid}/letter.pdf`);
t("cannot read another applicant's document", !!r.error);

// 7. staff review
r = await owner.from('applications').select('*').eq('user_id', uid).single();
t('staff sees application', !r.error && r.data.contact_email === 'ada.alt@test.edu', r.error?.message);
const appId = r.data.id;
r = await owner.storage.from('verification').download(`${uid}/letter.pdf`);
t('staff reads verification document', !r.error, r.error?.message);
r = await owner.rpc('staff_decide', { p_application: appId, p_decision: 'approved', p_note: 'Called the lab' });
t('staff approves', !r.error, r.error?.message);
r = await ap.from('review_notes').select('*');
t('applicant cannot read review notes', r.data?.length === 0);

// 8. accept
r = await ap.rpc('accept_offer');
t('applicant accepts offer', !r.error && /^\d{9}$/.test(r.data.member_number), r.error?.message);
r = await ap.rpc('accept_offer');
t('offer accepted only once', !!r.error);
r = await anon.rpc('invitation_check', { p_code: c1 });
t('accepted invitation reads as used', r.data?.reason === 'used');

// 9. order with server prices
r = await ap.from('products').select('*').eq('record_id', 'PR6-C-0201').eq('size', '5').single();
const price = Number(r.data?.price_cad);
t('member sees prices', price > 0, r.error?.message);
r = await ap.rpc('place_order', { p_lines: [{ id: 'PR6-C-0201', q: '5', qty: 2, price: 0.01 }], p_address: { line: '1 Main St', city: 'Toronto', prov: 'Ontario', postal: 'M5V 1A1', po: 'PO-1' } });
const o = r.data?.order;
t('member places order at database price', o && Number(o.subtotal) === Math.round(price * 2 * 100) / 100 && o.tax_name.startsWith('HST 13'), JSON.stringify(r.error || o));
t('order shipping and tax', o && Number(o.shipping) === 25 && Number(o.total) === Math.round((price * 2 + 25) * 1.13 * 100) / 100, JSON.stringify(o));
r = await ap.from('orders').update({ pay_status: 'received' }).eq('id', o.id).select();
t('member cannot mark own order paid', !!r.error || r.data.length === 0);
r = await ap.rpc('place_order', { p_lines: [{ id: 'PR6-C-0201', q: '999', qty: 1 }], p_address: { line: '1 Main St', city: 'Toronto', prov: 'Ontario', postal: 'M5V 1A1' } });
t('unknown size refused', !!r.error);
r = await ap.rpc('save_my_state', { p_prefs: { cart: [{ id: 'PR6-C-0301', q: '5', qty: 1 }], compass: { done: true } }, p_saved: [{ k: 'record', id: 'PR6-C-0201', t: Date.now() }, { k: 'evil', id: 'x' }] });
t('member saves state', !r.error, r.error?.message);
r = await ap.rpc('my_record');
t('record has saved item, order, prefs', r.data.saved.length === 1 && r.data.orders.length === 1 && r.data.member.prefs.cart.length === 1 && r.data.member.card === 'not-issued');
r = await ap.rpc('nominate', { p_name: 'Friend', p_email: 'f@test.edu', p_physical: true });
t('nominations closed before first paid order', !!r.error);
r = await bo.from('orders').select('*');
t("other user cannot see member's orders", r.data?.length === 0);

// 10. payment
r = await owner.rpc('staff_mark_paid', { p_order: o.id });
t('staff marks payment received', !r.error, r.error?.message);
r = await ap.rpc('my_record');
t('first paid order qualifies: card processing, nominations open', r.data.member.card === 'processing' && r.data.member.nominations_open && r.data.orders[0].qualifying);
for (let i = 0; i < 4; i++) await owner.rpc('staff_advance_order', { p_order: o.id, p_tracking: i === 2 ? 'TRACK1' : null });
r = await ap.rpc('my_record');
t('delivered order activates card', r.data.orders[0].state === 4 && r.data.member.card === 'active' && r.data.orders[0].tracking === 'TRACK1');
r = await ap.rpc('nominate', { p_name: 'Friend', p_email: 'f@test.edu', p_physical: true });
t('member nominates', !r.error && r.data.id === 'N-1', r.error?.message);
r = await ap.rpc('withdraw_nomination', { p_seq: 1 });
r = await ap.rpc('my_record');
t('withdrawn unused nomination', r.data.nominations[0].state === 'revoked-unused', JSON.stringify(r.data.nominations));
r = await anon.rpc('submit_ticket', { p_topic: 'Invitation', p_message: 'Help', p_email: 'v@x.test' });
t('visitor opens support ticket', !r.error && /^S-/.test(r.data.ref), r.error?.message);
r = await owner.from('audit_log').select('action');
t('audit log records actions', r.data?.length >= 8, r.data?.length);
r = await ap.from('audit_log').select('*');
t('member cannot read audit log', r.data?.length === 0);
r = await anon.from('members').select('*');
t('anon cannot read members', !!r.error || r.data.length === 0);
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
