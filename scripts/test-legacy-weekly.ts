// 레거시 표 주간 감시 판정 시험. 깨지면 exit 1.
// 실행: NODE_OPTIONS=--conditions=react-server npx -y tsx scripts/test-legacy-weekly.ts
import assert from "node:assert/strict";
import { kstDay, pickToDisable } from "../src/lib/legacy-weekly";

const now = Date.parse("2026-12-14T03:00:00+09:00"), D = 86_400_000;
const at = (days: number) => new Date(now - days * D).toISOString();
const routes = [
  { id: "idle-old", mode: "redirect" as const, created_at: at(30) },
  { id: "busy", mode: "redirect" as const, created_at: at(30) },
  { id: "idle-new", mode: "redirect" as const, created_at: at(3) },
  { id: "install", mode: "count" as const, created_at: at(30) },
  { id: "edge", mode: "redirect" as const, created_at: at(7) },
];
assert.deepEqual(pickToDisable(routes, { busy: 5 }, now), ["idle-old", "edge"]);
assert.deepEqual(pickToDisable(routes, { busy: 1, "idle-old": 2, edge: 1 }, now), []);
assert.equal(kstDay(now), "2026-12-14");
assert.equal(kstDay(now - 7 * D), "2026-12-07");
console.log("legacy-weekly ok");
