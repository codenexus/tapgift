# Project log

## 2026-12-23

Built the first Gagcard Worker, D1 schema, Access-protected admin, recipient flow, and printable QR SVG and OpenSCAD card. Verified the reuse flow in local SQLite with a signed Access fixture, built the Worker with Wrangler's dry run, and exported both card colors using a dummy QR. GitHub publication and the live Cloudflare setup are pending repository access and a production hostname.

## 2026-12-25

Added a Workers Builds deployment path that follows the existing CodeNexus site's Git integration. Build settings generate the Wrangler configuration from dashboard variables. The encryption key stays in the Worker runtime secrets. GitHub publication and live setup are pending.

## 2026-12-25

Verified the CodeNexus Cloudflare zone and provisioned its Gagcard D1 database. Added an HTTPS password option for the admin after the account rejected creation of an Access application. Retained Access support for installations that can provision it.

## 2026-12-27

Renamed the project from Gagcard to Tapgift: repository (codenexus/tapgift), package, docs, default Worker and D1 names, download file name and the `TAPGIFT_ADMIN_AUTH` build variable. `configure:build` still honors the old `GAGCARD_ADMIN_AUTH` and accepts optional `WORKER_NAME` and `D1_DATABASE_NAME`, so the existing deployment (Worker and D1 still named `gagcard`) keeps building once those two are set.

## 2026-12-27

Redesigned the interface with one hand-written stylesheet (`src/styles.js`): design tokens, light and dark mode, mobile first, system fonts and inline SVG only, so the strict Content-Security-Policy is unchanged. New admin layout (top bar, card list with status badges, sectioned card editor, confirm before clearing a gift) and a redesigned recipient page. Added optional variables `SITE_NAME`, `ACCENT_COLOR` and `RECIPIENT_TITLE`. The old recipient headline is no longer the default; set `RECIPIENT_TITLE` to keep a custom one. Verified in headless Chromium under the real CSP: no violations, copy button and clear confirmation work. Screenshots in the README are still to do.

## 2026-12-27

