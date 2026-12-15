# Pomodoro Timer

A minimal, full-screen Pomodoro timer for phone and desktop, built with Next.js. There are no accounts and no database; settings stay in the browser.

## Run it

You need Node.js 20.9 or newer.

```bash
npm install
npm run dev
```

Open http://localhost:3000.

For a production build:

```bash
npm run build
npm start
```

The build downloads the Geist font from Google Fonts, so it needs an internet connection.

## How it works

- Focus starts at 25 minutes and break at 5. Each can be set from 1 to 99 minutes, even while the timer runs.
- When focus ends, a chime plays and the break starts by itself. When the break ends, the timer waits for you to start again.
- Resetting or switching between focus and break asks first if a timer is in progress.
- Your times and any timer in progress survive a page reload.

| Key | Action |
| --- | --- |
| Space | Start or pause |
| ↑ / ↓ | Add or remove a minute |
| R | Reset |
| F | Full screen |

## Deploy

Set `SITE_URL` to the public address when you build:

```bash
SITE_URL=https://example.com npm run build
```

It is used for the canonical link, the sitemap and link previews. On Vercel you can skip it, because the project's production domain is used automatically. Without either, the canonical link and sitemap entry are left out and link previews have no working image.

## Known limits

- Safari on iPhone does not allow websites to go full screen. Use Share → Add to Home Screen instead.
- If a phone is locked or switched to another app, the chime may not play until you return. The time itself stays correct.

## Where things are

| File | What it does |
| --- | --- |
| `app/timer.tsx` | The timer: countdown, controls, sound and shortcuts |
| `app/globals.css` | All styling |
| `app/site.ts` | Name, title, description and site address |
| `app/page.tsx`, `app/layout.tsx` | Page shell, metadata and structured data |
| `app/robots.ts`, `app/sitemap.ts`, `app/manifest.ts` | Files for search engines and home screen installs |
| `app/opengraph-image.tsx`, `app/apple-icon.tsx`, `app/icon.svg` | Link preview image and icons |

## License

[MIT](LICENSE)
