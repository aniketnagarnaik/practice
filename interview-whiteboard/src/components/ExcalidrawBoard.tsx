"use client";

import dynamic from "next/dynamic";
import { useCallback, useRef } from "react";
import type { ExcalidrawImperativeAPI } from "@excalidraw/excalidraw/types";

import "@excalidraw/excalidraw/index.css";

const Excalidraw = dynamic(
  async () => (await import("@excalidraw/excalidraw")).Excalidraw,
  {
    ssr: false,
    loading: () => <div className="board-loading">Loading board…</div>,
  },
);

type Scene = {
  elements: readonly unknown[];
  appState?: Record<string, unknown>;
  files?: Record<string, unknown>;
};

export function ExcalidrawBoard({
  initialScene,
  onApi,
  onSceneChange,
}: {
  initialScene: Scene | null;
  onApi: (api: ExcalidrawImperativeAPI) => void;
  onSceneChange: () => void;
}) {
  const lastSignature = useRef("");
  const handleChange = useCallback(
    (elements: readonly { id?: string; version?: number }[]) => {
      const signature = elements.map((element) => `${element.id ?? ""}:${element.version ?? 0}`).join("|");
      if (signature === lastSignature.current) return;
      lastSignature.current = signature;
      onSceneChange();
    },
    [onSceneChange],
  );

  return (
    <div className="board-canvas">
      <Excalidraw
        excalidrawAPI={onApi}
        initialData={
          initialScene
            ? {
                elements: initialScene.elements as never,
                appState: initialScene.appState as never,
                files: initialScene.files as never,
              }
            : undefined
        }
        onChange={handleChange}
        UIOptions={{
          canvasActions: {
            loadScene: false,
          },
        }}
      />
    </div>
  );
}
