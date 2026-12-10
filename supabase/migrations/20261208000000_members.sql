-- PR6 / Institute: the member database.
--
-- Run this once in the Supabase SQL editor (or `supabase db push`), then run seed.sql for the price list.
-- Everything a member can see or change is decided here, by row-level security and by the functions below. The site
-- holds only the public (anon / publishable) key, so nothing in the browser can approve an application, mark an order
-- paid, change a price or read another member's record.
--
-- Who is who
--   applicant  an auth user whose application is under review. Sees only their own application.
--   member     an auth user with a row in public.members. Exists only after a reviewer verified the institution and the
--              applicant accepted the offer. Sees only their own record, saved items, orders, nominations, tickets.
--   staff      an auth user whose email is in public.staff. Reviews applications, issues invitations, confirms
--              payments, moves orders on. Everything staff do is written to the audit log.
--
-- There is no public sign-up. A new auth user can only be created (1) by someone holding an unused invitation code,
-- together with their application, or (2) for an email the owner has put in public.staff.

create extension if not exists pgcrypto with schema extensions;
create extension if not exists citext with schema extensions;

-- ------------------------------------------------------------------------------------------------ tables

create table public.staff (
  email      extensions.citext primary key,
  user_id    uuid unique references auth.users on delete set null,
  name       text,
  role       text not null default 'reviewer' check (role in ('owner', 'reviewer')),
  added_at   timestamptz not null default now()
);
comment on table public.staff is 'People who review applications and run orders. Add a row here, then that person creates their account from admin.html.';

-- The invitation printed inside a physical card. The symbol is the seal on the card (the door ritual uses it).
create table public.invitations (
  code        text primary key check (code ~ '^[2-9A-HJ-NP-Z]{8}$'),
  symbol      text not null check (symbol in ('ouroboros', 'djed', 'scarab', 'shen')),
  state       text not null default 'issued' check (state in ('issued', 'applied', 'approved', 'accepted', 'declined', 'revoked')),
  note        text,                                   -- staff only: who the card was handed to
  sponsor     uuid,                                   -- the member who nominated, if any
  issued_by   uuid references auth.users on delete set null,
  issued_at   timestamptz not null default now(),
  used_by     uuid references auth.users on delete set null
);

create table public.applications (
  id               uuid primary key default gen_random_uuid(),
  ref              text unique not null,
  invitation_code  text unique not null references public.invitations (code),
  user_id          uuid unique references auth.users on delete set null,
  name             text not null,
  email            extensions.citext not null,          -- the sign-in address (work email)
  contact_email    extensions.citext,                   -- where to write, if changed later
  inst_name        text not null,
  inst_type        text not null,
  inst_dept        text not null,
  inst_role        text not null,
  inst_site        text not null,
  inst_contact     text not null,                       -- the person there who can confirm
  research_use     text not null,
  interests        text,
  keeper_answer    text,
  passkey_wanted   boolean not null default false,
  consents         jsonb not null default '{}',
  status           text not null default 'review' check (status in ('review', 'approved', 'declined', 'accepted', 'withdrawn')),
  email_confirmed_at timestamptz,
  inst_verified_at timestamptz,
  decided_at       timestamptz,
  decided_by       uuid references auth.users on delete set null,
  offer_until      timestamptz,
  timeline         jsonb not null default '[]',
  submitted_at     timestamptz not null default now()
);

-- Staff-only notes on a review (kept apart so the applicant can never read them).
create table public.review_notes (
  id             bigint generated always as identity primary key,
  application_id uuid not null references public.applications on delete cascade,
  author         uuid references auth.users on delete set null,
  body           text not null,
  at             timestamptz not null default now()
);

create table public.members (
  id                uuid primary key references auth.users on delete cascade,
  member_number     text unique not null check (member_number ~ '^[1-9][0-9]{8}$'),
  application_id    uuid unique references public.applications on delete set null,
  name              text not null,
  email             extensions.citext not null,
  institution       jsonb not null,                    -- snapshot of the verified institution
  inst_verified_at  timestamptz not null,
  lineage           text not null,
  generation        int not null default 1,
  standing          text not null default 'Member',
  card              text not null default 'not-issued' check (card in ('not-issued', 'processing', 'active', 'replaced')),
  nominations_open  boolean not null default false,
  rights            text not null default 'active' check (rights in ('active', 'suspended', 'closed')),
  sponsor           uuid references public.members on delete set null,
  passkey_wanted    boolean not null default false,
  prefs             jsonb not null default '{}',       -- the member's own state: bag, compass, address, seen flags
  admitted_at       timestamptz not null default now()
);

create table public.saved_items (
  member_id  uuid not null references public.members on delete cascade,
  kind       text not null check (kind in ('record', 'dispatch')),
  item_id    text not null,
  saved_at   timestamptz not null default now(),
  primary key (member_id, kind, item_id)
);

