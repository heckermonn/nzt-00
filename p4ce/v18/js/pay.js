// PR6 / Institute: how an order is paid for, and how it reaches the people who fill it.
//
// TEMPORARY. Card processors have declined the business, so orders are paid by Interac e-Transfer for now. Everything
// about payment lives in this one file: the checkout and the order pages only ask it for a summary, the steps to show,
// and to send. To move to a card processor later, add a method beside `etransfer` below (same shape: label,
// instructions, start) and change PAY.method. Nothing in inside.js or store.js needs to change.
//
// There is no server. When an order is placed it is kept in this browser (store.js) and a copy is sent to PR6 through
// PAY.notify: a form service if an endpoint is set, otherwise the member's own email app. A person matches the
// e-Transfer to the order by its reference and then confirms by email.

import { cad } from './catalog.js';

export const PAY = {
  method: 'etransfer',

  etransfer: {
    // [OWNER] the address that receives e-Transfers. Turn on Autodeposit for it at the bank, so no question is needed.
    email: 'payments@example.com',   // EXAMPLE for the proof of concept
    autodeposit: true,
    // only used when autodeposit is false; the answer is sent to the member by email, never shown on the site
    question: 'Your PR6 order reference, without the dashes',
    holdHours: 48,      // unpaid orders are released after this
    bankLimit: 3000,    // common per-transfer limit; larger totals are sent in parts with the same reference
  },

  // [OWNER] where a copy of each order goes. With an endpoint (Formspree, Web3Forms, Basin and the like all accept a
  // JSON POST and forward it as an email) it is sent automatically. Without one, the member sends it from their email.
  notify: {
    endpoint: '',                         // e.g. 'https://formspree.io/f/xxxxxxx'
    extra: {},                            // fields some services want, e.g. { access_key: '...' } for Web3Forms
    to: 'orders@pr6labs.com',          // the inbox that receives orders (Cloudflare Email Routing forwards it to Outlook), also used for the email fallback
  },

  // [OWNER, confirm with an accountant] GST/HST by the province the order ships to. PST and QST are left off until
  // the owner says they are registered for them. Set charge: false to show prices without tax.
  tax: { charge: true, rates: { 'Ontario': ['HST', 0.13], 'Nova Scotia': ['HST', 0.14], 'New Brunswick': ['HST', 0.15], 'Newfoundland and Labrador': ['HST', 0.15], 'Prince Edward Island': ['HST', 0.15] }, other: ['GST', 0.05] },

  // [OWNER] shipping. A flat rate, free above a subtotal (null for never).
  shipping: { flat: 25, freeOver: 500, note: '' },   // EXAMPLE: CA$25 flat, free over CA$500
};

const round = (n) => Math.round(n * 100) / 100;

/** What an order costs, line by line. Province may be empty while the member is still filling the form. */
export function quote(subtotal, prov) {
  const s = PAY.shipping, ship = s.freeOver != null && subtotal >= s.freeOver ? 0 : s.flat;
  const [taxName, rate] = !PAY.tax.charge || !prov ? ['Tax', 0] : PAY.tax.rates[prov] || PAY.tax.other;
  const tax = round((subtotal + ship) * rate);
  return { subtotal: round(subtotal), ship, taxName: rate ? `${taxName} ${+(rate * 100).toFixed(3)}%` : 'Tax', tax, taxKnown: !PAY.tax.charge || !!prov, total: round(subtotal + ship + tax) };
}

/** A reference a person can read over the phone and type into a banking app: PR6-XXXX-XXXX, no 0/O or 1/I. */
export function reference() {
  const A = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ', a = new Uint32Array(8); crypto.getRandomValues(a);
  const s = Array.from(a, (v) => A[v % A.length]).join('');
  return `PR6-${s.slice(0, 4)}-${s.slice(4)}`;
}

