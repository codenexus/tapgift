# Security policy

Tapgift stores gift card numbers and PINs, so please report problems privately.

## Reporting a vulnerability

Use GitHub's private reporting: open the repository's **Security** tab and choose **Report a vulnerability**. Please do not open a public issue or pull request for a security problem, and do not include real gift codes or PINs in a report.

This is a small, volunteer-maintained project. Reports are read on a best-effort basis and there is no guaranteed response time. Include the version or commit, the steps to reproduce, and what an attacker could do.

## Supported versions

Only the latest commit on `main` is supported. The project has no tagged releases yet.

## What the project does to protect gifts

- **Encrypted at rest.** Each gift is encrypted with AES-256-GCM before it is saved in D1, using the `GIFT_KEY` Worker secret. A fresh random IV is used per save, and the card ID is bound to the ciphertext, so a stored gift cannot be moved to a different card.
- **Unguessable links.** Each card ID is 128 random bits. A recipient page shows nothing until the visitor presses **Reveal gift**, which is a `POST`. Inactive cards and unknown IDs return the same "gift unavailable" page.
- **Admin sign-in.** Either Cloudflare Access (the Worker verifies the signed assertion: RS256 signature, issuer, audience, expiry, not-before and token type) or a sign-in form for the `ADMIN_PASSWORD` secret, which must be at least 32 characters and is compared using SHA-256 digests, with repeated failures throttled (see below). A correct sign-in sets a stateless session cookie (`__Host-` prefix, `HttpOnly`, `Secure`, `SameSite=Strict`, 7 days) holding an expiry and an HMAC keyed from the password, so changing `ADMIN_PASSWORD` signs every session out; sign-in and sign-out are same-origin POSTs. HTTP Basic with the same password still works for scripts. Admin form posts must come from the site's own origin.
- **Strict browser policy.** `default-src 'none'` with nonce-only styles and scripts, no framing, no referrer on recipient pages, `no-store` caching, and `noindex` on every response. The pages load no external fonts, scripts or images (images are limited to the site's own icons and inline data), and the app has no analytics. The web-app manifest and icons are public and contain only the app name and artwork.
- **Settings are validated.** The admin Settings page accepts only a `#rrggbb` color, checked on the server, so nothing else can reach the stylesheet. It uses the same sign-in, throttle and same-origin check as every other admin form.
- **Constrained input.** Forms are size-limited. Images are limited to 256 KiB, identified by their file signature (PNG, JPEG or WebP), and stored inside the encrypted gift. Redemption links must be HTTPS.

## Known limits

These are design trade-offs, not hidden bugs. Please factor them into how you deploy.

- **The link is a bearer credential.** Anyone who has a card's URL, its QR code, the downloaded SVG, or a 3D file containing the code can reveal the gift while the card is active. Reuse a card only among people you trust.
- **A revealed code can be copied.** Clearing a card removes the gift from the app, but it cannot stop someone who already copied the code from redeeming it.
- **Old data may linger.** D1 Time Travel can keep earlier encrypted versions of a card in database history.
- **Password mode throttles by client, not globally.** After 5 wrong passwords from one address within 15 minutes, `/admin` answers `429` for the rest of that window, even for the correct password. The counter lives in a small D1 table that the Worker creates, and keys are salted hashes of the address, not the address itself. A global lockout would let anyone lock the owner out, so an attacker spread across many addresses is limited only by the 32-character minimum password. Prefer Cloudflare Access, and consider a Cloudflare rate-limiting rule for `/admin`.
- **No key rotation tool.** Losing `GIFT_KEY` makes saved gifts unreadable. Changing it makes existing gifts unreadable until they are entered again.
- **One administrator, no audit log.** The app does not record who changed a card or when.
- **Not independently audited.** The code has automated tests but has not had a third-party security review.

## Operator checklist

- Generate `GIFT_KEY` and `ADMIN_PASSWORD` with the commands in the README and keep copies in a password manager.
- Prefer Cloudflare Access with MFA over a shared password.
- Bypass custom Cloudflare cache rules for the gift hostname, and exclude it from request logs and analytics exports that record full URLs.
- Keep `wrangler.jsonc`, `.dev.vars*`, `.env*`, exported QR SVGs and 3D print files out of version control and out of public places. The repository's `.gitignore` already excludes these.
- Test with dummy data before loading a real gift.
