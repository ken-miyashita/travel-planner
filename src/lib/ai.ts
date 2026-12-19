import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { z } from "zod";

// 地名の抽出と要約は量が多く単純なので、安い Haiku を使う（docs/tech-stack.md の費用メモ）。
const MODEL = "claude-haiku-5-5";

export function isAiConfigured() {
  return Boolean(process.env.ANTHROPIC_API_KEY);
}

let client: Anthropic | null = null;
function getClient() {
  client ??= new Anthropic(); // ANTHROPIC_API_KEY を環境変数から読む
  return client;
}

const PlacesSchema = z.object({
  main_place: z.string().describe("ページで最も主に扱っている地名。地図で位置を探せる具体的な名前"),
  places: z.array(z.string()).describe("ページに出てくる、旅行先として意味のある地名（主な地名も含む）"),
});

export type ExtractedPlaces = z.infer<typeof PlacesSchema>;

// ページの本文から地名を複数見つけ、最も主な地名を決める。見つからなければ null。
export async function extractPlaces(page: { url: string; pageTitle: string | null; text: string }): Promise<ExtractedPlaces | null> {
  const response = await getClient().messages.parse({
    model: MODEL,
    max_tokens: 4000,
    output_config: { effort: "low", format: zodOutputFormat(PlacesSchema) },
    system:
      "あなたは旅行の下調べを手伝います。渡された Web ページから、旅行先としての地名を抜き出してください。" +
      "地名は日本語の一般的な表記にし、重複させないでください。places は大事な順に最大 10 個までにしてください。" +
      "main_place は、ジオコーディングで位置を特定できる名前にしてください（例: 「京都の紅葉」ではなく「京都」、「清水」ではなく「清水寺」）。" +
      "地名が 1 つも見つからない場合は main_place を空文字、places を空配列にしてください。",
    messages: [
      {
        role: "user",
        content: `URL: ${page.url}\nタイトル: ${page.pageTitle ?? "（なし）"}\n\n本文:\n${page.text}`,
      },
    ],
  });

  if (response.stop_reason === "refusal" || !response.parsed_output) return null;
  const { main_place, places } = response.parsed_output;
  const main = main_place.trim();
  if (!main) return null;
  const unique = [...new Set([main, ...places.map((p) => p.trim()).filter(Boolean)])];
  return { main_place: main, places: unique };
}

// 同じ場所について保存した複数ページの内容を、短い紹介文にまとめる。
export async function summarizePlace(
  place: string,
  pages: { url: string; pageTitle: string | null; text: string }[],
): Promise<string | null> {
  const documents = pages
    .map((p, i) => `<page index="${i + 1}" url="${p.url}" title="${p.pageTitle ?? ""}">\n${p.text}\n</page>`)
    .join("\n\n");

  const response = await getClient().messages.create({
    model: MODEL,
    max_tokens: 4000,
    output_config: { effort: "medium" },
    system:
      "あなたは旅行の下調べを手伝います。ユーザーが「行きたい」と思って保存した Web ページをもとに、その場所の見どころを短くまとめてください。" +
      "日本語で 300 字程度、見出しや箇条書きは使わず、ふつうの文章で書いてください。" +
      "ページに書かれていないことは書かないでください。",
    messages: [{ role: "user", content: `場所: ${place}\n\n${documents}` }],
  });

  if (response.stop_reason === "refusal") return null;
  const text = response.content
    .flatMap((block) => (block.type === "text" ? [block.text] : []))
    .join("")
    .trim();
  return text || null;
}
