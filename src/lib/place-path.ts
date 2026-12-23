// 1 つの場所（地名）のまとめ画面の URL
export function placePath(title: string): string {
  return `/places/${encodeURIComponent(title)}`;
}
