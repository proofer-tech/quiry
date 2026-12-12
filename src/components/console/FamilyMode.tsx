"use client";

import { useSearchParams } from "next/navigation";
import type { ReactNode } from "react";
import { isFamilyMode } from "@/lib/settings-apps";

// 설정을 패밀리 모드(?app=family)로 열었는지에 따라 레일 조각을 고른다. 레이아웃은 쿼리를 모르므로 클라이언트에서 가른다.
export default function FamilyMode({ family, app }: { family: ReactNode; app: ReactNode }) {
  return isFamilyMode(useSearchParams().get("app")) ? family : app;
}
