import "./page.css";
import { Children, Suspense, cloneElement, isValidElement, useEffect, type ReactElement, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { AiChatButton } from "@/app/chat-content";
import { ChatProvider } from "@/app/chat";
import ListPage from "@/app/list/page";
import { Menu } from "@/app/menu";
import EditPage from "@/app/pages/[id]/edit/page";
import { PlansProvider, usePlans } from "@/app/plans";
import { SavedPagesMap } from "@/app/saved-pages-map";
import { SelectedPlacesProvider } from "@/app/selected-places";
import SettingsPage from "@/app/settings/page";
import TripsPage from "@/app/trips/page";
import type { MapPage } from "@/lib/map-page";
import { SAMPLE_PLANS, SAMPLE_TRANSPORT_OPTIONS, SAMPLE_TRIPS } from "@/lib/plan-sample";
import { CLUSTER_SAMPLE, fitPoints, pixelOf } from "./stubs/maps";

// 図の場面を 1 つ描く画面（?scene=名前）。アプリの本物の部品を、見本のデータと、偽物の地図・AI・声で動かす。
// 描き終わったら window.figure.finished を true にする。make.mjs が、それを待って撮る。

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const SETTLE_MS = 400; // 動き（シートの高さなど）が止まるまで

// ---- 見本のデータ ----

const PLACES: MapPage[] = [
  { id: "高山", title: "高山", lat: 36.1408, lng: 137.2522, count: 3, tags: ["秋", "古い町並み", "温泉"] },
  { id: "白川郷", title: "白川郷", lat: 36.2577, lng: 136.9063, count: 2, tags: ["冬", "合掌造り"] },
  { id: "金沢", title: "金沢", lat: 36.5781, lng: 136.6478, count: 4, tags: ["通年", "庭園"] },
  { id: "松本", title: "松本", lat: 36.24, lng: 137.97, count: 2, tags: ["春", "城"] },
  { id: "日光", title: "日光", lat: 36.75, lng: 139.6, count: 5, tags: ["秋", "紅葉"] },
  { id: "箱根", title: "箱根", lat: 35.23, lng: 139.1, count: 2, tags: ["温泉"] },
  { id: "伊勢", title: "伊勢", lat: 34.49, lng: 136.71, count: 1, tags: ["通年"] },
  { id: "軽井沢", title: "軽井沢", lat: 36.35, lng: 138.6, count: 2, tags: ["夏"] },
];
const HOME = { lat: 35.45, lng: 139.63 };

const TRIP = SAMPLE_TRIPS[0];
// 電車の線は、経路のサービスで描いたことにする（凡例に出典を出すため）
const PLANS = SAMPLE_PLANS.filter((plan) => plan.tripId === TRIP.id).map((plan) => ({
  ...plan,
  days: plan.days.map((day) => ({
    ...day,
    legs: day.legs.map((leg) => (leg.mode === "train" ? { ...leg, pathSource: "transitous" as const } : leg)),
  })),
}));

const LODGING_WIDGET = {
  kind: "lodging_options",
  planId: PLANS[0].id,
  day: 2,
  area: "高山",
  options: [
    { placeId: "a", name: "例の温泉旅館", url: "https://www.google.com/maps", lat: 36.26, lng: 137.67, rating: 4.3, ratingCount: 520 },
    { placeId: "b", name: "例の駅前ホテル", url: "https://www.google.com/maps", lat: 35.84, lng: 137.55, rating: 4.1, ratingCount: 310 },
  ],
};

// ---- 声と AI の偽物 ----

class FakeRecognition {
  onstart?: () => void;
  start() {
    setTimeout(() => this.onstart?.(), 5);
  }
  abort() {}
}
class FakeAudio {
  onplaying?: () => void;
  onended?: () => void;
  play() {
    setTimeout(() => this.onplaying?.(), 5);
    setTimeout(() => this.onended?.(), 10);
    return Promise.resolve();
  }
  pause() {}
}

class FakeMicrophone {
  readyState = "live";
  getSettings() {
    return { echoCancellation: true };
  }
  stop() {
    this.readyState = "ended";
  }
}
Object.defineProperty(navigator, "mediaDevices", {
  value: { getUserMedia: async () => ({ getAudioTracks: () => [new FakeMicrophone()] }) },
});

let reply: ReadableStreamDefaultController<Uint8Array> | null = null; // /api/chat の返答
Object.assign(window, {
  SpeechRecognition: FakeRecognition,
  Audio: FakeAudio,
  fetch: async (url: string) =>
    url === "/api/tts"
      ? new Response(new Blob(["x"]))
      : new Response(new ReadableStream<Uint8Array>({ start: (controller) => void (reply = controller) })),
});

// ---- 画面の操作 ----

let plans: ReturnType<typeof usePlans> | null = null;
function PlansProbe() {
  const value = usePlans();
  useEffect(() => {
    plans = value;
  });
  return null;
}

async function openTrip() {
  plans?.openSavedTrip(TRIP, PLANS);
  await sleep(SETTLE_MS);
}

async function press(label: string) {
  const button = [...document.querySelectorAll("button")].find(
    (b) => (b.ariaLabel === label || b.textContent?.trim().startsWith(label)) && !b.closest("[inert]"),
  );
  if (!button) throw new Error(`ボタンが見つからない: ${label}`);
  button.click();
  await sleep(SETTLE_MS);
}

function pinOf(title: string) {
  const place = PLACES.find((p) => p.title === title);
  const pin = document.querySelector<HTMLElement>(`[data-marker="${place?.lat},${place?.lng}"]`);
  if (!pin) throw new Error(`ピンが見つからない: ${title}`);
  return pin;
}
async function pressPin(title: string) {
  pinOf(title).click();
  await sleep(SETTLE_MS);
}

async function say(text: string, answer: string, widget: object) {
  const input = document.querySelector("textarea");
  if (!input) throw new Error("入力欄が見つからない");
  Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")?.set?.call(input, text);
  input.dispatchEvent(new Event("input", { bubbles: true }));
  await sleep(50);
  await press("送信");
  for (const event of [{ type: "text", text: answer }, { type: "widget", widget }]) {
    reply?.enqueue(new TextEncoder().encode(JSON.stringify(event) + "\n"));
    await sleep(50);
  }
  reply?.close();
  await sleep(SETTLE_MS);
}

function showAllPlaces(padding: Parameters<typeof fitPoints>[1]) {
  fitPoints([...PLACES, HOME, CLUSTER_SAMPLE.position], padding);
}

// ---- 場面 ----

const mapScenes: Record<string, () => Promise<void>> = {
  start: async () => showAllPlaces(48),
  plan: openTrip,
  detail: async () => {
    await openTrip();
    await press("詳しく");
  },
  pin: async () => {
    await openTrip();
    await pressPin("高山");
  },
  chat: async () => {
    await openTrip();
    await pressPin("高山");
    await press("AI チャット");
    await say("宿の候補を出して", "高山駅のまわりで 2 つ見つけました。", LODGING_WIDGET);
  },
  desktop: async () => {
    await openTrip();
    await pressPin("高山");
    await press("AI チャット");
    await say("ほかの行き方もある？", "3 つの案があります。どれにしますか？", {
      kind: "transport_options",
      options: SAMPLE_TRANSPORT_OPTIONS,
    });
    showAllPlaces({ top: 120, right: 500, bottom: 210, left: 350 }); // 左の列と AI パネルの間に収める
    await sleep(SETTLE_MS);
    pinOf("松本").dispatchEvent(new MouseEvent("mouseenter"));
  },
};

const pageScenes: Record<string, { page: () => ReactNode; act?: () => Promise<void> }> = {
  list: { page: () => <ListPage /> },
  edit: { page: () => <EditPage params={Promise.resolve({ id: "takayama" })} searchParams={Promise.resolve({})} /> },
  trips: { page: () => <TripsPage />, act: () => press("詳しく") },
  settings: { page: () => <SettingsPage params={Promise.resolve({})} searchParams={Promise.resolve({})} /> },
};

function MapScreen() {
  return (
    <main className="fixed inset-0">
      <SelectedPlacesProvider>
        <PlansProbe />
        <ChatProvider>
          <SavedPagesMap pages={PLACES} />
          <Menu />
          <AiChatButton />
        </ChatProvider>
      </SelectedPlacesProvider>
    </main>
  );
}

// サーバーコンポーネント（async の関数）はブラウザでは描けないので、先に呼んで、中身の要素に置き換える。
// ページそのものは async でなくても、中に async の部品を持つので、呼んで開く。
async function resolveServerParts(node: ReactNode, top = false): Promise<ReactNode> {
  if (Array.isArray(node)) return Promise.all(node.map((child: ReactNode) => resolveServerParts(child)));
  if (!isValidElement(node)) return node;
  const element = node as ReactElement<{ children?: ReactNode }>;
  const { type, props } = element;
  if (type === Suspense) return resolveServerParts(props.children);
  if (typeof type === "function" && (top || type.constructor.name === "AsyncFunction")) {
    return resolveServerParts(await (type as (p: object) => ReactNode | Promise<ReactNode>)(props));
  }
  if (typeof type === "function") return element;
  const children = Children.toArray(props.children);
  if (children.length === 0) return element;
  return cloneElement(element, {}, ...(await Promise.all(children.map((child) => resolveServerParts(child)))));
}

// ---- 部品の位置（make.mjs から呼ぶ） ----

type Find = { component: string; index?: number } | { selector: string } | { lat: number; lng: number };

// React の内側の木。コードの名前から、画面に出ている部品を探すために読む
type Fiber = { type: unknown; stateNode: unknown; child: Fiber | null; sibling: Fiber | null };

function firstElement(fiber: Fiber | null): Element | null {
  if (!fiber) return null;
  if (fiber.stateNode instanceof Element) return fiber.stateNode;
  for (let child = fiber.child; child; child = child.sibling) {
    const element = firstElement(child);
    if (element) return element;
  }
  return null;
}

function findComponents(name: string): Element[] {
  const root = document.getElementById("root") as unknown as Record<string, { stateNode: { current: Fiber } }>;
  const key = Object.keys(root).find((k) => k.startsWith("__reactContainer$"));
  if (!key) throw new Error("React の木が見つからない（React の版が変わって、名前が変わったかもしれない）");
  const found: Element[] = [];
  const walk = (first: Fiber | null) => {
    for (let fiber = first; fiber; fiber = fiber.sibling) {
      // 同じ名前の関数がほかにもあると、まとめるときに $1 などが付く
      if (typeof fiber.type === "function" && fiber.type.name.replace(/\$\d+$/, "") === name) {
        const element = firstElement(fiber);
        if (element) found.push(element);
      }
      walk(fiber.child);
    }
  };
  walk(root[key].stateNode.current.child);
  return found;
}

function locate(find: Find) {
  if ("lat" in find) {
    const point = pixelOf(find);
    return point && { ...point, width: 0, height: 0 };
  }
  const element = "selector" in find ? document.querySelector(find.selector) : findComponents(find.component)[find.index ?? 0];
  if (!element) return null;
  const { x, y, width, height } = element.getBoundingClientRect();
  return { x, y, width, height };
}

// ---- 描く ----

const figure = { finished: false, error: "", locate };
Object.assign(window, { figure });

async function draw(scene: string) {
  const root = createRoot(document.getElementById("root") as HTMLElement);
  if (scene in pageScenes) {
    const { page, act } = pageScenes[scene];
    root.render(<PlansProvider>{await resolveServerParts(page(), true)}</PlansProvider>);
    await sleep(SETTLE_MS);
    await act?.();
  } else if (scene in mapScenes) {
    root.render(
      <PlansProvider>
        <MapScreen />
      </PlansProvider>,
    );
    await sleep(SETTLE_MS);
    await mapScenes[scene]();
  } else {
    throw new Error(`場面がない: ${scene}`);
  }
  await sleep(SETTLE_MS);
  if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
}

draw(new URLSearchParams(location.search).get("scene") ?? "")
  .catch((e: unknown) => {
    figure.error = e instanceof Error ? (e.stack ?? e.message) : String(e);
  })
  .finally(() => {
    figure.finished = true;
  });
