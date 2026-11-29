import dns from "node:dns/promises";
import net from "node:net";
import http from "node:http";
import https from "node:https";
import { Transform } from "node:stream";

const MAX_BYTES = 100 * 1024 * 1024;
const MAX_REDIRECTS = 4;
const TIMEOUT_MS = 20000;
const VIDEO_EXTENSIONS = new Set([".mp4", ".m4v", ".webm", ".mov", ".mkv", ".avi", ".3gp", ".mpeg", ".mpg"]);

const BLOCKED_DOMAINS = [
  "youtube.com", "youtu.be", "youtube-nocookie.com", "googlevideo.com",
  "instagram.com", "cdninstagram.com", "fbcdn.net", "facebook.com",
  "tiktok.com", "tiktokcdn.com", "tiktokcdn-us.com", "tiktokv.com",
  "byteoversea.com", "ibytedtos.com", "muscdn.com", "snssdk.com"
];

const MIME_EXTENSIONS = {
  "video/mp4": ".mp4",
  "video/webm": ".webm",
  "video/quicktime": ".mov",
  "video/x-matroska": ".mkv",
  "video/x-msvideo": ".avi",
  "video/3gpp": ".3gp",
  "video/mpeg": ".mpeg"
};

function json(res, status, message) {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  res.end(JSON.stringify({ error: message }));
}

function isPublicIPv4(address) {
  const parts = address.split(".").map(Number);
  if (parts.length !== 4 || parts.some((part) => !Number.isInteger(part) || part < 0 || part > 255)) return false;
  const [a, b, c] = parts;

  if (a === 0 || a === 10 || a === 127 || a >= 224) return false;
  if (a === 100 && b >= 64 && b <= 127) return false;
  if (a === 169 && b === 254) return false;
  if (a === 172 && b >= 16 && b <= 31) return false;
  if (a === 192 && b === 168) return false;
  if (a === 192 && b === 0 && (c === 0 || c === 2)) return false;
  if (a === 192 && b === 88 && c === 99) return false;
  if (a === 198 && (b === 18 || b === 19 || (b === 51 && c === 100))) return false;
  if (a === 203 && b === 0 && c === 113) return false;

  return true;
}

function isBlockedDomain(hostname) {
  const host = hostname.toLowerCase().replace(/\.$/, "");
  if (!host || host === "localhost" || host.endsWith(".localhost") || host.endsWith(".local") ||
      host.endsWith(".internal") || host.endsWith(".test") || host.endsWith(".invalid")) return true;

  return BLOCKED_DOMAINS.some((domain) => host === domain || host.endsWith("." + domain));
}

async function resolvePublicIPv4(hostname) {
  const host = hostname.replace(/^\[|\]$/g, "");
  const ipVersion = net.isIP(host);

  if (ipVersion === 4) {
    if (!isPublicIPv4(host)) throw new Error("Private or reserved network addresses are not allowed.");
    return host;
  }
  if (ipVersion === 6) throw new Error("IPv6 destinations are not supported by this downloader.");

  const records = await dns.lookup(host, { all: true, verbatim: true });
  const ipv4Records = records.filter((record) => record.family === 4);
  if (!ipv4Records.length || ipv4Records.some((record) => !isPublicIPv4(record.address))) {
    throw new Error("This host does not resolve to a permitted public IPv4 address.");
  }
  return ipv4Records[0].address;
}

async function validateUrl(url) {
  if (url.protocol !== "https:" && url.protocol !== "http:") {
    throw new Error("Only HTTP and HTTPS video links are supported.");
  }
  if (url.username || url.password) throw new Error("Links containing a username or password are not allowed.");
  if (url.port) throw new Error("Custom network ports are not supported.");
  if (isBlockedDomain(url.hostname)) {
    throw new Error("Links from social platforms are not supported here. Use the platform's own download or export option.");
  }
  return resolvePublicIPv4(url.hostname);
}

function requestOnce(url, pinnedAddress) {
  return new Promise((resolve, reject) => {
    const transport = url.protocol === "https:" ? https : http;
    const request = transport.request({
      protocol: url.protocol,
      hostname: url.hostname,
      port: url.protocol === "https:" ? 443 : 80,
      method: "GET",
      path: url.pathname + url.search,
      headers: {
        "User-Agent": "Vidownloader/1.0",
        "Accept": "video/*, application/octet-stream;q=0.9, */*;q=0.1",
        "Accept-Encoding": "identity"
      },
      agent: false,
      servername: url.protocol === "https:" ? url.hostname : undefined,
      lookup: (_hostname, options, callback) => {
        if (options && options.all) {
          callback(null, [{ address: pinnedAddress, family: 4 }]);
        } else {
          callback(null, pinnedAddress, 4);
        }
      }
    }, resolve);

    request.setTimeout(TIMEOUT_MS, () => request.destroy(new Error("The source server took too long to respond.")));
    request.once("error", reject);
    request.end();
  });
}

