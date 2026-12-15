export const NAME = "Pomodoro Timer";
export const TITLE = "Pomodoro Timer: Simple Online Focus Timer";
export const DESCRIPTION =
  "A free, minimal Pomodoro timer. Set your own focus and break times, go full screen and start. No sign-up, and it works on phone and desktop.";
export const REPO_URL = "https://github.com/plabradorjr/pomodoro";

const url =
  process.env.SITE_URL ||
  (process.env.VERCEL_PROJECT_PRODUCTION_URL && `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`);

/** The public address, read at build time. Left out of the page when unknown, since a wrong one hurts search results. */
export const SITE_URL = url ? new URL(url).origin : undefined;
