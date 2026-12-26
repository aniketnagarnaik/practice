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

export const EMPTY_PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==",
  "base64",
);

export type TimerState = {
  remainingMs: number;
  running: boolean;
};

export type TranscriptEntry = {
  id: string;
  at: string;
  speaker: "candidate" | "interviewer";
  text: string;
  source: "mic" | "import";
};

export type WhiteboardState = {
  notes: string;
  diagram: unknown;
  png: Buffer;
  timer: TimerState;
  transcript: TranscriptEntry[];
  updatedAt: string;
};
