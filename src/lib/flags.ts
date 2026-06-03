// Pre-launch "waitlist only" mode.
//
// When enabled, the proxy blocks every route except the public landing page
// (`/`) and redirects all other traffic there, and the landing page hides its
// auth links (login / dashboard) since those destinations are sealed off.
//
// Defaults to ON in production and OFF in development, so day-to-day local work
// still has the full app. Override either way with the WAITLIST_ONLY env var:
//   WAITLIST_ONLY=off  → open the full app (set this in prod at launch)
//   WAITLIST_ONLY=on   → lock down locally to preview the gate
export const WAITLIST_ONLY =
  process.env.WAITLIST_ONLY === "on" ||
  (process.env.WAITLIST_ONLY !== "off" &&
    process.env.NODE_ENV === "production");
