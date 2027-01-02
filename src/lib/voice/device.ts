// iPad・iPhone か（Chrome も中身は Safari と同じ）。iPadOS は Mac と名乗ることがあるので、タッチの有無も見る
export function isAppleTouchDevice(): boolean {
  if (typeof navigator === "undefined") return false;
  if (/iPad|iPhone|iPod/.test(navigator.userAgent)) return true;
  return navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1;
}
