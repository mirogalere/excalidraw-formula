const esbuild = require("esbuild");
const path = require("path");

const isWebviewOnly = process.argv.includes("--webview");
const isExtensionOnly = process.argv.includes("--extension");

async function buildExtension() {
  await esbuild.build({
    entryPoints: [path.join(__dirname, "src", "extension.ts")],
    bundle: true,
    platform: "node",
    target: "node18",
    format: "cjs",
    outfile: path.join(__dirname, "out", "extension.cjs"),
    external: ["vscode"],
    sourcemap: true,
    logLevel: "info",
  });
}

async function buildWebview() {
  await esbuild.build({
    entryPoints: [path.join(__dirname, "src", "webview", "main.tsx")],
    bundle: true,
    platform: "browser",
    target: "es2022",
    format: "esm",
    outfile: path.join(__dirname, "out", "webview", "webview.js"),
    sourcemap: true,
    loader: { ".woff": "dataurl", ".woff2": "dataurl", ".ttf": "dataurl" },
    define: {
      "process.env.NODE_ENV": '"production"',
      "process.env.IS_PREACT": '"false"',
    },
    jsx: "automatic",
    logLevel: "info",
  });
}

async function main() {
  const tasks = [];
  if (!isWebviewOnly) tasks.push(buildExtension());
  if (!isExtensionOnly) tasks.push(buildWebview());
  await Promise.all(tasks);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
