import { lookup } from "node:dns/promises";
import { isIP } from "node:net";

const MAX_REDIRECTS = 5;
const DEFAULT_FETCH_TIMEOUT_MS = 30_000;

function parseIpv4Octets(ip: string): [number, number, number, number] | null {
  const parts = ip.split(".");
  if (parts.length !== 4) return null;
  const nums = parts.map((p) => (/^\d+$/.test(p) ? Number(p) : NaN));
  if (nums.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return null;
  return nums as [number, number, number, number];
}

export function isPrivateOrReservedIpv4(ip: string): boolean {
  const octets = parseIpv4Octets(ip);
  if (!octets) return true;
  const [a, b, c] = octets;
  if (a === 0) return true; // 0.0.0.0/8
  if (a === 10) return true; // 10.0.0.0/8
  if (a === 100 && b >= 64 && b <= 127) return true; // 100.64.0.0/10 (CGNAT)
  if (a === 127) return true; // 127.0.0.0/8 (loopback)
  if (a === 169 && b === 254) return true; // 169.254.0.0/16 (link-local / cloud metadata)
  if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12
  if (a === 192 && b === 0 && (c === 0 || c === 2)) return true; // 192.0.0.0/24, 192.0.2.0/24
  if (a === 192 && b === 168) return true; // 192.168.0.0/16
  if (a === 198 && (b === 18 || b === 19)) return true; // 198.18.0.0/15
  if (a === 198 && b === 51 && c === 100) return true; // 198.51.100.0/24
  if (a === 203 && b === 0 && c === 113) return true; // 203.0.113.0/24
  if (a >= 224) return true; // 224.0.0.0/4 multicast + 240.0.0.0/4 reserved
  return false;
}

export function isPrivateOrReservedIpv6(rawIp: string): boolean {
  const ip = rawIp.replace(/^\[|\]$/g, "").split("%")[0].toLowerCase();
  if (!ip || ip === "::" || ip === "::1") return true;

  // Dotted IPv4-mapped IPv6: ::ffff:127.0.0.1
  const dottedMapped = ip.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/);
  if (dottedMapped) return isPrivateOrReservedIpv4(dottedMapped[1]);

  // Hex IPv4-mapped IPv6 (WHATWG URL normalizes `[::ffff:127.0.0.1]` to `[::ffff:7f00:1]`)
  const hexMapped = ip.match(/^::ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/);
  if (hexMapped) {
    const hi = parseInt(hexMapped[1], 16);
    const lo = parseInt(hexMapped[2], 16);
    const v4 = `${(hi >> 8) & 0xff}.${hi & 0xff}.${(lo >> 8) & 0xff}.${lo & 0xff}`;
    return isPrivateOrReservedIpv4(v4);
  }

  // Unique local fc00::/7, link-local fe80::/10, multicast ff00::/8, IPv4-compatible ::x.x.x.x
  if (/^(fc|fd)/i.test(ip)) return true;
  if (/^fe[89ab]/i.test(ip)) return true;
  if (/^ff/i.test(ip)) return true;
  if (ip.startsWith("::") && ip.includes(".")) {
    return isPrivateOrReservedIpv4(ip.slice(2));
  }
  return false;
}

export function isPrivateOrReservedIp(rawIp: string): boolean {
  const clean = rawIp.replace(/^\[|\]$/g, "");
  const version = isIP(clean);
  if (version === 4) return isPrivateOrReservedIpv4(clean);
  if (version === 6) return isPrivateOrReservedIpv6(clean);
  // Also catch WHATWG hex-normalized mapped IPv6 if brackets were stripped
  if (clean.includes(":")) return isPrivateOrReservedIpv6(clean);
  return true;
}

export function isBlockedHostname(rawHost: string): boolean {
  const host = rawHost.replace(/^\[|\]$/g, "").trim().toLowerCase().replace(/\.$/, "");
  if (!host) return true;
  if (
    host === "localhost" ||
    host.endsWith(".localhost") ||
    host.endsWith(".local") ||
    host.endsWith(".internal") ||
    host === "metadata.google.internal"
  ) {
    return true;
  }
  if (isIP(host) !== 0 || host.includes(":")) {
    return isPrivateOrReservedIp(host);
  }
  return false;
}

/**
 * Validates that `rawUrl` is an external `http:` or `https:` URL whose hostname and every
 * DNS-resolved IP address are public (non-private, non-loopback, non-metadata).
 */
export async function assertPublicHttpUrl(rawUrl: string): Promise<URL> {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new Error("Invalid URL");
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new Error("Unsupported protocol");
  }
  if (parsed.username || parsed.password) {
    throw new Error("Credentials in URL are not allowed");
  }
  const host = parsed.hostname.replace(/^\[|\]$/g, "");
  if (isBlockedHostname(host)) {
    throw new Error("Blocked host");
  }
  if (isIP(host) === 0) {
    const records = await lookup(host, { all: true, verbatim: true });
    if (records.length === 0 || records.some((r) => isPrivateOrReservedIp(r.address))) {
      throw new Error("Host resolves to a non-public IP");
    }
  }
  return parsed;
}

export type BoundedFetchResult =
  | { ok: true; buffer: Buffer }
  | { ok: false; error: "blocked_url" | "fetch_failed" | "too_large" };

/**
 * Fetches an external public URL while checking every redirect target against SSRF rules
 * and aborting the response stream the moment received bytes exceed `maxBytes`.
 */
export async function fetchPublicUrlBounded(
  rawUrl: string,
  maxBytes: number,
  timeoutMs = DEFAULT_FETCH_TIMEOUT_MS,
): Promise<BoundedFetchResult> {
  let currentUrl: URL;
  try {
    currentUrl = await assertPublicHttpUrl(rawUrl);
  } catch {
    return { ok: false, error: "blocked_url" };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    let res: Response | null = null;
    for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
      const response = await fetch(currentUrl.toString(), {
        redirect: "manual",
        signal: controller.signal,
      });
      if (response.status >= 300 && response.status < 400) {
        const location = response.headers.get("location");
        await response.body?.cancel().catch(() => undefined);
        if (!location || hop === MAX_REDIRECTS) {
          return { ok: false, error: "fetch_failed" };
        }
        try {
          const nextCandidate = new URL(location, currentUrl).toString();
          currentUrl = await assertPublicHttpUrl(nextCandidate);
        } catch {
          return { ok: false, error: "blocked_url" };
        }
        continue;
      }
      res = response;
      break;
    }

    if (!res || !res.ok) {
      await res?.body?.cancel().catch(() => undefined);
      return { ok: false, error: "fetch_failed" };
    }

    const contentLengthHeader = res.headers.get("content-length");
    if (contentLengthHeader !== null) {
      const contentLength = Number(contentLengthHeader);
      if (Number.isFinite(contentLength) && contentLength > maxBytes) {
        await res.body?.cancel().catch(() => undefined);
        return { ok: false, error: "too_large" };
      }
    }

    if (!res.body) {
      return { ok: false, error: "fetch_failed" };
    }

    const reader = res.body.getReader();
    const chunks: Uint8Array[] = [];
    let total = 0;
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (value) {
          total += value.byteLength;
          if (total > maxBytes) {
            controller.abort();
            await reader.cancel().catch(() => undefined);
            return { ok: false, error: "too_large" };
          }
          chunks.push(value);
        }
      }
    } finally {
      reader.releaseLock();
    }

    return { ok: true, buffer: Buffer.concat(chunks, total) };
  } catch {
    return { ok: false, error: "fetch_failed" };
  } finally {
    clearTimeout(timer);
  }
}
