// The app might not have loaded authentication yet. Accept only bounded,
// same-origin diagnostic signals and never read a body, cookies or a URL query.
const codes = new Set([
  "script",
  "chunk",
  "parse",
  "timeout",
  "exception",
  "rejection",
  "render",
  "recovered",
]);
const phases = new Set(["start", "repeat", "app"]);
let minute = 0;
let logged = 0;

export function POST(request: Request) {
  const reply = (status: number) =>
    new Response(null, { status, headers: { "Cache-Control": "no-store" } });
  const headers = request.headers;
  const host = headers.get("host") ?? new URL(request.url).host;
  const protocol =
    headers.get("x-forwarded-proto") ??
    new URL(request.url).protocol.slice(0, -1);
  if (
    headers.get("sec-fetch-site") !== "same-origin" ||
    headers.get("origin") !== protocol + "://" + host
  )
    return reply(403);
  const code = headers.get("x-diam-event") ?? "";
  const phase = headers.get("x-diam-phase") ?? "";
  const file = headers.get("x-diam-asset") ?? "-";
  if (
    // Next can wrap an empty POST in a non-null ReadableStream.
    (headers.get("content-length") ?? "0") !== "0" ||
    headers.has("transfer-encoding") ||
    headers.has("content-type") ||
    !codes.has(code) ||
    !phases.has(phase) ||
    (file !== "-" &&
      !/^(?:(?:[0-9]{1,8}|layout|page|main-app|webpack|[a-f0-9]{8})[.-])?[a-f0-9]{8,32}\.js$/.test(
        file,
      ))
  )
    return reply(400);

  // Per-process cap on log volume even if a client keeps reporting failures.
  const now = Math.floor(Date.now() / 60000);
  if (now !== minute) {
    minute = now;
    logged = 0;
  }
  if (logged++ < 120)
    console.info("diam.client", JSON.stringify({ code, phase, file }));
  return reply(204);
}
