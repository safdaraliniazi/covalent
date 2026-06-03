import { Agent, buildConnector, type Dispatcher } from "undici";
import { lookup as dnsLookup, type LookupAddress } from "node:dns";
import { promisify } from "node:util";
import { isIP } from "node:net";

// Toggled by NODE_ENV so dev workflows that hit localhost / private APIs
// keep working unchanged. COVALENT_SSRF_GUARD=on|off forces the gate for
// testing the guard in dev or disabling it in prod (escape hatch).
const envOverride = process.env.COVALENT_SSRF_GUARD;
export const GUARD_ENABLED =
  envOverride === "on"
    ? true
    : envOverride === "off"
      ? false
      : process.env.NODE_ENV === "production";

const dnsLookupAsync = promisify(dnsLookup);

// Ports for services that are almost never legitimate targets of an HTTP API
// tester and have a long history of being abused via SSRF (open relays, exposed
// databases, admin consoles). Defense in depth on top of the IP-range block —
// catches the case where a database or internal service is somehow reachable on
// a public IP.
const BLOCKED_PORTS: ReadonlySet<number> = new Set([
  22, 23, 25, 53, 110, 111, 135, 139, 143, 161, 389, 445, 465, 587, 636,
  1433, 1521, 2049, 2375, 2376, 3306, 3389, 5432, 5984, 6379,
  7000, 7001, 8500, 9092, 9200, 9300, 11211, 27017, 27018, 27019,
]);

// IPv4 blocks: [networkInt, maskInt]. Covers loopback, RFC1918 private,
// link-local (incl. cloud metadata 169.254.169.254), CGNAT, multicast,
// reserved future-use, and 0.0.0.0/8.
const BLOCKED_IPV4: ReadonlyArray<readonly [number, number]> = [
  [0x00000000, 0xff000000], // 0.0.0.0/8
  [0x0a000000, 0xff000000], // 10.0.0.0/8
  [0x7f000000, 0xff000000], // 127.0.0.0/8 loopback
  [0xa9fe0000, 0xffff0000], // 169.254.0.0/16 link-local (AWS/GCP/Azure metadata)
  [0xac100000, 0xfff00000], // 172.16.0.0/12
  [0xc0a80000, 0xffff0000], // 192.168.0.0/16
  [0x64400000, 0xffc00000], // 100.64.0.0/10 CGNAT
  [0xe0000000, 0xf0000000], // 224.0.0.0/4 multicast
  [0xf0000000, 0xf0000000], // 240.0.0.0/4 reserved (catches 255.255.255.255)
];

function ipv4ToInt(ip: string): number | null {
  const parts = ip.split(".");
  if (parts.length !== 4) return null;
  let result = 0;
  for (const part of parts) {
    if (!/^\d{1,3}$/.test(part)) return null;
    const n = Number(part);
    if (n < 0 || n > 255) return null;
    result = result * 256 + n;
  }
  return result >>> 0;
}

function isBlockedIPv4(ip: string): boolean {
  const num = ipv4ToInt(ip);
  if (num === null) return true;
  for (const [net, mask] of BLOCKED_IPV4) {
    if ((num & mask) === (net & mask)) return true;
  }
  return false;
}

function isBlockedIPv6(ip: string): boolean {
  const lower = ip.toLowerCase();

  if (lower === "::" || lower === "::1") return true;

  // IPv4-mapped IPv6 (::ffff:a.b.c.d) — unwrap and check the embedded v4 so
  // e.g. ::ffff:127.0.0.1 doesn't slip past the IPv6 path.
  const mapped = lower.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/);
  if (mapped) return isBlockedIPv4(mapped[1]);

  const firstHex = lower.split(":")[0] || "0";
  const firstWord = parseInt(firstHex, 16);
  if (Number.isNaN(firstWord)) return true;

  if ((firstWord & 0xfe00) === 0xfc00) return true; // fc00::/7 unique-local
  if ((firstWord & 0xffc0) === 0xfe80) return true; // fe80::/10 link-local
  if ((firstWord & 0xff00) === 0xff00) return true; // ff00::/8 multicast

  return false;
}

export function isBlockedAddress(ip: string): boolean {
  const v = isIP(ip);
  if (v === 4) return isBlockedIPv4(ip);
  if (v === 6) return isBlockedIPv6(ip);
  return true;
}

