# Tapgift

A reusable 3D-printed gift card with a permanent QR code. Load a digital gift, put the card in a puzzle box or a greeting card, and let the recipient scan it and tap a gift box to reveal the gift. One Cloudflare Worker, one D1 database, no analytics, and no external scripts or fonts. You run your own copy, and only you can see your gifts.

<p align="center">
  <img src="docs/screenshots/reveal.jpg" alt="Phone showing a gift box with its lid flying off, a pixel-art Christmas tree rising out and confetti" width="240">
  <img src="docs/screenshots/recipient.jpg" alt="Phone showing the revealed gift card with a copy button for the code and PIN" width="240">
</p>
<p align="center">
  <img src="docs/screenshots/login.jpg" alt="Sign-in page" width="330">
  <img src="docs/screenshots/admin-list.jpg" alt="Admin list of physical cards with Active, Inactive and Empty badges" width="330">
</p>
<p align="center">
  <img src="docs/screenshots/admin-card.jpg" alt="Card page with a QR preview, occasion theme picker and gift details" width="330">
  <img src="docs/screenshots/settings.jpg" alt="Settings page with accent colors and occasion themes" width="330">
</p>

## How it works

1. You create a card in the admin. It gets a permanent, unguessable link and a QR code to print on the physical card.
2. You enter a digital gift (a retailer, value, code and optional PIN) and activate the card. The gift is encrypted before it is stored.
3. The recipient scans the QR code, sees a gift box, and taps it. Only that tap (a form POST) decrypts and shows the gift, so a link preview or scanner never opens it.
4. When the gift has been used, you clear it and load a new one. The QR code never changes, so the same physical card works again.

Features: AES-256-GCM encrypted gifts, a password sign-in page or Cloudflare Access single sign-on, sign-in throttling, an installable admin web app, light and dark themes, eight occasion themes (Christmas, birthday and more) chosen per card, a gift-box reveal animation, QR codes you can preview and download as SVG (including an 8-bit invader style), and a 3D-print model for the card. See [SECURITY.md](SECURITY.md) for what it protects and its limits.

## What you need

| You need | Why |
|---|---|
| A Cloudflare account | Hosts the Worker and the D1 database |
| A domain whose DNS is in that Cloudflare account | The Worker is served from your own hostname such as `gift.example.com`. `workers.dev` is turned off on purpose |
| A GitHub account (Git-connected install) | Cloudflare builds and deploys from your copy of this repository |
| Node.js 24 or later (manual install, local development, tests) | The code uses newer standard library features. Not needed on your machine for the Git-connected install |
| `openssl` (or any way to make random values) | To generate the two secrets |

Check Cloudflare's current plan limits and pricing for Workers and D1 before you rely on this. A small personal deployment uses one Worker and one database.

Pick your hostname before you print any cards. The QR codes contain it, so changing it later means reprinting.

## Install

There are two ways to deploy. Both end with the same app.

- **Git-connected (recommended).** Cloudflare builds from your GitHub copy, so every merge to `main` redeploys. Nothing to install on your computer.
- **Manual.** You deploy from your own machine with Wrangler.

