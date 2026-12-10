# PR6 member database (Supabase)

The v18 site (`public/p4ce/v18/`) is static on GitHub Pages. Members, applications, saved items, orders, nominations,
support requests and the audit log live in a Supabase project. With `js/config.js` empty the site runs as the old
in-browser prototype; fill it in and it runs on the database.

## What is in it

| Table | Holds | Who can read it |
| --- | --- | --- |
| `invitations` | the 8-character code inside each physical card, its seal, its state | staff |
| `applications` | the application, the institution to verify, review state, timeline | the applicant, staff |
| `review_notes` | what the reviewer checked | staff |
| `members` | member number, name, verified institution, lineage, card, standing, the member's own bag/compass/address | the member, staff |
| `saved_items` | saved records and reading | the member, staff |
| `products` | price list (CAD), loaded from the catalogue by `seed.sql` | members, staff |
| `settings` | shipping and GST/HST used to price orders | signed-in users; staff edit |
| `orders` | priced lines, totals, ship-to, e-Transfer status, fulfilment state | the member, staff |
| `nominations` | invitations a member asked PR6 to send | the member (never the code), staff |
| `support_tickets` | support requests from visitors, applicants and members | the sender, staff |
| `audit_log` | every submission, decision, payment and state change | staff |

Verification documents go in a private storage bucket, `verification`, in a folder per applicant. Only that applicant
and staff can open them.

All writes go through database functions, never straight into tables. The browser holds only the publishable key, so
it cannot approve an application, change a price, mark an order paid or read anyone else's record. Prices, tax and
shipping are worked out in the database when an order is placed.

There is no public sign-up. A new account can be created only by someone holding an unused invitation code (the account
and the application are created together, and the code is used up), or for an email listed in `staff`.

## The flow

1. Staff issue codes on `admin.html` (Invitations) and print them in the cards.
2. The holder enters the code on the site, goes through the doors and the Keeper, and applies. That creates their
   account. They confirm their work email from the link Supabase sends.
3. Staff open the application on `admin.html`, check the institution, and approve or decline. Approval opens a
   7-day offer. Approval is refused until the email is confirmed.
4. The applicant accepts on the site and gets a member number from the database. The shop opens.
5. An order is priced by the database and waits for its Interac e-Transfer. Staff mark it received on `admin.html`,
   then move it through Verified, Packed, Shipped (with tracking) and Delivered. The first paid order turns on the card
   and nominations.

## Setting it up (once)

1. **Create the project** at supabase.com: New project, region **Canada (Central)**. Keep the database password
   somewhere safe; the site never needs it.
2. **Run the schema.** SQL Editor, New query: paste all of `migrations/20261208000000_members.sql`, Run. Then paste
   `seed.sql` (the price list), Run.
3. **Add yourself as staff.** In the SQL Editor:
   ```sql
   insert into public.staff (email, role, name) values ('you@yourdomain.ca', 'owner', 'Your name');
   ```
   Add other reviewers the same way with role `reviewer`.
4. **Authentication settings.**
   - Sign In / Providers, Email: enabled, **Confirm email on**. Leave "Allow new users to sign up" **on**: the
     database itself refuses anyone without an invitation or a staff listing, and turning it off would block
     applications too. Set the minimum password length to 10.
   - URL Configuration: Site URL `https://heckermonn.github.io/nzt-00/p4ce/v18/`, and add the redirect URL
     `https://heckermonn.github.io/nzt-00/p4ce/v18/**`.
   - Emails: Supabase's built-in sender is for testing and sends only a few emails an hour. Before real applicants,
     add your own SMTP (Resend, Postmark, Amazon SES or your mail host) under Authentication, Emails, SMTP Settings,
     and edit the confirmation and reset templates to read like PR6.
5. **Connect the site.** Project Settings, API Keys: copy the Project URL and the **publishable** key (older
   projects: "anon public") into `public/p4ce/v18/js/config.js`. That key is meant to be public. Never put the
   secret / service_role key in the site.
6. **Create your staff account.** Open `/p4ce/v18/admin.html`, enter the email from step 3 and a password, and choose
   "First time: create my staff account". Confirm from the email, sign in, and issue your first invitation codes.

## Changing things later

- **Prices:** after the catalogue changes, run `node scripts/supabase-seed.mjs` and paste the new `seed.sql` into the
  SQL Editor. Or edit a row in Table Editor, `products`.
- **Shipping and tax:** Table Editor, `settings`, the `pay` column. The site reads it at sign-in.
- **Suspending a member:** `admin.html`, Members.

## Before real members

- Free projects pause after a week without activity and have no point-in-time backups. Use the Pro plan for the live
  service.
- Applicants and members are told they can see, correct and delete their data. Deletion today is by staff in Table
  Editor; the applications privacy notice still needs its retention period.
- The audit log is append-only from the site; only the project owner can edit it in Supabase.

## Testing locally

With the Supabase CLI and Docker: `supabase start`, apply the migration and seed, point `js/config.js` at
`http://127.0.0.1:54321` with the local publishable key, and serve `public/`. Confirmation emails land in Mailpit
(`http://127.0.0.1:54324`). Do not commit a local config.
