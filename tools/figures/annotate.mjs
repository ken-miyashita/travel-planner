// 撮った画面のまわりに、部品の名前の箱と線を付けた HTML を作る。

const MARGIN = 300; // 画面の左右の、名前を置く幅
const TOP = 60; // 題の高さ
const BOX = { width: 272, height: 48, gap: 6, edge: 14 };
const KINDS = {
  common: { text: "共通", color: "#18181b" },
  phone: { text: "スマホだけ", color: "#6d28d9" },
  desktop: { text: "パソコンだけ", color: "#0369a1" },
};

export const figureSize = ({ width, height }) => ({ width: width + 2 * MARGIN, height: height + TOP + 12 });

// rects は、labels と同じ順の、部品の枠（画面の左上から）
export function annotate({ title, viewport, labels }, rects, image) {
  const { width, height } = viewport;
  const items = labels.map((label, i) => ({ ...label, point: pointOf(label.at, rects[i], width) }));
  for (const { name, point } of items) {
    if (point.x < 0 || point.x > width || point.y < 0 || point.y > height) throw new Error(`${title}: 「${name}」が画面の外にある`);
  }

  const parts = [
    ...sideParts(items, "left", viewport, title),
    ...sideParts(items, "right", viewport, title),
    ...items.filter((item) => item.side === "map").map(mapPart),
  ];
  const size = figureSize(viewport);
  return `<!doctype html>
<meta charset="utf-8">
<style>
  body { margin: 0; position: relative; width: ${size.width}px; height: ${size.height}px; background: #fff; color: #18181b; font: 16px/1.4 Roboto, "Noto Sans JP", "Hiragino Sans", sans-serif; }
  h1 { position: absolute; left: 14px; top: 10px; margin: 0; font-size: 24px; }
  img { position: absolute; left: ${MARGIN}px; top: ${TOP}px; outline: 1px solid #a1a1aa; }
  svg { position: absolute; left: 0; top: 0; }
  .label { position: absolute; box-sizing: border-box; width: ${BOX.width}px; height: ${BOX.height}px; padding: 3px 9px; border: 1.5px solid; border-radius: 7px; background: #fff; white-space: nowrap; }
  .label div { display: flex; align-items: center; justify-content: space-between; }
  .label b { font-size: 15px; color: #18181b; }
  .label span { font-size: 12px; font-weight: 600; }
  .label p { margin: 0; font-size: 12px; color: #52525b; }
</style>
<h1>${title}</h1>
<img src="data:image/png;base64,${image}" width="${width}" height="${height}">
<svg width="${size.width}" height="${size.height}">${parts.map((part) => part.line).join("")}</svg>
${parts.map((part) => part.box).join("\n")}`;
}

// 枠の左右の端を指すときは、文字に重ならないよう、枠のすぐ外にする（画面からはみ出すなら内側）
function pointOf([atX, atY], rect, width) {
  let x = rect.x + atX * rect.width;
  if (atX === 0 && rect.width > 0) x += rect.x >= 8 ? -5 : 5;
  if (atX === 1) x += x + 8 <= width ? 4 : -5;
  return { x, y: rect.y + atY * rect.height };
}

// 画面の左か右に、重ならないように縦に並べる
function sideParts(items, side, { width, height }, title) {
  const wanted = (item) => item.point.y + (item.shift ?? 0);
  // ほぼ同じ高さのものは、画面の端に近い順に上から並べる（線が交わらない）
  const sorted = items
    .filter((item) => item.side === side)
    .sort((a, b) => Math.round(wanted(a) / 7) - Math.round(wanted(b) / 7) || (side === "right" ? b.point.x - a.point.x : a.point.x - b.point.x));

  const step = BOX.height + BOX.gap;
  const tops = [];
  for (const item of sorted) tops.push(Math.max(wanted(item) - 22, 4, (tops.at(-1) ?? -step) + step));
  let limit = height - BOX.height;
  for (let i = tops.length - 1; i >= 0; i--) {
    tops[i] = Math.min(tops[i], limit);
    limit = tops[i] - step;
  }
  if (tops[0] < 0) throw new Error(`${title}: ${side} の名前が多すぎて並べられない`);

  const left = side === "left" ? BOX.edge : MARGIN + width + BOX.edge;
  const start = side === "left" ? left + BOX.width : left; // 線は、箱から画面の端までまっすぐ出し、そこから曲げる
  const edge = side === "left" ? MARGIN : MARGIN + width;
  return sorted.map((item, i) => {
    const top = TOP + tops[i];
    return part(item, left, top, `M${start} ${top + BOX.height / 2}L${edge} ${top + BOX.height / 2}`);
  });
}

function mapPart(item) {
  const { x, y, exit, below } = item.box;
  const left = MARGIN + x;
  const top = TOP + y;
  return part(item, left, top, `M${left + exit} ${top + (below ? BOX.height : 0)}`);
}

function part({ name, code, kind, point }, left, top, path) {
  const { text, color } = KINDS[kind];
  const x = MARGIN + point.x;
  const y = TOP + point.y;
  const d = `${path}L${x} ${y}`;
  return {
    box: `<div class="label" style="left:${left}px;top:${top}px;border-color:${color}"><div><b>${name}</b><span style="color:${color}">${text}</span></div><p>${code}</p></div>`,
    line: `<path d="${d}" fill="none" stroke="#fff" stroke-width="4"/><path d="${d}" fill="none" stroke="${color}" stroke-width="1.5"/><circle cx="${x}" cy="${y}" r="4.5" fill="${color}" stroke="#fff" stroke-width="1.5"/>`,
  };
}
