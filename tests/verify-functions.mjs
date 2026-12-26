import assert from "node:assert/strict";
import { onRequest as apiMiddleware } from "../functions/api/_middleware.js";
import { onRequestGet as apiHealthGet } from "../functions/api/health.js";
import { onRequestGet as rootHealthGet } from "../functions/health.js";
import { onRequestPost as sendEmailPost } from "../functions/api/send-email.js";
import { onRequestPost as brevoWebhookPost } from "../functions/api/webhooks/brevo.js";
import { clearRateLimitStore } from "../functions/_lib/security.js";
import { runHealthCheck } from "../workers/health-monitor/src/index.js";

function createEnv(overrides = {}) {
  return {
    ENVIRONMENT: "production",
    ALLOWED_ORIGINS: "https://app.gui-connect.com",
    BREVO_API_KEY: "test-brevo-secret",
    BREVO_SENDER: "ceo@gui-connect.com",
    BREVO_RECIPIENT: "ceo@gui-connect.com",
    BREVO_WEBHOOK_SECRET: "whsec-test-secret",
    ...overrides,
  };
}

async function runApiRoute(request, env, handler) {
  return apiMiddleware({
    request,
    env,
    next: () => handler({ request, env }),
  });
}

async function testHealthEndpoints() {
  const env = createEnv();
  for (const [url, handler] of [
    ["https://app.gui-connect.com/api/health", apiHealthGet],
    ["https://app.gui-connect.com/health", rootHealthGet],
  ]) {
    const res = await runApiRoute(new Request(url, { method: "GET" }), env, handler);
    assert.equal(res.status, 200);
    assert.equal(await res.text(), "OK");
    assert.equal(res.headers.get("X-Content-Type-Options"), "nosniff");
    assert.equal(res.headers.get("X-Frame-Options"), "DENY");
    assert.equal(res.headers.get("Cache-Control"), "no-store");
    assert.ok(res.headers.get("Strict-Transport-Security"));
  }
}

async function testCorsBehavior() {
  const env = createEnv();
  const blocked = await runApiRoute(
    new Request("https://app.gui-connect.com/api/send-email", {
      method: "OPTIONS",
      headers: { Origin: "https://evil.example.com" },
    }),
    env,
    sendEmailPost,
  );
  assert.equal(blocked.status, 403);
  assert.equal(blocked.headers.get("Access-Control-Allow-Origin"), null);

  const allowed = await runApiRoute(
    new Request("https://app.gui-connect.com/api/send-email", {
      method: "OPTIONS",
      headers: { Origin: "https://app.gui-connect.com" },
    }),
    env,
    sendEmailPost,
  );
  assert.equal(allowed.status, 204);
  assert.equal(
    allowed.headers.get("Access-Control-Allow-Origin"),
    "https://app.gui-connect.com",
  );
}

async function testSendEmailValidationAndSecurity() {
  clearRateLimitStore();
  const env = createEnv();

  const wrongType = await runApiRoute(
    new Request("https://app.gui-connect.com/api/send-email", {
      method: "POST",
      headers: { "Content-Type": "text/plain", "CF-Connecting-IP": "1.1.1.1" },
      body: "hello",
    }),
    env,
    sendEmailPost,
  );
  assert.equal(wrongType.status, 415);

  const oversizedBody = JSON.stringify({
    name: "A",
    email: "a@example.com",
    service: "web",
    message: "x".repeat(12000),
  });
  const tooLarge = await runApiRoute(
    new Request("https://app.gui-connect.com/api/send-email", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "CF-Connecting-IP": "1.1.1.2",
      },
      body: oversizedBody,
    }),
    env,
    sendEmailPost,
  );
  assert.equal(tooLarge.status, 413);

  const invalidJson = await runApiRoute(
    new Request("https://app.gui-connect.com/api/send-email", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "CF-Connecting-IP": "1.1.1.3",
      },
      body: "{bad",
    }),
    env,
    sendEmailPost,
  );
  assert.equal(invalidJson.status, 400);

  const badPhone = await runApiRoute(
    new Request("https://app.gui-connect.com/api/send-email", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "CF-Connecting-IP": "1.1.1.4",
      },
      body: JSON.stringify({
        name: "Alice",
        email: "alice@example.com",
        phone: "<script>alert(1)</script>",
        service: "web",
        message: "Need a site",
      }),
    }),
    env,
    sendEmailPost,
  );
  assert.equal(badPhone.status, 400);

  const invalidService = await runApiRoute(
    new Request("https://app.gui-connect.com/api/send-email", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "CF-Connecting-IP": "1.1.1.5",
      },
      body: JSON.stringify({
        name: "Alice",
        email: "alice@example.com",
        service: "hack",
        message: "Need a site",
      }),
    }),
    env,
    sendEmailPost,
  );
  assert.equal(invalidService.status, 400);
}

