# Hosting on Cloudflare Pages

The site moves off GitHub Pages (Pages terms disallow e-commerce and need a public repo).

## Cloudflare Pages project
- Connect to Git: heckermonn/nzt-00, production branch `main`.
- Framework preset: None. Build command `npm run build`. Output directory `dist`.
- Node comes from `.node-version` (22).
- Branch control: preview deployments **None** (otherwise every unmerged branch gets a public preview address).

## Files that drive it
- `public/_redirects`: `/` goes to `/p4ce/v18/`; old `/nzt-00/...` addresses go to the same path without `/nzt-00`.
- `public/_headers`: noindex on every page, basic security headers, one-day cache on assets.
- Cloudflare serves `admin.html` as `/p4ce/v18/admin` (the `.html` address redirects there).

## Supabase (PR6 Canada) after the move
Authentication > URL Configuration:
- Site URL: `https://<project>.pages.dev/p4ce/v18/` (or the custom domain).
- Redirect URLs: add `https://<project>.pages.dev/p4ce/v18/**` (and the custom domain's). Keep the GitHub one until GitHub Pages is off.

## Switch-off (only after the new address is confirmed working)
1. Settings > Pages: unpublish / set source to none.
2. Delete `.github/workflows/pages.yml` and the `gh-pages` branch.
3. Settings > General > Danger zone: make the repo private. Cloudflare keeps deploying (its GitHub app has access).
