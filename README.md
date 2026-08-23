# panik.

Deadline tracker for students applying to several universities at once — everything in one list, sorted by what's most urgent.

A personal project. I built it because I was juggling multiple application portals and kept losing track of dates.

## Features

- Deadlines per university and programme, sorted by urgency
- `.ics` export for Google / Apple Calendar
- Installable PWA — works offline
- No account, no server; data stays in your browser

## Stack

React 18 + Vite, vite-plugin-pwa, localStorage. Hosted on Netlify.

## Run locally

```bash
npm install
npm run dev
```

## Limitations

Data lives in one browser only — no cross-device sync and no reminders yet.
