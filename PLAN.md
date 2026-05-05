# Plan de développement — Excalidraw Formulas

Plan opérationnel dérivé du cahier des charges. Il découpe le travail en lots livrables, chacun avec un périmètre précis, des critères de sortie et les fichiers à produire.

---

## 0. Principes directeurs

- **Trois packages, frontière nette.** `core` (TS pur, testable sans DOM), `excalidraw-plugin` (React + API Excalidraw), `vscode-extension` (host CustomEditor). Aucun import remontant.
- **Le moteur ne mute jamais Excalidraw.** Il produit des *patches* déclaratifs (`{ id, text, customData }`). C'est l'adapter qui décide de les appliquer via `updateScene` / `mutateElement`.
- **Source de vérité = `customData.__formulas__.source`.** Le champ `text` d'un élément est *dérivé* (résultat ou erreur). À l'édition, on restaure le `text` depuis la source ; à la sortie d'édition, on reparse et on rederive.
- **Pas de `eval`.** Parser maison ou `chevrotain`, fonctions whitelistées uniquement.
- **Tests d'abord pour le core.** Le moteur est l'endroit où les bugs coûtent cher (cycles, shadowing, undo). On vise ≥ 80 % couverture sur `core` avant le lot 3.

---

## 1. Architecture du dépôt

Monorepo pnpm/turbo, structure cible :

```
excalidraw-formula/
├── packages/
│   ├── core/                  # @formulas/core — TS pur, zéro dépendance UI
│   │   ├── src/
│   │   │   ├── parser/        # tokenizer, AST, parser combinator
│   │   │   ├── scope/         # ContainmentIndex, SymbolTable
│   │   │   ├── graph/         # DepGraph, topo sort, cycle detection
│   │   │   ├── eval/          # Evaluator, fonctions builtin
│   │   │   ├── engine.ts      # process(elements, appState, prev) -> { patches, diagnostics }
│   │   │   └── types.ts
│   │   └── test/
│   │
│   ├── excalidraw-plugin/     # @formulas/excalidraw-plugin — React adapter
│   │   ├── src/
│   │   │   ├── FormulaPlugin.tsx
│   │   │   ├── EditModeTracker.ts
│   │   │   ├── applyPatches.ts
│   │   │   └── index.ts
│   │   └── test/
│   │
│   └── vscode-extension/      # vscode-excalidraw-formulas
│       ├── src/
│       │   ├── extension.ts
│       │   ├── editorProvider.ts
│       │   └── webview/       # bundle React (Vite)
│       └── package.json
│
├── examples/                  # .excalidraw de démo, scénarios des critères d'acceptation
├── pnpm-workspace.yaml
├── turbo.json
└── PLAN.md
```

Choix techniques fixés :

| Sujet | Choix | Raison |
|---|---|---|
| Langage | TypeScript strict | sûreté, refactor confortable |
| Gestionnaire | pnpm + workspaces | hoisting maîtrisé, monorepo léger |
| Build core | `tsup` (ESM + CJS + types) | zero-config |
| Build webview | Vite | HMR, gestion CSS Excalidraw |
| Bundling extension | esbuild via `tsup` | output unique pour `vsce` |
| Tests | Vitest (core, plugin) + `@vscode/test-electron` (e2e) | aligné Vite |
| Parsing | parser combinator manuel | < 300 lignes, pas de runtime ajouté |
| Lint/format | ESLint flat config + Prettier | standard |
| CI | GitHub Actions | build + tests + packaging `vsix` |

---

## 2. Lot 0 — Bootstrap (≈ 2 jours)

Objectif : repo prêt à coder, CI verte, squelette de chaque package.

Livrables :

- `pnpm-workspace.yaml`, `turbo.json`, `tsconfig.base.json`.
- `packages/core` avec `engine.ts` exportant une fonction stub `process()` qui retourne `{ patches: [], diagnostics: [] }`, plus un test passant.
- `packages/excalidraw-plugin` avec un composant `FormulaPlugin` qui s'abonne à `api.onChange` et log les events.
- `packages/vscode-extension` : `CustomTextEditorProvider` qui ouvre un `.excalidraw`, charge un webview Vite avec `<Excalidraw />`, et sauvegarde le JSON sur `onDidChangeTextDocument`.
- GitHub Actions : `lint`, `test`, `build`, `package` (`vsce package`).
- README minimal d'installation locale (`pnpm i`, `pnpm dev`, `F5` pour lancer l'Extension Development Host).

