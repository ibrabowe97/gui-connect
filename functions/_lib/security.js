export const DEFAULT_ALLOWED_ORIGINS = [
  "https://app.gui-connect.com",
  "https://gui-connect.com",
  "https://www.gui-connect.com",
];

export const LOCAL_ALLOWED_ORIGINS = [
  "http://localhost:8788",
  "http://127.0.0.1:8788",
  "http://localhost:8000",
  "http://127.0.0.1:8000",
  "http://localhost:5500",
  "http://127.0.0.1:5500",
];

export const RATE_LIMIT_WINDOW_MS = 60 * 1000;
export const RATE_LIMIT_MAX_REQUESTS = 5;
export const MAX_JSON_BODY_BYTES = 10 * 1024;
export const BREVO_TIMEOUT_MS = 8000;

export const SERVICE_LABELS = Object.freeze({
  web: "Développement web",
  mobile: "Applications mobiles",
  support: "Support informatique",
  hosting: "Hébergement & mail",
});

export const FIELD_LIMITS = Object.freeze({
  name: 120,
  email: 254,
  phone: 40,
  service: 32,
  message: 3000,
});

const RATE_LIMIT_STORE = new Map();

export function isProductionEnv(env) {
  return env?.ENVIRONMENT !== "development";
}

export function parseAllowedOrigins(env) {
  const configured = env?.ALLOWED_ORIGINS
    ? String(env.ALLOWED_ORIGINS)
        .split(",")
        .map((origin) => origin.trim())
        .filter(Boolean)
    : [];

  const baseOrigins = configured.length
    ? configured
    : [...DEFAULT_ALLOWED_ORIGINS];

  if (!isProductionEnv(env)) {
    for (const localOrigin of LOCAL_ALLOWED_ORIGINS) {
      if (!baseOrigins.includes(localOrigin)) {
        baseOrigins.push(localOrigin);
      }
    }
  }

  // Allow Cloudflare Pages preview deployments (non-main branches) to hit their own preview API.
  if (env?.CF_PAGES_URL && env?.CF_PAGES_BRANCH && env.CF_PAGES_BRANCH !== "main") {
    if (!baseOrigins.includes(env.CF_PAGES_URL)) {
      baseOrigins.push(env.CF_PAGES_URL);
    }
  }

  return baseOrigins;
}

export function getCorsResult(request, env) {
  const origin = request.headers.get("Origin");
  if (!origin) {
    return { allowed: true, origin: null };
  }

  const allowedOrigins = parseAllowedOrigins(env);
  if (allowedOrigins.includes(origin)) {
    return { allowed: true, origin };
  }

  return { allowed: false, origin };
}

export function applySecurityHeaders(headers, env, options = {}) {
  headers.set("X-Content-Type-Options", "nosniff");
  headers.set("X-Frame-Options", "DENY");
  headers.set("Referrer-Policy", "strict-origin-when-cross-origin");
  headers.set("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
  headers.set("Cache-Control", options.cacheControl || "no-store");
  if (isProductionEnv(env)) {
    headers.set(
      "Strict-Transport-Security",
      "max-age=15552000; includeSubDomains",
    );
  }
  return headers;
}

export function jsonResponse(data, status, env, extraHeaders = {}) {
  const headers = new Headers({
    "Content-Type": "application/json; charset=utf-8",
    ...extraHeaders,
  });
  applySecurityHeaders(headers, env);
  return new Response(JSON.stringify(data), { status, headers });
}

export async function readJsonWithLimit(request, maxBytes = MAX_JSON_BODY_BYTES) {
  const contentType = request.headers.get("Content-Type") || "";
  if (!contentType.toLowerCase().includes("application/json")) {
    return { status: 415, error: "Content-Type must be application/json" };
  }

  const contentLengthHeader = request.headers.get("Content-Length");
  if (contentLengthHeader) {
    const contentLength = Number(contentLengthHeader);
    if (Number.isFinite(contentLength) && contentLength > maxBytes) {
      return { status: 413, error: "Payload too large" };
    }
  }

  const buffer = await request.arrayBuffer();
  if (buffer.byteLength > maxBytes) {
    return { status: 413, error: "Payload too large" };
  }

  if (buffer.byteLength === 0) {
    return { status: 400, error: "Invalid JSON" };
  }

  try {
    const text = new TextDecoder("utf-8", { fatal: true }).decode(buffer);
    const body = JSON.parse(text);
    return { body };
  } catch {
    return { status: 400, error: "Invalid JSON" };
  }
}

export function normalizeString(value) {
  return typeof value === "string" ? value.trim() : "";
}

export function isValidEmail(email) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

export function isValidPhone(phone) {
  return /^[+0-9 ()-]{7,40}$/.test(phone);
}

export function validateContactPayload(body) {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return { error: "Invalid request payload" };
  }

  const data = {
    name: normalizeString(body.name),
    email: normalizeString(body.email).toLowerCase(),
    phone: normalizeString(body.phone),
    service: normalizeString(body.service),
    message: normalizeString(body.message),
  };

  if (!data.name || !data.email || !data.service || !data.message) {
    return { error: "Missing required fields" };
  }

  for (const [fieldName, maxLength] of Object.entries(FIELD_LIMITS)) {
    if (data[fieldName].length > maxLength) {
      return { error: `${fieldName} is too long` };
    }
  }

  if (!isValidEmail(data.email)) {
    return { error: "Invalid email address" };
  }

  if (data.phone && !isValidPhone(data.phone)) {
    return { error: "Invalid phone number" };
  }

  if (!Object.prototype.hasOwnProperty.call(SERVICE_LABELS, data.service)) {
    return { error: "Invalid service" };
  }

  return {
    value: {
      ...data,
      serviceLabel: SERVICE_LABELS[data.service],
    },
  };
}

