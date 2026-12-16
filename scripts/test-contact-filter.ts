// 고객 목록 추가 필드 조건 판정(fieldMatch)과 태그 주소 규칙 검증. 깨지면 exit 1.
import assert from "node:assert/strict";
import { fieldMatch, memberIdMatches } from "../src/lib/crm-data";

const eq = (k: Parameters<typeof fieldMatch>[0]["kind"], c: string, v: string | undefined, want: boolean) => assert.equal(fieldMatch({ kind: k }, c, v), want, `${k} ${c} vs ${v}`);
eq("text", "랩", "루프랩", true); eq("text", "LAB", "labs", true); eq("text", "x", "루프랩", false); eq("text", "x", undefined, false);
eq("link", "example", "https://example.com/a", true);
eq("select", "VIP", "VIP", true); eq("select", "VIP", "vip", false);
eq("number", "10..20", "15", true); eq("number", "10..20", "21", false); eq("number", "10..", "99", true); eq("number", "..5", "6", false); eq("number", "..5", "-1", true); eq("number", "7", "7", true);
eq("date", "2026-01-01..2026-12-31", "2026-06-01", true); eq("date", "2026-01-01..", "2025-12-31", false); eq("date", "..2026-01-01", "2026-01-01", true);
assert.ok(memberIdMatches("M-100-abc", "100")); assert.ok(memberIdMatches("M-100", "m-1")); assert.ok(!memberIdMatches("m-200", "100")); assert.ok(!memberIdMatches(null, "1"));
console.log("ok");
