import { ImageResponse } from "next/og";

// Generated Open Graph / Twitter share image for the landing page. Mirrors the
// site's clean light look. Twitter falls back to this og:image since there's no
// separate twitter-image. Rendered by Satori, so only the supported CSS subset
// is used (explicit display:flex on multi-child nodes, no inline text spans).
export const alt = "Covalent — the open-source way to test API workflows";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default function OpengraphImage() {
  return new ImageResponse(
    (
      <div
        style={{
          height: "100%",
          width: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          padding: "80px",
          background:
            "radial-gradient(1100px 520px at 50% -15%, rgba(99,102,241,0.20), #ffffff 62%)",
          fontFamily: "sans-serif",
        }}
      >
        {/* Brand lockup */}
        <div style={{ display: "flex", alignItems: "center", gap: 22 }}>
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              width: 72,
              height: 72,
              borderRadius: 18,
              background: "#4f46e5",
            }}
          >
            <svg width="40" height="40" viewBox="0 0 32 32">
              <line
                x1="11"
                y1="21"
                x2="21"
                y2="11"
                stroke="#ffffff"
                strokeWidth="2.6"
                strokeLinecap="round"
              />
              <circle cx="10.5" cy="21.5" r="4.2" fill="#ffffff" />
              <circle cx="21.5" cy="10.5" r="4.2" fill="#ffffff" />
            </svg>
          </div>
          <div style={{ fontSize: 40, fontWeight: 600, color: "#18181b" }}>
            Covalent
          </div>
        </div>

        {/* Headline */}
        <div style={{ display: "flex", flexDirection: "column", gap: 28 }}>
          <div
            style={{
              display: "flex",
              flexDirection: "column",
              fontSize: 78,
              fontWeight: 600,
              letterSpacing: -2,
              lineHeight: 1.05,
              color: "#18181b",
            }}
          >
            <div style={{ display: "flex" }}>The open-source way to test</div>
            <div style={{ display: "flex", color: "#4f46e5" }}>
              API workflows.
            </div>
          </div>
          <div style={{ display: "flex", fontSize: 34, color: "#71717a" }}>
            Free &amp; open source · Join the waitlist
          </div>
        </div>
      </div>
    ),
    { ...size }
  );
}
