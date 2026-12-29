# Tapgift: agent instructions

Single instruction file for Claude Code, Codex and any other agent. There is no `CLAUDE.md`, and one must not be added: it would make Claude ignore this file.

## Start here

1. Read `PROJECT_LOG.md` (newest entry last), then `CONTRIBUTING.md` (project rules) and `SECURITY.md` (what the app protects).
2. The maintainer's private estate file (private repo `codenexus/estate`, cloned at `~/projects/codenexus-estate`) records how this project is deployed and which accounts it uses. Read it before anything that touches deploys, Cloudflare, secrets or releases. If it disagrees with this repo, say so; do not pick a side silently. Never copy account IDs, tokens or estate details into this public repo.
3. Check `git status`, the branch and stashes before changing anything.

## Project

A Cloudflare Worker (plain ES modules, no build step) with one D1 database. The only runtime dependency is `qrcode`. Node.js 24 or later is needed locally.

```bash
npm test                      # the whole test suite (node --test)
npm run dev -- --config wrangler.dev.jsonc --local-protocol https   # local server, see README "Run it locally"
```

Code lives in `src/` (`worker.js` routes, `pages.js` HTML, `styles.js` the one stylesheet, `giftbox.js` the reveal animation, `templates.js` occasion themes, `security.js` crypto and sessions, `throttle.js`, `settings.js`, `qr.js`). Tests are in `test/worker.test.js`.

## Invariants (do not weaken; the suite covers them, except the logging rule)

- **A GET never reveals a gift.** Revealing is a form POST after the box animation, so link scanners and prefetch cannot open a gift.
- **An inactive or empty card must look exactly like an unknown link**, including colors and theme. Apply per-card themes only after the card is confirmed active.
- **Strict CSP on every response:** nonce-only styles and scripts, no inline `style` attributes, no external assets, no `fetch`. New visuals are CSS and inline SVG.
- **Admin writes need the same-origin check.** Sign-in throttling and session cookie flags (`__Host-`, `HttpOnly`, `Secure`, `SameSite=Strict`) stay as they are. Rotating `ADMIN_PASSWORD` signs every session out; keep it that way.
- **The Standard QR output is locked by a hash test.** Changing it breaks cards people have already printed. Do not touch it without being asked.
- **No gift data in logs, errors, tests or screenshots.** Use obviously fake data.

When you add or change security behavior, add a test and prove it with a mutation check: break the behavior on purpose, confirm the suite fails, restore it.

## Secrets and files

Never read, print, commit or paste `.envrc`, `.env*`, `.dev.vars*` or `wrangler.jsonc`. Production secrets (`GIFT_KEY`, `ADMIN_PASSWORD`) live in Cloudflare and the owner's password manager, never in the repo.

## Git and releases

- Commits carry the human author's identity only: no `Co-Authored-By` or other AI attribution lines in commits or PR descriptions.
- Work on a branch and open a PR. **Never merge**: the owner merges.
- **Merging to `main` redeploys production** through Cloudflare Workers Builds. Before any deploy or secret change, confirm which Cloudflare account the tool is using; the normal path is a merge, not a laptop deploy.
- After a merge, verify the live site with `curl` against the production URL named in the estate. Never claim something is deployed without checking.
- Append a short dated entry to `PROJECT_LOG.md` after meaningful work, and update the README when setup, settings or behavior change.
