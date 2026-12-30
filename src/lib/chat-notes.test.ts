import { describe, expect, it } from "vitest";
import { addChatNote, newTripGreeting, type ChatNote } from "./chat-notes";

const greeting = (at: number, text = "どこに行きたいですか？"): ChatNote => ({ at, kind: "greeting", text });
const opened = (at: number, text = "北陸旅行を開きました"): ChatNote => ({ at, kind: "opened", text });
const closed = (at: number): ChatNote => ({ at, kind: "closed", text: "閉じました" });

describe("addChatNote", () => {
  it("会話の途中で閉じて新しく始めると、区切りのあとに最初の言葉が並ぶ", () => {
    expect(addChatNote(addChatNote([], closed(4)), greeting(4))).toEqual([closed(4), greeting(4)]);
  });

  it("会話がまだなければ区切りは出さず、最初の言葉だけを出す", () => {
    expect(addChatNote([], closed(0))).toEqual([]);
    expect(addChatNote([], opened(0))).toEqual([]);
    expect(addChatNote([], greeting(0))).toEqual([greeting(0)]);
  });

  it("答えていない最初の言葉は、閉じる・別の旅行を開く・始め直すと外れる", () => {
    expect(addChatNote([greeting(0)], closed(0))).toEqual([]);
    expect(addChatNote([greeting(2)], opened(2))).toEqual([opened(2)]);
    expect(addChatNote([greeting(2)], greeting(2, "金沢に行く旅行にしますか？"))).toEqual([greeting(2, "金沢に行く旅行にしますか？")]);
  });

  it("もう答えた最初の言葉と、前の区切りは残す", () => {
    expect(addChatNote([closed(2), greeting(2)], closed(6))).toEqual([closed(2), greeting(2), closed(6)]);
  });

  it("同じ所で続けて別の旅行を開いたら、最後のものだけを出す", () => {
    expect(addChatNote([opened(2)], opened(2, "九州旅行を開きました"))).toEqual([opened(2, "九州旅行を開きました")]);
  });
});

describe("newTripGreeting", () => {
  it.each([
    [[], "どこに行きたいですか？"],
    [["金沢"], "金沢に行く旅行にしますか？"],
    [["金沢", "白川郷"], "金沢と白川郷を回る旅行にしますか？"],
    [["金沢", "白川郷", "高山", "富山"], "金沢、白川郷、高山など 4 か所を回る旅行にしますか？"],
  ])("%j を選んでいるとき: %s", (places, text) => {
    expect(newTripGreeting(places)).toBe(text);
  });
});
