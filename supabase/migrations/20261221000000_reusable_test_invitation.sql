-- A reusable invitation for testing the door and the application again and again.
-- A reusable code always stays 'issued' (only revoking it sticks), so every sign-up can use it.
-- Ordinary codes are unchanged: still one application each, enforced by their state.

alter table public.invitations add column reusable boolean not null default false;
comment on column public.invitations.reusable is 'Test codes only: never used up. Revoke the code to switch it off.';

-- several applications may now point at the same (reusable) code
alter table public.applications drop constraint applications_invitation_code_key;

create function public.keep_reusable_issued() returns trigger
language plpgsql set search_path = '' as $$
begin
  if old.reusable and new.state <> 'revoked' then new.state := 'issued'; new.used_by := null; end if;
  return new;
end $$;
create trigger pr6_keep_reusable before update on public.invitations for each row execute function public.keep_reusable_issued();

-- The sign-up gate and invitation_check need no change: a reusable code is always 'issued'.

insert into public.invitations (code, symbol, note, reusable)
values ('PR6TESTS', 'ouroboros', 'Reusable test code (never used up). Revoke it to switch it off.', true)
on conflict (code) do nothing;
