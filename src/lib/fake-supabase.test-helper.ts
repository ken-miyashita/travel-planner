// テスト用の Supabase の代わり。from() を呼ぶたびに、用意した返事を前から 1 つずつ返す。
// 呼ばれたテーブルと、つないだ操作（select・eq・update など）と引数を記録する。
import { vi } from "vitest";

export type FakeResponse = { data: unknown; error: { message: string } | null };
export type FakeCall = { table: string; ops: [string, unknown[]][] };

export function fakeSupabase(responses: FakeResponse[]) {
  const queue = [...responses];
  const calls: FakeCall[] = [];
  const from = vi.fn((table: string) => {
    const call: FakeCall = { table, ops: [] };
    calls.push(call);
    const response = queue.shift() ?? { data: null, error: null };
    const builder: object = new Proxy(
      {},
      {
        get(_, prop) {
          // await されたら返事を返す
          if (prop === "then") {
            return (resolve: (v: FakeResponse) => unknown, reject: (e: unknown) => unknown) =>
              Promise.resolve(response).then(resolve, reject);
          }
          return (...args: unknown[]) => {
            call.ops.push([String(prop), args]);
            return builder;
          };
        },
      },
    );
    return builder;
  });
  // 指定した操作の引数（最初の 1 つ）を取り出す
  const argOf = (call: FakeCall, op: string) => call.ops.find(([name]) => name === op)?.[1];
  return { client: { from }, calls, argOf };
}