export class BlockedAddressError extends Error {
  readonly code = "SSRF_BLOCKED" as const;
  constructor(public readonly address: string) {
    super(`Blocked outbound connection to private/internal address: ${address}`);
    this.name = "BlockedAddressError";
  }
}

export class BlockedPortError extends Error {
  readonly code = "SSRF_BLOCKED_PORT" as const;
  constructor(public readonly port: number) {
    super(`Blocked outbound connection to disallowed port: ${port}`);
    this.name = "BlockedPortError";
  }
}

// Walks `.cause` chains because undici buries the original error one or two
// levels under a `TypeError: fetch failed`.
export function findGuardError(
  e: unknown
): BlockedAddressError | BlockedPortError | null {
  let cur: unknown = e;
  for (let depth = 0; depth < 5 && cur; depth += 1) {
    if (cur instanceof BlockedAddressError) return cur;
    if (cur instanceof BlockedPortError) return cur;
    if (typeof cur === "object" && cur !== null && "cause" in cur) {
      cur = (cur as { cause: unknown }).cause;
    } else {
      break;
    }
  }
  return null;
}

/**
 * Resolve the URL's hostname and refuse before any TCP is opened if it points
 * at a private/loopback/link-local address. Pre-flight only — the dispatcher
 * below re-validates at connect time to defend against DNS rebinding and to
 * cover redirect targets.
 */
export async function assertSafeUrl(url: string): Promise<void> {
  if (!GUARD_ENABLED) return;

  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    throw new Error(`Invalid URL: "${url}"`);
  }

  // Explicit port if present, else the protocol default. Both http and https
  // funnel through the same denylist — the danger is the *service* on the other
  // end, not the scheme used to reach it.
  const port = parsed.port
    ? Number(parsed.port)
    : parsed.protocol === "https:"
      ? 443
      : 80;
  if (BLOCKED_PORTS.has(port)) {
    throw new BlockedPortError(port);
  }

  // WHATWG URL keeps brackets on IPv6 literals — strip so dns.lookup accepts.
  const hostname = parsed.hostname.replace(/^\[|\]$/g, "");

  const addresses = (await dnsLookupAsync(hostname, {
    all: true,
    family: 0,
  })) as LookupAddress[];

  if (!Array.isArray(addresses) || addresses.length === 0) {
    throw new BlockedAddressError(hostname);
  }

  for (const a of addresses) {
    if (isBlockedAddress(a.address)) {
      throw new BlockedAddressError(a.address);
    }
  }
}

/**
 * undici Agent whose connector validates BOTH the destination port and the
 * resolved IP at connect time. Every new connection — including ones opened
 * to follow a redirect — runs through this, so attackers can't bypass the
 * pre-flight check by:
 *   - returning a public IP at validation time then a private one at connect
 *     (DNS rebinding),
 *   - chaining a redirect from a public host to a private one, or
 *   - chaining a redirect from an http/https URL to a public host on a
 *     denylisted service port (databases, SSH, SMTP, etc.).
 */
export const ssrfSafeDispatcher: Dispatcher | undefined = (() => {
  if (!GUARD_ENABLED) return undefined;

  const base = buildConnector({
    lookup(hostname, _options, callback) {
      dnsLookup(hostname, { all: true, family: 0 }, (err, addresses) => {
        if (err) return callback(err, "", 0);
        const list = (Array.isArray(addresses)
          ? addresses
          : []) as LookupAddress[];
        if (list.length === 0) {
          return callback(new BlockedAddressError(hostname), "", 0);
        }
        for (const a of list) {
          if (isBlockedAddress(a.address)) {
            return callback(new BlockedAddressError(a.address), "", 0);
          }
        }
        const first = list[0];
        callback(null, first.address, first.family);
      });
    },
  });

  type ConnectorParams = Parameters<typeof base>;
  const connector: typeof base = (opts: ConnectorParams[0], cb: ConnectorParams[1]) => {
    const rawPort = (opts as { port?: number | string }).port;
    const port =
      typeof rawPort === "string" ? Number(rawPort) : rawPort;
    if (typeof port === "number" && BLOCKED_PORTS.has(port)) {
      return cb(new BlockedPortError(port), null);
    }
    return base(opts, cb);
  };

  return new Agent({ connect: connector });
})();