export function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (character) => {
    const entities = {
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;",
    };
    return entities[character];
  });
}

export function htmlWithLineBreaks(value) {
  return escapeHtml(value).replace(/\r?\n/g, "<br>");
}

export async function timingSafeEqualStrings(a, b) {
  const encoder = new TextEncoder();
  const digestA = new Uint8Array(
    await crypto.subtle.digest("SHA-256", encoder.encode(String(a))),
  );
  const digestB = new Uint8Array(
    await crypto.subtle.digest("SHA-256", encoder.encode(String(b))),
  );
  if (typeof crypto.subtle.timingSafeEqual === "function") {
    return crypto.subtle.timingSafeEqual(digestA, digestB);
  }
  let diff = 0;
  for (let i = 0; i < digestA.length; i += 1) {
    diff |= digestA[i] ^ digestB[i];
  }
  return diff === 0;
}

export function getClientIp(request) {
  return (
    request.headers.get("CF-Connecting-IP") ||
    request.headers.get("X-Forwarded-For")?.split(",")[0]?.trim() ||
    "unknown"
  );
}

export async function checkRateLimit(request, env, store = RATE_LIMIT_STORE) {
  const now = Date.now();
  const clientKey = getClientIp(request);

  if (env?.RATE_LIMIT_KV && typeof env.RATE_LIMIT_KV.get === "function") {
    const bucket = Math.floor(now / RATE_LIMIT_WINDOW_MS);
    const kvKey = `rl:${clientKey}:${bucket}`;
    const currentCount = Number(await env.RATE_LIMIT_KV.get(kvKey)) || 0;
    if (currentCount >= RATE_LIMIT_MAX_REQUESTS) {
      return {
        limited: true,
        retryAfterSeconds: Math.ceil(RATE_LIMIT_WINDOW_MS / 1000),
      };
    }
    await env.RATE_LIMIT_KV.put(kvKey, String(currentCount + 1), {
      expirationTtl: Math.ceil(RATE_LIMIT_WINDOW_MS / 1000) * 2,
    });
  }

  const timestamps = (store.get(clientKey) || []).filter(
    (timestamp) => now - timestamp < RATE_LIMIT_WINDOW_MS,
  );

  if (timestamps.length >= RATE_LIMIT_MAX_REQUESTS) {
    return {
      limited: true,
      retryAfterSeconds: Math.ceil(RATE_LIMIT_WINDOW_MS / 1000),
    };
  }

  timestamps.push(now);
  store.set(clientKey, timestamps);

  for (const [key, values] of store.entries()) {
    const recent = values.filter(
      (timestamp) => now - timestamp < RATE_LIMIT_WINDOW_MS,
    );
    if (recent.length) {
      store.set(key, recent);
    } else {
      store.delete(key);
    }
  }

  return { limited: false };
}

export function clearRateLimitStore(store = RATE_LIMIT_STORE) {
  store.clear();
}
