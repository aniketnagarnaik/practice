"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { ExcalidrawImperativeAPI } from "@excalidraw/excalidraw/types";
import type { TranscriptEntry } from "@/lib/types";
import { sortTranscript } from "../../scripts/transcript.mjs";
import { ExcalidrawBoard } from "./ExcalidrawBoard";
import { TranscriptPanel } from "./TranscriptPanel";

const TIMER_MS = 45 * 60 * 1000;
const SAVE_EVERY_MS = 3000;
const SAVE_DEBOUNCE_MS = 800;
const EMPTY_PNG =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==";

type Scene = {
  type?: string;
  version?: number;
  source?: string;
  elements: unknown[];
  appState?: Record<string, unknown>;
  files?: Record<string, unknown>;
};

type TimerState = {
  remainingMs: number;
  running: boolean;
};

function formatTime(ms: number): string {
  const total = Math.max(0, Math.ceil(ms / 1000));
  const minutes = Math.floor(total / 60);
  const seconds = total % 60;
  return `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
}

function cleanAppState(appState: Record<string, unknown> | undefined): Record<string, unknown> {
  if (!appState) return {};
  const rest = { ...appState };
  delete rest.collaborators;
  return rest;
}

async function blobToBase64(blob: Blob): Promise<string> {
  const buffer = await blob.arrayBuffer();
  const bytes = new Uint8Array(buffer);
  let binary = "";
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]!);
  }
  return btoa(binary);
}

export function WhiteboardApp() {
  const [ready, setReady] = useState(false);
  const [notes, setNotes] = useState("");
  const [scene, setScene] = useState<Scene | null>(null);
  const [timer, setTimer] = useState<TimerState>({ remainingMs: TIMER_MS, running: false });
  const [status, setStatus] = useState("Loading…");
  const [localMode, setLocalMode] = useState(false);
  const [sendStatus, setSendStatus] = useState("");
  const [transcript, setTranscript] = useState<TranscriptEntry[]>([]);
  const apiRef = useRef<ExcalidrawImperativeAPI | null>(null);
  const notesRef = useRef(notes);
  const transcriptRef = useRef(transcript);
  const timerRef = useRef(timer);
  const sceneRef = useRef<Scene | null>(scene);
  const readyRef = useRef(false);
  const dirtyRef = useRef(false);
  const savingRef = useRef(false);
  const debounceRef = useRef<number | null>(null);
  const saveNowRef = useRef<() => Promise<void>>(async () => undefined);

  useEffect(() => {
    notesRef.current = notes;
  }, [notes]);
  useEffect(() => {
    timerRef.current = timer;
  }, [timer]);
  useEffect(() => {
    transcriptRef.current = transcript;
  }, [transcript]);
  useEffect(() => {
    sceneRef.current = scene;
  }, [scene]);
  useEffect(() => {
    readyRef.current = ready;
  }, [ready]);

  const currentScene = useCallback((): Scene => {
    const api = apiRef.current;
    if (!api) {
      return (
        sceneRef.current ?? {
          type: "excalidraw",
          version: 2,
          source: "interview-whiteboard",
          elements: [],
          appState: {},
          files: {},
        }
      );
    }
    return {
      type: "excalidraw",
      version: 2,
      source: "interview-whiteboard",
      elements: [...api.getSceneElements()],
      appState: cleanAppState(api.getAppState() as unknown as Record<string, unknown>),
      files: api.getFiles() as unknown as Record<string, unknown>,
    };
  }, []);

  const exportPng = useCallback(async (): Promise<string> => {
    const api = apiRef.current;
    const current = currentScene();
    if (!api || current.elements.length === 0) return EMPTY_PNG;
    const { exportToBlob } = await import("@excalidraw/excalidraw");
    const blob = await exportToBlob({
      elements: api.getSceneElements(),
      appState: {
        ...api.getAppState(),
        exportBackground: true,
        exportWithDarkMode: false,
      },
      files: api.getFiles(),
      mimeType: "image/png",
      exportPadding: 16,
    });
    return blobToBase64(blob);
  }, [currentScene]);

  const saveNow = useCallback(async () => {
    if (!readyRef.current || savingRef.current || !dirtyRef.current) return;
    savingRef.current = true;
    dirtyRef.current = false;
    setStatus("Saving…");
    try {
      const pngBase64 = await exportPng();
      const response = await fetch("/api/state", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          notes: notesRef.current,
          diagram: currentScene(),
          pngBase64,
          timer: timerRef.current,
          transcript: transcriptRef.current,
        }),
      });
      if (!response.ok) {
        dirtyRef.current = true;
        setStatus("Save failed");
        return;
      }
      setStatus("Saved");
    } catch {
      dirtyRef.current = true;
      setStatus("Save failed");
    } finally {
      savingRef.current = false;
      if (dirtyRef.current) {
        window.setTimeout(() => {
          void saveNowRef.current();
        }, SAVE_DEBOUNCE_MS);
      }
    }
  }, [currentScene, exportPng]);

  useEffect(() => {
    saveNowRef.current = saveNow;
  }, [saveNow]);

  const markDirty = useCallback(() => {
    dirtyRef.current = true;
    if (debounceRef.current) window.clearTimeout(debounceRef.current);
    debounceRef.current = window.setTimeout(() => {
      void saveNowRef.current();
    }, SAVE_DEBOUNCE_MS);
  }, []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const [response, modeResponse] = await Promise.all([
          fetch("/api/state", { cache: "no-store" }),
          fetch("/api/mode", { cache: "no-store" }),
        ]);
        if (modeResponse.ok) {
          const mode = (await modeResponse.json()) as { local?: boolean };
          if (!cancelled) setLocalMode(Boolean(mode.local));
        }
        if (!response.ok) throw new Error("load failed");
        const data = (await response.json()) as {
          notes: string;
          diagram: Scene;
          timer: TimerState;
          transcript?: TranscriptEntry[];
        };
        if (cancelled) return;
        setNotes(data.notes ?? "");
        setTranscript(Array.isArray(data.transcript) ? data.transcript : []);
        setScene({
          elements: Array.isArray(data.diagram?.elements) ? data.diagram.elements : [],
          appState: data.diagram?.appState ?? {},
          files: data.diagram?.files ?? {},
        });
        setTimer({
          remainingMs: data.timer?.remainingMs ?? TIMER_MS,
          running: Boolean(data.timer?.running),
        });
        setStatus("Saved");
        setReady(true);
      } catch {
        if (!cancelled) {
          setScene({ elements: [], appState: {}, files: {} });
          setStatus("Could not load saved state");
          setReady(true);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!timer.running) return;
    const id = window.setInterval(() => {
      setTimer((prev) => {
        if (!prev.running) return prev;
        const remainingMs = Math.max(0, prev.remainingMs - 250);
        if (remainingMs === 0) {
          dirtyRef.current = true;
          return { remainingMs: 0, running: false };
        }
        return { remainingMs, running: true };
      });
    }, 250);
    return () => window.clearInterval(id);
  }, [timer.running]);

  useEffect(() => {
    const id = window.setInterval(() => {
      if (timerRef.current.running) dirtyRef.current = true;
      void saveNowRef.current();
    }, SAVE_EVERY_MS);
    const onHide = () => {
      dirtyRef.current = true;
      void saveNowRef.current();
    };
    window.addEventListener("pagehide", onHide);
    return () => {
      window.clearInterval(id);
      window.removeEventListener("pagehide", onHide);
    };
  }, []);

  const startTimer = () => {
    setTimer((prev) => ({ remainingMs: prev.remainingMs || TIMER_MS, running: prev.remainingMs > 0 }));
    markDirty();
  };
  const pauseTimer = () => {
    setTimer((prev) => ({ ...prev, running: false }));
    markDirty();
  };
  const resetTimer = () => {
    setTimer({ remainingMs: TIMER_MS, running: false });
    markDirty();
  };

  const flushSave = async () => {
    for (let i = 0; i < 50 && savingRef.current; i += 1) {
      await new Promise((resolve) => window.setTimeout(resolve, 100));
    }
    dirtyRef.current = true;
    await saveNowRef.current();
  };

  const postSend = async (what: "whiteboard" | "transcript"): Promise<string> => {
    try {
      await flushSave();
      const response = await fetch("/api/send", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ what }),
      });
      const data = (await response.json()) as { error?: string; parts?: number };
      if (!response.ok) return data.error ?? "Send failed";
      return data.parts && data.parts > 1 ? `Sent in ${data.parts} parts` : "Sent";
    } catch {
      return "Send failed";
    }
  };

  const sendToInterviewer = async () => {
    setSendStatus("Sending…");
    setSendStatus(await postSend("whiteboard"));
  };

  const addTranscript = useCallback(
    (added: TranscriptEntry[]) => {
      setTranscript((prev) => sortTranscript([...prev, ...added]));
      markDirty();
    },
    [markDirty],
  );
  const removeTranscriptLine = (id: string) => {
    setTranscript((prev) => prev.filter((entry) => entry.id !== id));
    markDirty();
  };
  const clearTranscript = () => {
    setTranscript([]);
    markDirty();
  };

  return (
    <div className="app">
      <header className="toolbar">
        <h1>Interview whiteboard</h1>
        <div className="timer">
          <span className="timer-value" aria-live="polite">
            {formatTime(timer.remainingMs)}
          </span>
          <button type="button" onClick={startTimer} disabled={!ready || timer.running || timer.remainingMs === 0}>
            Start
          </button>
          <button type="button" onClick={pauseTimer} disabled={!ready || !timer.running}>
            Pause
          </button>
          <button type="button" onClick={resetTimer} disabled={!ready}>
            Reset
          </button>
        </div>
        <span className="save-status">{status}</span>
        {localMode ? (
          <button type="button" className="send-button" onClick={() => void sendToInterviewer()} disabled={!ready}>
            Send to interviewer
          </button>
        ) : null}
        {localMode && sendStatus ? <span className="save-status">{sendStatus}</span> : null}
      </header>
      <main className="workspace">
        <section className="board" aria-label="Architecture diagram">
          {ready && scene ? (
            <ExcalidrawBoard
              initialScene={scene}
              onApi={(api) => {
                apiRef.current = api;
              }}
              onSceneChange={markDirty}
            />
          ) : (
            <div className="board-loading">Loading board…</div>
          )}
        </section>
        <aside className="side">
          <section className="notes" aria-label="Interview notes">
            <label htmlFor="notes">Notes</label>
            <textarea
              id="notes"
              value={notes}
              disabled={!ready}
              onChange={(event) => {
                setNotes(event.target.value);
                markDirty();
              }}
              placeholder="Requirements, APIs, estimates, tradeoffs…"
            />
          </section>
          {ready ? (
            <TranscriptPanel
              entries={transcript}
              onAdd={addTranscript}
              onRemove={removeTranscriptLine}
              onClear={clearTranscript}
              onSend={localMode ? () => postSend("transcript") : null}
            />
          ) : null}
        </aside>
      </main>
    </div>
  );
}
