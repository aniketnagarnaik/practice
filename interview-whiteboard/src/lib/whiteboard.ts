import { sql } from "./db";

export const TIMER_MS = 45 * 60 * 1000;
export const MAX_NOTES_CHARS = 200_000;
export const MAX_DIAGRAM_JSON_CHARS = 5_000_000;
export const MAX_PNG_BYTES = 8_000_000;

export const EMPTY_DIAGRAM = {
  type: "excalidraw",
  version: 2,
  source: "interview-whiteboard",
  elements: [] as unknown[],
  appState: {},
  files: {},
};

// 1x1 white PNG used until the first diagram export is saved.
export const EMPTY_PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==",
  "base64",
);

export type TimerState = {
  remainingMs: number;
  running: boolean;
};

export type WhiteboardState = {
  notes: string;
  diagram: unknown;
  png: Buffer;
  timer: TimerState;
  updatedAt: string;
};

type StateRow = {
  notes: string;
  diagram_json: unknown;
  diagram_png: Buffer | Uint8Array | null;
  timer_remaining_ms: number;
  timer_running: boolean;
  timer_updated_at: Date | string;
  updated_at: Date | string;
};

function asBuffer(value: Buffer | Uint8Array | null): Buffer {
  if (!value) return EMPTY_PNG;
  if (Buffer.isBuffer(value)) return value;
  return Buffer.from(value);
}

function remainingNow(row: StateRow): number {
  const stored = Math.max(0, Math.min(TIMER_MS, Number(row.timer_remaining_ms) || 0));
  if (!row.timer_running) return stored;
  const updated = new Date(row.timer_updated_at).getTime();
  const elapsed = Number.isFinite(updated) ? Date.now() - updated : 0;
  return Math.max(0, stored - elapsed);
}

export async function readState(): Promise<WhiteboardState> {
  const rows = await sql<StateRow>(
    `select notes, diagram_json, diagram_png, timer_remaining_ms, timer_running, timer_updated_at, updated_at
     from whiteboard_state where id = 1`,
  );
  const row = rows[0];
  if (!row) {
    return {
      notes: "",
      diagram: EMPTY_DIAGRAM,
      png: EMPTY_PNG,
      timer: { remainingMs: TIMER_MS, running: false },
      updatedAt: new Date(0).toISOString(),
    };
  }
  const remainingMs = remainingNow(row);
  return {
    notes: row.notes ?? "",
    diagram: row.diagram_json ?? EMPTY_DIAGRAM,
    png: asBuffer(row.diagram_png),
    timer: {
      remainingMs,
      running: Boolean(row.timer_running) && remainingMs > 0,
    },
    updatedAt: new Date(row.updated_at).toISOString(),
  };
}

export async function writeState(input: {
  notes: string;
  diagram: unknown;
  png: Buffer;
  timer: TimerState;
}): Promise<void> {
  await sql(
    `insert into whiteboard_state (
       id, notes, diagram_json, diagram_png, timer_remaining_ms, timer_running, timer_updated_at, updated_at
     ) values (1, $1, $2::jsonb, $3, $4, $5, now(), now())
     on conflict (id) do update set
       notes = excluded.notes,
       diagram_json = excluded.diagram_json,
       diagram_png = excluded.diagram_png,
       timer_remaining_ms = excluded.timer_remaining_ms,
       timer_running = excluded.timer_running,
       timer_updated_at = excluded.timer_updated_at,
       updated_at = excluded.updated_at`,
    [
      input.notes,
      JSON.stringify(input.diagram),
      input.png,
      input.timer.remainingMs,
      input.timer.running,
    ],
  );
}

export function noStoreHeaders(contentType: string): HeadersInit {
  return {
    "content-type": contentType,
    "cache-control": "private, no-store",
  };
}

export function allowStateChange(request: Request): boolean {
  const site = request.headers.get("sec-fetch-site");
  if (site === "same-origin" || site === "none") return true;
  if (site) return false;
  const origin = request.headers.get("origin");
  return origin !== null && origin !== "null";
}
