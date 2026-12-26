import { hostedMode } from "@/lib/db";
import { allowStateChange, noStoreHeaders } from "@/lib/whiteboard";

export const runtime = "nodejs";

export async function POST(request: Request) {
  if (hostedMode()) {
    return Response.json({ error: "not found" }, { status: 404, headers: noStoreHeaders("application/json") });
  }
  if (!allowStateChange(request)) {
    return Response.json({ error: "forbidden" }, { status: 403, headers: noStoreHeaders("application/json") });
  }
  let what = "whiteboard";
  try {
    const body = (await request.json()) as { what?: unknown };
    if (body?.what === "transcript") what = "transcript";
  } catch {
    // An empty body sends the whiteboard.
  }
  try {
    const { sendTranscript, sendWhiteboard } = await import("../../../../scripts/send-whiteboard.mjs");
    const result = what === "transcript" ? await sendTranscript({ dryRun: false }) : await sendWhiteboard({ dryRun: false });
    return Response.json(
      { ok: true, status: result.status, parts: "parts" in result ? result.parts : 1 },
      { headers: noStoreHeaders("application/json") },
    );
  } catch (error) {
    const message = error instanceof Error ? error.message : "send failed";
    return Response.json({ error: message }, { status: 400, headers: noStoreHeaders("application/json") });
  }
}
