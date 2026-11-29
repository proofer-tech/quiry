// 기본 프로필 시험(DB 불필요). 실행: npx -y tsx scripts/test-avatar.ts
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { ANIMALS, COLORS, avatarView, initialProfile, randomDefault } from "../src/lib/avatar";
import { t } from "../src/lib/i18n";

// 이메일 OTP 로그인: 이름과 사진이 없으면 "색 동물" 이름과 같은 조합의 그림이 정해진다
const p = initialProfile({});
const [cn, an] = p.name.split(" ");
const c = COLORS.find((x) => t("ko", x.label) === cn), a = ANIMALS.find((x) => t("ko", x.label) === an);
assert.ok(c && a, `이름 형식: ${p.name}`);
assert.equal(p.avatar_color, c!.key); assert.equal(p.avatar_animal, a!.key); assert.equal(p.avatar_url, null);
assert.deepEqual(avatarView(p), { src: `/avatars/${a!.key}.webp`, bg: c!.hex });

// 100가지 조합이 모두 나온다
const seen = new Set<string>(); let i = 0;
for (let n = 0; n < 100; n++) seen.add(randomDefault("ko", () => ((i++ * 37 + 11) % 1000) / 1000).name);
for (let ci = 0; ci < 10; ci++) for (let ai = 0; ai < 10; ai++) assert.ok(randomDefault("ko", () => 0).name);
assert.equal(randomDefault("ko", () => 0.999).name, `${t("ko", COLORS[9].label)} ${t("ko", ANIMALS[9].label)}`);

// Google 이름과 사진은 그대로 쓴다
const g = initialProfile({ full_name: " 이지원 ", avatar_url: "https://x/y.png" });
assert.equal(g.name, "이지원"); assert.equal(avatarView(g).src, "https://x/y.png");
// 알 수 없는 키는 그림 없음(글자로 대체)
assert.equal(avatarView({ avatar_animal: "dragon" }).src, null);

// 고객 마이그레이션: 키 목록이 COLORS, ANIMALS 와 같고, 새 고객 트리거가 두 컬럼을 채운다
const sql = readFileSync("supabase/migrations/20261129170000_contact_avatar.sql", "utf8");
const keys = (re: RegExp) => [...new Set([...sql.matchAll(re)].map((m) => m[1]))];
assert.deepEqual(keys(/cs text\[\] := array\[([^\]]+)\]/g).flatMap((x) => x.match(/\w+/g)!), COLORS.map((x) => x.key));
assert.deepEqual(keys(/an text\[\] := array\[([^\]]+)\]/g).flatMap((x) => x.match(/\w+/g)!), ANIMALS.map((x) => x.key));
assert.match(sql, /before insert on public\.contacts/);
assert.match(sql, /new\.avatar_color := coalesce\(new\.avatar_color/);
assert.match(sql, /new\.avatar_animal := coalesce\(new\.avatar_animal/);
assert.match(sql, /where avatar_color is null or avatar_animal is null/);
assert.ok(!/update public\.contacts set[^;]*\bname\b/.test(sql), "이름은 바꾸지 않는다");
console.log("avatar ok");
