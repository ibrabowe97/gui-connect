import {
  jsonResponse,
  readJsonWithLimit,
  timingSafeEqualStrings,
} from "../../_lib/security.js";

const KNOWN_BREVO_EVENTS = new Set([
  "request",
  "delivered",
  "soft_bounce",
  "hard_bounce",
  "blocked",
  "spam",
  "invalid_email",
  "deferred",
  "error",
  "unsubscribed",
  "opened",
  "unique_opened",
  "click",
]);

function extractWebhookCandidates(request) {
  const candidates = [];
  const headerSecret = request.headers.get("X-Webhook-Secret");
  if (headerSecret && headerSecret.trim()) {
    candidates.push(headerSecret.trim());
  }

  const authHeader = (request.headers.get("Authorization") || "").trim();
  const lowerAuth = authHeader.toLowerCase();
  if (lowerAuth.startsWith("bearer ")) {
    const token = authHeader.slice(7).trim();
    if (token) candidates.push(token);
  } else if (lowerAuth.startsWith("basic ")) {
    const raw = authHeader.slice(6).trim();
    if (raw) {
      candidates.push(raw);
      try {
        const decoded = atob(raw);
        if (decoded) {
          candidates.push(decoded);
          const sep = decoded.indexOf(":");
          if (sep !== -1) {
            const user = decoded.slice(0, sep);
            const pass = decoded.slice(sep + 1);
            if (pass) candidates.push(pass);
            else if (user) candidates.push(user);
          }
        }
      } catch {
        // Not base64; raw token candidate still checked
      }
    }
  }

  return candidates;
}

function maskEmailDomain(email) {
  if (typeof email !== "string" || !email.includes("@")) {
    return "unknown";
  }
  const parts = email.split("@");
  return `***@${parts[1] || "unknown"}`;
}

export async function onRequestPost(context) {
  const { request, env } = context;
  const expectedSecret = env?.BREVO_WEBHOOK_SECRET;

  if (!expectedSecret) {
    return jsonResponse({ error: "Webhook not configured" }, 503, env);
  }

  const candidates = extractWebhookCandidates(request);
  if (candidates.length === 0) {
    return jsonResponse({ error: "Unauthorized" }, 401, env);
  }

  let isAuthorized = false;
  for (const candidate of candidates) {
    if (await timingSafeEqualStrings(candidate, expectedSecret)) {
      isAuthorized = true;
    }
  }
  if (!isAuthorized) {
    return jsonResponse({ error: "Unauthorized" }, 401, env);
  }

  const parsed = await readJsonWithLimit(request);
  if (parsed.error) {
    return jsonResponse({ error: parsed.error }, parsed.status, env);
  }

  const payload = parsed.body;
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    return jsonResponse({ error: "Invalid webhook payload" }, 400, env);
  }

  const eventName = typeof payload.event === "string" ? payload.event.trim() : "";
  if (!eventName || !KNOWN_BREVO_EVENTS.has(eventName)) {
    return jsonResponse({ error: "Unsupported webhook event" }, 400, env);
  }

  const summary = {
    event: eventName,
    messageId: typeof payload["message-id"] === "string" ? payload["message-id"] : null,
    tsEvent: typeof payload.ts_event === "number" ? payload.ts_event : null,
    recipientDomain: maskEmailDomain(payload.email),
    reason: typeof payload.reason === "string" ? payload.reason.slice(0, 200) : null,
  };

  if (["hard_bounce", "soft_bounce", "blocked", "spam", "invalid_email", "error"].includes(eventName)) {
    console.warn("Brevo delivery alert:", JSON.stringify(summary));
  } else {
    console.log("Brevo webhook event:", JSON.stringify(summary));
  }

  return jsonResponse({ received: true, event: eventName }, 200, env);
}
