import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { EchoLab } from "./echo-lab";

export const metadata: Metadata = { title: "エコーキャンセルの実験" };

// エコーキャンセルの実験ページ（docs/plan-develop-echo-cancel.md の段階 1）。手元の npm run dev だけで開ける。main には入れない
export default function EchoLabPage() {
  if (process.env.NODE_ENV !== "development") notFound();
  return <EchoLab />;
}
