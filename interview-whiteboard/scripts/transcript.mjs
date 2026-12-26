// Shared by the browser, the API routes, and `npm run send:transcript`.
// Keep it free of Node-only imports.

export const MAX_TRANSCRIPT_ENTRIES = 5000;
export const MAX_ENTRY_CHARS = 4000;
export const MAX_TRANSCRIPT_CHARS = 400_000;
// The runs API documents no limit on prompt.text, so each send stays well under
// typical request limits and longer transcripts go out as numbered parts.
export const SEND_PART_CHARS = 50_000;
const SEND_HEADER_ROOM = 1_000;

const SPEAKERS = new Set(["candidate", "interviewer"]);
const SOURCES = new Set(["mic", "import"]);

/**
 * @typedef {{ id: string, at: string, speaker: "candidate" | "interviewer", text: string, source: "mic" | "import" }} TranscriptEntry
 */

/** @param {string} speaker */
export function speakerLabel(speaker) {
  return speaker === "interviewer" ? "Interviewer" : "Candidate";
}

/** @param {string} iso */
export function clockTime(iso) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "--:--:--";
  return [date.getHours(), date.getMinutes(), date.getSeconds()]
    .map((part) => String(part).padStart(2, "0"))
    .join(":");
}

/** @param {TranscriptEntry} entry */
export function formatTranscriptLine(entry) {
  return `[${clockTime(entry.at)}] ${speakerLabel(entry.speaker)}: ${entry.text}`;
}

/** @param {TranscriptEntry[]} entries */
export function formatTranscript(entries) {
  return entries.map(formatTranscriptLine).join("\n");
}

/** @param {TranscriptEntry[]} entries */
export function sortTranscript(entries) {
  return [...entries].sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
}

/**
 * Validates untrusted input. Returns the sorted entries, or null when invalid.
 * @param {unknown} value
 * @returns {TranscriptEntry[] | null}
 */
export function normalizeTranscript(value) {
  if (!Array.isArray(value) || value.length > MAX_TRANSCRIPT_ENTRIES) return null;
  /** @type {TranscriptEntry[]} */
  const entries = [];
  let total = 0;
  for (const item of value) {
    if (!item || typeof item !== "object") return null;
    const { id, at, speaker, text, source } = /** @type {Record<string, unknown>} */ (item);
    if (typeof id !== "string" || id === "" || id.length > 64) return null;
    if (typeof at !== "string" || Number.isNaN(Date.parse(at))) return null;
    if (typeof speaker !== "string" || !SPEAKERS.has(speaker)) return null;
    if (typeof source !== "string" || !SOURCES.has(source)) return null;
    if (typeof text !== "string") return null;
    const trimmed = text.trim();
    if (trimmed === "" || trimmed.length > MAX_ENTRY_CHARS) return null;
    total += trimmed.length;
    if (total > MAX_TRANSCRIPT_CHARS) return null;
    entries.push({
      id,
      at: new Date(at).toISOString(),
      speaker: /** @type {"candidate" | "interviewer"} */ (speaker),
      text: trimmed,
      source: /** @type {"mic" | "import"} */ (source),
    });
  }
  return sortTranscript(entries);
}

const TIME = String.raw`(\d{1,2}):(\d{2})(?::(\d{2}))?\s*([ap]m)?`;
const BRACKETED = new RegExp(String.raw`^\[\s*${TIME}\s*\]\s*`, "i");
const BARE_BEFORE_SPEAKER = new RegExp(String.raw`^${TIME}\s+(?=(?:interviewer|candidate)\s*:)`, "i");
const SPEAKER = /^(interviewer|candidate)\s*:\s*/i;

/**
 * Parses pasted lines. Accepts "[12:03:15] Interviewer: text", "12:03 Candidate: text",
 * "Interviewer: text", or plain text. Unlabeled lines are interviewer lines.
 * Lines without a time keep paste order, stamped from `now`.
 * @param {string} text
 * @param {Date} [now]
 * @returns {TranscriptEntry[]}
 */
export function parseImportedLines(text, now = new Date()) {
  /** @type {TranscriptEntry[]} */
  const entries = [];
  const lines = text.split(/\r?\n/);
  for (let i = 0; i < lines.length; i += 1) {
    let line = lines[i].trim();
    if (line === "") continue;

    let at = new Date(now.getTime() + i);
    const timeMatch = line.match(BRACKETED) ?? line.match(BARE_BEFORE_SPEAKER);
    if (timeMatch) {
      let hours = Number(timeMatch[1]);
      const minutes = Number(timeMatch[2]);
      const seconds = Number(timeMatch[3] ?? 0);
      const meridiem = timeMatch[4]?.toLowerCase();
      if (meridiem === "pm" && hours < 12) hours += 12;
      if (meridiem === "am" && hours === 12) hours = 0;
      if (hours < 24 && minutes < 60 && seconds < 60) {
        at = new Date(now);
        at.setHours(hours, minutes, seconds, 0);
      }
      line = line.slice(timeMatch[0].length);
    }

    /** @type {"candidate" | "interviewer"} */
    let speaker = "interviewer";
    const speakerMatch = line.match(SPEAKER);
    if (speakerMatch) {
      speaker = speakerMatch[1].toLowerCase() === "candidate" ? "candidate" : "interviewer";
      line = line.slice(speakerMatch[0].length);
    }

    const body = line.trim().slice(0, MAX_ENTRY_CHARS);
    if (body === "") continue;
    entries.push({
      id: `import-${now.getTime()}-${i}`,
      at: at.toISOString(),
      speaker,
      text: body,
      source: "import",
    });
  }
  return entries;
}

/**
 * Splits formatted transcript text on line boundaries into parts of at most `max` characters,
 * leaving room for the message header so each sent message stays within SEND_PART_CHARS.
 * @param {string} text
 * @param {number} [max]
 */
export function splitForSend(text, max = SEND_PART_CHARS - SEND_HEADER_ROOM) {
  /** @type {string[]} */
  const parts = [];
  let current = "";
  for (const line of text.split("\n")) {
    const pieces = [];
    for (let start = 0; start < line.length || start === 0; start += max) {
      pieces.push(line.slice(start, start + max));
      if (line.length === 0) break;
    }
    for (const piece of pieces) {
      const next = current === "" ? piece : `${current}\n${piece}`;
      if (next.length > max && current !== "") {
        parts.push(current);
        current = piece;
      } else {
        current = next;
      }
    }
  }
  if (current !== "") parts.push(current);
  return parts;
}
