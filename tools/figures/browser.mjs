import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

// パソコンに入っている Chrome を、画面を出さずに動かして、ページを撮る（Chrome DevTools Protocol）。

const CANDIDATES = [
  process.env.CHROME_PATH,
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "/usr/bin/google-chrome",
  "/usr/bin/chromium",
];
const START_TIMEOUT_MS = 20_000;
const COMMAND_TIMEOUT_MS = 20_000;

export async function launchBrowser() {
  const path = CANDIDATES.find((p) => p && existsSync(p));
  if (!path) throw new Error("Chrome が見つからない。CHROME_PATH に場所を入れる");
  const profile = await mkdtemp(join(tmpdir(), "figures-chrome-"));
  const chrome = spawn(
    path,
    [
      "--headless=new",
      "--remote-debugging-port=0",
      "--no-first-run",
      "--lang=ja",
      `--user-data-dir=${profile}`,
      // 何度撮っても同じ画像になるようにする
      "--disable-gpu",
      "--num-raster-threads=1",
      "--force-color-profile=srgb",
      "about:blank",
    ],
    { stdio: ["ignore", "ignore", "pipe"] },
  );
  const exited = new Promise((resolve) => chrome.once("exit", resolve));
  const close = async () => {
    chrome.kill();
    await exited;
    await rm(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  };
  try {
    return { origin: await debuggerOrigin(chrome), close };
  } catch (e) {
    await close();
    throw e;
  }
}

// Chrome は、つなぎ先を標準エラーに書き出す
function debuggerOrigin(chrome) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("Chrome が起動しない")), START_TIMEOUT_MS);
    let output = "";
    chrome.stderr.on("data", (chunk) => {
      output += chunk;
      const match = output.match(/ws:\/\/([^/]+)\//);
      if (!match) return;
      clearTimeout(timer);
      resolve(`http://${match[1]}`);
    });
    chrome.once("error", (e) => {
      clearTimeout(timer);
      reject(e);
    });
  });
}

export async function openPage(browser, { width, height, scale, mobile }) {
  const target = await (await fetch(`${browser.origin}/json/new?about:blank`, { method: "PUT" })).json();
  const socket = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => {
    socket.onopen = resolve;
    socket.onerror = () => reject(new Error("Chrome につながらない"));
  });
  let lastId = 0;
  const waiting = new Map();
  socket.onmessage = ({ data }) => {
    const { id, result, error } = JSON.parse(data);
    if (!waiting.has(id)) return;
    const { resolve, reject, timer } = waiting.get(id);
    waiting.delete(id);
    clearTimeout(timer);
    if (error) reject(new Error(error.message));
    else resolve(result);
  };
  const send = (method, params = {}) =>
    new Promise((resolve, reject) => {
      const id = ++lastId;
      const timer = setTimeout(() => {
        waiting.delete(id);
        reject(new Error(`Chrome から返事がない: ${method}`));
      }, COMMAND_TIMEOUT_MS);
      waiting.set(id, { resolve, reject, timer });
      socket.send(JSON.stringify({ id, method, params }));
    });

  await send("Page.enable");
  await send("Emulation.setFocusEmulationEnabled", { enabled: true });
  await send("Emulation.setScrollbarsHidden", { hidden: true });
  await send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-color-scheme", value: "light" }] });
  await send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: scale, mobile });

  const evaluate = async (expression) => {
    const { result, exceptionDetails } = await send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true });
    if (exceptionDetails) throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text);
    return result.value;
  };
  return {
    goto: (url) => send("Page.navigate", { url }),
    setContent: async (html) => {
      const { frameTree } = await send("Page.getFrameTree");
      await send("Page.setDocumentContent", { frameId: frameTree.frame.id, html });
      await evaluate("Promise.all([...document.images].map((image) => image.decode()))");
    },
    evaluate,
    screenshot: async () => (await send("Page.captureScreenshot", { format: "png" })).data, // base64
    close: async () => {
      socket.close();
      // Page.close だと、返事より先にタブが消えて、待ち続けることがある
      await fetch(`${browser.origin}/json/close/${target.id}`);
    },
  };
}
