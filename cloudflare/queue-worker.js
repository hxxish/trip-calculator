const UPSTREAM = "https://my.port.mv/vehicle_queue_new_api";
const ALLOWED_ORIGINS = new Set([
  "https://hxxish.github.io",
  "http://localhost:3000",
  "http://127.0.0.1:3000"
]);

function cors(origin) {
  return {
    "Access-Control-Allow-Origin": ALLOWED_ORIGINS.has(origin) ? origin : "https://hxxish.github.io",
    "Access-Control-Allow-Methods": "GET, OPTIONS",
    "Access-Control-Allow-Headers": "Accept, Content-Type",
    "Access-Control-Max-Age": "86400",
    "Vary": "Origin"
  };
}

export default {
  async fetch(request) {
    const origin = request.headers.get("Origin") || "";
    const headers = cors(origin);
    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers });
    if (request.method !== "GET") return Response.json({ error: "Method not allowed" }, { status: 405, headers });
    try {
      const upstream = await fetch(UPSTREAM, {
        headers: { Accept: "application/json" },
        cf: { cacheTtl: 0, cacheEverything: false }
      });
      return new Response(await upstream.text(), {
        status: upstream.status,
        headers: {
          ...headers,
          "Content-Type": upstream.headers.get("Content-Type") || "application/json; charset=utf-8",
          "Cache-Control": "no-store"
        }
      });
    } catch {
      return Response.json({ errors: true, message: "Queue provider unavailable" }, {
        status: 502, headers: { ...headers, "Cache-Control": "no-store" }
      });
    }
  }
};
