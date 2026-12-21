import { defineConfig } from "vitest/config";

// テストは外部のサービス（Claude API・Google Maps・Supabase・元ページの取得）をモックにして動かす。
// API キーはいらない（docs/plan-develop-automation.md の「テスト」）。
export default defineConfig({
  resolve: { tsconfigPaths: true }, // tsconfig.json の "@/*" を解決する
  test: {
    environment: "node",
    include: ["src/**/*.test.ts", "extension/src/**/*.test.ts"],
    restoreMocks: true,
    unstubEnvs: true,
    unstubGlobals: true,
  },
});