async function openValidatedUrl(startUrl) {
  let currentUrl = startUrl;

  for (let attempt = 0; attempt <= MAX_REDIRECTS; attempt += 1) {
    const pinnedAddress = await validateUrl(currentUrl);
    const upstream = await requestOnce(currentUrl, pinnedAddress);
    const status = upstream.statusCode || 0;

    if ([301, 302, 303, 307, 308].includes(status)) {
      const location = upstream.headers.location;
      upstream.resume();
      if (!location) throw new Error("The source returned an invalid redirect.");
      if (attempt === MAX_REDIRECTS) throw new Error("The source redirected too many times.");

      const nextUrl = new URL(location, currentUrl);
      if (currentUrl.protocol === "https:" && nextUrl.protocol !== "https:") {
        throw new Error("Insecure HTTPS-to-HTTP redirects are not allowed.");
      }
      currentUrl = nextUrl;
      continue;
    }

    return upstream;
  }

  throw new Error("The source could not be reached safely.");
}

function safeFilename(rawName, fallbackName, mimeType) {
  let name = rawName || fallbackName || "video";
  try { name = decodeURIComponent(name); } catch { /* Keep the original filename. */ }
  name = name.split(/[\\/]/).pop().replace(/[^\p{L}\p{N}._ -]/gu, "").trim();
  name = name.replace(/^\.+/, "").slice(0, 100);
  if (!name) name = "video";

  const dot = name.lastIndexOf(".");
  const ext = dot >= 0 ? name.slice(dot).toLowerCase() : "";
  if (!VIDEO_EXTENSIONS.has(ext)) {
    name += MIME_EXTENSIONS[mimeType] || ".mp4";
  }
  return name;
}

function extractSourceFilename(upstream, url) {
  const disposition = String(upstream.headers["content-disposition"] || "");
  const extended = disposition.match(/filename\*=UTF-8''([^;]+)/i);
  const ordinary = disposition.match(/filename="?([^";]+)"?/i);
  if (extended) return extended[1];
  if (ordinary) return ordinary[1];

  const finalSegment = url.pathname.split("/").filter(Boolean).pop() || "video";
  return finalSegment;
}

export default async function handler(req, res) {
  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");
    return json(res, 405, "Method not allowed.");
  }

  const requestUrl = new URL(req.url, "http://localhost");
  if (requestUrl.searchParams.get("rights") !== "1") {
    return json(res, 400, "Please confirm that you own this video or have permission to download it.");
  }

  const rawUrl = requestUrl.searchParams.get("url");
  if (!rawUrl || rawUrl.length > 2048) {
    return json(res, 400, "Paste a valid direct video-file URL.");
  }

  let sourceUrl;
  try {
    sourceUrl = new URL(rawUrl);
    if (sourceUrl.hash) sourceUrl.hash = "";
  } catch {
    return json(res, 400, "That link is not a valid URL.");
  }

  let upstream;
  try {
    upstream = await openValidatedUrl(sourceUrl);
  } catch (error) {
    return json(res, 400, error.message || "The source link could not be reached safely.");
  }

  if (upstream.statusCode !== 200) {
    upstream.resume();
    return json(res, 502, "The source did not provide a downloadable video file.");
  }

  const mimeType = String(upstream.headers["content-type"] || "").split(";")[0].trim().toLowerCase();
  const sourceName = extractSourceFilename(upstream, sourceUrl);
  const sourceExtension = sourceName.includes(".") ? sourceName.slice(sourceName.lastIndexOf(".")).toLowerCase() : "";
  const isVideoMime = mimeType.startsWith("video/") || mimeType === "application/mp4";
  const isGenericVideoFile = ["application/octet-stream", "binary/octet-stream"].includes(mimeType) && VIDEO_EXTENSIONS.has(sourceExtension);

  if (!isVideoMime && !isGenericVideoFile) {
    upstream.resume();
    return json(res, 415, "This link does not appear to point directly to a supported video file. Try a direct MP4, WebM, or MOV URL.");
  }

  const contentLength = Number(upstream.headers["content-length"] || 0);
  if (contentLength > MAX_BYTES) {
    upstream.resume();
    return json(res, 413, "This file is larger than the 100 MB limit.");
  }

  const filename = safeFilename(sourceName, "video", mimeType);
  const asciiFilename = filename.replace(/[^\x20-\x7E]/g, "_").replace(/["\\]/g, "");
  const encodedFilename = encodeURIComponent(filename).replace(/['()]/g, (character) => "%" + character.charCodeAt(0).toString(16).toUpperCase());

  res.statusCode = 200;
  res.setHeader("Content-Type", mimeType || "application/octet-stream");
  res.setHeader("Content-Disposition", "attachment; filename=\"" + asciiFilename + "\"; filename*=UTF-8''" + encodedFilename);
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Cache-Control", "no-store");
  if (contentLength > 0) res.setHeader("Content-Length", String(contentLength));

  let transferred = 0;
  const limiter = new Transform({
    transform(chunk, _encoding, callback) {
      transferred += chunk.length;
      if (transferred > MAX_BYTES) {
        callback(new Error("The video exceeds the 100 MB limit."));
      } else {
        callback(null, chunk);
      }
    }
  });

  limiter.once("error", () => {
    upstream.destroy();
    if (!res.destroyed) res.destroy();
  });
  upstream.once("error", () => {
    if (!res.destroyed) res.destroy();
  });
  res.once("close", () => {
    if (!res.writableEnded) upstream.destroy();
  });

  upstream.pipe(limiter).pipe(res);
}