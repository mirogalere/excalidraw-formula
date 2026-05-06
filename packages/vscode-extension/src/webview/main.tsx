import { useEffect, useRef, useState, useCallback } from "react";
import { createRoot } from "react-dom/client";
import { Excalidraw } from "@excalidraw/excalidraw";
import {
  FormulaPlugin,
  type ExcalidrawApiSubset,
} from "@formulas/excalidraw-plugin";

declare global {
  interface Window {
    acquireVsCodeApi: () => {
      postMessage: (msg: unknown) => void;
      setState: (state: unknown) => void;
      getState: () => unknown;
    };
  }
}

const vscode = window.acquireVsCodeApi();

interface InitPayload {
  document: {
    elements?: unknown[];
    appState?: Record<string, unknown>;
    files?: Record<string, unknown>;
  };
  fileName: string;
}

function App(): JSX.Element {
  const [api, setApi] = useState<ExcalidrawApiSubset | null>(null);
  const [initial, setInitial] = useState<InitPayload | null>(null);
  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const persist = useCallback(() => {
    if (!api) return;
    const elements = api.getSceneElements();
    const appState = api.getAppState();
    vscode.postMessage({
      type: "save",
      payload: {
        type: "excalidraw",
        version: 2,
        source: "vscode-excalidraw-formulas",
        elements,
        appState,
        files: {},
      },
    });
  }, [api]);

  useEffect(() => {
    const onMessage = (e: MessageEvent): void => {
      const msg = e.data;
      if (!msg || typeof msg !== "object") return;
      if (msg.type === "init") {
        setInitial(msg.payload);
      }
    };
    window.addEventListener("message", onMessage);
    vscode.postMessage({ type: "ready" });
    return () => window.removeEventListener("message", onMessage);
  }, []);

  useEffect(() => {
    if (!api) return;
    const unsub = api.onChange(() => {
      if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
      saveTimerRef.current = setTimeout(persist, 300);
    });
    return () => {
      if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
      unsub();
    };
  }, [api, persist]);

  if (!initial) {
    return <div style={{ padding: 16 }}>Loading…</div>;
  }

  return (
    <>
      <Excalidraw
        // @ts-expect-error excalidrawAPI prop is supported at runtime
        excalidrawAPI={(eapi: ExcalidrawApiSubset) => setApi(eapi)}
        initialData={{
          elements: (initial.document.elements as never) ?? [],
          appState: (initial.document.appState as never) ?? {},
          files: (initial.document.files as never) ?? {},
        }}
      />
      {api && <FormulaPlugin api={api} />}
    </>
  );
}

const rootEl = document.getElementById("root");
if (rootEl) {
  createRoot(rootEl).render(<App />);
}
