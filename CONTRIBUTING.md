# Contributing

Thanks for helping. Tapgift is a small project, so small, focused pull requests are easiest to review.

## Before you start

- **Security problems:** do not open a public issue. Follow [SECURITY.md](SECURITY.md).
- **Larger changes:** open an issue first to agree on the approach, especially for anything that touches encryption, admin sign-in, or the Content-Security-Policy.
- **Real gifts and secrets:** never put real gift codes, PINs, `GIFT_KEY`, `ADMIN_PASSWORD`, `wrangler.jsonc`, `.dev.vars*` or `.env*` files in an issue, a pull request, a test or a screenshot. Use obviously fake data.

## Workflow

1. Fork the repository and create a branch from `main`.
2. Make your change and run `npm test` (Node.js 24 or later). Add or update a test when behavior changes.
3. Open a pull request against `main` and describe what changed and how you checked it.

## Project rules

- **Keep the Content-Security-Policy strict.** The Worker sends `default-src 'none'` with nonce-only styles and scripts. Do not add external fonts, scripts, images or CDNs, inline `style` attributes, or inline event handlers.
- **Hand-written CSS.** The interface is one stylesheet in `src/styles.js` with tokens at the top. Please do not add a CSS or JavaScript framework.
- **No analytics, no logging of gift data.** Pages must stay `no-store` and `noindex`.
- **Escape everything.** Any value that reaches HTML goes through `escapeHtml`, and new settings are validated.
- **Dependencies.** Think twice before adding one. Fewer dependencies make a security-sensitive project easier to trust.
- **Docs.** Update the README when setup, settings or behavior change.

## Licence

By contributing, you agree that your contribution is licensed under the project's MIT licence.
