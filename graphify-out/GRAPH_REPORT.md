# Graph Report - w1  (2026-11-29)

## Corpus Check
- 122 files · ~92,959 words
- Verdict: corpus is large enough that graph structure adds value.

## Summary
- 815 nodes · 1976 edges · 46 communities (36 shown, 10 thin omitted)
- Extraction: 100% EXTRACTED · 0% INFERRED · 0% AMBIGUOUS · INFERRED: 7 edges (avg confidence: 0.59)
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `818474f5`
- Run `git rev-parse HEAD` and compare to check if the graph is stale.
- Run `graphify update .` after code changes (no API cost).

## Community Hubs (Navigation)
- db
- core.ts
- webhook.ts
- db.ts
- mail.ts
- widget.ts
- avatar.ts
- WidgetApp.tsx
- ConversationView.tsx
- compilerOptions
- console-data.ts
- WebhookForm.tsx
- crm-data.ts
- worker/route.ts
- quiry 시안 (design)
- theme.ts
- contacts/page.tsx
- dependencies
- ThemeEditor.tsx
- devDependencies
- import-channeltalk.mjs
- 위젯과 발송 문구 전수조사
- [ws]/layout.tsx
- theme-validate.ts
- w.js
- contacts/[id]/page.tsx
- quiry.ts
- scripts
- Review notes for Audit Bench Ai (quiry)
- supabaseServer
- refs_of
- package.json
- next.config.ts
- 서비스 공식 아이콘
- rt-ping.mjs
- mcp-handler
- @opentelemetry/api
- server-only
- sharp
- zod
- vercel.json
- quiry

## God Nodes (most connected - your core abstractions)
1. `db()` - 122 edges
2. `must()` - 97 edges
3. `requireAccount()` - 46 edges
4. `rpc()` - 22 edges
5. `requirePermission()` - 21 edges
6. `runContactJob()` - 18 edges
7. `settingsCtx()` - 17 edges
8. `POST()` - 16 edges
9. `runOperatorJob()` - 16 edges
10. `compilerOptions` - 16 edges

## Surprising Connections (you probably didn't know these)
- `latestEvent()` --calls--> `db()`  [EXTRACTED]
  scripts/test-notify.ts → src/lib/db.ts
- `latestEvent()` --calls--> `must()`  [EXTRACTED]
  scripts/test-notify.ts → src/lib/db.ts
- `main()` --calls--> `db()`  [EXTRACTED]
  scripts/test-notify.ts → src/lib/db.ts
- `main()` --calls--> `must()`  [EXTRACTED]
  scripts/test-notify.ts → src/lib/db.ts
- `main()` --calls--> `rpc()`  [EXTRACTED]
  scripts/test-notify.ts → src/lib/db.ts

## Import Cycles
- None detected.

## Communities (46 total, 10 thin omitted)

### Community 0 - "db"
Cohesion: 0.06
Nodes (74): DELETE(), dynamic, fail(), POST(), pushAdapterId(), Sub, Body, dynamic (+66 more)

### Community 1 - "core.ts"
Cohesion: 0.07
Nodes (58): long, t, check(), fake(), fakeDeps, lastJob(), latestEvent(), main() (+50 more)

### Community 2 - "webhook.ts"
Cohesion: 0.07
Nodes (50): base, n, vars(), attr(), cleanSvg(), fetchFavicon(), get(), iconCandidates() (+42 more)

### Community 3 - "db.ts"
Cohesion: 0.09
Nodes (40): backTo(), dynamic, Group, Groups(), Perm, LogoRow(), R, BH (+32 more)

### Community 4 - "mail.ts"
Cohesion: 0.09
Nodes (39): base, mail, now, GET(), backTo(), dynamic, Group, Invite (+31 more)

### Community 5 - "widget.ts"
Cohesion: 0.09
Nodes (37): base, [body, sig], forged, key, now, v, Body, dynamic (+29 more)

