import { readFileSync } from "node:fs";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import { normalizeTranscript } from "../../scripts/transcript.mjs";
import {
  EMPTY_DIAGRAM,
  EMPTY_PNG,
  TIMER_MS,
  type TimerState,
  type TranscriptEntry,
  type WhiteboardState,
} from "./types";

const NOTES_FILE = "notes.txt";
const PNG_FILE = "diagram.png";
const JSON_FILE = "diagram.json";
const TIMER_FILE = "timer.json";
const TRANSCRIPT_FILE = "transcript.json";

function isProjectRoot(dir: string): boolean {
  try {
    const pkg = JSON.parse(readFileSync(path.join(dir, "package.json"), "utf8")) as { name?: string };
    return pkg.name === "interview-whiteboard";
  } catch {
    return false;
  }
}

function projectRoot(): string {
  const fromEnv = process.env.WHITEBOARD_PROJECT_ROOT?.trim() ?? "";
  if (fromEnv !== "") return path.resolve(fromEnv);

  // Resolve from the running process, never from the module URL. Next/Turbopack
  // rewrites import.meta.url when it bundles server code, and that value can
  // point at the machine that compiled the route.
  const cwd = process.cwd();
  if (isProjectRoot(cwd)) return cwd;

  let dir = cwd;
  for (let i = 0; i < 8; i += 1) {
    const parent = path.dirname(dir);
    if (parent === dir) break;
    dir = parent;
    if (isProjectRoot(dir)) return dir;
  }
  return cwd;
}

export function dataDir(): string {
  const override = process.env.WHITEBOARD_DATA_DIR?.trim() ?? "";
  if (override === "") return path.join(projectRoot(), "whiteboard-data");
  return path.isAbsolute(override) ? override : path.resolve(projectRoot(), override);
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
  const transcriptBuf = await readOptional(TRANSCRIPT_FILE);

  let transcript: TranscriptEntry[] = [];
  if (transcriptBuf) {
    try {
      transcript = normalizeTranscript(JSON.parse(transcriptBuf.toString("utf8"))) ?? [];
    } catch {
      transcript = [];
    }
  }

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
    transcript,
    updatedAt,
  };
}

export async function writeFileState(input: {
  notes: string;
  diagram: unknown;
  png: Buffer;
  timer: TimerState;
  transcript?: TranscriptEntry[];
}): Promise<void> {
  const updatedAt = new Date().toISOString();
  await atomicWrite(NOTES_FILE, input.notes);
  await atomicWrite(PNG_FILE, input.png);
  await atomicWrite(JSON_FILE, `${JSON.stringify(input.diagram, null, 2)}\n`);
  await atomicWrite(
    TIMER_FILE,
    `${JSON.stringify({ remainingMs: input.timer.remainingMs, running: input.timer.running, updatedAt }, null, 2)}\n`,
  );
  if (input.transcript) {
    await atomicWrite(TRANSCRIPT_FILE, `${JSON.stringify(input.transcript, null, 2)}\n`);
  }
}
