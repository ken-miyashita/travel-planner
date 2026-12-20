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

  it("写真は 6 枚まで", async () => {
    const imgs = Array.from({ length: 10 }, (_, i) => `<img src="/p${i}.jpg">`).join("");
    fetchMock.mockResolvedValue(html(`<body>${imgs}</body>`));

    expect((await fetchPage("https://example.com/")).imageUrls).toHaveLength(6);
  });
});
