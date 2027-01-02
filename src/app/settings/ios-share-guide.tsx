// iPad・iPhone の「共有」から保存する手順。iOS の Safari は Web Share Target に対応していないので、
// 「ショートカット」アプリで、共有された URL を登録画面に渡すショートカットを作ってもらう。
export function IosShareGuide({ origin }: { origin: string }) {
  return (
    <section className="flex flex-col gap-2">
      <h2 className="text-sm text-zinc-500">iPad・iPhone の「共有」から保存する</h2>
      <details className="text-sm">
        <summary className="cursor-pointer underline">ショートカットの作り方</summary>
        <ol className="mt-2 list-decimal space-y-1 pl-5">
          <li>「ショートカット」アプリで、新しいショートカットを作り、名前を「旅行プランナー」にする</li>
          <li>詳細（i）で「共有シートに表示」をオンにし、受け取る種類を「URL」と「Safari の Web ページ」だけにする</li>
          <li>「URL エンコード」のアクションを足し、「ショートカットの入力」をエンコードする（URL に「&」があっても欠けないようにするため）</li>
          <li>
            「テキスト」のアクションを足し、次の文を入れる。「URL エンコード済みのテキスト」は変数から選ぶ
            <code className="mt-1 block break-all rounded bg-zinc-100 p-2 dark:bg-zinc-800">
              {origin}/register?url=［URL エンコード済みのテキスト］
            </code>
          </li>
          <li>「URL を開く」のアクションを足し、さっきの「テキスト」を渡す</li>
          <li>Safari で保存したいページを開き、共有ボタンから「旅行プランナー」を選ぶ</li>
        </ol>
        <p className="mt-2 text-zinc-500">登録画面が開き、AI が地名とタグを入れます。確かめて「保存」を押してください。</p>
      </details>
    </section>
  );
}
