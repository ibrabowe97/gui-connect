import {
  applySecurityHeaders,
  getCorsResult,
  jsonResponse,
} from "../_lib/security.js";

export async function onRequest(context) {
  const { request, env } = context;
  const cors = getCorsResult(request, env);

  if (!cors.allowed) {
    return jsonResponse({ error: "Origin not allowed" }, 403, env);
  }

  if (request.method === "OPTIONS") {
    const headers = new Headers({
      "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type",
      "Access-Control-Max-Age": "86400",
      Vary: "Origin",
    });
    if (cors.origin) {
      headers.set("Access-Control-Allow-Origin", cors.origin);
    }
    applySecurityHeaders(headers, env);
    return new Response(null, { status: 204, headers });
  }

  try {
    const response = await context.next();
    const headers = new Headers(response.headers);
    applySecurityHeaders(headers, env);
    if (cors.origin) {
      headers.set("Access-Control-Allow-Origin", cors.origin);
      headers.set("Vary", "Origin");
    }
    return new Response(response.body, {
      status: response.status,
      statusText: response.statusText,
      headers,
    });
  } catch (error) {
    console.error("API middleware error:", error?.message || error);
    return jsonResponse({ error: "Internal server error" }, 500, env);
  }
}