Production deploys now run from GitHub: the Worker is connected to `codenexus/tapgift` (Workers Builds, production branch `main`, preview builds off), so merging a PR redeploys. The build variables `WORKER_NAME=gagcard` and `D1_DATABASE_NAME=gagcard` keep the existing Worker and D1 names; `TAPGIFT_ADMIN_AUTH=password` selects password login. First Git-triggered deploy (PR #4, the redesign) verified live: the admin realm changed to "Tapgift admin" and the strict Content-Security-Policy is unchanged. README rewritten around a password-first quick start with Access as an upgrade, plus screenshots made from dummy data.

## 2026-12-27

Polish for the public repository: added `SECURITY.md` (PR #6; private vulnerability reporting enabled on the repo), `CONTRIBUTING.md`, and README links to both. Known gap recorded in the security policy: password login has no rate limiting, so a throttle for failed attempts is the next hardening candidate.

## 2026-12-27

Added sign-in throttling for password mode (`src/throttle.js`): 5 wrong passwords per client in 15 minutes returns 429 with `Retry-After`; success resets the count; first requests without credentials do not count; keys are salted hashes of the client IP; the table `auth_failures` is created by the Worker on first use (no migration), and database errors fail open so the owner cannot be locked out. Tests cover lock, reset, per-client isolation, expiry and fail-open; verified against a local workerd + D1 run. SECURITY.md updated. Not covered: a distributed attacker is limited only by the 32-character password minimum.

## 2026-12-28

Fixed: a trailing slash on admin URLs (`/admin/`, `/admin/<id>/`) showed "Page unavailable". Signed-in admins are now redirected (303) to the canonical path; unauthenticated requests still get the sign-in challenge first. Found when the browser landed on `/admin/` after sign-in.

## 2026-12-28

Admin card page now previews the QR code inline (the policy only allows `data:` images, so the SVG is embedded, not linked) and offers two styles: Standard (unchanged, locked by a hash test because printed cards depend on it) and Invader (error-correction level H, an 11x8 invader in the middle with a 2-module clear border, moves to a larger code when the link is short). Scan-checked with jsQR across 20 links at several sizes and blur levels, and from screenshots of the real previews; Invader needs about 25% more size for the same module size. Not tested: a physical print of the Invader style, or a phone camera. Decoder note: jsQR fails on very large renders (800px+) for both styles, so that is a test-decoder limit.

## 2026-12-28

Added an admin Settings page (`/admin/settings`, linked from a new Cards / Settings nav) to change the accent color: eight presets plus a custom color with a live preview. Stored in a `settings` table the Worker creates on first use (no migration); a saved color beats the `ACCENT_COLOR` variable, reset falls back to it; only `#rrggbb` is accepted, server-side, behind admin sign-in and the same-origin check; reads fail open to the default look. Fixed contrast for unusual colors: links, icons and focus rings use an adaptive shade (`--accent-text`), and the gift card fades lighter under dark text. Verified in headless Chromium under the strict CSP (live preview works, no violations). Not tested: a real phone or a real browser color picker dialog.

## 2026-12-28

Added occasion themes (Christmas, Birthday, Valentine's Day, Halloween, New Year's, Thanksgiving, Anniversary, Congratulations). Each card can pick one in its gift form; the recipient page then uses that theme's colors, headline, prompt and a pixel-art sprite (inline SVG, so the strict CSP is unchanged) before and after the reveal. Themes live in `src/templates.js` (data only; `src/color.js` now holds the shared color helpers). The per-card choice is stored in the existing `settings` table under `theme:<card id>` (no migration); site-wide settings loads exclude those keys. The theme is applied only after the card is confirmed active, so an inactive link is still byte-identical to an unknown one (test plus mutation check); saving without the field keeps the choice, and Classic or clearing the card deletes it. Admin gets a theme gallery on Settings and `/admin/preview/<id>` with sample data. Tests check contrast (4.5:1 button text), sprite shape and uniqueness for every theme. Not verified: a real phone, and copy for the less common holidays is mine, so review the wording. No estate change.

## 2026-12-28

Moved the occasion theme choice out of the gift form into its own **Occasion theme** section on each card page, with a visual picker (Classic plus eight themes). It posts `action=theme`, saves on its own, does not need the revision and never deactivates the card or changes the gift, which fixes the earlier design where changing the look meant re-saving (and deactivating) the card. Settings keeps only the preview gallery, reworded to say the theme is set per card. The theme action still needs admin sign-in and the same-origin check (tested). Test rewritten; mutation check confirms it fails if the theme action is disabled.

## 2026-12-28

Added a light/dark toggle to every page: it starts on the system theme, one click switches to the opposite, and the choice is stored in `localStorage` and wins over later system changes (two states, not three). A nonce'd script in `<head>` applies the saved choice before the stylesheet, so there is no flash; without JavaScript the button stays hidden. Dark tokens are now shared by the media query and a `data-theme` override. Settings is now a cog icon in the admin top bar (with an accessible label and current-page state) beside the toggle. Checked in headless Chromium under the strict CSP: system light, click to dark, reload keeps it, an OS change does not override it, click back to light, recipient page from a dark OS. No CSP violations. Not tested on a real phone.

## 2026-12-28

Replaced the browser's HTTP Basic password prompt with a real sign-in page (`/admin/login`) in password mode. A correct sign-in sets a stateless session cookie (`__Host-tapgift-session`: `v1.<expiry>.<HMAC>`, HMAC keyed from ADMIN_PASSWORD, HttpOnly, Secure, SameSite=Strict, 7 days), so rotating the password signs every session out and nothing is stored. Sign-in and sign-out are same-origin POSTs; failed sign-ins count toward the existing throttle (5 misses then 429, even for the right password); an existing session is never throttled. People without a session are redirected (303) to the sign-in page; HTTP Basic still works for scripts and a wrong Basic password still gets the 401 challenge. Admin top bar has a sign-out button (password mode, cookie session only). Cloudflare Access mode is unchanged and has no login route. Tests cover cookie flags, tampered, expired, far-future and re-keyed tokens, Origin checks, throttling, sign-out and Access mode; six mutations (no signature check, no expiry check, key not tied to the password, weakened cookie flags, no Origin check, failures not counted) each make the suite fail. Existing tests changed: an unauthenticated GET is now a 303 to the sign-in page instead of a 401.

## 2026-12-28

Made the admin feel like an app. (1) Textured background on every page: a soft accent glow and a faint dot grid on `body::before`, fine grain (inline SVG noise) on `body::after`, both fading out toward the bottom, with cards and the top bar still solid so text never sits on the pattern; first attempt was too heavy and was toned down after looking at screenshots. (2) Installable web app: public `/manifest.webmanifest` (name follows `SITE_NAME`, `start_url` `/admin`, standalone, any and maskable icons) and PNG icons at `/icon-192.png`, `/icon-512.png`, `/apple-touch-icon.png` (embedded in `src/icons.js`); only admin and sign-in pages link the manifest, all pages get a tab icon; theme-color for light and dark; safe-area padding for phones. CSP gains `manifest-src 'self'` and `img-src 'self' data:` (same-origin images only: our icons). Verified through Chrome's DevTools protocol against the real Worker code: manifest parses with no errors and Chrome reports no installability errors; full browser flow (sign-in page, wrong password message, sign-in, session survives reload, create card, sign-out) shows no CSP violations. No service worker, so no offline mode. Not tested: an actual install on a phone, or iOS Add to Home Screen. Icons are a fixed indigo gradient and do not follow a custom accent color.

## 2026-12-28

Added the gift-box reveal (`src/giftbox.js`): the recipient prompt is now a gift box (inline SVG in the accent or occasion colors). Tapping it shakes, pops the lid and bow, releases the occasion's pixel art, bursts 24 pieces of confetti, and after about 1.5 s submits the same POST form, so a GET (link scanner, prefetch) still never reveals a gift. The gift then arrives with a pop-in, staggered fields and a second confetti burst. All CSS animation plus one nonce'd script; no fetch, so the CSP is unchanged. Without JavaScript the box is a submit button; with reduce-motion the animations are off, confetti hidden and the form submits at once. The admin theme preview plays the same animation and then shows the sample gift. Prompts now say "Tap the box". Verified with the real Worker in headless Chromium (frames at idle, shake, lid, burst, arrival; reduced motion; no JS; GET does not reveal; preview; no CSP violations). Also fixed a flaky test of mine from the sign-in work: it flipped the last base64 character of a signature, which holds unused bits, so some random passwords produced a token that decodes to the same bytes; it now flips the first character (25 consecutive suite runs pass). Not tested on a real phone: animation smoothness on low-end devices.

## 2026-12-28

Rewrote the README as a complete install guide: how it works, what you need, a Git-connected install and a manual install (both password-first, with the manual path's order fixed to deploy and then set secrets), the Access variant, a configuration reference for every variable and secret, a local-development recipe, operations (updating, password change and recovery, backup with `wrangler d1 export`, the encryption key, removal) and a troubleshooting table. The local-development recipe is new and was followed verbatim in a fresh clone: it needs a git-ignored `wrangler.dev.jsonc` (no `routes`, `PUBLIC_ORIGIN=https://localhost:8787`) and a git-ignored `.dev.vars`, because the Worker only answers on HTTPS for the exact `PUBLIC_ORIGIN`; migration, sign-in and admin all worked. Screenshots regenerated from the real app with dummy data (sign-in page, gift box mid-burst, revealed gift, admin list, card page, settings) as JPEG, since the grain makes PNGs several times larger; old PNGs removed. Not verified: the Cloudflare dashboard click paths (labels change), and the manual install end to end (no deploy was made).

## 2026-12-28

Added `.github/FUNDING.yml` (shows the GitHub Sponsor button, pointing at the maintainer's personal Sponsors listing) and a short Support section in the README. The listing was approved and confirmed through the API before linking. No donation link in the app itself: recipient pages stay free of anything but the gift.

## 2026-12-29

Added `AGENTS.md`, the single instruction file for agents (start-here reading order, the security invariants, secrets rules, the git and release rules, and that merging to `main` redeploys production). It points at `CONTRIBUTING.md` for project rules instead of repeating them, and mentions the maintainer's private estate by name only, with no account details, since this repo is public. While writing it I found the invariant "a GET never reveals a gift" had no test, so added an assertion to the occasion-theme test and proved it with a mutation (GET decrypts and shows the gift: suite fails; restored: 19 pass). Also: the stray `package-lock.json` was a byproduct of the initial `npm install` and is now git-ignored (#18).
