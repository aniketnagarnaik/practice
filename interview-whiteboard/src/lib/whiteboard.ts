import { normalizeTranscript } from "../../scripts/transcript.mjs";
import { hostedMode, sql } from "./db";
import { readFileState, writeFileState } from "./files";
import {
  EMPTY_DIAGRAM,
  EMPTY_PNG,
  TIMER_MS,
  type TimerState,
  type TranscriptEntry,
  type WhiteboardState,
} from "./types";

export {
  EMPTY_DIAGRAM,
  EMPTY_PNG,
  MAX_DIAGRAM_JSON_CHARS,
  MAX_NOTES_CHARS,
  MAX_PNG_BYTES,
  TIMER_MS,
} from "./types";
export type { TimerState, TranscriptEntry, WhiteboardState } from "./types";

type WriteInput = {
  notes: string;
  diagram: unknown;
  png: Buffer;
  timer: TimerState;
  transcript?: TranscriptEntry[];
};

type StateRow = {
  notes: string;
  diagram_json: unknown;
  diagram_png: Buffer | Uint8Array | null;
  timer_remaining_ms: number;
  timer_running: boolean;
  timer_updated_at: Date | string;
  transcript_json: unknown;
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

async function readPostgresState(): Promise<WhiteboardState> {
  const rows = await sql<StateRow>(
    `select notes, diagram_json, diagram_png, timer_remaining_ms, timer_running, timer_updated_at,
            transcript_json, updated_at
     from whiteboard_state where id = 1`,
  );
  const row = rows[0];
  if (!row) {
    return {
      notes: "",
      diagram: EMPTY_DIAGRAM,
      png: EMPTY_PNG,
      timer: { remainingMs: TIMER_MS, running: false },
      transcript: [],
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
    transcript: normalizeTranscript(row.transcript_json) ?? [],
    updatedAt: new Date(row.updated_at).toISOString(),
  };
}

async function writePostgresState(input: WriteInput): Promise<void> {
  // A null transcript ($6) keeps the stored one, so a tab loaded before the
  // transcript existed cannot wipe it.
  await sql(
    `insert into whiteboard_state (
       id, notes, diagram_json, diagram_png, timer_remaining_ms, timer_running, timer_updated_at,
       transcript_json, updated_at
     ) values (1, $1, $2::jsonb, $3, $4, $5, now(), coalesce($6::jsonb, '[]'::jsonb), now())
     on conflict (id) do update set
       notes = excluded.notes,
       diagram_json = excluded.diagram_json,
       diagram_png = excluded.diagram_png,
       timer_remaining_ms = excluded.timer_remaining_ms,
       timer_running = excluded.timer_running,
       timer_updated_at = excluded.timer_updated_at,
       transcript_json = coalesce($6::jsonb, whiteboard_state.transcript_json),
       updated_at = excluded.updated_at`,
    [
      input.notes,
      JSON.stringify(input.diagram),
      input.png,
      input.timer.remainingMs,
      input.timer.running,
      input.transcript ? JSON.stringify(input.transcript) : null,
    ],
  );
}

export async function readState(): Promise<WhiteboardState> {
  if (hostedMode()) return readPostgresState();
  if ((process.env.CURSOR_APP_ID?.trim() ?? "") !== "") {
    throw new Error("DATABASE_URL is not set: declare the database in cursor-app.json and publish again");
  }
  return readFileState();
}

export async function writeState(input: WriteInput): Promise<void> {
  if (hostedMode()) {
    await writePostgresState(input);
    return;
  }
  if ((process.env.CURSOR_APP_ID?.trim() ?? "") !== "") {
    throw new Error("DATABASE_URL is not set: declare the database in cursor-app.json and publish again");
  }
  await writeFileState(input);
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