### Community 6 - "avatar.ts"
Cohesion: 0.10
Nodes (27): a, c, [cn, an], g, p, seen, GET(), R (+19 more)

### Community 7 - "WidgetApp.tsx"
Cohesion: 0.09
Nodes (28): BusinessHours, ContactEdit(), Conv, Conversation(), ConvRow(), DAY, dayOf(), ERR (+20 more)

### Community 8 - "ConversationView.tsx"
Cohesion: 0.12
Nodes (26): ContactPage(), watching(), consoleApi(), MESSAGES, ContactEditor(), Contact, ContactPanel(), ConvInfo (+18 more)

### Community 9 - "compilerOptions"
Cohesion: 0.07
Nodes (29): dom, dom.iterable, esnext, .next/dev/dev/types/**/*.ts, .next/dev/types/**/*.ts, next-env.d.ts, .next/types/**/*.ts, node_modules (+21 more)

### Community 10 - "console-data.ts"
Cohesion: 0.17
Nodes (25): dynamic, FILTERS, Inbox(), SP, STATUSES, ConsoleCtx, canReadAll(), canReadAny() (+17 more)

### Community 11 - "WebhookForm.tsx"
Cohesion: 0.12
Nodes (25): manage(), previewWebhookConfig(), revealWebhookSecret(), rotateWebhookSecret(), saveWebhookConfig(), testWebhookConfig(), webhookDeliveries(), Body (+17 more)

### Community 12 - "crm-data.ts"
Cohesion: 0.15
Nodes (19): mergeCandidates(), aggregate(), contactOverview(), ContactQuery, ContactRow, contactsIndex(), Conv, ConvCard (+11 more)

### Community 13 - "worker/route.ts"
Cohesion: 0.16
Nodes (13): drain(), dynamic, maxDuration, POST(), QMsg, same(), getWorkerSecret(), EventHandler (+5 more)

### Community 14 - "quiry 시안 (design)"
Cohesion: 0.12
Nodes (15): quiry 시안 (design), 검사, 구조, 바꾸고 싶을 때, 방향, 보드와 화면, 스냅샷을 새로 뜨는 법, 시안을 읽을 때 지켜야 할 것 (+7 more)

### Community 15 - "theme.ts"
Cohesion: 0.20
Nodes (14): ConsoleHome(), dynamic, dynamic, Login(), currentUser(), ColorKey, DEFAULT_THEME, defined() (+6 more)

### Community 16 - "contacts/page.tsx"
Cohesion: 0.15
Nodes (14): CONTACT, Contacts(), dynamic, FIRST, MULTI, one(), SEEN, SORT (+6 more)

### Community 17 - "dependencies"
Cohesion: 0.13
Nodes (15): @modelcontextprotocol/server, next, dependencies, @modelcontextprotocol/server, next, react, react-dom, @supabase/ssr (+7 more)

### Community 18 - "ThemeEditor.tsx"
Cohesion: 0.17
Nodes (12): clamp(), contrast(), lum(), MAIN_COLORS, MORE_COLORS, Pop, POP_TITLE, PRESETS (+4 more)

### Community 19 - "devDependencies"
Cohesion: 0.15
Nodes (13): devDependencies, terser, @types/node, @types/react, @types/react-dom, @types/web-push, typescript, terser (+5 more)

### Community 20 - "import-channeltalk.mjs"
Cohesion: 0.18
Nodes (7): [chatsPath, contactsPath], contactId, contactRows, DRY, none(), sb, uniq

### Community 21 - "위젯과 발송 문구 전수조사"
Cohesion: 0.18
Nodes (10): quiry UX 라이팅 전수조사 (2026-11-28), 바꾼 문구, 설정, 설정 화면 UX 라이팅 감사, 위젯과 메일, 위젯과 발송 문구 전수조사, 일부러 그대로 둔 문구, 일부러 남긴 문구 (+2 more)

