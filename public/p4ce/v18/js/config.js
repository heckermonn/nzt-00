// PR6 / Institute: where the member database lives.
//
// Leave url empty and the site runs as the prototype: everything stays in this browser (js/store.js).
// Fill both in and members, applications, saved items and orders live in Supabase (supabase/ in the repository).
//
// The key here is the project's PUBLISHABLE key (Supabase: Project Settings > API Keys; older projects call it the
// "anon public" key). It is meant to be public: row-level security in the database decides what it can reach.
// Never put the secret / service_role key in this file or anywhere in the site.
//
// Add ?local to the address to try the prototype even when a project is set.

export const SUPABASE = {
  url: '',    // e.g. 'https://abcdefghijklmnop.supabase.co'
  key: '',    // e.g. 'sb_publishable_...'
};
