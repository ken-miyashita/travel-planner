import { describe, expect, it } from "vitest";
import { placePath } from "./place-path";

describe("placePath", () => {
  it("地名を URL に入れられる形にする", () => {
    expect(placePath("京都")).toBe("/places/%E4%BA%AC%E9%83%BD");
    expect(placePath("a/b")).toBe("/places/a%2Fb");
  });
});
