const CHECK_TIMEOUT_MS = 8000;

async function notifyFailure(env, details) {
  if (!env?.BREVO_API_KEY) {
    console.error("Healthcheck failed (BREVO_API_KEY unset for alert):", details);
    return;
  }

  const sender = env.ALERT_SENDER || "ceo@gui-connect.com";
  const recipient = env.ALERT_RECIPIENT || sender;

  const response = await fetch("https://api.brevo.com/v3/smtp/email", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "api-key": env.BREVO_API_KEY,
    },
    body: JSON.stringify({
      sender: { email: sender },
      to: [{ email: recipient }],
      subject: "[ALERT] GUI CONNECT healthcheck failed",
      textContent: `Scheduled healthcheck failed at ${new Date().toISOString()}\n${details}`,
    }),
  });

  if (!response.ok) {
    console.error("Failed to send healthcheck alert via Brevo:", response.status);
  }
}

export async function runHealthCheck(env) {
  const targetUrl = env?.TARGET_HEALTH_URL || "https://app.gui-connect.com/api/health";
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), CHECK_TIMEOUT_MS);

  try {
    const response = await fetch(targetUrl, {
      method: "GET",
      signal: controller.signal,
    });
    const bodyText = (await response.text()).trim();
    if (!response.ok || bodyText !== "OK") {
      const details = `Target=${targetUrl} status=${response.status} body=${bodyText.slice(0, 100)}`;
      console.error("Healthcheck unhealthy:", details);
      await notifyFailure(env, details);
      return { ok: false, status: response.status, details };
    }
    return { ok: true, status: response.status };
  } catch (error) {
    const details = `Target=${targetUrl} error=${error?.message || String(error)}`;
    console.error("Healthcheck exception:", details);
    await notifyFailure(env, details);
    return { ok: false, status: 0, details };
  } finally {
    clearTimeout(timeout);
  }
}

export default {
  async scheduled(_controller, env, ctx) {
    ctx.waitUntil(runHealthCheck(env));
  },
};
