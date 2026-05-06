import * as vscode from "vscode";

interface FromWebviewMessage {
  type: "ready" | "save" | "log";
  payload?: unknown;
}

interface ToWebviewMessage {
  type: "init" | "externalChange";
  payload: unknown;
}

export class ExcalidrawEditorProvider
  implements vscode.CustomTextEditorProvider
{
  public static readonly viewType = "excalidraw-formulas.editor";

  constructor(private readonly context: vscode.ExtensionContext) {}

  public async resolveCustomTextEditor(
    document: vscode.TextDocument,
    webviewPanel: vscode.WebviewPanel,
    _token: vscode.CancellationToken,
  ): Promise<void> {
    const webview = webviewPanel.webview;
    webview.options = {
      enableScripts: true,
      localResourceRoots: [
        vscode.Uri.joinPath(this.context.extensionUri, "out", "webview"),
      ],
    };
    webview.html = this.getHtml(webview);

    let lastSentVersion = -1;

    const sendInit = (): void => {
      const text = document.getText();
      lastSentVersion = document.version;
      const initial = parseDocument(text);
      const msg: ToWebviewMessage = {
        type: "init",
        payload: { document: initial, fileName: document.fileName },
      };
      webview.postMessage(msg);
    };

    const sub = vscode.workspace.onDidChangeTextDocument((e) => {
      if (e.document.uri.toString() !== document.uri.toString()) return;
      if (e.document.version === lastSentVersion) return;
      lastSentVersion = e.document.version;
      const msg: ToWebviewMessage = {
        type: "externalChange",
        payload: { document: parseDocument(e.document.getText()) },
      };
      webview.postMessage(msg);
    });

    webviewPanel.onDidDispose(() => sub.dispose());

    webview.onDidReceiveMessage(async (msg: FromWebviewMessage) => {
      if (msg.type === "ready") {
        sendInit();
        return;
      }
      if (msg.type === "save") {
        const newText = JSON.stringify(msg.payload, null, 2);
        const edit = new vscode.WorkspaceEdit();
        edit.replace(
          document.uri,
          new vscode.Range(0, 0, document.lineCount, 0),
          newText,
        );
        lastSentVersion = document.version + 1;
        await vscode.workspace.applyEdit(edit);
        return;
      }
      if (msg.type === "log") {
        // eslint-disable-next-line no-console
        console.log("[excalidraw-formulas webview]", msg.payload);
      }
    });
  }

  private getHtml(webview: vscode.Webview): string {
    const scriptUri = webview.asWebviewUri(
      vscode.Uri.joinPath(
        this.context.extensionUri,
        "out",
        "webview",
        "webview.js",
      ),
    );
    const csp = [
      `default-src 'none'`,
      `img-src ${webview.cspSource} data: blob:`,
      `style-src ${webview.cspSource} 'unsafe-inline'`,
      `script-src ${webview.cspSource} 'unsafe-eval'`,
      `font-src ${webview.cspSource} data:`,
      `connect-src ${webview.cspSource}`,
    ].join("; ");
    return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta http-equiv="Content-Security-Policy" content="${csp}" />
    <title>Excalidraw Formulas</title>
    <style>
      html, body, #root { height: 100%; margin: 0; padding: 0; }
      body { background: var(--vscode-editor-background); }
    </style>
  </head>
  <body>
    <div id="root"></div>
    <script type="module" src="${scriptUri}"></script>
  </body>
</html>`;
  }
}

function parseDocument(text: string): unknown {
  if (!text.trim()) {
    return {
      type: "excalidraw",
      version: 2,
      source: "vscode-excalidraw-formulas",
      elements: [],
      appState: {},
      files: {},
    };
  }
  try {
    return JSON.parse(text);
  } catch {
    return {
      type: "excalidraw",
      version: 2,
      source: "vscode-excalidraw-formulas",
      elements: [],
      appState: {},
      files: {},
      __parseError: true,
    };
  }
}
