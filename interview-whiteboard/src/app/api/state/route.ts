import { requireIdentity } from "../../../../cursor/identity";
import {
  MAX_DIAGRAM_JSON_CHARS,
  MAX_NOTES_CHARS,
  MAX_PNG_BYTES,
  TIMER_MS,
  allowStateChange,
  noStoreHeaders,
  readState,
  writeState,
} from "@/lib/whiteboard";

export const runtime = "nodejs";

export async function GET(request: Request) {
  const identity = await requireIdentity(request);
  if (identity instanceof Response) return identity;
  const state = await readState();
  return Response.json(
    {
      notes: state.notes,
      diagram: state.diagram,
      timer: state.timer,
      updatedAt: state.updatedAt,
    },
    { headers: noStoreHeaders("application/json") },
  );
}

export async function POST(request: Request) {
  const identity = await requireIdentity(request);
  if (identity instanceof Response) return identity;
  if (!allowStateChange(request)) {
    return Response.json({ error: "forbidden" }, { status: 403, headers: noStoreHeaders("application/json") });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "invalid json" }, { status: 400, headers: noStoreHeaders("application/json") });
  }
  if (!body || typeof body !== "object") {
    return Response.json({ error: "invalid body" }, { status: 400, headers: noStoreHeaders("application/json") });
  }

  const payload = body as {
    notes?: unknown;
    diagram?: unknown;
    pngBase64?: unknown;
    timer?: { remainingMs?: unknown; running?: unknown };
  };

  if (typeof payload.notes !== "string" || payload.notes.length > MAX_NOTES_CHARS) {
    return Response.json({ error: "invalid notes" }, { status: 400, headers: noStoreHeaders("application/json") });
  }
  if (!payload.diagram || typeof payload.diagram !== "object") {
    return Response.json({ error: "invalid diagram" }, { status: 400, headers: noStoreHeaders("application/json") });
  }
  const diagramText = JSON.stringify(payload.diagram);
  if (diagramText.length > MAX_DIAGRAM_JSON_CHARS) {
    return Response.json({ error: "diagram too large" }, { status: 413, headers: noStoreHeaders("application/json") });
  }
  if (typeof payload.pngBase64 !== "string") {
    return Response.json({ error: "invalid png" }, { status: 400, headers: noStoreHeaders("application/json") });
  }
  let png: Buffer;
  try {
    png = Buffer.from(payload.pngBase64, "base64");
  } catch {
    return Response.json({ error: "invalid png" }, { status: 400, headers: noStoreHeaders("application/json") });
  }
  if (png.length === 0 || png.length > MAX_PNG_BYTES) {
    return Response.json({ error: "invalid png" }, { status: 400, headers: noStoreHeaders("application/json") });
  }
  const remainingMs = Number(payload.timer?.remainingMs);
  const running = payload.timer?.running;
  if (!Number.isFinite(remainingMs) || remainingMs < 0 || remainingMs > TIMER_MS || typeof running !== "boolean") {
    return Response.json({ error: "invalid timer" }, { status: 400, headers: noStoreHeaders("application/json") });
  }

  await writeState({
    notes: payload.notes,
    diagram: payload.diagram,
    png,
    timer: { remainingMs: Math.round(remainingMs), running: running && remainingMs > 0 },
  });

  return Response.json({ ok: true, updatedAt: new Date().toISOString() }, { headers: noStoreHeaders("application/json") });
}
