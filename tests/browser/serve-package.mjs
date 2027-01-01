import { execFileSync } from "node:child_process";
import { copyFileSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { createServer } from "vite";

const root = resolve(".");
const staging = mkdtempSync(join(root, "node_modules", ".leaflet-browser-"));
process.on("exit", () => rmSync(staging, { recursive: true, force: true }));

const manifest = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));
const react = process.env.MAP_EXPLORER_TEST_REACT ?? manifest.devDependencies.react;
const tailwind = process.env.MAP_EXPLORER_TEST_TAILWIND === "1";
const packed = JSON.parse(execFileSync("npm", [
  "pack", "--ignore-scripts", "--json", "--pack-destination", staging,
], { cwd: root, encoding: "utf8" }));
const artifact = Array.isArray(packed) ? packed[0] : packed[manifest.name];
if (typeof artifact?.filename !== "string") throw new Error("npm pack did not return an archive filename");

writeFileSync(join(staging, "package.json"), JSON.stringify({
  name: "map-explorer-browser-fixture",
  private: true,
  type: "module",
  dependencies: {
    "react-leaflet-explorer": `file:./${artifact.filename}`,
    react,
    "react-dom": react,
    leaflet: manifest.devDependencies.leaflet,
  },
  ...(tailwind ? { devDependencies: { "@tailwindcss/cli": "4.3.5", tailwindcss: "4.3.5" } } : {}),
  overrides: manifest.overrides,
}));
execFileSync("npm", ["install", "--ignore-scripts", "--no-audit", "--strict-peer-deps"], {
  cwd: staging,
  stdio: "inherit",
});
copyFileSync(join(root, "src/components/ui/portfolio.css"), join(staging, "portfolio.css"));
for (const file of ["index.html", "main.tsx", "fixture.css"]) {
  copyFileSync(join(root, "tests/browser", file), join(staging, file));
}

if (tailwind) {
  const css = join(staging, "consumer-tailwind.css");
  writeFileSync(css, '@import "tailwindcss" source(none);\n@source inline("flex relative gap-2 px-2.5 h-8 size-8 bg-primary text-sm");\n');
  execFileSync(join(staging, "node_modules", ".bin", "tailwindcss"), ["-i", css, "-o", join(staging, "tailwind.css")], {
    cwd: staging,
    stdio: "inherit",
  });
  const html = join(staging, "index.html");
  writeFileSync(html, readFileSync(html, "utf8").replace("</head>", '<link rel="stylesheet" href="/tailwind.css"></head>'));
}

const server = await createServer({
  configFile: false,
  root: staging,
  resolve: { dedupe: ["react", "react-dom", "leaflet"] },
  server: { host: "127.0.0.1", port: 3112, strictPort: true },
});
await server.listen();
for (const signal of ["SIGINT", "SIGTERM"]) {
  process.on(signal, async () => { await server.close(); process.exit(0); });
}
