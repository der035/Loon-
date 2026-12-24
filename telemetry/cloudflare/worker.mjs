export { HourBudget } from "./budget.mjs";

const path = "/v1/events";

function reply(status) {
  return new Response(null, {status, headers: {"Cache-Control": "no-store"}});
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const budget = ["/v1/budget/reserve", "/v1/budget/reserve-group", "/v1/budget/settle", "/v1/budget/status"].includes(url.pathname);
    if (request.method !== "POST" || (!budget && url.pathname !== path) || url.search) return reply(404);

    const token = request.headers.get("Authorization") || "";
    if (!env.WRITE_TOKEN || !/^Bearer [0-9a-f]{64}$/.test(token)) return reply(401);
    const expected = "Bearer " + env.WRITE_TOKEN;
    let different = token.length ^ expected.length;
    for (let i = 0; i < token.length; i++) different |= token.charCodeAt(i) ^ expected.charCodeAt(i);
    if (different) return reply(401);
    if (Number(request.headers.get("Content-Length")) > 4096) return reply(413);
    if (!request.body) return reply(400);

    const reader = request.body.getReader();
    const body = new Uint8Array(4096);
    let length = 0;
    try {
      for (;;) {
        const {value, done} = await reader.read();
        if (done) break;
        if (length + value.length > body.length) {
          await reader.cancel();
          return reply(413);
        }
        body.set(value, length);
        length += value.length;
      }
      if (length === 0) return reply(400);
      if (budget) {
        const ledger=env.HOURLY_BUDGET.get(env.HOURLY_BUDGET.idFromName("youtube-v3"));
        return await ledger.fetch(new Request(url,{method:"POST",body:body.subarray(0,length)}));
      }
      const response = await env.TELEMETRY_ORIGIN.fetch("http://127.0.0.1:18943" + path, {
        method: "POST",
        headers: {"Authorization": token, "Content-Type": "application/json"},
        body: body.subarray(0, length),
        redirect: "manual",
      });
      return reply([204, 400, 401, 413, 429].includes(response.status) ? response.status : 503);
    } catch {
      return reply(503);
    }
  },
};
