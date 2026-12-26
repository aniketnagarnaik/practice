"use client";

import { useEffect, useRef, useState } from "react";
import type { TranscriptEntry } from "@/lib/types";
import {
  MAX_ENTRY_CHARS,
  SEND_PART_CHARS,
  clockTime,
  formatTranscript,
  parseImportedLines,
  speakerLabel,
  splitForSend,
} from "../../scripts/transcript.mjs";

type Speaker = TranscriptEntry["speaker"];

type RecognitionResult = { isFinal: boolean; 0?: { transcript: string } };
type RecognitionEvent = { resultIndex: number; results: ArrayLike<RecognitionResult> };
type Recognition = {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((event: RecognitionEvent) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  onstart: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
};
type RecognitionCtor = new () => Recognition;

function recognitionCtor(): RecognitionCtor | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as { SpeechRecognition?: RecognitionCtor; webkitSpeechRecognition?: RecognitionCtor };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

const FATAL_ERRORS: Record<string, string> = {
  "not-allowed": "Microphone access is blocked. Allow it from the icon in Chrome's address bar, then press Start.",
  "service-not-allowed": "Chrome's speech service is blocked for this page.",
  "audio-capture": "No microphone was found.",
  network: "Chrome's speech service could not be reached. Check the network, then press Start.",
  "language-not-supported": "Speech recognition does not support this browser language.",
};

type Props = {
  entries: TranscriptEntry[];
  onAdd: (entries: TranscriptEntry[]) => void;
  onRemove: (id: string) => void;
  onClear: () => void;
  onSend: (() => Promise<string>) | null;
};

export function TranscriptPanel({ entries, onAdd, onRemove, onClear, onSend }: Props) {
  const [supported] = useState(() => recognitionCtor() !== null);
  const [listening, setListening] = useState(false);
  const [micSpeaker, setMicSpeaker] = useState<Speaker>("candidate");
  const [interim, setInterim] = useState("");
  const [micStatus, setMicStatus] = useState(
    supported ? "" : "Live capture needs Google Chrome. You can still paste lines below.",
  );
  const [importText, setImportText] = useState("");
  const [actionStatus, setActionStatus] = useState("");
  const recRef = useRef<Recognition | null>(null);
  const wantRef = useRef(false);
  const speakerRef = useRef<Speaker>(micSpeaker);
  const phraseStartRef = useRef<string | null>(null);
  const onAddRef = useRef(onAdd);
  const listRef = useRef<HTMLOListElement | null>(null);

  useEffect(() => {
    onAddRef.current = onAdd;
  }, [onAdd]);
  useEffect(() => {
    speakerRef.current = micSpeaker;
  }, [micSpeaker]);
  useEffect(() => {
    const list = listRef.current;
    if (list) list.scrollTop = list.scrollHeight;
  }, [entries.length, interim]);
  useEffect(
    () => () => {
      wantRef.current = false;
      recRef.current?.abort();
    },
    [],
  );

  const start = () => {
    const Ctor = recognitionCtor();
    if (!Ctor || recRef.current) return;
    const rec = new Ctor();
    rec.continuous = true;
    rec.interimResults = true;
    rec.lang = navigator.language || "en-US";
    rec.onstart = () => setMicStatus("Listening…");
    rec.onresult = (event) => {
      let interimText = "";
      const finals: string[] = [];
      for (let i = event.resultIndex; i < event.results.length; i += 1) {
        const result = event.results[i];
        const text = result?.[0]?.transcript ?? "";
        if (result?.isFinal) finals.push(text);
        else interimText += text;
      }
      if (!phraseStartRef.current && (interimText.trim() !== "" || finals.length > 0)) {
        phraseStartRef.current = new Date().toISOString();
      }
      const finalText = finals.join(" ").replace(/\s+/g, " ").trim();
      if (finalText !== "") {
        onAddRef.current([
          {
            id: crypto.randomUUID(),
            at: phraseStartRef.current ?? new Date().toISOString(),
            speaker: speakerRef.current,
            text: finalText.slice(0, MAX_ENTRY_CHARS),
            source: "mic",
          },
        ]);
        phraseStartRef.current = interimText.trim() !== "" ? new Date().toISOString() : null;
      }
      setInterim(interimText.trim());
    };
    rec.onerror = (event) => {
      const fatal = FATAL_ERRORS[event.error];
      if (fatal) {
        wantRef.current = false;
        setMicStatus(fatal);
      }
    };
    // Chrome ends continuous recognition after silence or about a minute; restart until Stop.
    rec.onend = () => {
      setInterim("");
      phraseStartRef.current = null;
      if (wantRef.current) {
        window.setTimeout(() => {
          if (!wantRef.current) return;
          try {
            rec.start();
          } catch {
            // Already restarting.
          }
        }, 250);
        return;
      }
      recRef.current = null;
      setListening(false);
      setMicStatus((prev) => (prev === "Listening…" || prev === "Starting microphone…" ? "Stopped" : prev));
    };
    wantRef.current = true;
    recRef.current = rec;
    setListening(true);
    setMicStatus("Starting microphone…");
    try {
      rec.start();
    } catch {
      wantRef.current = false;
      recRef.current = null;
      setListening(false);
      setMicStatus("Could not start the microphone.");
    }
  };

  const stop = () => {
    wantRef.current = false;
    recRef.current?.stop();
  };

  const addImported = () => {
    const added = parseImportedLines(importText);
    if (added.length === 0) return;
    onAdd(added);
    setImportText("");
    setActionStatus(`Added ${added.length} line${added.length === 1 ? "" : "s"}`);
  };

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(formatTranscript(entries));
      setActionStatus("Copied");
    } catch {
      setActionStatus("Copy failed");
    }
  };

  const send = async () => {
    if (!onSend) return;
    setActionStatus("Sending…");
    setActionStatus(await onSend());
  };

  const clear = () => {
    if (entries.length === 0) return;
    if (!window.confirm("Clear the whole transcript? This cannot be undone.")) return;
    onClear();
    setActionStatus("Cleared");
  };

  const text = formatTranscript(entries);
  const parts = entries.length === 0 ? 0 : splitForSend(text).length;

  return (
    <section className="transcript" aria-label="Session transcript">
      <div className="transcript-head">
        <h2>Transcript</h2>
        <span className="transcript-meta">
          {entries.length} line{entries.length === 1 ? "" : "s"}
          {parts > 1 ? ` · sends in ${parts} parts of ≤${SEND_PART_CHARS.toLocaleString()} chars` : ""}
        </span>
      </div>

      <div className="transcript-controls">
        {listening ? (
          <button type="button" className="record-button recording" onClick={stop}>
            ■ Stop
          </button>
        ) : (
          <button type="button" className="record-button" onClick={start} disabled={!supported}>
            ● Start mic
          </button>
        )}
        <label className="speaker-select">
          Mic is
          <select value={micSpeaker} onChange={(event) => setMicSpeaker(event.target.value as Speaker)}>
            <option value="candidate">Candidate</option>
            <option value="interviewer">Interviewer</option>
          </select>
        </label>
        <span className="mic-status" aria-live="polite">
          {micStatus}
        </span>
      </div>

      <ol className="transcript-lines" ref={listRef}>
        {entries.length === 0 && interim === "" ? (
          <li className="transcript-empty">
            Press Start mic and speak. Paste the interviewer&apos;s lines below.
          </li>
        ) : null}
        {entries.map((entry) => (
          <li key={entry.id} className={`line line-${entry.speaker}`}>
            <time dateTime={entry.at}>{clockTime(entry.at)}</time>
            <span className="speaker">{speakerLabel(entry.speaker)}</span>
            <span className="line-text">{entry.text}</span>
            <button type="button" className="line-remove" aria-label="Remove line" onClick={() => onRemove(entry.id)}>
              ×
            </button>
          </li>
        ))}
        {interim !== "" ? (
          <li className={`line line-${micSpeaker} line-interim`}>
            <time>…</time>
            <span className="speaker">{speakerLabel(micSpeaker)}</span>
            <span className="line-text">{interim}</span>
          </li>
        ) : null}
      </ol>

      <details className="transcript-import">
        <summary>Add interviewer lines</summary>
        <textarea
          value={importText}
          onChange={(event) => setImportText(event.target.value)}
          placeholder={"Paste from the Cursor voice call, one line each:\n[14:03:10] Interviewer: How would you shard this?\nUnlabeled lines count as Interviewer."}
        />
        <button type="button" onClick={addImported} disabled={importText.trim() === ""}>
          Add lines
        </button>
      </details>

      <div className="transcript-actions">
        <button type="button" onClick={() => void copy()} disabled={entries.length === 0}>
          Copy
        </button>
        {onSend ? (
          <button type="button" className="send-button" onClick={() => void send()} disabled={entries.length === 0}>
            Send transcript
          </button>
        ) : null}
        <button type="button" onClick={clear} disabled={entries.length === 0}>
          Clear
        </button>
        <span className="save-status" aria-live="polite">
          {actionStatus}
        </span>
      </div>
    </section>
  );
}
