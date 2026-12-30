import { latLngToWorld, worldToLatLng, zoomOfWidth } from "@/lib/cluster-zoom";
import { fitRectWithin } from "@/lib/map-camera";
import { fitPaddingFor } from "@/lib/plan-route";
import type { FitRoute } from "../plan-route";

// 上はメニューと AI チャットボタン、下は凡例と Google のロゴに、経路が隠れないように空ける
const FIT_PADDING = { top: 76, right: 28, bottom: 100, left: 28 };
const MAX_ZOOM = 15;

// 経路の全体を、下のシートに隠れない範囲に収める。
// 旅行を開くと、シートが出て地図の高さも同時に変わる。Google の地図が新しい高さに気づくのは少しあとで、
// fitBounds だと古い高さで計算するおそれがあるので、いまの要素の大きさから中心とズームを自分で求める
export const fitPhoneRoute: FitRoute = (map, bounds) => {
  const div = map.getDiv();
  const viewport = { width: div.clientWidth, height: div.clientHeight };
  if (bounds.isEmpty() || viewport.width === 0 || viewport.height === 0) return;
  const ne = bounds.getNorthEast();
  const sw = bounds.getSouthWest();
  const nw = latLngToWorld(ne.lat(), sw.lng());
  const se = latLngToWorld(sw.lat(), ne.lng());
  const rect = { west: nw.x, east: se.x, north: nw.y, south: se.y };
  const view = fitRectWithin(rect, viewport, fitPaddingFor(FIT_PADDING, viewport.width, viewport.height), MAX_ZOOM);
  const zoom = zoomOfWidth(view.w, viewport.width);
  // 画像の地図は、整数のズームしか使えない。四捨五入で寄りすぎないよう、切り捨てる
  const vector = map.getRenderingType() === google.maps.RenderingType.VECTOR;
  map.moveCamera({ center: worldToLatLng(view.cx, view.cy), zoom: vector ? zoom : Math.floor(zoom) });
};