Critère de sortie : on peut ouvrir un `.excalidraw` dans VS Code, dessiner, sauvegarder. Le moteur ne fait encore rien d'utile.

---

## 3. Lot 1 — Proof of concept fonctionnel (≈ 1–2 semaines)

Objectif : couvrir les critères d'acceptation #1, #2, #3, #7 du cahier des charges.

### 3.1 Parser (core)

- Tokenizer : nombres, identifiants, opérateurs `+ - * / %`, parenthèses, `=`, `$`.
- Grammaire (Pratt parser pour les priorités) :
  - `Line := Declaration | Formula | Plain`
  - `Declaration := Ident '=' Expr`
  - `Formula := '=' Expr`
  - `Expr := Term (('+' | '-') Term)*`
  - `Term := Factor (('*' | '/' | '%') Factor)*`
  - `Factor := Number | VarRef | '(' Expr ')' | FunctionCall`
- Sortie : `ASTNode` discriminée + position pour les erreurs de syntaxe.

### 3.2 Containment index (core)

- `buildContainmentIndex(elements)` :
  - Filtre `rectangle | ellipse | diamond | frame`.
  - Pour chaque texte, calcule la bbox (en utilisant les helpers de `@excalidraw/excalidraw` côté adapter, mais en reproduisant la logique simple côté core pour rester pur — ou en passant la bbox déjà calculée).
  - Trie les containers candidats par aire croissante.
- API : `ancestorsOf(textId): ContainerId[]` du plus interne au plus externe.

> Décision : le core reçoit en entrée des éléments **déjà enrichis** d'une bbox (`{ x, y, width, height, angle }`). L'adapter Excalidraw fait l'enrichissement avec `getElementBounds`. Ça évite d'embarquer la trigonométrie d'Excalidraw dans le core.

### 3.3 Symbol table & résolution naïve (core)

- Pour chaque texte, parser ligne par ligne ; chaque déclaration produit une entrée `(scopeContainerId, varName) → ASTNode`.
- `resolve(textId, varName)` remonte la chaîne d'ancêtres et retourne la première occurrence.

### 3.4 Évaluation (core, sans graphe explicite)

- Évaluation **récursive avec mémoïsation et détection de cycle naïve** (set des nœuds en cours de visite). Suffisant pour le PoC, sera remplacé au lot 2 par un vrai graphe.
- Fonctions builtin : *aucune* à ce stade ; opérateurs arithmétiques uniquement.
- Erreurs : `#REF`, `#SYNTAX`, `#DIV0`. Pas encore `#CYCLE` typé (un cycle remonte comme `#REF` au lot 1).

### 3.5 Adapter Excalidraw

- `FormulaPlugin` :
  - `useEffect` → `api.onChange(handleChange)`.
  - `handleChange` debouncé à 50 ms.
  - Diff vs état précédent : si rien de pertinent (ni `text`, ni bbox, ni ajout/suppression) → return.
  - Sinon, enrichir les éléments (bbox), appeler `engine.process`, appliquer les patches via `updateScene({ elements, captureUpdate: CaptureUpdateAction.NEVER })`.
- `EditModeTracker` :
  - Suit `appState.editingTextElement?.id`.
  - Transition `null → id` : `mutateElement(el, { text: customData.__formulas__.source })`.
  - Transition `id → null` : flag levé pour que le prochain `process` reparse l'élément.

### 3.6 Stockage namespacé

```ts
type FormulaCustomData = {
  __formulas__: {
    kind: "formula" | "declaration" | "plain";
    source: string;
    parsed?: ASTNode;
    lastResult?: number | string;
    lastError?: string;
    scopeHash?: string;
  };
};
```