Both protect the admin with a password. To use single sign-on instead, see [Use Cloudflare Access instead](#use-cloudflare-access-instead).

### Git-connected install

You need your own GitHub copy of this repository (fork it or use it as a template).

1. **Create the database.** In the Cloudflare dashboard, open the D1 section and create a database named `tapgift`. Open its console and run the SQL in [migrations/0001_cards.sql](migrations/0001_cards.sql). Copy the database ID.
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
   - `ADMIN_PASSWORD`: a random value from `openssl rand -hex 32`. It must be at least 32 characters; shorter values are refused at sign-in. Keep a copy too.
5. **Check it.** Open `/admin` on your hostname. You get a sign-in page: username `admin` and your `ADMIN_PASSWORD`. You stay signed in for 7 days on that browser, and the sign-out button in the top bar ends the session. Create a card, load a dummy gift, activate it and scan the QR code on your phone before using a real gift.
6. **Tidy up.** Bypass custom Cloudflare cache rules for the gift hostname and exclude it from analytics exports or request logs that collect full URLs. The app sets no-store headers and uses no analytics.

After setup, change anything by opening a pull request and merging it to `main`. Cloudflare builds and deploys it.

The build step writes `wrangler.build.jsonc` from [wrangler.example.jsonc](wrangler.example.jsonc) and your build variables, and stops with a clear message if one is missing or malformed.

### Manual install

Use Node.js 24 or later. Choose the final HTTPS hostname before making any cards.

1. Clone the repository and run `npm install`.
2. Run `npx wrangler whoami` to verify the intended Cloudflare account, then `npx wrangler d1 create tapgift` in that account. Copy the database ID it prints.
3. Copy `wrangler.example.jsonc` to `wrangler.jsonc` (it is git-ignored). Set the database ID, the route hostname under `routes`, and `PUBLIC_ORIGIN` to the matching `https://` origin without a trailing slash. Delete the two `ACCESS_` lines from `vars` if you are using a password. Leave previews, `workers_dev` and observability disabled.
4. Apply the schema and deploy:

   ```sh
   npx wrangler d1 migrations apply tapgift --remote
   npm run deploy
   ```

5. Create the two secrets. Generate each value locally and save it in a password manager first. Wrangler asks you to paste each one:

   ```sh
   openssl rand -base64 32      # paste as GIFT_KEY
   openssl rand -hex 32         # paste as ADMIN_PASSWORD
   npx wrangler secret put GIFT_KEY
   npx wrangler secret put ADMIN_PASSWORD
   ```

   Until both exist the site cannot sign you in or decrypt gifts.
6. Disable caching for the gift hostname in any custom Cloudflare cache rules, and exclude it from request logs or analytics exports that collect full URLs. The app sets no-store headers and uses no analytics.
7. With dummy data, open `/admin` and sign in. Create and activate a card, then check that the recipient link works signed out, reveals only after you tap the gift box, and stops revealing after you deactivate the card. Test the QR SVG on the final hostname before printing.

## Use Cloudflare Access instead

Access gives you single sign-on with MFA and no shared password. It replaces the sign-in page: the Worker verifies the signed Access assertion on each admin request.

1. In Cloudflare One, create one self-hosted Access application for both `gift.example.com/admin` and `gift.example.com/admin/*`, substituting your hostname. Allow only your administrator identity and use MFA through your login provider.
2. Set two values instead of the password ones. In the Git-connected install, remove the `TAPGIFT_ADMIN_AUTH` build variable and add `ACCESS_ISSUER` (your HTTPS Access team origin, such as `https://your-team.cloudflareaccess.com`, without a trailing slash) and `ACCESS_AUD` (the application audience tag, 64 hex characters). In a manual install, put them in `wrangler.jsonc` under `vars`.
3. Make sure there is **no** `ADMIN_PASSWORD` secret on the Worker. If one exists, password mode takes over and Access is ignored. The sign-in page, sessions and sign-out button do not exist in Access mode.

## Configuration reference

| Name | Kind | Required | Purpose |
|---|---|---|---|
| `GIFT_KEY` | Runtime secret | Always | 32-byte base64 key that encrypts gifts. Cannot be changed without making saved gifts unreadable |
| `ADMIN_PASSWORD` | Runtime secret | Password mode | At least 32 characters. Changing it signs every session out |
| `PUBLIC_ORIGIN` | Variable (build or runtime) | Always | The exact HTTPS origin, no path, no trailing slash. Requests for any other host are refused |
| `ACCESS_ISSUER`, `ACCESS_AUD` | Variables | Access mode | Cloudflare Access team origin and application audience |
| `D1_DATABASE_ID` | Build variable | Git-connected install | Database ID, written into the generated config |
| `TAPGIFT_ADMIN_AUTH` | Build variable | Git-connected, password mode | Set to `password`. Leave unset for Access |
| `WORKER_NAME`, `D1_DATABASE_NAME` | Build variables | Optional | If you named the Worker or database something other than `tapgift` |
| `SITE_NAME`, `ACCENT_COLOR`, `RECIPIENT_TITLE` | Variables | Optional | Look and feel. See [Customize the look](#customize-the-look) |

## Run it locally

Local development needs Node.js 24 or later and no Cloudflare login. It uses a local SQLite copy of the database.

1. `npm install`
2. Copy `wrangler.example.jsonc` to `wrangler.dev.jsonc` (git-ignored). Delete the whole `routes` block, set `PUBLIC_ORIGIN` to `https://localhost:8787`, and delete the two `ACCESS_` lines from `vars`.
3. Create a file named `.dev.vars` next to it (also git-ignored) with two throwaway secrets:

   ```
   GIFT_KEY=<output of: openssl rand -base64 32>
   ADMIN_PASSWORD=<output of: openssl rand -hex 32>
   ```

4. Create the local database and start the server:

   ```sh
   npx wrangler d1 migrations apply tapgift --local --config wrangler.dev.jsonc
   npm run dev -- --config wrangler.dev.jsonc --local-protocol https
   ```

5. Open `https://localhost:8787/admin`. Your browser warns about the self-signed certificate; continue past it. Sign in as `admin` with the `ADMIN_PASSWORD` from `.dev.vars`.

The Worker only answers on HTTPS and only for the exact `PUBLIC_ORIGIN`, which is why local development uses `https://localhost:8787`. QR links point at that address while you develop. Use dummy gifts only.

To run the automated tests (card lifecycle against local SQLite, a signed Access fixture, sign-in sessions, themes, QR codes and the reveal):

```sh
npm test
```

## Using it

Open `/admin`, create a labeled physical card, and preview its QR code on the card page. Scan the preview with your phone before you print. Two styles are available, each with its own SVG download: **Standard**, and **Invader**, which puts an 8-bit space invader in the middle. Both encode the same link, so you can switch styles without changing what the card does. Enter the retailer, value with currency, gift number or code, and HTTPS redemption link. You can add a PIN, a message, and a small image. Save, then activate. Deactivate to hide the gift temporarily or clear to remove the gift fields and deactivate it. Saving edits deactivates the card so you can check them before publishing.

Treat a card URL, the downloaded SVG, and any 3D files containing it as credentials. Anyone who saved a link can reveal future gifts on the same physical card. Reuse a card among trusted recipients. Someone who already copied a retailer code may still redeem it. D1 Time Travel can retain older encrypted gifts in database history.

### Print the card

The model in [print/card.scad](print/card.scad) measures 85.60 × 53.98 × 0.76 mm with a 3.18 mm corner radius. Save the Standard SVG as `print/tapgift-qr.svg` or set `qr_file` to its location in OpenSCAD. The Invader SVG uses the same format and also loads, but it is a denser code (41 × 41 modules or more instead of 33 × 33 for a typical link) so print it about 25% larger and scan a test print first. I have not test-printed the Invader style. The SVG uses millimetres and a four-module quiet zone. The transparent margin takes its color from the white card.

Export the white and black parts from OpenSCAD using the `part` parameter. Import the two STLs together as one multi-part object in Bambu Studio and assign white and black filament. Check the QR and front inlays in the sliced view, including the first layer. The model fits a 36 mm black QR area plus the white margin; a short hostname gives larger individual modules. Print one sample on the A1 and scan it with two phones before printing a batch. Keep exported files containing production QR codes private.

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

## Keeping it running

**Update to a newer version.** Git-connected: sync your fork with this repository (on GitHub, **Sync fork**), review the changes, and merge to `main`; Cloudflare redeploys. Manual: `git pull`, `npm install`, `npm run deploy`. Read [PROJECT_LOG.md](PROJECT_LOG.md) for what changed. The app creates its small `settings` and sign-in tables itself, so a normal update has no migration step. If a release ever adds a file to `migrations/`, run `npx wrangler d1 migrations apply tapgift --remote`.

**Change the admin password.** Set a new `ADMIN_PASSWORD` secret (Worker settings in the dashboard, or `npx wrangler secret put ADMIN_PASSWORD`). Everyone is signed out and must use the new password. This is also how you recover a forgotten password.

**Back up.** Export the database with `npx wrangler d1 export tapgift --remote --output tapgift-backup.sql`. The export holds only encrypted gifts, so it is useless without `GIFT_KEY`. Keep the key in your password manager. D1 Time Travel can also restore earlier states, and older encrypted gifts can remain in that history.

**The encryption key.** `GIFT_KEY` cannot be rotated in place. If you lose it or replace it, every saved gift becomes unreadable and each card needs its gift entered again (the QR codes keep working).

**Remove everything.** Delete the Worker and the D1 database, remove the Access application if you made one, and delete the hostname's DNS record. Anyone holding a printed card then gets "Page unavailable".

## Troubleshooting

| Symptom | Likely cause and fix |
|---|---|
| Every page says "Page unavailable" or returns 404 | `PUBLIC_ORIGIN` does not exactly match the address you opened: check the scheme (`https://`), the hostname, and that there is no trailing slash, path or port. `workers.dev` addresses are disabled on purpose |
| The build fails with "Set PUBLIC_ORIGIN…" or "Set D1_DATABASE_ID…" | A build variable is missing or malformed. The message names it. See the install table |
| Sign-in always says the password is wrong | Check you are using `admin` as the username, that the secret has no stray spaces, and that it is at least 32 characters. Shorter secrets are never accepted. Set a new one if unsure |
| "Too many failed sign-in attempts" | Five wrong passwords from one address lock sign-in for about 15 minutes. Wait, or use a browser that is already signed in |
| Admin returns 403 in Access mode | The Access application must cover both `/admin` and `/admin/*`, and `ACCESS_ISSUER` and `ACCESS_AUD` must match it. Also make sure no `ADMIN_PASSWORD` secret exists |
| The recipient sees "no active gift" | The card is inactive or empty. Open it in the admin and activate it. Saving edits deactivates a card on purpose |
| "Temporarily unavailable" when opening a card | The Worker cannot decrypt the gift: `GIFT_KEY` is missing or different from the one that saved it. Restore the original key |
| QR codes point at the wrong address | `PUBLIC_ORIGIN` was different when you downloaded them. Fix it, then download the SVG again |
| The reveal animation does not play | The visitor has "reduce motion" on, or JavaScript is off. The gift still reveals, just without the animation |

## Support

Tapgift is free and MIT-licensed, and it will stay that way. If it is useful to you and you would like to help keep it maintained, you can [sponsor the maintainer on GitHub](https://github.com/sponsors/cringerjs). Bug reports, ideas and pull requests are just as welcome.

## Security and contributing

Tapgift stores gift codes, so read [SECURITY.md](SECURITY.md) for what it protects, its known limits and how to report a vulnerability privately. Contributions are welcome; see [CONTRIBUTING.md](CONTRIBUTING.md).

## License

MIT. See [LICENSE](LICENSE).
