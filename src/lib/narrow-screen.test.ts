import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { NARROW_QUERY } from "./narrow-screen";

it("globals.css の narrow: は、配置を選ぶ条件と同じ", () => {
  const css = readFileSync("src/app/globals.css", "utf8");
  expect(css).toContain(`@media ${NARROW_QUERY} {\n    @slot;`);
});
