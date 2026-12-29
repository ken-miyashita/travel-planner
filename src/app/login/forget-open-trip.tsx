"use client";

import { useEffect } from "react";
import { usePlans } from "../plans";

// ログアウトしてログイン画面に来たら、ブラウザの中に残っている旅行とプランを忘れる
export function ForgetOpenTrip() {
  const { forgetAll } = usePlans();
  useEffect(() => forgetAll(), [forgetAll]);
  return null;
}
