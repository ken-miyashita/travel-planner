import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import tailwindcss from "@tailwindcss/vite";
import { build, preview } from "vite";
import { annotate, figureSize } from "./annotate.mjs";
import { launchBrowser, openPage } from "./browser.mjs";
import { FIGURES } from "./figures.mjs";

// docs/figures/ の図を作る（npm run figures）。使い方は README.md。

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const PAGE = fileURLToPath(new URL("./page/", import.meta.url));
const OUT = join(ROOT, "docs/figures");
const FIGURE_SCALE = 1.5; // 図の細かさ（1 で、画面の px と同じ）
const DRAW_TIMEOUT_MS = 30_000;

// 本物の代わりに使うもの
const STUB_PACKAGES = {
  "@vis.gl/react-google-maps": "stubs/maps.tsx",
  "@googlemaps/markerclusterer": "stubs/maps.tsx",
  "next/headers": "stubs/headers.ts",
  "next/link": "stubs/link.tsx",
  "next/navigation": "stubs/navigation.ts",
};
// サーバーでしか動かないファイル（src/ から）。どれも stubs/server.ts に替える
const SERVER_FILES = /^(app\/(.+\/)?(plan-)?actions|lib\/(auth|saved-pages|trips|home|tag-pages))\.ts$/;

const stubs = {
  name: "figure-stubs",
  enforce: "pre",
  async resolveId(source, importer) {
    if (source in STUB_PACKAGES) return join(PAGE, STUB_PACKAGES[source]);
    if (!importer) return null;
    const resolved = await this.resolve(source, importer, { skipSelf: true });
    return resolved && SERVER_FILES.test(relative(join(ROOT, "src"), resolved.id)) ? join(PAGE, "stubs/server.ts") : null;
  },
};

async function buildPage(outDir) {
  const config = {
    configFile: false,
    root: PAGE,
    logLevel: "error",
    plugins: [stubs, tailwindcss()],
    resolve: { tsconfigPaths: true },
    define: {
      "process.env.NODE_ENV": '"production"',
      "process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY": '"figure"', // 空だと地図の代わりに案内が出る。本物のキーは使わない
      "process.env.NEXT_PUBLIC_GOOGLE_MAPS_MAP_ID": '""',
    },
    // コードの名前で部品を探すので、名前を縮めない
    build: { outDir, emptyOutDir: true, minify: false, target: "esnext" },
  };
  await build(config);
  return preview({ ...config, preview: { host: "127.0.0.1", port: 0 } });
}

async function makeFigure(browser, origin, figure) {
  const screen = await openPage(browser, figure.viewport);
  await screen.goto(`${origin}/?scene=${figure.scene}`);
  const deadline = Date.now() + DRAW_TIMEOUT_MS;
  while (!(await screen.evaluate("Boolean(window.figure?.finished)"))) {
    if (Date.now() > deadline) throw new Error(`${figure.title}: 画面が描き終わらない`);
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  const error = await screen.evaluate("window.figure.error");
  if (error) throw new Error(`${figure.title}: ${error}`);

  const rects = [];
  for (const { name, code, find = { component: code } } of figure.labels) {
    const rect = await screen.evaluate(`window.figure.locate(${JSON.stringify(find)})`);
    if (!rect) throw new Error(`${figure.title}: 「${name}」（${code}）が画面に見つからない。名前が変わったら figures.mjs も直す`);
    rects.push(rect);
  }
  const image = await screen.screenshot();
  await screen.close();

  const sheet = await openPage(browser, { ...figureSize(figure.viewport), scale: FIGURE_SCALE, mobile: false });
  await sheet.setContent(annotate(figure, rects, image));
  const png = await sheet.screenshot();
  await sheet.close();
  return Buffer.from(png, "base64");
}

// 図に付ける名前が、docs/ui-components.md の表と同じかを確かめる
async function checkNames() {
  const rows = (await readFile(join(ROOT, "docs/ui-components.md"), "utf8"))
    .split("\n")
    .filter((line) => line.startsWith("|"))
    .map((line) => line.split("|").map((cell) => cell.trim()));
  const inTable = ({ name, code }) => {
    const plain = name.replace(/（.*）$/, ""); // 「ピン（選んだ状態）」など
    return rows.some(([, names, codes]) => [names, ...names.split("・")].includes(plain) && codes?.includes(`\`${code}\``));
  };
  const missing = FIGURES.flatMap((figure) => figure.labels).filter((label) => !inTable(label));
  if (missing.length > 0) {
    const list = [...new Set(missing.map(({ name, code }) => `${name}（${code}）`))].join("、");
    throw new Error(`docs/ui-components.md の表にない名前がある: ${list}`);
  }
}

async function main() {
  await checkNames();
  const dist = await mkdtemp(join(tmpdir(), "figures-page-"));
  let server;
  let browser;
  try {
    server = await buildPage(dist);
    browser = await launchBrowser();
    const origin = `http://127.0.0.1:${server.httpServer.address().port}`;
    const pngs = await Promise.all(FIGURES.map((figure) => makeFigure(browser, origin, figure)));
    // 全部できてから書く（途中で失敗したとき、古い図と新しい図を混ぜない）
    await mkdir(OUT, { recursive: true });
    await Promise.all(FIGURES.map(({ file }, i) => writeFile(join(OUT, `${file}.png`), pngs[i])));
    console.log(`${FIGURES.length} 枚の図を docs/figures/ に作った`);
  } finally {
    await browser?.close();
    await server?.close();
    await rm(dist, { recursive: true, force: true });
  }
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exitCode = 1;
});