Critères de sortie (= critères d'acceptation #1, #2, #3, #7) :

- [ ] `a = 2`, `b = 3`, `=$a+$b` dans un rectangle → `5`.
- [ ] Modifier `a = 2` → `a = 10` → la formule passe à `13`.
- [ ] Double-clic sur `13` → la textarea affiche `=$a+$b` ; sortir → revient à `13`.
- [ ] Fermer/rouvrir le fichier → recalcul correct depuis `customData.source`.

---

## 4. Lot 2 — Robustesse (≈ 2–3 semaines)

Objectif : couvrir les critères d'acceptation #4, #5, #6, #8 + qualité industrielle.

### 4.1 Graphe de dépendances explicite

- `DepGraph` : nœuds = `(scopeContainerId, varName)` pour les déclarations, `textElementId` pour les formules pures.
- `addEdge(consumer, producer)` lors du parsing.
- `topologicalSort()` retourne soit l'ordre, soit la liste des nœuds en cycle (algorithme de Tarjan SCC).
- Tous les nœuds en cycle → `#CYCLE`.
- Propagation d'erreur : si un producteur est `#REF`/`#CYCLE`/`#DIV0`, ses consommateurs héritent automatiquement.

### 4.2 Catalogue d'erreurs typées

- `#REF: $nom`, `#CYCLE`, `#DIV0`, `#SYNTAX: <msg>`, `#TYPE`.
- Diagnostics structurés en sortie de `engine.process` : `{ elementId, severity, code, message, range? }`.

### 4.3 Fonctions builtin

- `min(a, b, ...)`, `max(...)`, `sum(...)`, `avg(...)`, `round(x, n=0)`, `abs(x)`, `if(cond, a, b)`.
- Comparateurs `< <= > >= == !=` pour `if`.
- Tableau de tests pour chaque fonction (cas nominal, arités invalides, types invalides).

### 4.4 Recalcul incrémental

- Diff scène précédente / scène actuelle :
  - Éléments ajoutés/supprimés.
  - Texte modifié.
  - Bbox modifiée (déplacement/redimensionnement d'un container).
- Calcul du **set d'éléments touchés** + descendants dans le graphe de dépendances → recalcul ciblé.
- Si un container bouge, on doit invalider le `scopeHash` des textes dont les ancêtres changent.

### 4.5 Robustesse du toggle édition

- Cas où l'utilisateur passe d'un texte en édition à un autre sans relâcher (rare mais possible) : transition `id1 → id2` traitée comme `id1 → null` puis `null → id2`.
- Cas où l'utilisateur supprime l'élément en édition.
- Cas où Excalidraw recharge la scène (`updateScene` externe) pendant qu'on a un id en édition.

### 4.6 Undo/redo propre

- Tous les patches dérivés (`text` calculé) avec `captureUpdate: NEVER`.
- Vérifier que la pile undo ne contient que les saisies utilisateur (sources).
- Test e2e : taper `=1+1`, `Ctrl+Z` → la frappe entière disparaît, pas seulement le `2`.

### 4.7 Tests

- Core : ≥ 80 % de couverture lignes/branches.
- Suites :
  - parser (cas valides, cas invalides, expressions imbriquées).
  - containment (rectangles imbriqués, rotation, frames).
  - shadowing (3+ niveaux d'imbrication).
  - cycles (auto, A→B→A, A→B→C→A).
  - propagation d'erreurs.
  - recalcul incrémental (mutation ciblée n'entraîne qu'un sous-ensemble de recomputes).
- Plugin : tests avec un mock de `ExcalidrawImperativeAPI`.
- Extension : un test e2e `@vscode/test-electron` qui exécute le scénario d'acceptation #1.

Critères de sortie : tous les critères d'acceptation v1 (#1 à #8) passent dans la suite e2e.

---

## 5. Lot 3 — UX et confort (≈ 2 semaines)

Objectif : rendre le plugin agréable, pas seulement correct.

- **Panneau « Formules » VS Code** (TreeView dans la sidebar) listant variables et formules de la scène active, groupées par scope. Clic → centre la vue Excalidraw via `api.scrollToContent([el])`.
- **Indicateur visuel d'erreur** : surlignage rouge léger sur le texte (via `customData` + un overlay React positionné sur le canvas) sans modifier `strokeColor` (pour ne pas polluer la sauvegarde).
- **Coloration syntaxique en édition** : overlay `<div contenteditable>` au-dessus de la textarea Excalidraw (POC, à valider techniquement — fallback : pas de coloration, tooltips uniquement).
- **Configuration utilisateur** (`settings.json`) :
  - `excalidrawFormulas.precision` (nombre de décimales affichées).
  - `excalidrawFormulas.locale` (format `1,234.5` vs `1 234,5`).
  - `excalidrawFormulas.debounceMs`.
- **Hover provider** : passer la souris sur un résultat → tooltip avec la formule source et les valeurs résolues (`$a = 10, $b = 3`).
- **Commande VS Code** : `Excalidraw Formulas: Recompute scene` (utile en cas de désynchronisation perçue).

---

## 6. Lot 4 — Avancé (optionnel)

- `sum(group:total)` sur un groupe Excalidraw nommé.
- Import/export CSV : sélectionner un cadre → générer une grille de textes ; ou inverse.
- Mode audit : flèches grises auto-tracées entre une formule et ses sources (utilisation des `arrow` Excalidraw avec un tag `__formulas_audit__` dans `customData`, supprimées au désactivement du mode).
- Publication Open VSX (Cursor, VSCodium).

---

## 7. Risques techniques à valider tôt

À traiter dès le lot 1, avant de s'engager plus loin :

| Risque | Spike à mener | Impact si bloqué |
|---|---|---|
| `mutateElement` ne déclenche pas de re-render visible du texte en édition | POC dédié au lot 1 | repli sur `updateScene` complet, perf à mesurer |
| `customData` survit-il au copier-coller dans toutes les versions d'Excalidraw ? | test manuel sur la version cible | définir une stratégie de fallback (index externe sidecar) |
| `onChange` se déclenche-t-il à l'entrée *et* à la sortie d'édition de manière fiable ? | logging intensif sur 30 min d'usage | utiliser `onPointerUp` en complément |
| Boucle de mutation : notre `updateScene` re-déclenche `onChange` qui re-déclenche `process` | comparer `customData.source` avant patch ; test de stabilité | `useRef` pour skip une frame |
| Le webview VS Code accepte-t-il le bundle Excalidraw (CSP, workers) | bootstrap au lot 0 | ajuster CSP et `localResourceRoots` |

---

## 8. Jalons et délais

Estimation en jours-homme, développeur seul à mi-temps.

| Lot | Périmètre | Effort | Cumul |
|---|---|---|---|
| 0 | Bootstrap repo, CI, shell VS Code vide | 2 j | 2 j |
| 1 | PoC fonctionnel (critères #1, #2, #3, #7) | 8–12 j | 10–14 j |
| 2 | Robustesse + tous les critères d'acceptation | 12–18 j | 22–32 j |
| 3 | UX (panneau, hover, config) | 8–10 j | 30–42 j |
| 4 | Avancé (groupes, CSV, audit) | 8–12 j | 38–54 j |

Jalon de décision après chaque lot : continuer / pivoter / publier en l'état.

Publication v1 envisageable après lot 2 ; lot 3 améliore l'adoption mais n'est pas bloquant.

---

## 9. Définition de « terminé » par lot

Pour chaque lot :

1. Code mergé sur `main` via PR.
2. Tests verts en CI.
3. `pnpm package` produit un `.vsix` installable.
4. Les critères de sortie listés sont cochés (vidéo de démo de 30 s archivée dans `examples/`).
5. CHANGELOG mis à jour.
6. README mis à jour si une commande/setting publique change.

---

## 10. Premières actions concrètes (semaine 1)

1. Initialiser pnpm workspace + turbo + tsconfig partagé.
2. Créer les trois packages avec leur `package.json` et un export stub.
3. Mettre en place GitHub Actions (`lint`, `test`, `build`).
4. Implémenter le `CustomTextEditorProvider` minimal + webview Vite chargeant `<Excalidraw />`.
5. Vérifier les 5 risques techniques de la section 7 par des spikes ≤ 1 h chacun.
6. Ouvrir un `.excalidraw` de démo, vérifier sauvegarde/rechargement.
7. Geler la stratégie `customData` (namespace `__formulas__`) et la documenter dans `core/README.md`.

À l'issue de la semaine 1 : Lot 0 livré, risques techniques levés, on s'engage sur Lot 1.