-- The price list. Loaded from the site's catalogue by seed.sql; staff change prices here, not in the browser.
create table public.products (
  record_id  text not null,
  size       text not null,
  unit       text not null,
  name       text not null,
  series     text not null,
  price_cad  numeric(10, 2) not null check (price_cad >= 0),
  available  boolean not null default true,
  updated_at timestamptz not null default now(),
  primary key (record_id, size)
);

-- Shipping and tax used when an order is priced. One row.
create table public.settings (
  id    int primary key default 1 check (id = 1),
  pay   jsonb not null,
  updated_at timestamptz not null default now()
);
insert into public.settings (pay) values ('{
  "tax": { "charge": true, "rates": { "Ontario": ["HST", 0.13], "Nova Scotia": ["HST", 0.14], "New Brunswick": ["HST", 0.15], "Newfoundland and Labrador": ["HST", 0.15], "Prince Edward Island": ["HST", 0.15] }, "other": ["GST", 0.05] },
  "shipping": { "flat": 25, "freeOver": 500 },
  "holdHours": 48
}');

create table public.orders (
  id           text primary key check (id ~ '^PR6-[2-9A-HJ-NP-Z]{4}-[2-9A-HJ-NP-Z]{4}$'),
  member_id    uuid not null references public.members on delete restrict,
  placed_at    timestamptz not null default now(),
  lines        jsonb not null,
  subtotal     numeric(10, 2) not null,
  shipping     numeric(10, 2) not null,
  tax          numeric(10, 2) not null,
  tax_name     text not null,
  total        numeric(10, 2) not null,
  institution  text not null,
  po           text,
  ship_to      jsonb not null,
  state        int not null default 0 check (state between 0 and 4),   -- Received, Verified, Packed, Shipped, Delivered
  tracking     text,
  pay_method   text not null default 'etransfer',
  pay_status   text not null default 'awaiting' check (pay_status in ('awaiting', 'received', 'released', 'refunded')),
  paid_at      timestamptz,
  sent_how     text,
  sent_at      timestamptz,
  qualifying   boolean not null default false
);
create index orders_member on public.orders (member_id, placed_at desc);

create table public.nominations (
  id               uuid primary key default gen_random_uuid(),
  member_id        uuid not null references public.members on delete cascade,
  seq              int not null,
  nominee_name     text not null,
  nominee_email    extensions.citext not null,
  physical         boolean not null default false,
  invitation_code  text not null references public.invitations (code),
  withdrawn        text check (withdrawn in ('unused', 'opened')),
  created_at       timestamptz not null default now()
);

create table public.support_tickets (
  ref         text primary key,
  member_id   uuid references public.members on delete set null,
  user_id     uuid references auth.users on delete set null,
  email       extensions.citext,
  topic       text not null,
  message     text not null check (length(message) <= 4000),
  state       text not null default 'open' check (state in ('open', 'answered', 'closed')),
  created_at  timestamptz not null default now()
);

create table public.audit_log (
  id      bigint generated always as identity primary key,
  at      timestamptz not null default now(),
  actor   uuid,
  action  text not null,
  subject text,
  detail  jsonb not null default '{}'
);
create index audit_at on public.audit_log (at desc);

-- ------------------------------------------------------------------------------------------------ helpers

create function public.is_staff() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.staff s where s.user_id = auth.uid());
$$;

create function public.audit(p_action text, p_subject text default null, p_detail jsonb default '{}')
returns void language sql security definer set search_path = '' as $$
  insert into public.audit_log (actor, action, subject, detail) values (auth.uid(), p_action, p_subject, coalesce(p_detail, '{}'));
$$;

-- eight characters from the alphabet printed on the cards (no 0, O, 1, I)
create function public.random_code(n int default 8) returns text
language plpgsql volatile set search_path = '' as $$
declare a constant text := '23456789ABCDEFGHJKLMNPQRSTUVWXYZ'; b bytea := extensions.gen_random_bytes(n); s text := ''; i int;
begin
  for i in 0 .. n - 1 loop s := s || substr(a, (get_byte(b, i) % 32) + 1, 1); end loop;
  return s;
end $$;

create function public.timeline_add(p_app uuid, p_what text) returns void
language sql security definer set search_path = '' as $$
  update public.applications set timeline = timeline || jsonb_build_array(jsonb_build_object('t', now(), 'what', p_what)) where id = p_app;
$$;

-- ------------------------------------------------------------------------------------------------ sign-up gate
-- Runs inside every auth sign-up. An applicant's sign-up carries the invitation code and the application in its
-- metadata; the application is checked here and written after the user exists. Anything else is refused.

