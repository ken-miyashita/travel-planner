import { getAccessToken } from "./auth.js";

// ツールバーのボタンを押したら、今のタブのページを保存する。結果はボタンのバッジで知らせる。
chrome.action.onClicked.addListener(async (tab) => {
  const tabId = tab.id;
  const url = tab.url;
  if (tabId === undefined) return;
  if (!url || !/^https?:/.test(url)) {
    await showResult(tabId, false, "このページは保存できません（http / https のページだけ）");
    return;
  }

  const auth = await getAccessToken();
  if (!auth) {
    await chrome.runtime.openOptionsPage(); // ログイン画面を開く
    return;
  }

  await chrome.action.setBadgeBackgroundColor({ tabId, color: "#71717a" });
  await chrome.action.setBadgeText({ tabId, text: "…" });
  await chrome.action.setTitle({ tabId, title: "保存しています…（ページを読んで地名を探しています）" });

  try {
    const res = await fetch(`${auth.settings.appUrl}/api/pages`, {
      method: "POST",
      headers: { authorization: `Bearer ${auth.token}`, "content-type": "application/json" },
      body: JSON.stringify({ url }),
    });
    const data = (await res.json().catch(() => ({}))) as { title?: string; related_places?: string[]; error?: string };
    if (res.status === 401) {
      await showResult(tabId, false, "ログインし直してください");
      await chrome.runtime.openOptionsPage();
    } else if (!res.ok) {
      await showResult(tabId, false, data.error ?? `保存できませんでした（HTTP ${res.status}）`);
    } else {
      const relatedPlaces = data.related_places?.length ? `（${data.related_places.join("、")}）` : "";
      await showResult(tabId, true, `保存しました: ${data.title}${relatedPlaces}`);
    }
  } catch (e) {
    await showResult(tabId, false, `アプリに接続できませんでした: ${e instanceof Error ? e.message : String(e)}`);
  }
});

async function showResult(tabId: number, ok: boolean, message: string) {
  await chrome.action.setBadgeBackgroundColor({ tabId, color: ok ? "#15803d" : "#b91c1c" });
  await chrome.action.setBadgeText({ tabId, text: ok ? "✓" : "!" });
  await chrome.action.setTitle({ tabId, title: message });
  // 成功の印は少ししたら消す。失敗はボタンにマウスを乗せて理由を読めるよう残す
  if (ok) {
    setTimeout(() => {
      chrome.action.setBadgeText({ tabId, text: "" }).catch(() => {});
      chrome.action.setTitle({ tabId, title: "旅行プランナーに保存" }).catch(() => {});
    }, 4000);
  }
}
