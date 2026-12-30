import { lookup } from "node:dns/promises";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fetchPage, isPrivateAddress } from "./fetch-page";

vi.mock("node:dns/promises", () => ({ lookup: vi.fn() }));

const fetchMock = vi.fn<typeof fetch>();

function html(body: string, init: ResponseInit = {}) {
  return new Response(body, { status: 200, headers: { "content-type": "text/html; charset=utf-8" }, ...init });
}

beforeEach(() => {
  vi.stubGlobal("fetch", fetchMock);
  fetchMock.mockReset();
  // 名前解決は、既定では公開アドレスを返す
  vi.mocked(lookup).mockResolvedValue([{ address: "93.184.216.34", family: 4 }] as never);
});

describe("fetchPage: 内部ネットワークへの接続を防ぐ", () => {
  it.each([
    "http://127.0.0.1/",
    "http://10.0.0.5/",
    "http://172.16.0.1/",
    "http://192.168.1.1/",
    "http://169.254.169.254/latest/meta-data/",
    "http://100.64.0.1/",
    "http://0.0.0.0/",
    "http://[::1]/",
    "http://[fd00::1]/",
    "http://[fe80::1]/",
    "http://[::ffff:127.0.0.1]/",
    "http://[::ffff:10.0.0.1]/",
    "http://[::ffff:169.254.169.254]/",
    "http://[0:0:0:0:0:ffff:7f00:1]/",
    "http://[::127.0.0.1]/",
    "http://[64:ff9b::127.0.0.1]/",
    "http://[febf::1]/",
    "http://[ff02::1]/",
    "http://2130706433/", // 10 進数で書いた 127.0.0.1
    "http://0x7f.1/", // 16 進数で書いた 127.0.0.1
  ])("%s には接続しない", async (url) => {
    await expect(fetchPage(url)).rejects.toThrow("内部ネットワークのアドレスには接続しません");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("名前解決の結果が内部アドレスなら接続しない", async () => {
    vi.mocked(lookup).mockResolvedValue([{ address: "10.1.2.3", family: 4 }] as never);

    await expect(fetchPage("https://intranet.example.com/")).rejects.toThrow("内部ネットワーク");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("名前解決の結果の 1 つでも内部アドレスなら接続しない", async () => {
    vi.mocked(lookup).mockResolvedValue([
      { address: "93.184.216.34", family: 4 },
      { address: "127.0.0.1", family: 4 },
    ] as never);

    await expect(fetchPage("https://example.com/")).rejects.toThrow("内部ネットワーク");
  });

  it("リダイレクト先が内部アドレスなら、そこには接続しない", async () => {
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 302, headers: { location: "http://127.0.0.1/admin" } }));

    await expect(fetchPage("https://example.com/")).rejects.toThrow("内部ネットワーク");
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("名前解決の結果が IPv4 射影アドレス（16 進の形）の内部アドレスなら接続しない", async () => {
    vi.mocked(lookup).mockResolvedValue([{ address: "::ffff:a00:1", family: 6 }] as never);

    await expect(fetchPage("https://example.com/")).rejects.toThrow("内部ネットワーク");
  });

  it("公開の IPv6 アドレスには接続する", async () => {
    fetchMock.mockResolvedValue(html("<title>ok</title>"));

    await expect(fetchPage("http://[2606:4700::1111]/")).resolves.toMatchObject({ pageTitle: "ok" });
  });

  it("http / https 以外の URL は取りに行かない", async () => {
    await expect(fetchPage("ftp://example.com/")).rejects.toThrow("http / https 以外の URL です");
  });
});

describe("isPrivateAddress", () => {
  it.each([
    "127.0.0.1",
    "10.255.0.1",
    "172.31.255.255",
    "192.168.0.1",
    "169.254.169.254",
    "100.127.0.1",
    "0.0.0.0",
    "::",
    "::1",
    "::ffff:127.0.0.1",
    "::ffff:7f00:1",
    "::FFFF:A9FE:A9FE",
    "::7f00:1",
    "64:ff9b::a00:1",
    "fc00::1",
    "fdff::1",
    "fe80::1%en0",
    "ff02::1",
    "1::2::3", // 読めない形も内部扱いにする
  ])("%s は内部アドレス", (ip) => {
    expect(isPrivateAddress(ip)).toBe(true);
  });

  it.each(["93.184.216.34", "172.32.0.1", "100.128.0.1", "2606:4700::1111", "::ffff:5db8:d822", "64:ff9b::808:808"])(
    "%s は公開アドレス",
    (ip) => {
      expect(isPrivateAddress(ip)).toBe(false);
    },
  );
});

describe("fetchPage: 取得", () => {
  it("リダイレクトをたどってページを取る", async () => {
    fetchMock
      .mockResolvedValueOnce(new Response(null, { status: 301, headers: { location: "/new" } }))
      .mockResolvedValueOnce(html("<title>新しいページ</title><body>本文</body>"));

    const page = await fetchPage("https://example.com/old");

    expect(page.pageTitle).toBe("新しいページ");
    expect(String(fetchMock.mock.calls[1][0])).toBe("https://example.com/new");
  });

  it("リダイレクトが多すぎたら諦める", async () => {
    fetchMock.mockImplementation(async () => new Response(null, { status: 302, headers: { location: "/loop" } }));

    await expect(fetchPage("https://example.com/")).rejects.toThrow("リダイレクトが多すぎます");
  });

  it("HTTP のエラーなら、状態コード付きで失敗する", async () => {
    fetchMock.mockResolvedValue(new Response("not found", { status: 404 }));

    await expect(fetchPage("https://example.com/")).rejects.toThrow("ページを取得できませんでした（HTTP 404）");
  });

  it("HTML でなければ失敗する", async () => {
    fetchMock.mockResolvedValue(new Response("%PDF", { headers: { "content-type": "application/pdf" } }));

    await expect(fetchPage("https://example.com/a.pdf")).rejects.toThrow("HTML のページではありません");
  });
});

describe("fetchPage: 取り出し", () => {
  it("タイトル・本文・写真の URL を取り出す", async () => {
    fetchMock.mockResolvedValue(
      html(`<!doctype html>
        <html><head>
          <title>金閣寺 | 旅行サイト</title>
          <meta property="og:title" content="金閣寺の紅葉">
          <meta property="og:image" content="https://cdn.example.com/og.jpg">
        </head><body>
          <header>サイトのヘッダー</header>
          <nav>メニュー</nav>
          <article>
            <h1>金閣寺</h1>
            <p>金閣寺は   京都にある寺院です。</p>
            <img src="/photos/kinkaku.jpg">
            <img src="/icons/logo.svg">
            <img src="/photos/small.jpg" width="50">
            <img data-src="https://cdn.example.com/lazy.jpg">
            <img src="data:image/png;base64,AAAA">
            <script>alert("x")</script>
          </article>
          <footer>フッター</footer>
        </body></html>`),
    );

    const page = await fetchPage("https://example.com/kinkaku");

    expect(page.pageTitle).toBe("金閣寺の紅葉");
    expect(page.text).toBe("金閣寺\n金閣寺は 京都にある寺院です。");
    expect(page.imageUrls).toEqual([
      "https://cdn.example.com/og.jpg",
      "https://example.com/photos/kinkaku.jpg",
      "https://cdn.example.com/lazy.jpg",
    ]);
  });

  it("og:title がなければ title を使い、どちらもなければ null", async () => {
    fetchMock.mockResolvedValueOnce(html("<title> 嵐山 </title><body>本文</body>"));
    expect((await fetchPage("https://example.com/1")).pageTitle).toBe("嵐山");

    fetchMock.mockResolvedValueOnce(html("<body>本文</body>"));
    expect((await fetchPage("https://example.com/2")).pageTitle).toBeNull();
  });

  it("CSS の background-image で出している写真（スライドショー）も取る。リンクの中のカードは除く", async () => {
    fetchMock.mockResolvedValue(
      html(`<html><body><main>
        <h1>中山高原</h1>
        <p>春は菜の花、秋はそばの花が咲き乱れる絶景の高原です。四季を通して訪れたい場所です。</p>
        <div class="slide_selector">
          <div class="slide_img" style="background-image: url(https://example.com/uploads/naka-1.jpg);"></div>
          <div class="slide_img" style="background-image: url('/uploads/naka-2.jpg');"></div>
          <div class="slide_img" style='background: url("/uploads/naka-3.jpg") center'></div>
        </div>
        <p>別の段落です。ここにも本文があります。</p>
        <a href="/other"><div class="image" style="background-image: url(/uploads/other.jpg);"></div></a>
      </main></body></html>`),
    );

    const page = await fetchPage("https://example.com/naka");

    expect(page.imageUrls).toEqual([
      "https://example.com/uploads/naka-1.jpg",
      "https://example.com/uploads/naka-2.jpg",
      "https://example.com/uploads/naka-3.jpg",
    ]);
  });

  it("遅延読み込みのページは、src の空の画像ではなく data-src の本物の写真を取る", async () => {
    fetchMock.mockResolvedValue(
      html(`<html><body><main>
        <h1>別府</h1>
        <p>温泉の街、別府の見どころを紹介します。たくさんの温泉があります。</p>
        <img src="https://example.com/img-blank.gif" data-src="https://example.com/photo-1.jpg" alt="竹瓦温泉">
        <img src="https://example.com/img-blank.gif" data-src="/photo-2.jpg" alt="かまど地獄">
        <img src="https://example.com/photo-3.jpg" alt="志高湖">
      </main></body></html>`),
    );

    const page = await fetchPage("https://example.com/beppu");

    expect(page.imageUrls).toEqual([
      "https://example.com/photo-1.jpg",
      "https://example.com/photo-2.jpg",
      "https://example.com/photo-3.jpg",
    ]);
  });

  it("関連記事のカードが <article> でも、本文は <main> から取る", async () => {
    fetchMock.mockResolvedValue(
      html(`<html><body><main>
        <h1>霧ヶ峰を歩く</h1>
        <p>八島湿原を出発して、車山をめざします。眺めのよい草原の道が続きます。</p>
        <img src="/photos/kirigamine.jpg">
        <h2>関連記事</h2>
        <div class="article-panel-list">
          <article><a href="/2"><img src="/thumbs/kamakura.jpg"><h3>鎌倉七福神巡りと源氏山ハイキング</h3></a></article>
          <article><a href="/3"><img src="/thumbs/fuji.jpg"><h3>富士山の絶景を見に行く</h3></a></article>
        </div>
      </main></body></html>`),
    );

    const page = await fetchPage("https://example.com/kirigamine");

    expect(page.text).toContain("八島湿原を出発して");
    expect(page.text).not.toContain("鎌倉");
    expect(page.text).not.toContain("富士山");
    expect(page.imageUrls).toEqual(["https://example.com/photos/kirigamine.jpg"]);
  });

  it("<article> が複数あれば、リンクでない文字がいちばん多いものを本文にする", async () => {
    fetchMock.mockResolvedValue(
      html(`<body>
        <article><p>短い予告。</p></article>
        <article><h1>金閣寺</h1><p>金閣寺は京都の北山にある寺院で、池に映る金色の舎利殿が見どころです。</p></article>
        <p>ページの下のほうにある、記事とは関係のない長い文章がここに入ります。</p>
      </body>`),
    );

    const page = await fetchPage("https://example.com/kinkaku");

    expect(page.text).toBe("金閣寺\n金閣寺は京都の北山にある寺院で、池に映る金色の舎利殿が見どころです。");
  });

  it("関連記事・広告・共有ボタンなど、名前でわかる部分は除く", async () => {
    fetchMock.mockResolvedValue(
      html(`<body><div class="has-sidebar"><main>
        <p>嵐山の竹林の小径は、朝早くに歩くと人が少なく静かです。渡月橋もすぐ近くにあります。</p>
        <div class="ad-rc1">沖縄旅行のキャンペーン実施中</div>
        <div id="relatedPosts">北海道の記事もどうぞ</div>
        <section class="recommended-list">箱根のおすすめ</section>
        <div class="article-single-share">共有する</div>
        <div class="pr-panel">PR 長崎ツアー</div>
      </main></div></body>`),
    );

    const page = await fetchPage("https://example.com/arashiyama");

    expect(page.text).toBe("嵐山の竹林の小径は、朝早くに歩くと人が少なく静かです。渡月橋もすぐ近くにあります。");
  });

  it("本文を包む要素の名前に sidebar などが入っていても、本文は残す", async () => {
    fetchMock.mockResolvedValue(
      html(`<body><div class="layout-with-sidebar">
        <p>奈良公園では鹿がのんびり過ごしています。東大寺の大仏殿まで歩いてすぐです。</p>
      </div></body>`),
    );

    const page = await fetchPage("https://example.com/nara");

    expect(page.text).toBe("奈良公園では鹿がのんびり過ごしています。東大寺の大仏殿まで歩いてすぐです。");
  });

  it("文字のほとんどがリンクのかたまりは除き、本文の中のリンクは残す", async () => {
    fetchMock.mockResolvedValue(
      html(`<body><main>
        <p>宮島の<a href="/itsukushima">厳島神社</a>は、満潮のときに海に浮かんで見えます。</p>
        <ul><li><a href="/a">札幌の時計台</a></li><li><a href="/b">那覇の国際通り</a></li></ul>
      </main></body>`),
    );

    const page = await fetchPage("https://example.com/miyajima");

    expect(page.text).toBe("宮島の厳島神社は、満潮のときに海に浮かんで見えます。");
  });

  it("<body> がない崩れた HTML でも、<head> の文字は本文に入れない", async () => {
    fetchMock.mockResolvedValue(html("<html><head><title>白川郷 - 旅行サイト</title></head><p>合掌造りの集落です。</p></html>"));

    const page = await fetchPage("https://example.com/shirakawago");

    expect(page.pageTitle).toBe("白川郷 - 旅行サイト");
    expect(page.text).toBe("合掌造りの集落です。");
  });

  it("QR コード・アイコン・イラストなど、写真ではない画像は取り込まない", async () => {
    fetchMock.mockResolvedValue(
      html(`<body><main>
        <p>安曇野のわさび田は、湧き水が流れる静かな場所です。</p>
        <img src="/photos/wasabi.jpg" alt="わさび田">
        <img src="/img/qr_code.png" alt="">
        <img src="/img/page.png" alt="このページのQRコード">
        <img src="/img/common/icon_print.png">
        <img src="/img/header_logo.png">
        <img src="/img/map.png" class="illust">
        <img src="/img/tall.jpg" width="400" height="60">
      </main></body>`),
    );

    const page = await fetchPage("https://example.com/azumino");

    expect(page.imageUrls).toEqual(["https://example.com/photos/wasabi.jpg"]);
  });

  it("width=100 のサムネイルでも、写真の説明（alt）があれば取る。説明のない小さな画像は飛ばす", async () => {
    fetchMock.mockResolvedValue(
      html(`<body>
        <dl><dt>旭岳</dt><dd><img src="/spot/1.jpg" alt="旭岳" width="100" height="100"></dd></dl>
        <dl><dt>姿見の池</dt><dd><img src="/spot/2.jpg" alt="姿見の池" width="100" height="100"></dd></dl>
        <img src="/spot/noalt.jpg" width="100" height="100">
        <img src="/spot/tiny.jpg" alt="小さな印" width="40" height="40">
      </body>`),
    );

    const page = await fetchPage("https://example.com/");

    expect(page.imageUrls).toEqual(["https://example.com/spot/1.jpg", "https://example.com/spot/2.jpg"]);
  });

  it("og:image が QR コードやアイコンなら使わない", async () => {
    fetchMock.mockResolvedValue(
      html(`<head><meta property="og:image" content="https://example.com/img/icon_ogp.png"></head><body><p>本文</p></body>`),
    );

    expect((await fetchPage("https://example.com/")).imageUrls).toEqual([]);
  });

  it("写真は 6 枚まで", async () => {
    const imgs = Array.from({ length: 10 }, (_, i) => `<img src="/p${i}.jpg">`).join("");
    fetchMock.mockResolvedValue(html(`<body>${imgs}</body>`));

    expect((await fetchPage("https://example.com/")).imageUrls).toHaveLength(6);
  });
});
