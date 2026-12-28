# Tapgift

A reusable 3D-printed gift card with a permanent QR code. Load a digital gift, put the card in a puzzle box or a greeting card, and let the recipient scan it to reveal the gift. One Cloudflare Worker, one D1 database, no analytics, and no external scripts or fonts.

<p align="center">
  <img src="docs/screenshots/recipient.png" alt="Recipient page showing a gift card with a copy button for the code and PIN" width="240">
  <img src="docs/screenshots/admin-list.png" alt="Admin list of physical cards with Active, Inactive and Empty badges" width="400">
</p>
<p align="center">
  <img src="docs/screenshots/admin-card.png" alt="Admin card editor with gift details and card status actions" width="500">
</p>

## Quick start

You need a Cloudflare account, a domain in that account, and your own GitHub copy of this repository (fork it or use it as a template). This path deploys from GitHub, so every merge to `main` redeploys. It protects the admin with a password. To use single sign-on instead, see [Use Cloudflare Access instead](#use-cloudflare-access-instead).

1. **Create the database.** In the Cloudflare dashboard, create a D1 database named `tapgift`. Open its console and run the SQL in [migrations/0001_cards.sql](migrations/0001_cards.sql). Copy the database ID.
2. **Connect the repository.** In Workers & Pages, create a Worker named `tapgift` from your GitHub repository (or connect it under the Worker's Settings, then Builds). Use `main` as the production branch and turn off preview builds. Set:

   | Setting | Value |
   |---|---|
   | Build command | `npm run configure:build` |
   | Deploy command | `npm run deploy -- --config wrangler.build.jsonc` |

   Add these build variables (none are secret):

   | Build variable | Value |
   |---|---|
   | `PUBLIC_ORIGIN` | Your permanent HTTPS origin without a trailing slash, for example `https://gift.example.com` |
   | `D1_DATABASE_ID` | The database ID from step 1 |
   | `TAPGIFT_ADMIN_AUTH` | `password` |

3. **Deploy once.** Push a commit to `main`, or retry the build in the dashboard. The first deploy creates the Worker and attaches your hostname.
4. **Add two secrets.** In the Worker's runtime settings, add these as **secrets** (not plain variables):
   - `GIFT_KEY`: a 32-byte base64 key from `openssl rand -base64 32`. Keep a copy in your password manager. Losing it makes saved gifts unreadable.
   - `ADMIN_PASSWORD`: a random value from `openssl rand -hex 32`. Keep a copy too.
5. **Check it.** Open `/admin` on your hostname. You get a sign-in page: username `admin` and your `ADMIN_PASSWORD`. You stay signed in for 7 days on that browser, and the sign-out button in the top bar ends the session. Create a card, load a dummy gift, activate it and scan the QR code on your phone before using a real gift.
6. **Tidy up.** Bypass custom Cloudflare cache rules for the gift hostname and exclude it from analytics exports or request logs that collect full URLs. The app sets no-store headers and uses no analytics.

After setup, change anything by opening a pull request and merging it to `main`. Cloudflare builds and deploys it.

### Optional build variables

| Build variable | Effect |
|---|---|
| `WORKER_NAME`, `D1_DATABASE_NAME` | Use these if you named the Worker or database something other than `tapgift`. |
| `SITE_NAME`, `ACCENT_COLOR`, `RECIPIENT_TITLE` | Look and feel. See [Customize the look](#customize-the-look). |

## Use Cloudflare Access instead

Access gives you single sign-on with MFA and no shared password.

1. In Cloudflare One, create one self-hosted Access application for both `gift.example.com/admin` and `gift.example.com/admin/*`, substituting your hostname. Allow only your administrator identity and use MFA through your login provider.
2. Replace the `TAPGIFT_ADMIN_AUTH` build variable with two others: `ACCESS_ISSUER` (your HTTPS Access team origin without a trailing slash) and `ACCESS_AUD` (the application audience).
3. Remove the `ADMIN_PASSWORD` secret from the Worker. The Worker verifies the signed Access assertion on each admin request.

## Deploy manually (without Git integration)

Prefer to deploy from your own machine? Use Node.js 24 or later, a Cloudflare account and a domain in that account. Choose the final HTTPS hostname before making any cards.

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

Open `/admin`, create a labeled physical card, and preview its QR code on the card page. Scan the preview with your phone before you print. Two styles are available, each with its own SVG download: **Standard**, and **Invader**, which puts an 8-bit space invader in the middle. Both encode the same link, so you can switch styles without changing what the card does. Enter the retailer, value with currency, gift number or code, and HTTPS redemption link. You can add a PIN, a message, and a small image. Save, then activate. Deactivate to hide the gift temporarily or clear to remove the gift fields and deactivate it. Saving edits deactivates the card so you can check them before publishing.

Treat a card URL, the downloaded SVG, and any 3D files containing it as credentials. Anyone who saved a link can reveal future gifts on the same physical card. Reuse a card among trusted recipients. Someone who already copied a retailer code may still redeem it. D1 Time Travel can retain older encrypted gifts in database history.

## Print the card

The model in [print/card.scad](print/card.scad) measures 85.60 × 53.98 × 0.76 mm with a 3.18 mm corner radius. Save the Standard SVG as `print/tapgift-qr.svg` or set `qr_file` to its location in OpenSCAD. The Invader SVG uses the same format and also loads, but it is a denser code (41 × 41 modules or more instead of 33 × 33 for a typical link) so print it about 25% larger and scan a test print first. I have not test-printed the Invader style. The SVG uses millimetres and a four-module quiet zone. The transparent margin takes its color from the white card.

Export the white and black parts from OpenSCAD using the `part` parameter. Import the two STLs together as one multi-part object in Bambu Studio and assign white and black filament. Check the QR and front inlays in the sliced view, including the first layer. The model fits a 36 mm black QR area plus the white margin; a short hostname gives larger individual modules. Print one sample on the A1 and scan it with two phones before printing a batch. Keep exported files containing production QR codes private.

## Check locally

Run `npm test` with Node.js 24 or later to exercise the card lifecycle with local SQLite, a signed fixture for Access, and dummy gift data.

## Customize the look

The interface is one hand-written stylesheet ([src/styles.js](src/styles.js)) with no external fonts, scripts or CDN, so it works with the strict Content-Security-Policy. It follows the visitor's light or dark setting and works on phones first.

**Change the accent color from the admin.** Open **Settings** in the admin top bar. Pick one of eight presets (applied at once) or any custom color. The page previews a custom color as you choose, and nothing changes for visitors until you save. A color saved there wins over `ACCENT_COLOR` below, and **Reset to default** removes it. Saved settings live in a small `settings` table that the Worker creates in your D1 database on first use, so there is nothing to migrate.

**Install it as an app.** The admin is a web app: on a phone, use your browser's **Add to Home Screen** (or **Install** in Chrome and Edge on a computer) and it opens in its own window with no browser bar. The icon is a fixed gift glyph on indigo, and the app name follows `SITE_NAME`. It needs the network (nothing is cached offline), and recipient pages are never offered for installation.

**The reveal.** The recipient sees a gift box in your accent color (or the occasion's colors). Tapping it shakes, pops the lid, releases the occasion's pixel art and a burst of confetti, then shows the gift card. It is pure CSS animation, so it works under the strict policy and loads nothing extra. The reveal itself is still a form POST, so a link preview or scanner that only fetches the link never opens a gift. With JavaScript off, or with the visitor's "reduce motion" setting on, the box is a plain button and the gift appears at once. Use **Preview** on the Settings page to watch it with sample data.

**Light and dark.** Every page starts on the visitor's system setting. A small sun/moon button (top right) switches to the opposite with one click, and that choice is remembered in the browser even if the system setting changes later. Without JavaScript the button is hidden and the page keeps following the system. Admin **Settings** is the cog icon in the top bar.

**Give a card an occasion.** Open a card and use its **Occasion theme** section to pick Classic or one of Christmas, Birthday, Valentine's Day, Halloween, New Year's, Thanksgiving, Anniversary or Congratulations. It saves on its own: it never deactivates the card or touches the gift. The recipient then sees that theme's colors, headline and a small pixel-art icon, both before and after they press the button; cards without one keep your accent color. **Settings** has a gallery with a **Preview** for each theme that uses sample data, so you can judge it without a real gift; the choice itself is always made on the card. The choice is stored per card, is not secret, and only shows while the card is active, so an inactive link still looks exactly like an unknown one. Saving the gift keeps the choice, and clearing the card removes it. A theme overrides `RECIPIENT_TITLE` and the accent color on that card's pages only.

To add your own, copy an entry in [src/templates.js](src/templates.js): an id, two colors, a headline, a prompt and a pixel-art sprite drawn with `#` and `.`. The tests check that every theme has readable text contrast, a rectangular sprite and a unique id.

Three optional Worker variables also change the look without editing code. Set them as plain variables (not secrets) in `wrangler.jsonc`, or as build variables with the Git integration:

| Variable | Effect | Default |
|---|---|---|
| `SITE_NAME` | Name shown in the admin header (up to 40 characters) | `Tapgift` |
| `ACCENT_COLOR` | Buttons, links and the gift card, as `#rrggbb`. Text color adjusts for contrast. A color saved on the Settings page takes precedence. | `#5b5bd6` |
| `RECIPIENT_TITLE` | Headline on the recipient page (up to 80 characters) | `You have a gift` |

For deeper changes, edit the tokens at the top of `src/styles.js`. The recipient page never shows the site name.

## Security and contributing

Tapgift stores gift codes, so read [SECURITY.md](SECURITY.md) for what it protects, its known limits and how to report a vulnerability privately. Contributions are welcome; see [CONTRIBUTING.md](CONTRIBUTING.md).
