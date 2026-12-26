import {
  BREVO_TIMEOUT_MS,
  checkRateLimit,
  escapeHtml,
  htmlWithLineBreaks,
  jsonResponse,
  readJsonWithLimit,
  validateContactPayload,
} from "../_lib/security.js";

export async function onRequestPost(context) {
  const { request, env } = context;

  const rateLimit = await checkRateLimit(request, env);
  if (rateLimit.limited) {
    return jsonResponse({ error: "Too many requests" }, 429, env, {
      "Retry-After": String(rateLimit.retryAfterSeconds),
    });
  }

  const parsed = await readJsonWithLimit(request);
  if (parsed.error) {
    return jsonResponse({ error: parsed.error }, parsed.status, env);
  }

  const validation = validateContactPayload(parsed.body);
  if (validation.error) {
    return jsonResponse({ error: validation.error }, 400, env);
  }

  const brevoApiKey = env?.BREVO_API_KEY;
  if (!brevoApiKey) {
    console.error("BREVO_API_KEY is not configured on Cloudflare Pages.");
    return jsonResponse({ error: "Server configuration error" }, 500, env);
  }

  const { name, email, phone, serviceLabel, message } = validation.value;
  const brevoSender = env?.BREVO_SENDER || "ceo@gui-connect.com";
  const brevoRecipient = env?.BREVO_RECIPIENT || brevoSender;

  const emailSubject = `Contact GUI CONNECT - ${serviceLabel}`;
  const htmlContent = `
    <h2>Nouveau message de contact</h2>
    <p><strong>Nom:</strong> ${escapeHtml(name)}</p>
    <p><strong>Email:</strong> ${escapeHtml(email)}</p>
    <p><strong>Téléphone:</strong> ${escapeHtml(phone || "N/A")}</p>
    <p><strong>Service:</strong> ${escapeHtml(serviceLabel)}</p>
    <p><strong>Message:</strong><br>${htmlWithLineBreaks(message)}</p>
  `;
  const textContent = [
    "Nouveau message de contact",
    `Nom: ${name}`,
    `Email: ${email}`,
    `Téléphone: ${phone || "N/A"}`,
    `Service: ${serviceLabel}`,
    "Message:",
    message,
  ].join("\n");

  const payload = {
    sender: { email: brevoSender },
    to: [{ email: brevoRecipient }],
    subject: emailSubject,
    replyTo: { email, name },
    htmlContent,
    textContent,
  };

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), BREVO_TIMEOUT_MS);

  try {
    const response = await fetch("https://api.brevo.com/v3/smtp/email", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "api-key": brevoApiKey,
      },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });

    if (!response.ok) {
      const errorText = await response.text();
      console.error("Brevo API error:", {
        status: response.status,
        body: errorText.slice(0, 300),
      });
      throw new Error("Failed to send email via Brevo");
    }

    return jsonResponse({ message: "Email sent successfully" }, 200, env);
  } catch (error) {
    console.error("Send email error:", error?.message || error);
    return jsonResponse({ error: "Internal server error" }, 500, env);
  } finally {
    clearTimeout(timeout);
  }
}
