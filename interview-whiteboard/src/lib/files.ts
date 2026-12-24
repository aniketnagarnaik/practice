import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import { EMPTY_DIAGRAM, EMPTY_PNG, TIMER_MS, type TimerState, type WhiteboardState } from "./types";

const NOTES_FILE = "notes.txt";
const PNG_FILE = "diagram.png";
const JSON_FILE = "diagram.json";
const TIMER_FILE = "timer.json";

export function dataDir(): string {
  const override = process.env.WHITEBOARD_DATA_DIR?.trim() ?? "";
  return path.resolve(override !== "" ? override : path.join(process.cwd(), "whiteboard-data"));
}

function filePath(name: string): string {
  return path.join(dataDir(), name);
}

async function atomicWrite(name: string, data: Buffer | string): Promise<void> {
  const dir = dataDir();
  await mkdir(dir, { recursive: true });
  const dest = filePath(name);
  const tmp = `${dest}.tmp`;
  await writeFile(tmp, data);
  await rename(tmp, dest);
}

async function readOptional(name: string): Promise<Buffer | null> {
  try {
    return await readFile(filePath(name));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw error;
  }
}

function remainingNow(timer: { remainingMs: number; running: boolean; updatedAt: string }): TimerState {
  const stored = Math.max(0, Math.min(TIMER_MS, Number(timer.remainingMs) || 0));
  if (!timer.running) return { remainingMs: stored, running: false };
  const updated = new Date(timer.updatedAt).getTime();
  const elapsed = Number.isFinite(updated) ? Date.now() - updated : 0;
  const remainingMs = Math.max(0, stored - elapsed);
  return { remainingMs, running: remainingMs > 0 };
}

export async function readFileState(): Promise<WhiteboardState> {
  const notesBuf = await readOptional(NOTES_FILE);
  const pngBuf = await readOptional(PNG_FILE);
  const jsonBuf = await readOptional(JSON_FILE);
  const timerBuf = await readOptional(TIMER_FILE);

  let diagram: unknown = EMPTY_DIAGRAM;
  if (jsonBuf) {
    try {
      diagram = JSON.parse(jsonBuf.toString("utf8"));
    } catch {
      diagram = EMPTY_DIAGRAM;
    }
  }

  let timer: TimerState = { remainingMs: TIMER_MS, running: false };
  let updatedAt = new Date(0).toISOString();
  if (timerBuf) {
    try {
      const parsed = JSON.parse(timerBuf.toString("utf8")) as {
        remainingMs?: number;
        running?: boolean;
        updatedAt?: string;
      };
      updatedAt = parsed.updatedAt ?? updatedAt;
      timer = remainingNow({
        remainingMs: parsed.remainingMs ?? TIMER_MS,
        running: Boolean(parsed.running),
        updatedAt,
      });
    } catch {
      timer = { remainingMs: TIMER_MS, running: false };
    }
  }

  return {
    notes: notesBuf ? notesBuf.toString("utf8") : "",
    diagram,
    png: pngBuf && pngBuf.length > 0 ? pngBuf : EMPTY_PNG,
    timer,
    updatedAt,
  };
}

export async function writeFileState(input: {
  notes: string;
  diagram: unknown;
  png: Buffer;
  timer: TimerState;
}): Promise<void> {
  const updatedAt = new Date().toISOString();
  await atomicWrite(NOTES_FILE, input.notes);
  await atomicWrite(PNG_FILE, input.png);
  await atomicWrite(JSON_FILE, `${JSON.stringify(input.diagram, null, 2)}\n`);
  await atomicWrite(
    TIMER_FILE,
    `${JSON.stringify({ remainingMs: input.timer.remainingMs, running: input.timer.running, updatedAt }, null, 2)}\n`,
  );
}
