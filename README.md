# panik.

Multi-university deadline tracker. Built as a PWA — install on phone or desktop from the browser.

## Quick start (local dev)

```bash
npm install
npm run dev
```

Opens at `http://localhost:5173`. Data persists in localStorage.

## Deploy to Vercel (free, 2 minutes)

1. Push this folder to a GitHub repo:
   ```bash
   git init
   git add -A
   git commit -m "panik"
   gh repo create panik --public --push --source .
   ```

2. Go to [vercel.com](https://vercel.com), sign in with GitHub, click **Import Project**, select `panik`.

3. Leave all defaults. Click **Deploy**. Done.

Your app lives at `panik-<yourname>.vercel.app`. Every `git push` auto-deploys.

## Install as app

**Phone:** Open the URL in Chrome/Safari → Share → "Add to Home Screen"

**Desktop:** Open in Chrome/Edge → click the install icon in the address bar (or three-dot menu → "Install app")

## Adding Supabase sync later

When you want cross-device sync, see the conversation where this was generated — it covers the full Supabase migration path (tables, RLS policies, auth, offline-first sync layer).

## Stack

- React 18 + Vite
- vite-plugin-pwa (service worker + manifest)
- Zero dependencies beyond React
- localStorage for persistence
- .ics export for Google Calendar integration