### Community 22 - "[ws]/layout.tsx"
Cohesion: 0.29
Nodes (7): ConsoleLayout(), dynamic, Icon(), P, NavLink(), Popover(), unreadTotal()

### Community 23 - "theme-validate.ts"
Cohesion: 0.25
Nodes (10): COLOR_KEYS, COLOR_LABEL, FONT_WEIGHT_LABEL, isColor(), isRadius(), isUrl(), RADIUS_KEYS, RADIUS_LABEL (+2 more)

### Community 24 - "w.js"
Cohesion: 0.40
Nodes (9): close(), fire(), mount(), onMsg(), open(), paint(), place(), post() (+1 more)

### Community 25 - "contacts/[id]/page.tsx"
Cohesion: 0.24
Nodes (7): ACT_ICON, dynamic, STATUS, TABS, MergeButton(), SiteIcon(), Activity

### Community 26 - "quiry.ts"
Cohesion: 0.31
Nodes (5): metadata, mountQuiry(), QuiryApi, Win, SiteWidget()

### Community 27 - "scripts"
Cohesion: 0.25
Nodes (8): scripts, build, build:loader, dev, import:channeltalk, prebuild, start, typecheck

### Community 28 - "Review notes for Audit Bench Ai (quiry)"
Cohesion: 0.29
Nodes (6): Review notes for Audit Bench Ai (quiry), 데이터 흐름, 디자인 시스템, 무시, 보안, 위젯 로더

### Community 29 - "supabaseServer"
Cohesion: 0.38
Nodes (5): dynamic, GET(), dynamic, POST(), supabaseServer()

### Community 30 - "refs_of"
Cohesion: 0.53
Nodes (4): main(), 보드와 그 CSS 가 참조하는 파일(src 기준 상대 경로)을 모은다., refs_of(), main()

### Community 31 - "package.json"
Cohesion: 0.33
Nodes (5): name, packageManager, private, type, version

## Knowledge Gaps
- **271 isolated node(s):** `quiry`, `FRAME_ANCESTORS`, `config`, `name`, `private` (+266 more)
  These have ≤1 connection - possible missing edges or undocumented components.
- **10 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `db()` connect `db` to `core.ts`, `webhook.ts`, `db.ts`, `mail.ts`, `widget.ts`, `avatar.ts`, `ConversationView.tsx`, `console-data.ts`, `crm-data.ts`, `worker/route.ts`, `theme.ts`, `contacts/page.tsx`, `[ws]/layout.tsx`, `contacts/[id]/page.tsx`?**
  _High betweenness centrality (0.178) - this node is a cross-community bridge._
- **Why does `must()` connect `db` to `core.ts`, `webhook.ts`, `db.ts`, `mail.ts`, `widget.ts`, `avatar.ts`, `console-data.ts`, `crm-data.ts`, `worker/route.ts`?**
  _High betweenness centrality (0.090) - this node is a cross-community bridge._
- **Why does `requireAccount()` connect `db` to `db.ts`, `avatar.ts`, `ConversationView.tsx`, `console-data.ts`, `WebhookForm.tsx`, `theme.ts`, `contacts/page.tsx`, `[ws]/layout.tsx`, `contacts/[id]/page.tsx`?**
  _High betweenness centrality (0.037) - this node is a cross-community bridge._
- **What connects `quiry`, `FRAME_ANCESTORS`, `config` to the rest of the system?**
  _271 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `db` be split into smaller, more focused modules?**
  _Cohesion score 0.06217858812529219 - nodes in this community are weakly interconnected._
- **Should `core.ts` be split into smaller, more focused modules?**
  _Cohesion score 0.07370600414078675 - nodes in this community are weakly interconnected._
- **Should `webhook.ts` be split into smaller, more focused modules?**
  _Cohesion score 0.06892230576441102 - nodes in this community are weakly interconnected._