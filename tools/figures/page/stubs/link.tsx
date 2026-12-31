import type { ComponentProps } from "react";

// next/link の代わり。画面を移らない、ただのリンク
export default function Link({ onNavigate, ...props }: ComponentProps<"a"> & { onNavigate?: unknown }) {
  void onNavigate;
  return <a {...props} />;
}
