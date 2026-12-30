import type { ReactNode } from "react";
import { ChatProvider } from "../chat";
import { AiChatButton } from "../chat-content";
import { AiPanel } from "../map-desktop/ai-panel";
import { Menu } from "../menu";
import { SelectedPlacesProvider } from "../selected-places";

// 地図画面: ウインドウいっぱいの地図（page.tsx）。左上にメニュー、右上に AI チャットボタンを置く（docs/ui-components.md）。
// 会話（ChatProvider）と AI パネルをページではなくレイアウトに置くのは、URL の ?trip= が違っても作り直されず、会話が残るようにするため。
export default function MapLayout({ children }: { children: ReactNode }) {
  return (
    <main className="fixed inset-0">
      {/* 地図で選んだ場所を、AI パネルでも話題にする。プランカードやポップアップ（スマホでは下のシート）は、地図（saved-pages-map.tsx）と一緒に出す */}
      <SelectedPlacesProvider>
        <ChatProvider>
          {children}
          <Menu />
          <AiChatButton />
          <AiPanel />
        </ChatProvider>
      </SelectedPlacesProvider>
    </main>
  );
}
