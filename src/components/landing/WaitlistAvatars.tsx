// Social-proof "avatar stack" for the waitlist: a row of overlapping gradient
// avatars plus the real signup count from the DB. The gradients are derived
// from each signup's email server-side, so the browser only ever receives an
// opaque id + two hex colors — no email address leaves the server.

// Pleasant two-stop gradients; the email hash picks one deterministically, so a
// given person always gets the same colors.
const PALETTE: [string, string][] = [
  ["#6366f1", "#8b5cf6"],
  ["#0ea5e9", "#6366f1"],
  ["#10b981", "#06b6d4"],
  ["#f59e0b", "#ef4444"],
  ["#ec4899", "#8b5cf6"],
  ["#14b8a6", "#3b82f6"],
  ["#f43f5e", "#f59e0b"],
  ["#8b5cf6", "#3b82f6"],
];

// djb2 — small, stable string hash. Used only to spread emails across PALETTE.
function hash(s: string): number {
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = (h * 33) ^ s.charCodeAt(i);
  return h >>> 0;
}

export type WaitlistAvatar = { id: string; from: string; to: string };

// Build the client-safe avatar data from raw emails. Call this on the server.
export function avatarsFromEmails(
  rows: { id: string; email: string }[]
): WaitlistAvatar[] {
  return rows.map(({ id, email }) => {
    const [from, to] = PALETTE[hash(email) % PALETTE.length];
    return { id, from, to };
  });
}

export function WaitlistAvatars({
  count,
  avatars,
}: {
  count: number;
  avatars: WaitlistAvatar[];
}) {
  if (count === 0) return null;

  return (
    <div className="mt-7 flex items-center justify-center gap-3">
      <div className="flex -space-x-2.5">
        {avatars.map((a) => (
          <span
            key={a.id}
            className="inline-block h-7 w-7 rounded-full ring-2 ring-white"
            style={{ backgroundImage: `linear-gradient(135deg, ${a.from}, ${a.to})` }}
          />
        ))}
      </div>
      <span className="text-sm text-zinc-500">
        <span className="font-semibold text-zinc-700">
          {count.toLocaleString()}
        </span>{" "}
        {count === 1 ? "person has" : "people have"} joined
      </span>
    </div>
  );
}