create function public.gate_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
declare inv public.invitations; app jsonb := new.raw_user_meta_data -> 'application'; v_code text := upper(new.raw_user_meta_data ->> 'invitation');
begin
  if exists (select 1 from public.staff s where s.email = new.email and s.user_id is null) then return new; end if;
  if v_code is null or app is null then raise exception 'PR6: sign-up is by invitation only' using errcode = '42501'; end if;
  select * into inv from public.invitations where invitations.code = v_code for update;
  if not found or inv.state <> 'issued' then raise exception 'PR6: this invitation cannot be used' using errcode = '42501'; end if;
  if coalesce(length(trim(app ->> 'name')), 0) < 2 or coalesce(length(trim(app ->> 'inst_name')), 0) < 2
     or coalesce(length(trim(app ->> 'research_use')), 0) < 40 or (app -> 'consents' ->> 'ruo') is distinct from 'true'
     or (app -> 'consents' ->> 'terms') is distinct from 'true' then
    raise exception 'PR6: the application is incomplete' using errcode = '22023';
  end if;
  return new;
end $$;

create function public.after_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
declare app jsonb := new.raw_user_meta_data -> 'application'; v_code text := upper(new.raw_user_meta_data ->> 'invitation'); aid uuid; r text;
begin
  update public.staff set user_id = new.id where email = new.email and user_id is null;
  if found then perform public.audit('staff.account', new.email::text); return new; end if;
  loop
    r := 'A-' || to_char(now(), 'YY') || '-' || lpad((('x' || encode(extensions.gen_random_bytes(3), 'hex'))::bit(24)::int % 1000000)::text, 6, '0');
    exit when not exists (select 1 from public.applications where ref = r);
  end loop;
  insert into public.applications (ref, invitation_code, user_id, name, email, inst_name, inst_type, inst_dept, inst_role, inst_site,
      inst_contact, research_use, interests, keeper_answer, passkey_wanted, consents, email_confirmed_at, timeline)
  values (r, v_code, new.id, trim(app ->> 'name'), new.email, trim(app ->> 'inst_name'), trim(coalesce(app ->> 'inst_type', '')),
      trim(coalesce(app ->> 'inst_dept', '')), trim(coalesce(app ->> 'inst_role', '')), trim(coalesce(app ->> 'inst_site', '')),
      trim(coalesce(app ->> 'inst_contact', '')), trim(app ->> 'research_use'), left(app ->> 'interests', 400), left(app ->> 'keeper_answer', 400),
      coalesce((app ->> 'passkey_wanted')::boolean, false), (app -> 'consents') || jsonb_build_object('at', now()), new.email_confirmed_at,
      jsonb_build_array(jsonb_build_object('t', now(), 'what', 'Application received'), jsonb_build_object('t', now(), 'what', 'Institution verification opened')))
  returning id into aid;
  update public.invitations set state = 'applied', used_by = new.id where invitations.code = v_code;
  -- the application now lives in its table; keep the user's metadata small
  update auth.users set raw_user_meta_data = raw_user_meta_data - 'application' where id = new.id;
  insert into public.audit_log (actor, action, subject, detail) values (new.id, 'application.submitted', r, jsonb_build_object('invitation', v_code));
  return new;
end $$;

-- the auth service writes the sign-up metadata back after the insert; keep the application out of it for good
create function public.strip_application_meta() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.raw_user_meta_data ? 'application' then new.raw_user_meta_data := new.raw_user_meta_data - 'application'; end if;
  return new;
end $$;

create function public.on_user_confirmed() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.applications set email_confirmed_at = new.email_confirmed_at where user_id = new.id;
  return new;
end $$;

create trigger pr6_gate before insert on auth.users for each row execute function public.gate_new_user();
create trigger pr6_after after insert on auth.users for each row execute function public.after_new_user();
create trigger pr6_strip before update of raw_user_meta_data on auth.users for each row execute function public.strip_application_meta();
create trigger pr6_confirmed after update of email_confirmed_at on auth.users for each row
  when (old.email_confirmed_at is distinct from new.email_confirmed_at) execute function public.on_user_confirmed();

-- ------------------------------------------------------------------------------------------------ visitor and applicant

