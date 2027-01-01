import { getAccessToken } from "./auth.js";

// ツールバーのボタンを押すと開くポップアップ。今のタブのページを AI に読ませ、
// 見つけた地名とタグを見せる。人が直してから「保存」を押すと保存する。

type Preview = { title: string; related_places: string[]; tags: string[]; tagOptions: string[] };

const form = document.querySelector<HTMLFormElement>("#form")!;
const message = document.querySelector<HTMLElement>("#message")!;
const tagsBox = document.querySelector<HTMLElement>("#tags")!;
const saveButton = document.querySelector<HTMLButtonElement>("#save")!;

function say(text: string, kind: "hint" | "error" | "ok" = "hint") {
  message.textContent = text;
  message.className = kind;
}

function splitNames(input: string): string[] {
  return [...new Set(input.split(/[,、，]/).map((t) => t.trim()).filter(Boolean))];
}

function showTags(options: string[], selected: string[]) {
  tagsBox.replaceChildren();
  for (const tag of options) {
    const label = document.createElement("label");
    const input = document.createElement("input");
    input.type = "checkbox";
    input.value = tag;
    input.checked = selected.includes(tag);
    label.append(input, tag);
    tagsBox.append(label);
  }
}

async function main() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  const url = tab?.url;
  document.querySelector("#page-url")!.textContent = url ?? "";
  if (!url || !/^https?:/.test(url)) {
    say("このページは保存できません（http / https のページだけ）", "error");
    return;
  }

  const auth = await getAccessToken();
  if (!auth) {
    await chrome.runtime.openOptionsPage(); // ログイン画面を開く
    say("ログインしてから、もう一度ボタンを押してください", "error");
    return;
  }
  const headers = { authorization: `Bearer ${auth.token}`, "content-type": "application/json" };

  say("ページを読んで、地名とタグを調べています…");
  let preview: Preview | null = null;
  let previewError = "";
  try {
    const res = await fetch(`${auth.settings.appUrl}/api/pages/preview`, { method: "POST", headers, body: JSON.stringify({ url }) });
    const data = (await res.json().catch(() => ({}))) as Partial<Preview> & { error?: string };
    if (res.status === 401) {
      await chrome.runtime.openOptionsPage();
      say("ログインし直してください", "error");
      return;
    }
    if (res.ok) preview = data as Preview;
    else previewError = data.error ?? `AI の結果を取れませんでした（HTTP ${res.status}）`;
  } catch (e) {
    say(`アプリに接続できませんでした: ${e instanceof Error ? e.message : String(e)}`, "error");
    return;
  }

  // AI が失敗しても、自分で地名を入れれば保存できる
  if (preview) {
    say("AI が見つけた地名とタグです。直してから保存できます。");
    (form.elements.namedItem("title") as HTMLInputElement).value = preview.title;
    (form.elements.namedItem("related_places") as HTMLInputElement).value = preview.related_places.join(", ");
    showTags(preview.tagOptions, preview.tags);
  } else {
    say(`${previewError}`, "error");
    showTags([], []);
  }
  const reviewed = preview !== null;
  form.hidden = false;

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    const data = new FormData(form);
    const checked = Array.from(tagsBox.querySelectorAll<HTMLInputElement>("input:checked")).map((i) => i.value);
    const tags = [...new Set([...checked, ...splitNames(String(data.get("new_tags") ?? ""))])];
    saveButton.disabled = true;
    say("保存しています…");
    try {
      const res = await fetch(`${auth.settings.appUrl}/api/pages`, {
        method: "POST",
        headers,
        body: JSON.stringify({
          url,
          title: String(data.get("title") ?? "").trim(),
          related_places: String(data.get("related_places") ?? ""),
          comment: String(data.get("comment") ?? ""),
          // AI のタグを確かめたときだけ送る。送らなければ、保存のあとで AI が付ける
          ...(reviewed ? { tags } : {}),
        }),
      });
      const result = (await res.json().catch(() => ({}))) as { title?: string; error?: string };
      if (res.ok) {
        say(`保存しました: ${result.title}`, "ok");
        form.hidden = true;
        setTimeout(() => window.close(), 1500);
        return;
      }
      say(result.error ?? `保存できませんでした（HTTP ${res.status}）`, "error");
    } catch (e) {
      say(`アプリに接続できませんでした: ${e instanceof Error ? e.message : String(e)}`, "error");
    }
    saveButton.disabled = false;
  });
}

main().catch((e) => say(e instanceof Error ? e.message : String(e), "error"));
