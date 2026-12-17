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
- The loop control (under the focus and break times) runs several rounds of focus and break in a row: set how many with − and +, or press ∞ to keep going until you pause or reset. It can be changed while the timer runs, and resetting starts the count over.
- Every finished focus drops a red tomato to the bottom of the page, and every finished break a green one. The longer it was, the bigger the tomato. Each disappears after 24 hours.
- Tomatoes can be picked up and thrown, with a mouse or a finger. They bounce off each other, the buttons and the edges of the window, and stay where they come to rest.
- Resetting or switching between focus and break asks first if a timer is in progress.
- Closing, leaving or reloading the page stops the timer and turns loop off, so nothing is earned while you are gone. If the timer is running, the browser asks first. Switching to another tab or app is fine: the timer keeps going.
- When you come back, your times and tomatoes are still there, and an unfinished timer is paused where you left it.
- If the device sleeps through a whole focus or break, the timer stops. Only the one that was running when it fell asleep counts.

| Key | Action |
| --- | --- |
| Space | Start or pause |
| ↑ / ↓ | Add or remove a minute |
| R | Reset |
| L | Loop forever, or turn loop off |
| F | Full screen |

## Deploy

Set `SITE_URL` to the public address when you build:

```bash
SITE_URL=https://example.com npm run build
```

It is used for the canonical link, the sitemap and link previews. On Vercel you can skip it, because the project's production domain is used automatically. Without either, the canonical link and sitemap entry are left out and link previews have no working image.

## Known limits

- Safari on iPhone does not allow websites to go full screen. Use Share → Add to Home Screen instead.
- If a phone is locked or switched to another app, the chime may not play until you return. The time itself stays correct, unless the phone closes the page to save memory; then the timer is paused when you return.
- Safari on iPhone does not ask before closing a tab.

## Where things are

| File | What it does |
| --- | --- |
| `app/timer.tsx` | The timer: countdown, controls, sound and shortcuts |
| `app/tomatoes.tsx`, `app/tomato.svg` | The tomatoes and the drawing they all use |
| `app/physics.ts` | The simulation that makes them fall, roll and bounce |
| `app/globals.css` | All styling and animation |
| `app/site.ts` | Name, title, description and site address |
| `app/page.tsx`, `app/layout.tsx` | Page shell, metadata and structured data |
| `app/robots.ts`, `app/sitemap.ts`, `app/manifest.ts` | Files for search engines and home screen installs |
| `app/opengraph-image.tsx`, `app/apple-icon.tsx`, `app/icon.svg` | Link preview image and icons |

## License

[MIT](LICENSE)
