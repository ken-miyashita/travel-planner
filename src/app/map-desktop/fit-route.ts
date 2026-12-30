import { fitPaddingFor } from "@/lib/plan-route";
import type { FitRoute } from "../plan-route";

// 左の列（プランカードとポップアップ、幅 18rem）と、右の AI パネル（幅 28rem）に経路が隠れないように空ける
const FIT_PADDING = { top: 96, right: 480, bottom: 96, left: 336 };

export const fitDesktopRoute: FitRoute = (map, bounds) => {
  const div = map.getDiv();
  map.fitBounds(bounds, fitPaddingFor(FIT_PADDING, div.clientWidth, div.clientHeight));
};