-- Is this code an invitation that can be used? Returns the seal (the holder has the card in their hand) and whether an
-- application already exists for it, in which case the holder has to sign in. Unknown codes and used ones look alike
-- apart from 'used' / 'revoked', which the site explains.
create function public.invitation_check(p_code text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare inv public.invitations; c text := upper(regexp_replace(coalesce(p_code, ''), '[^A-Za-z0-9]', '', 'g'));
begin
  select * into inv from public.invitations where code = c;
  if not found then return jsonb_build_object('ok', false, 'reason', 'unknown'); end if;
  if inv.state = 'revoked' then return jsonb_build_object('ok', false, 'reason', 'revoked'); end if;
  if inv.state = 'accepted' then return jsonb_build_object('ok', false, 'reason', 'used'); end if;
  if inv.state in ('applied', 'approved', 'declined') then return jsonb_build_object('ok', true, 'needsAuth', true, 'code', c); end if;
  return jsonb_build_object('ok', true, 'code', c, 'symbol', inv.symbol);
end $$;

create function public.applicant_update_contact(p_email text) returns void
language plpgsql security definer set search_path = '' as $$
declare a public.applications;
begin
  if p_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'invalid email' using errcode = '22023'; end if;
  update public.applications set contact_email = p_email where user_id = auth.uid() and status = 'review' returning * into a;
  if not found then raise exception 'no open application' using errcode = '42501'; end if;
  perform public.timeline_add(a.id, 'Contact email updated');
  perform public.audit('application.contact', a.ref);
end $$;

-- Accept an offer of membership. Only for the applicant, only once approved, only while the offer is open.
create function public.accept_offer() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare a public.applications; inv public.invitations; n text; m public.members;
begin
  select * into a from public.applications where user_id = auth.uid() for update;
  if not found or a.status <> 'approved' or a.inst_verified_at is null then raise exception 'no offer to accept' using errcode = '42501'; end if;
  if a.offer_until < now() then raise exception 'the offer has lapsed' using errcode = '42501'; end if;
  select * into inv from public.invitations where code = a.invitation_code;
  loop
    n := (100000000 + (('x' || encode(extensions.gen_random_bytes(4), 'hex'))::bit(32)::bigint % 900000000))::text;
    exit when not exists (select 1 from public.members where member_number = n);
  end loop;
  insert into public.members (id, member_number, application_id, name, email, institution, inst_verified_at, lineage, sponsor, passkey_wanted, prefs)
  values (auth.uid(), n, a.id, a.name, a.email,
          jsonb_build_object('name', a.inst_name, 'type', a.inst_type, 'dept', a.inst_dept, 'role', a.inst_role, 'site', a.inst_site, 'ref', a.inst_contact, 'use', a.research_use),
          a.inst_verified_at, inv.symbol, (select id from public.members where id = inv.sponsor), a.passkey_wanted,
          jsonb_build_object('compassConsent', coalesce((a.consents ->> 'compass')::boolean, false)))
  returning * into m;
  update public.applications set status = 'accepted' where id = a.id;
  update public.invitations set state = 'accepted' where code = inv.code;
  perform public.timeline_add(a.id, 'Membership accepted');
  perform public.audit('member.accepted', n);
  return to_jsonb(m);
end $$;

-- ------------------------------------------------------------------------------------------------ member

-- Everything the site needs about the signed-in person, in one call.
create function public.my_record() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare uid uuid := auth.uid(); res jsonb;
begin
  if uid is null then return null; end if;
  select jsonb_build_object(
    'staff', exists (select 1 from public.staff where user_id = uid),
    'application', (select to_jsonb(a) - 'decided_by' from public.applications a where a.user_id = uid),
    'invitation', (select jsonb_build_object('code', i.code, 'symbol', i.symbol, 'state', i.state) from public.invitations i join public.applications a on a.invitation_code = i.code where a.user_id = uid),
    'member', (select to_jsonb(m) from public.members m where m.id = uid and m.rights = 'active'),
    'saved', coalesce((select jsonb_agg(jsonb_build_object('k', s.kind, 'id', s.item_id, 't', s.saved_at) order by s.saved_at) from public.saved_items s where s.member_id = uid), '[]'),
    'orders', coalesce((select jsonb_agg(to_jsonb(o) order by o.placed_at desc) from public.orders o where o.member_id = uid), '[]'),
    'nominations', coalesce((select jsonb_agg(jsonb_build_object('id', 'N-' || n.seq, 'uuid', n.id, 'name', n.nominee_name, 'email', n.nominee_email, 'physical', n.physical, 't', n.created_at,
        'state', case when n.withdrawn = 'unused' then 'revoked-unused' when n.withdrawn = 'opened' then 'revoked' else 'issued' end,
        'inv', i.state) order by n.seq) from public.nominations n join public.invitations i on i.code = n.invitation_code where n.member_id = uid), '[]'),
    'tickets', coalesce((select jsonb_agg(jsonb_build_object('ref', t.ref, 'topic', t.topic, 'message', t.message, 't', t.created_at, 'state', t.state) order by t.created_at desc) from public.support_tickets t where t.user_id = uid), '[]'),
    'pay', (select pay from public.settings where id = 1)
  ) into res;
  return res;
end $$;

-- The member's own state (bag, compass, address, flags) and saved items. Server-held facts are not touched.
create function public.save_my_state(p_prefs jsonb, p_saved jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid();
begin
  if not exists (select 1 from public.members where id = uid and rights = 'active') then raise exception 'not a member' using errcode = '42501'; end if;
  if p_prefs is not null then
    if length(p_prefs::text) > 20000 then raise exception 'too large' using errcode = '22023'; end if;
    update public.members set prefs = p_prefs where id = uid;
  end if;
  if p_saved is not null then
    delete from public.saved_items where member_id = uid;
    insert into public.saved_items (member_id, kind, item_id, saved_at)
    select uid, x ->> 'k', left(x ->> 'id', 64), coalesce(to_timestamp((x ->> 't')::double precision / 1000), now())
    from jsonb_array_elements(p_saved) x where x ->> 'k' in ('record', 'dispatch')
    limit 500 on conflict do nothing;
  end if;
end $$;

-- What an order costs. Same rules as the site's pay.js quote(), from public.settings.
create function public.price_order(p_subtotal numeric, p_prov text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare p jsonb := (select pay from public.settings where id = 1); ship numeric; r jsonb; tname text; rate numeric; tax numeric;
begin
  ship := case when (p -> 'shipping' ->> 'freeOver') is not null and p_subtotal >= (p -> 'shipping' ->> 'freeOver')::numeric then 0 else (p -> 'shipping' ->> 'flat')::numeric end;
  if (p -> 'tax' ->> 'charge')::boolean and coalesce(p_prov, '') <> '' then
    r := coalesce(p -> 'tax' -> 'rates' -> p_prov, p -> 'tax' -> 'other');
    tname := r ->> 0; rate := (r ->> 1)::numeric;
  else tname := 'Tax'; rate := 0; end if;
  tax := round((p_subtotal + ship) * rate, 2);
  return jsonb_build_object('subtotal', round(p_subtotal, 2), 'ship', ship, 'tax', tax,
    'taxName', case when rate > 0 then tname || ' ' || trim(trailing '.' from trim(trailing '0' from (rate * 100)::text)) || '%' else 'Tax' end,
    'total', round(p_subtotal + ship + tax, 2));
end $$;

-- Place an order. Prices, tax and shipping come from the database, never from the browser.
-- p_lines: [{ "id": "PR6-C-0201", "q": "5", "qty": 2 }, ...]   p_address: { line, city, prov, postal, po }
create function public.place_order(p_lines jsonb, p_address jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); m public.members; lines jsonb := '[]'; sub numeric := 0; x jsonb; p public.products; q int; ref text; qt jsonb; o public.orders;
begin
  select * into m from public.members where id = uid and rights = 'active';
  if not found or m.inst_verified_at is null then raise exception 'only members with a verified institution can order' using errcode = '42501'; end if;
  if jsonb_typeof(p_lines) <> 'array' or jsonb_array_length(p_lines) = 0 or jsonb_array_length(p_lines) > 60 then raise exception 'the bag is empty' using errcode = '22023'; end if;
  if coalesce(length(trim(p_address ->> 'line')), 0) < 3 or coalesce(length(trim(p_address ->> 'city')), 0) < 2
     or coalesce(p_address ->> 'postal', '') !~* '^[A-Z][0-9][A-Z] ?[0-9][A-Z][0-9]$' or coalesce(p_address ->> 'prov', '') = '' then
    raise exception 'a Canadian shipping address is needed' using errcode = '22023';
  end if;
  for x in select * from jsonb_array_elements(p_lines) loop
    select * into p from public.products where record_id = x ->> 'id' and size = x ->> 'q' and available;
    if not found then raise exception 'not available: % %', x ->> 'id', x ->> 'q' using errcode = '22023'; end if;
    q := (x ->> 'qty')::int;
    if q is null or q < 1 or q > 9 then raise exception 'quantity must be 1 to 9' using errcode = '22023'; end if;
    lines := lines || jsonb_build_array(jsonb_build_object('id', p.record_id, 'q', p.size, 'u', p.unit, 'name', p.name, 'price', p.price_cad, 'qty', q));
    sub := sub + p.price_cad * q;
  end loop;
  qt := public.price_order(sub, p_address ->> 'prov');
  loop
    ref := 'PR6-' || public.random_code(4) || '-' || public.random_code(4);
    exit when not exists (select 1 from public.orders where id = ref);
  end loop;
  insert into public.orders (id, member_id, lines, subtotal, shipping, tax, tax_name, total, institution, po, ship_to)
  values (ref, uid, lines, (qt ->> 'subtotal')::numeric, (qt ->> 'ship')::numeric, (qt ->> 'tax')::numeric, qt ->> 'taxName', (qt ->> 'total')::numeric,
          m.institution ->> 'name', left(p_address ->> 'po', 80),
          jsonb_build_object('line', left(p_address ->> 'line', 200), 'city', left(p_address ->> 'city', 80), 'prov', p_address ->> 'prov', 'postal', upper(p_address ->> 'postal')))
  returning * into o;
  update public.members set prefs = (prefs - 'cart') || jsonb_build_object('address', o.ship_to || jsonb_build_object('po', o.po)) where id = uid;
  perform public.audit('order.placed', ref, jsonb_build_object('total', o.total));
  return jsonb_build_object('first', not exists (select 1 from public.orders where member_id = uid and id <> ref), 'order', to_jsonb(o));
end $$;

create function public.order_sent(p_id text, p_how text) returns void
language sql security definer set search_path = '' as $$
  update public.orders set sent_how = left(p_how, 20), sent_at = now() where id = p_id and member_id = auth.uid() and sent_at is null;
$$;

create function public.nominate(p_name text, p_email text, p_physical boolean) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); m public.members; c text; s int;
begin
  select * into m from public.members where id = uid and rights = 'active';
  if not found or not m.nominations_open then raise exception 'nominations are not open' using errcode = '42501'; end if;
  if (select count(*) from public.nominations where member_id = uid and withdrawn is distinct from 'unused') >= 5 then raise exception 'no nominations left' using errcode = '42501'; end if;
  if lower(p_email) = lower(m.email::text) or p_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' or length(trim(p_name)) < 2 then raise exception 'check the nominee' using errcode = '22023'; end if;
  loop c := public.random_code(8); exit when not exists (select 1 from public.invitations where code = c); end loop;
  insert into public.invitations (code, symbol, sponsor, note) values (c, (array['ouroboros', 'djed', 'scarab', 'shen'])[1 + floor(random() * 4)::int], uid, 'Nominated by member ' || m.member_number || ': ' || trim(p_name) || ' <' || p_email || '>');
  s := coalesce((select max(seq) from public.nominations where member_id = uid), 0) + 1;
  insert into public.nominations (member_id, seq, nominee_name, nominee_email, physical, invitation_code) values (uid, s, trim(p_name), p_email, coalesce(p_physical, false), c);
  perform public.audit('nomination.issued', m.member_number);
  return jsonb_build_object('id', 'N-' || s, 'name', trim(p_name), 'email', p_email, 'physical', coalesce(p_physical, false), 'state', 'issued', 'inv', 'issued', 't', now());
end $$;

create function public.withdraw_nomination(p_seq int) returns void
language plpgsql security definer set search_path = '' as $$
declare n public.nominations; inv public.invitations;
begin
  select * into n from public.nominations where member_id = auth.uid() and seq = p_seq and withdrawn is null;
  if not found then return; end if;
  select * into inv from public.invitations where code = n.invitation_code;
  if inv.state = 'accepted' then return; end if;
  -- withdrawn before anyone opened it: back to the allowance; once opened it stays counted
  update public.nominations set withdrawn = case when inv.state = 'issued' then 'unused' else 'opened' end where id = n.id;
  update public.invitations set state = 'revoked' where code = inv.code;
  perform public.audit('nomination.revoked', n.id::text);
end $$;

-- Support: open to visitors, applicants and members. A few per hour per address.
create function public.submit_ticket(p_topic text, p_message text, p_email text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); e text := coalesce((select email::text from auth.users where id = uid), p_email); r text;
begin
  if length(coalesce(p_message, '')) < 2 then raise exception 'empty message' using errcode = '22023'; end if;
  if (select count(*) from public.support_tickets where (email = e or (uid is not null and user_id = uid)) and created_at > now() - interval '1 hour') >= 5 then
    raise exception 'too many requests, try again later' using errcode = '54000';
  end if;
  loop r := 'S-' || lpad((floor(random() * 100000))::int::text, 5, '0'); exit when not exists (select 1 from public.support_tickets where ref = r); end loop;
  insert into public.support_tickets (ref, member_id, user_id, email, topic, message)
  values (r, (select id from public.members where id = uid), uid, e, left(p_topic, 80), left(p_message, 4000));
  perform public.audit('support.ticket', r);
  return jsonb_build_object('ref', r, 'topic', left(p_topic, 80), 'message', p_message, 't', now(), 'state', 'open');
end $$;

-- ------------------------------------------------------------------------------------------------ staff

create function public.staff_issue_invitations(p_count int, p_symbol text default null, p_note text default null) returns setof public.invitations
language plpgsql security definer set search_path = '' as $$
declare i int; c text; sym text;
begin
  if not public.is_staff() then raise exception 'staff only' using errcode = '42501'; end if;
  if p_count < 1 or p_count > 200 then raise exception '1 to 200 at a time' using errcode = '22023'; end if;
  for i in 1 .. p_count loop
    loop c := public.random_code(8); exit when not exists (select 1 from public.invitations where code = c); end loop;
    sym := coalesce(p_symbol, (array['ouroboros', 'djed', 'scarab', 'shen'])[1 + floor(random() * 4)::int]);
    return query insert into public.invitations (code, symbol, note, issued_by) values (c, sym, p_note, auth.uid()) returning *;
  end loop;
  perform public.audit('invitations.issued', null, jsonb_build_object('count', p_count, 'note', p_note));
end $$;

create function public.staff_revoke_invitation(p_code text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_staff() then raise exception 'staff only' using errcode = '42501'; end if;
  update public.invitations set state = 'revoked' where code = upper(p_code) and state in ('issued');
  if not found then raise exception 'only an unused invitation can be revoked' using errcode = '22023'; end if;
  perform public.audit('invitation.revoked', upper(p_code));
end $$;

create function public.staff_set_invitation_note(p_code text, p_note text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_staff() then raise exception 'staff only' using errcode = '42501'; end if;
  update public.invitations set note = left(p_note, 400) where code = upper(p_code);
end $$;

-- Approve or decline. Approval verifies the institution and opens a 7-day offer. Fails closed without an institution
-- or before the applicant has confirmed their email.
create function public.staff_decide(p_application uuid, p_decision text, p_note text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare a public.applications;
begin
  if not public.is_staff() then raise exception 'staff only' using errcode = '42501'; end if;
  select * into a from public.applications where id = p_application for update;
  if not found or a.status not in ('review', 'declined') then raise exception 'this application is not open for a decision' using errcode = '22023'; end if;
  if p_decision = 'approved' then
    if coalesce(a.inst_name, '') = '' then raise exception 'no institution on this application' using errcode = '22023'; end if;
    if a.email_confirmed_at is null then raise exception 'the applicant has not confirmed their email yet' using errcode = '22023'; end if;
    update public.applications set status = 'approved', inst_verified_at = now(), decided_at = now(), decided_by = auth.uid(), offer_until = now() + interval '7 days' where id = a.id;
    update public.invitations set state = 'approved' where code = a.invitation_code;
    perform public.timeline_add(a.id, 'Institution verified. Review complete: an offer of membership has been made');
  elsif p_decision = 'declined' then
    update public.applications set status = 'declined', inst_verified_at = null, decided_at = now(), decided_by = auth.uid(), offer_until = null where id = a.id;
    update public.invitations set state = 'declined' where code = a.invitation_code;
    perform public.timeline_add(a.id, 'Review complete: not approved at this time');
  else raise exception 'decision must be approved or declined' using errcode = '22023'; end if;
  if coalesce(p_note, '') <> '' then insert into public.review_notes (application_id, author, body) values (a.id, auth.uid(), p_note); end if;
  perform public.audit('application.' || p_decision, a.ref, jsonb_build_object('note', p_note));
end $$;

create function public.staff_note(p_application uuid, p_body text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_staff() then raise exception 'staff only' using errcode = '42501'; end if;
  insert into public.review_notes (application_id, author, body) values (p_application, auth.uid(), left(p_body, 4000));
end $$;

-- The e-Transfer for this order has arrived. The first paid order is the qualifying one: card and nominations follow.
create function public.staff_mark_paid(p_order text) returns void
language plpgsql security definer set search_path = '' as $$
declare o public.orders; first boolean;
begin
  if not public.is_staff() then raise exception 'staff only' using errcode = '42501'; end if;
  select * into o from public.orders where id = p_order for update;
  if not found or o.pay_status <> 'awaiting' then raise exception 'this order is not awaiting payment' using errcode = '22023'; end if;
  first := not exists (select 1 from public.orders where member_id = o.member_id and id <> o.id and pay_status = 'received');
  update public.orders set pay_status = 'received', paid_at = now(), qualifying = first where id = o.id;
  if first then update public.members set card = 'processing', nominations_open = true where id = o.member_id and card = 'not-issued'; end if;
  perform public.audit('order.paid', o.id, jsonb_build_object('total', o.total, 'qualifying', first));
end $$;

create function public.staff_release_order(p_order text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_staff() then raise exception 'staff only' using errcode = '42501'; end if;
  update public.orders set pay_status = 'released' where id = p_order and pay_status = 'awaiting';
  if not found then raise exception 'only an unpaid order can be released' using errcode = '22023'; end if;
  perform public.audit('order.released', p_order);
end $$;

create function public.staff_advance_order(p_order text, p_tracking text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare o public.orders;
begin
  if not public.is_staff() then raise exception 'staff only' using errcode = '42501'; end if;
  select * into o from public.orders where id = p_order for update;
  if not found or o.pay_status <> 'received' or o.state >= 4 then raise exception 'this order cannot move on' using errcode = '22023'; end if;
  update public.orders set state = state + 1, tracking = coalesce(nullif(p_tracking, ''), tracking) where id = o.id;
  if o.state + 1 = 4 then update public.members set card = 'active' where id = o.member_id and card = 'processing'; end if;
  perform public.audit('order.state', o.id, jsonb_build_object('state', o.state + 1));
end $$;

create function public.staff_set_member_rights(p_member uuid, p_rights text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_staff() then raise exception 'staff only' using errcode = '42501'; end if;
  update public.members set rights = p_rights where id = p_member;
  perform public.audit('member.rights', p_member::text, jsonb_build_object('rights', p_rights));
end $$;

create function public.staff_answer_ticket(p_ref text, p_state text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_staff() then raise exception 'staff only' using errcode = '42501'; end if;
  update public.support_tickets set state = p_state where ref = p_ref;
end $$;

-- ------------------------------------------------------------------------------------------------ row-level security
-- Every table is closed by default. Members and applicants read their own rows; staff read everything. All writes go
-- through the functions above (security definer), so no table grants insert/update/delete to the browser roles.

alter table public.staff enable row level security;
alter table public.invitations enable row level security;
alter table public.applications enable row level security;
alter table public.review_notes enable row level security;
alter table public.members enable row level security;
alter table public.saved_items enable row level security;
alter table public.products enable row level security;
alter table public.settings enable row level security;
alter table public.orders enable row level security;
alter table public.nominations enable row level security;
alter table public.support_tickets enable row level security;
alter table public.audit_log enable row level security;

create policy "staff read staff" on public.staff for select to authenticated using (public.is_staff());
create policy "staff read invitations" on public.invitations for select to authenticated using (public.is_staff());
create policy "own application" on public.applications for select to authenticated using (user_id = auth.uid() or public.is_staff());
create policy "staff notes" on public.review_notes for select to authenticated using (public.is_staff());
create policy "own member record" on public.members for select to authenticated using (id = auth.uid() or public.is_staff());
create policy "own saved" on public.saved_items for select to authenticated using (member_id = auth.uid() or public.is_staff());
create policy "members read prices" on public.products for select to authenticated
  using (public.is_staff() or exists (select 1 from public.members m where m.id = auth.uid() and m.rights = 'active'));
create policy "staff edit prices" on public.products for update to authenticated using (public.is_staff()) with check (public.is_staff());
create policy "staff add prices" on public.products for insert to authenticated with check (public.is_staff());
create policy "read settings" on public.settings for select to authenticated using (true);
create policy "staff edit settings" on public.settings for update to authenticated using (public.is_staff()) with check (public.is_staff());
create policy "own orders" on public.orders for select to authenticated using (member_id = auth.uid() or public.is_staff());
create policy "own nominations" on public.nominations for select to authenticated using (member_id = auth.uid() or public.is_staff());
create policy "own tickets" on public.support_tickets for select to authenticated using (user_id = auth.uid() or public.is_staff());
create policy "staff audit" on public.audit_log for select to authenticated using (public.is_staff());

-- Table privileges: read only for signed-in users (RLS narrows it); nothing for anonymous visitors.
revoke all on all tables in schema public from anon, authenticated;
grant select on all tables in schema public to authenticated;
grant update, insert on public.products to authenticated;
grant update on public.settings to authenticated;

-- Function privileges: closed by default, opened one by one.
revoke execute on all functions in schema public from public, anon, authenticated;
grant execute on function public.invitation_check(text) to anon, authenticated;
grant execute on function public.submit_ticket(text, text, text) to anon, authenticated;
grant execute on function public.is_staff() to authenticated;
grant execute on function public.applicant_update_contact(text), public.accept_offer(), public.my_record(),
  public.save_my_state(jsonb, jsonb), public.place_order(jsonb, jsonb), public.order_sent(text, text),
  public.nominate(text, text, boolean), public.withdraw_nomination(int) to authenticated;
grant execute on function public.staff_issue_invitations(int, text, text), public.staff_revoke_invitation(text), public.staff_set_invitation_note(text, text),
  public.staff_decide(uuid, text, text), public.staff_note(uuid, text), public.staff_mark_paid(text), public.staff_release_order(text),
  public.staff_advance_order(text, text), public.staff_set_member_rights(uuid, text), public.staff_answer_ticket(text, text) to authenticated;
-- the auth service runs the sign-up triggers
grant execute on function public.gate_new_user(), public.after_new_user(), public.on_user_confirmed(), public.strip_application_meta() to supabase_auth_admin;
grant usage on schema public to supabase_auth_admin;

-- ------------------------------------------------------------------------------------------------ verification documents
-- Private bucket. An applicant uploads into a folder named by their user id; only they and staff can read it.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('verification', 'verification', false, 10485760, array['application/pdf', 'image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;

create policy "applicant uploads own documents" on storage.objects for insert to authenticated
  with check (bucket_id = 'verification' and (storage.foldername(name))[1] = auth.uid()::text
              and exists (select 1 from public.applications a where a.user_id = auth.uid() and a.status in ('review', 'declined')));
create policy "applicant and staff read documents" on storage.objects for select to authenticated
  using (bucket_id = 'verification' and ((storage.foldername(name))[1] = auth.uid()::text or public.is_staff()));
create policy "staff remove documents" on storage.objects for delete to authenticated
  using (bucket_id = 'verification' and public.is_staff());
