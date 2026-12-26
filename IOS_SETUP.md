# Lumen Academy for iPhone

This repo now includes a Capacitor iOS project so the existing web app can be opened in Xcode and installed on an iPhone.

The iOS app name is **Lumen Academy**. The bundle ID is `com.lumenacademy.app`.

## What you need

- A Mac with Xcode 16 or newer
- An Apple ID (a free Apple ID is enough to install on your own iPhone)
- Node.js 22 or newer
- A USB cable, or a paired wireless iPhone

This Linux environment can generate and sync the project. Installing on a phone has to happen from Xcode on a Mac.

## Open the project

From the repository root:

```bash
npm ci
npm run build
npx cap sync ios
npx cap open ios
```

If `npx cap open ios` is unavailable, open `ios/App/App.xcodeproj` in Xcode.

After any web change, run `npm run cap:sync` before building again.

## Install on your iPhone with a free Apple ID

1. Connect the iPhone and unlock it. Trust the Mac if iOS asks.
2. In Xcode, select the **App** target, then **Signing & Capabilities**.
3. Check **Automatically manage signing**.
4. Choose your Personal Team (your Apple ID).
5. If Xcode says the bundle ID is unavailable, keep `com.lumenacademy.app` or add a suffix such as `com.lumenacademy.app.dev`.
6. Select your iPhone as the run destination and press Run.
7. On the iPhone, open **Settings → General → VPN & Device Management** and trust the developer certificate.
8. Launch **Lumen Academy**.

A free Apple ID install expires after 7 days. Run the app from Xcode again to refresh it.

## Sign-in and the live API

The native app loads from `capacitor://localhost` and calls:

`https://lumen-academy.yordan-borges.workers.dev`

Override that with `VITE_API_BASE_URL` before `npm run build` if you need another Worker.

iOS WKWebView does not reliably keep the website session cookie across that origin. Native sign-in therefore stores a session token on the device and sends it as `Authorization: Bearer …`. Web cookies stay `HttpOnly` and `SameSite=Lax`.

The Worker changes for native CORS and bearer sessions are in this branch. They are **not** deployed yet. Until that Worker is deployed:

- Guest study on the phone still works from local storage
- Account sign-in against production will fail CORS / origin checks

Do not deploy from this setup unless you intend to update production.

## App Store billing

The iPhone app does not open Stripe Checkout. Pro upgrades stay on the website. Web billing is unchanged.

## TestFlight notes

1. Enroll in the Apple Developer Program.
2. In Xcode, set the team to the paid developer team.
3. Create an App Store Connect app with bundle ID `com.lumenacademy.app`.
4. Archive with **Product → Archive**, then distribute to TestFlight.
5. Add internal testers first. External testers need a Beta App Review.
6. In the review notes, say the app is a study client, accounts use the existing Lumen Academy API, and digital subscriptions are managed on the website rather than with in-app Stripe checkout.
7. Provide a demo account if sign-in is required for review.
8. Confirm privacy nutrition labels for email, study content, and account identifiers.

## Useful commands

```bash
npm run build
npx wrangler deploy --dry-run
npx cap sync ios
```
