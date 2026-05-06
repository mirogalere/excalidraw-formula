import * as vscode from "vscode";
import { ExcalidrawEditorProvider } from "./editorProvider";

export function activate(context: vscode.ExtensionContext): void {
  context.subscriptions.push(
    vscode.window.registerCustomEditorProvider(
      ExcalidrawEditorProvider.viewType,
      new ExcalidrawEditorProvider(context),
      {
        webviewOptions: { retainContextWhenHidden: true },
        supportsMultipleEditorsPerDocument: false,
      },
    ),
  );

  context.subscriptions.push(
    vscode.commands.registerCommand("excalidrawFormulas.recompute", () => {
      vscode.commands.executeCommand(
        "excalidrawFormulas.internal.recompute",
      );
    }),
  );
}

export function deactivate(): void {
  // nothing to clean up
}
