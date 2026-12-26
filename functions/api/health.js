import { applySecurityHeaders } from "../_lib/security.js";

export async function onRequestGet(context) {
  const headers = new Headers({
    "Content-Type": "text/plain; charset=utf-8",
  });
  applySecurityHeaders(headers, context.env);
  return new Response("OK", { status: 200, headers });
}