async function testSendEmailEscapingAndRateLimit() {
  clearRateLimitStore();
  const originalFetch = globalThis.fetch;
  let capturedBrevoPayload = null;

  globalThis.fetch = async (url, init) => {
    assert.equal(url, "https://api.brevo.com/v3/smtp/email");
    assert.equal(init.headers["api-key"], "test-brevo-secret");
    capturedBrevoPayload = JSON.parse(init.body);
    return new Response(JSON.stringify({ messageId: "<123@brevo>" }), {
      status: 201,
    });
  };

  try {
    const env = createEnv();
    const res = await runApiRoute(
      new Request("https://app.gui-connect.com/api/send-email", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Origin: "https://app.gui-connect.com",
          "CF-Connecting-IP": "2.2.2.2",
        },
        body: JSON.stringify({
          name: 'Alice <img src=x onerror="alert(1)">',
          email: "alice@example.com",
          phone: "+33 6 12 34 56 78",
          service: "web",
          message: "Line 1\n<script>xss()</script>",
        }),
      }),
      env,
      sendEmailPost,
    );

    assert.equal(res.status, 200);
    assert.ok(capturedBrevoPayload);
    assert.ok(!capturedBrevoPayload.htmlContent.includes("<script>"));
    assert.ok(!capturedBrevoPayload.htmlContent.includes("<img"));
    assert.ok(capturedBrevoPayload.htmlContent.includes("&lt;script&gt;"));
    assert.ok(capturedBrevoPayload.htmlContent.includes("<br>"));
    assert.ok(capturedBrevoPayload.textContent.includes("Line 1\n<script>xss()</script>"));

    // 4 more allowed (total 5), 6th must return 429
    for (let i = 0; i < 4; i += 1) {
      const okRes = await runApiRoute(
        new Request("https://app.gui-connect.com/api/send-email", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "CF-Connecting-IP": "2.2.2.2",
          },
          body: JSON.stringify({
            name: "Alice",
            email: "alice@example.com",
            service: "web",
            message: "Hello",
          }),
        }),
        env,
        sendEmailPost,
      );
      assert.equal(okRes.status, 200);
    }

    const limited = await runApiRoute(
      new Request("https://app.gui-connect.com/api/send-email", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "CF-Connecting-IP": "2.2.2.2",
        },
        body: JSON.stringify({
          name: "Alice",
          email: "alice@example.com",
          service: "web",
          message: "Hello again",
        }),
      }),
      env,
      sendEmailPost,
    );
    assert.equal(limited.status, 429);
    assert.equal(limited.headers.get("Retry-After"), "60");
  } finally {
    globalThis.fetch = originalFetch;
  }
}

async function testBrevoWebhook() {
  const unconfigured = await runApiRoute(
    new Request("https://app.gui-connect.com/api/webhooks/brevo", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ event: "delivered" }),
    }),
    createEnv({ BREVO_WEBHOOK_SECRET: "" }),
    brevoWebhookPost,
  );
  assert.equal(unconfigured.status, 503);

  const env = createEnv();
  const badSecret = await runApiRoute(
    new Request("https://app.gui-connect.com/api/webhooks/brevo", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Webhook-Secret": "wrong",
      },
      body: JSON.stringify({ event: "delivered" }),
    }),
    env,
    brevoWebhookPost,
  );
  assert.equal(badSecret.status, 401);

  const unsupportedEvent = await runApiRoute(
    new Request("https://app.gui-connect.com/api/webhooks/brevo", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: "Bearer whsec-test-secret",
      },
      body: JSON.stringify({ event: "weird_event" }),
    }),
    env,
    brevoWebhookPost,
  );
  assert.equal(unsupportedEvent.status, 400);

  const okWebhook = await runApiRoute(
    new Request("https://app.gui-connect.com/api/webhooks/brevo", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Webhook-Secret": "whsec-test-secret",
      },
      body: JSON.stringify({
        event: "hard_bounce",
        email: "user@example.com",
        "message-id": "<msg-1>",
        ts_event: 1735160000,
        reason: "Mailbox unavailable",
      }),
    }),
    env,
    brevoWebhookPost,
  );
  assert.equal(okWebhook.status, 200);

  const okBasicToken = await runApiRoute(
    new Request("https://app.gui-connect.com/api/webhooks/brevo", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: "Basic whsec-test-secret",
      },
      body: JSON.stringify({ event: "delivered", email: "user@example.com" }),
    }),
    env,
    brevoWebhookPost,
  );
  assert.equal(okBasicToken.status, 200);

  const okBasicEncoded = await runApiRoute(
    new Request("https://app.gui-connect.com/api/webhooks/brevo", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Basic ${btoa("brevo:whsec-test-secret")}`,
      },
      body: JSON.stringify({ event: "delivered", email: "user@example.com" }),
    }),
    env,
    brevoWebhookPost,
  );
  assert.equal(okBasicEncoded.status, 200);
}

async function testCronHealthMonitor() {
  const originalFetch = globalThis.fetch;
  let alertSent = false;

  globalThis.fetch = async (url) => {
    if (String(url).includes("/api/health")) {
      return new Response("OK", { status: 200 });
    }
    throw new Error(`Unexpected fetch: ${url}`);
  };
  const healthy = await runHealthCheck(createEnv());
  assert.equal(healthy.ok, true);

  globalThis.fetch = async (url) => {
    if (String(url).includes("/api/health")) {
      return new Response("ERROR", { status: 503 });
    }
    if (String(url) === "https://api.brevo.com/v3/smtp/email") {
      alertSent = true;
      return new Response("{}", { status: 201 });
    }
    throw new Error(`Unexpected fetch: ${url}`);
  };
  const unhealthy = await runHealthCheck(createEnv());
  assert.equal(unhealthy.ok, false);
  assert.equal(alertSent, true);

  globalThis.fetch = originalFetch;
}

await testHealthEndpoints();
await testCorsBehavior();
await testSendEmailValidationAndSecurity();
await testSendEmailEscapingAndRateLimit();
await testBrevoWebhook();
await testCronHealthMonitor();
console.log("Cloudflare Pages Functions, webhook, and cron monitor tests passed.");
