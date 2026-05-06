# Excalidraw Formulas

VS Code extension adding Excel-like formulas to Excalidraw with geometric
containment scoping. Variables resolve through enclosing containers
(rectangle/ellipse/diamond/frame), so a diagram becomes a hierarchical
spreadsheet.

## Status

Work in progress. See [PLAN.md](./PLAN.md) for the roadmap.

## Repository layout

```
packages/
  core/                 # @formulas/core — pure TS engine (parser, scope, eval)
  excalidraw-plugin/    # @formulas/excalidraw-plugin — React adapter
  vscode-extension/     # vscode-excalidraw-formulas — CustomEditor + webview
```

## Development

```sh
pnpm install
pnpm build
pnpm test
```

Open the repo in VS Code and press F5 to launch the Extension Development
Host with the formula plugin loaded.

## Syntax

```
prix_unitaire = 12.5
quantite      = 3
total         = =$prix_unitaire * $quantite
```

A line of the form `name = expr` declares a variable. A line starting
with `=` is a pure formula. Variables are referenced via `$name` and
resolved by walking the enclosing containers from innermost to outermost
(JavaScript-like shadowing).
