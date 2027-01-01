// 入力欄のボタンを「止める」にするか「送信」にするか。
// 返答を作っている間は「止める」。返答ができたあとも、読み上げが終わるまでは「止める」だが、文字を書いたら送れるようにする。
export function chatInputAction({ replying, speaking, input }: { replying: boolean; speaking: boolean; input: string }): "stop" | "send" {
  if (replying) return "stop";
  return speaking && !input.trim() ? "stop" : "send";
}
