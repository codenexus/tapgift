# Tapgift

A reusable 3D-printed gift card with a permanent QR code. Load a digital gift, put the card in a puzzle box, and let the recipient scan it when they get the joke. One Cloudflare Worker, one D1 database, and Cloudflare Access.

## Deploy with Cloudflare's Git integration

Use the Cloudflare account that owns your chosen domain. The Git integration builds and deploys from the connected GitHub repository.

1. In the Cloudflare dashboard, create a D1 database named `tapgift`. Open its console and run [the initial schema](migrations/0001_cards.sql). Keep the database ID for the build settings.
2. In Cloudflare One, create one self-hosted Access application for both `gift.example.com/admin` and `gift.example.com/admin/*`, substituting your permanent hostname. Allow your administrator identity and use MFA through your login provider.
3. In Workers & Pages, connect your GitHub repository to a Worker named `tapgift`. Choose `main` as the production branch, turn off preview builds, and use these settings.

   | Setting | Value |
   |---|---|
   | Build command | `npm run configure:build` |
   | Deploy command | `npm run deploy -- --config wrangler.build.jsonc` |
   | Build variable `PUBLIC_ORIGIN` | Permanent HTTPS origin without a trailing slash |
   | Build variable `D1_DATABASE_ID` | ID of the new database |
   | Build variable `ACCESS_ISSUER` | HTTPS Access team origin without a trailing slash |
   | Build variable `ACCESS_AUD` | Access application audience |
| Build variable `WORKER_NAME` (optional) | Worker name, if you did not name it `tapgift` |
| Build variable `D1_DATABASE_NAME` (optional) | D1 database name, if you did not name it `tapgift` |
| Build variables `SITE_NAME`, `ACCENT_COLOR`, `RECIPIENT_TITLE` (optional) | Look and feel, see [Customize the look](#customize-the-look) |

4. In the Worker runtime settings, add `GIFT_KEY` as a **secret**. Use a 32-byte base64 key generated locally with `openssl rand -base64 32` and keep a copy in your password manager.
5. Bypass custom Cloudflare cache rules for the gift hostname and exclude it from analytics exports or request logs that collect full URLs. Verify sign-in and gift reveal with dummy data before loading a real gift.

If Access is unavailable, set the build variable `TAPGIFT_ADMIN_AUTH=password` and skip the Access application and its two build variables. Add a Worker runtime secret named `ADMIN_PASSWORD` using a random value from `openssl rand -hex 32`. The browser prompts for the username `admin` and that password over HTTPS. Remove the runtime secret when switching back to Access.

## Deploy manually

Use Node.js 24 or later, a Cloudflare account and a domain in that account. Choose the final HTTPS hostname before making any cards.

1. Clone the repository and run `npm install`.
2. Run `npx wrangler whoami` to verify the intended Cloudflare account. Run `npx wrangler d1 create tapgift` in that account.
3. Copy `wrangler.example.jsonc` to `wrangler.jsonc`. Set the returned D1 database ID, the route hostname and the matching `PUBLIC_ORIGIN` without a trailing slash. Leave previews, workers.dev and observability disabled.
4. In Cloudflare One, create one self-hosted Access application for both `gift.example.com/admin` and `gift.example.com/admin/*`. Allow only your administrator identity and use MFA through your login provider. Copy the application audience into `ACCESS_AUD` and set `ACCESS_ISSUER` to your HTTPS team domain without a trailing slash. The Worker verifies the signed Access assertion for each admin request.
5. Disable caching for the gift hostname in any custom Cloudflare cache rules, and exclude it from request logs or analytics exports that collect full URLs. The app sets no-store headers and uses no analytics.
6. Apply the schema, deploy, and set a permanent encryption secret. Save the key separately in a password manager. Losing it makes saved gifts unreadable.

   ```sh
   npx wrangler d1 migrations apply tapgift --remote
   npm run deploy
   npx wrangler secret put GIFT_KEY
   ```

   When prompted for the secret, paste a 32-byte base64 key generated locally with `openssl rand -base64 32`.

7. With dummy data, verify a signed-out browser prompts for Access on both admin paths and a signed-in browser can create and activate a card. Check that the recipient URL works signed out, reveals only after pressing **Reveal gift**, and stops revealing after deactivation. Test the SVG on the final hostname before printing.

For password authentication with a manual deployment, omit `ACCESS_AUD` and `ACCESS_ISSUER` and set the `ADMIN_PASSWORD` secret after deploying.

## Use and reuse a card

Open `/admin`, create a labeled physical card, and download its SVG. Enter the retailer, value with currency, gift number or code, and HTTPS redemption link. You can add a PIN, a message, and a small image. Save, then activate. Deactivate to hide the gift temporarily or clear to remove the gift fields and deactivate it. Saving edits deactivates the card so you can check them before publishing.

Treat a card URL, the downloaded SVG, and any 3D files containing it as credentials. Anyone who saved a link can reveal future gifts on the same physical card. Reuse a card among trusted recipients. Someone who already copied a retailer code may still redeem it. D1 Time Travel can retain older encrypted gifts in database history.

## Print the card

The model in [print/card.scad](print/card.scad) measures 85.60 × 53.98 × 0.76 mm with a 3.18 mm corner radius. Save the admin SVG as `print/tapgift-qr.svg` or set `qr_file` to its location in OpenSCAD. The SVG uses millimetres and a four-module quiet zone. The transparent margin takes its color from the white card.

Export the white and black parts from OpenSCAD using the `part` parameter. Import the two STLs together as one multi-part object in Bambu Studio and assign white and black filament. Check the QR and front inlays in the sliced view, including the first layer. The model fits a 36 mm black QR area plus the white margin; a short hostname gives larger individual modules. Print one sample on the A1 and scan it with two phones before printing a batch. Keep exported files containing production QR codes private.

## Check locally

Run `npm test` with Node.js 24 or later to exercise the card lifecycle with local SQLite, a signed fixture for Access, and dummy gift data.

## Customize the look

The interface is one hand-written stylesheet ([src/styles.js](src/styles.js)) with no external fonts, scripts or CDN, so it works with the strict Content-Security-Policy. It follows the visitor's light or dark setting and works on phones first.

Three optional Worker variables change the look without editing code. Set them as plain variables (not secrets) in `wrangler.jsonc`, or as build variables with the Git integration:

| Variable | Effect | Default |
|---|---|---|
| `SITE_NAME` | Name shown in the admin header (up to 40 characters) | `Tapgift` |
| `ACCENT_COLOR` | Buttons, links and the gift card, as `#rrggbb`. Text color adjusts for contrast. | `#5b5bd6` |
| `RECIPIENT_TITLE` | Headline on the recipient page (up to 80 characters) | `You have a gift` |

For deeper changes, edit the tokens at the top of `src/styles.js`. The recipient page never shows the site name.