// ------------------------------------------------------------------------------------------------ methods
const METHODS = {
  etransfer: {
    label: 'Interac e-Transfer',
    short: 'e-Transfer',
    // shown at checkout, before the order is placed
    checkout: (q) => `<p>Pay by Interac e-Transfer from your institution's or your own Canadian bank. After you place the order you will see the amount, the address to send it to and your order reference.</p>
      <p class="note">We hold the items for ${PAY.etransfer.holdHours} hours. A person matches your transfer to the order, emails you to confirm, and ships it.${q.total > PAY.etransfer.bankLimit ? ` This total is above the ${cad(PAY.etransfer.bankLimit)} many banks allow per transfer. You can send it in parts, each with the same reference.` : ''}</p>`,
    // the steps on the order page while payment is outstanding
    instructions: (o) => {
      const e = PAY.etransfer, due = new Date(new Date(o.placed).getTime() + e.holdHours * 3600e3);
      return {
        rows: [
          ['Amount', cad(o.total), 'amount', o.total.toFixed(2)],
          ['Send to', e.email, 'email', e.email],
          ['Message', o.pay.ref, 'ref', o.pay.ref],
          ...(e.autodeposit ? [] : [['Security question', e.question, '', '']]),
        ],
        steps: [
          'Open your bank’s app or website and choose Interac e-Transfer.',
          `Add ${e.email} as the recipient.${e.autodeposit ? ' It is registered for Autodeposit, so there is no security question.' : ''}`,
          `Send exactly ${cad(o.total)}, and put ${o.pay.ref} in the message. Nothing else is needed in the message.`,
          'We email you when it arrives, then again when the order ships.',
        ],
        due,
        split: o.total > e.bankLimit,
      };
    },
  },
  // card: { label: 'Card', checkout: ..., instructions: ..., start: (o) => redirect to the processor's hosted page }
};
export const method = () => METHODS[PAY.method];

// ------------------------------------------------------------------------------------------------ sending the order
function summary(o, m) {
  const a = o.address || {};
  return [
    `New PR6 order ${o.pay.ref}`,
    '',
    `Payment: ${method().label}, awaiting. Amount ${cad(o.total)}.`,
    `Placed: ${new Date(o.placed).toLocaleString('en-CA')}`,
    '',
    `Member: ${m.name || ''} <${m.email}> (member ${m.id})`,
    `Institution: ${m.inst.name}, ${m.inst.dept}. Verified ${String(m.inst.verified).slice(0, 10)}.`,
    o.po ? `PO / reference: ${o.po}` : '',
    `Ship to: ${[a.line, a.city, a.prov, a.postal].filter(Boolean).join(', ')}`,
    '',
    ...o.lines.map((l) => `${l.qty} x ${l.name} ${l.q} ${l.u} @ ${cad(l.price)} = ${cad(l.price * l.qty)}  [${l.id}]`),
    '',
    `Subtotal ${cad(o.subtotal)}`, `Shipping ${cad(o.ship)}`, `${o.taxName} ${cad(o.tax)}`, `Total ${cad(o.total)}`,
  ].filter((x) => x !== null).join('\n');
}

/** A mailto: link carrying the order, for when there is no endpoint or sending failed. */
export function mailto(o, m) {
  return `mailto:${PAY.notify.to}?subject=${encodeURIComponent('PR6 order ' + o.pay.ref)}&body=${encodeURIComponent(summary(o, m))}`;
}

/** Send a copy of the order to PR6. Resolves to 'sent', or 'manual' when the member has to email it themselves. */
export async function notify(o, m) {
  const n = PAY.notify;
  if (!n.endpoint) return 'manual';
  try {
    const r = await fetch(n.endpoint, {
      method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ ...n.extra, subject: 'PR6 order ' + o.pay.ref, email: m.email, reference: o.pay.ref, total: o.total, message: summary(o, m) }),
    });
    return r.ok ? 'sent' : 'manual';
  } catch { return 'manual'; }
}
