# 고객 태그와 추가 필드 - 스펙

요구 티켓 38d2f150, 시안 `design/snapshot` (#113, 노트 `n-tags`). 이 문서가 하위 티켓의 공통 기준이다.
화면 모양과 문구는 시안 스냅샷이 정본이고, 여기에는 시안이 정하지 않은 데이터, 권한, 이벤트, 경계를 적는다.

## 1. 데이터

| 테이블 | 칸 | 규칙 |
|---|---|---|
| `contact_tags` | id, workspace_id, name, color, created_at, import_id | (workspace_id, lower(name)) 유일. 이름 40자. color 는 정해진 목록(sky, teal, violet, yellow, pink, ...)에서 만들 때 워크스페이스의 다음 차례 |
| `contact_tag_links` | contact_id, tag_id, workspace_id, created_at, import_id | (contact_id, tag_id) 기본 키. 태그를 지우면 연결만 지워지고 고객은 남는다 |
| `contact_field_defs` | id, workspace_id, name, kind, options text[], position, created_at, deleted_at, import_id | (workspace_id, lower(name)) 유일(지워지지 않은 것끼리). 이름 40자. kind = text, number, date, select, link. options 는 select 만 |
| `contact_field_values` | contact_id, field_id, workspace_id, value text, updated_at, import_id | (contact_id, field_id) 기본 키. 값은 문자열로 저장하고 kind 로 검증한다(number 는 숫자, date 는 YYYY-MM-DD, select 는 options 중 하나, link 는 http(s) URL) |
| `contact_sites` | contact_id, widget_id, workspace_id, created_at, import_id | (contact_id, widget_id) 기본 키. 고객과 사이트의 연결 |
| `memberships.contact_columns` | text[] | 고객 목록에서 켠 추가 필드 열(field id). 사람(계정-워크스페이스)마다 기억 |

- `contact_sites` 는 대화가 생길 때(트리거) 자동으로 채우고, 마이그레이션 때 지금 대화에서 한 번 채운다. 가져오기도 여기에 쓴다.
  고객 목록 사이트 필터, 사이트 범위 권한(`contactScope`), 고객 상세 사이트 칸은 대화 대신 이 테이블을 본다.
- 필드 지우기: `deleted_at` 을 찍고 값은 그대로 둔다. 24시간 안에는 되돌리기(`deleted_at` 비움)로 값까지 돌아온다.
  24시간이 지난 정의와 값은 청소 작업이 지운다. 화면과 내보내기는 `deleted_at is null` 인 필드만 본다. 시안 문구를 그대로 쓴다.
- 쓰기는 모두 `cmd_*` RPC 로 한다(auditbench 데이터 흐름 규칙). 이벤트가 같이 남는다.

## 2. 권한

- 필드 정의 추가, 편집, 순서, 지우기, 되돌리기: `workspace.settings`.
- 태그 만들기(고르기 창에서 새 이름), 이름과 색 바꾸기, 합치기, 지우기, 고객에 달기와 빼기, 필드 값 입력: `contact.edit`.
- 사이트 범위 권한을 가진 사람은 범위 안 고객에만 달고 뺀다. Free 한도로 잠긴 고객은 태그와 필드 값을 '-' 로 보이고 바꿀 수 없다.

## 3. 이벤트

| 이벤트 | 집계 | payload |
|---|---|---|
| `contact.tags_changed` | contact | added: [{id, name}], removed: [{id, name}] |
| `contact.fields_changed` | contact | changes: [{field_id, name, before, after}] |
| `contact.updated` | contact | 기존 payload 에 tags: [name], fields: {이름: 값} 를 더한다(웹훅도 이 payload) |
| `contact_tag.created` `contact_tag.updated` `contact_tag.merged` `contact_tag.deleted` | workspace | 태그 관리 기록 |
| `contact_field.created` `contact_field.updated` `contact_field.deleted` `contact_field.restored` | workspace | 필드 관리 기록 |

- 태그 달기와 빼기, 필드 값 바꿈(`tags_changed`, `fields_changed`)은 고객 상세 활동 탭에 한 줄씩 보인다. 여러 명에 한 번에 달면 고객마다 하나씩 남는다.
- 태그와 필드 값이 바뀌면 `contact.updated` 도 같이 낸다(웹훅 구독자가 한 이벤트만 봐도 되게).
- 가져오기가 만든 이벤트는 지금처럼 imported: true, visibility internal 이다.

## 4. 고객 목록 주소

| 키 | 뜻 |
|---|---|
| `tag=<id>,<id>` | 태그 필터 |
| `tagm=all` | '모두'. 없으면 '하나라도' |
| `f.<field id>=<값>` | 텍스트는 포함, 선택은 같음, 링크는 포함 |
| `f.<field id>=<시작>..<끝>` | 숫자와 날짜 범위. 한쪽은 비울 수 있다 |

검색 저장은 주소를 그대로 저장하므로 따로 고칠 것이 없다.

## 5. 가져오기(우리 템플릿)

- 고객 템플릿 열: 이름, 이메일, 휴대폰, 회원 번호, 메모, 사이트, 태그, 그 밖의 열. 그 밖의 열은 추가 필드 이름과 대소문자 무시로 맞춘다.
  템플릿 받기는 지금 워크스페이스의 추가 필드(순서대로)를 열로 더한다. 영어 열 이름(name, email, phone, external_id, memo, site, tags)도 받는다.
- 미리보기: 파일 전체 사이트(고르지 않음 가능), 사이트 열 값이 있으면 그 줄은 그 값(사이트 이름 또는 도메인으로 찾고 못 찾으면 그 줄 경고).
  열마다 들어가는 곳, 새로 만들 태그 수. 맞는 필드가 없는 열은 새 필드로 만들기(종류 텍스트, 기본값), 메모에 붙이기(`열 이름: 값` 줄), 건너뛰기.
  새 필드 종류를 미리보기에서 바꾸는 것은 이번 범위가 아니다(만든 뒤 설정에서 바꾼다).
- 태그 칸은 쉼표로 나눈다. 바뀌는 고객은 기존 태그와 사이트에 더하고 빼지 않는다. 이미 있는 고객은 빈칸만 채운다: 이름, 회원 번호, 필드 값은 값이 없을 때만 넣고, 이메일과 휴대폰은 없는 것만 더하며, 메모는 같은 내용이 없을 때만 덧붙인다. 바뀔 것이 없는 고객은 건너뛰지 않고 이미 있는 고객으로 센다. 고객 맞추기와 섞지 않는 줄, 동의, 한도는 `docs/import.md`.
- 되돌리기(24시간): 가져오기가 단 태그 연결, 쓴 필드 값(이전 값으로), 만든 사이트 연결, 새로 만든 태그와 필드까지 돌린다. 덧붙인 메모는 그 부분만 빼고, 동의 이력은 되돌림으로 표시한다. 새 고객을 남기는 조건은 `docs/import.md`. 기존 규칙(지금 값이 가져오기가 만든 값과 같을 때만)을 그대로 따른다.
- MCP 가져오기 도구는 같은 열과 같은 선택(새 필드, 메모, 건너뛰기, 파일 전체 사이트)을 인자로 받는다.

## 6. 내보내기와 연동

- 고객 CSV 내보내기: 태그 열(쉼표), 추가 필드 열(순서대로). 열 이름은 가져오기 템플릿과 같아서 다시 올릴 수 있다.
- 전체 JSON 내보내기: 고객마다 tags, fields, sites. 워크스페이스에 tag, field 정의.
- MCP: 고객 조회와 수정에 tags, fields. 새 도구 `add_contact_tags`, `remove_contact_tags`(고객 여러 명, 없는 이름은 만든다), `list_contact_fields`(정의와 태그 목록).
- 공개 REST API 에는 지금 고객 엔드포인트가 없으므로 이번 범위가 아니다.

## 7. 하지 않는 것

- 다른 도구의 내보내기 형식에 맞추기, 태그 계층, 필드별 권한, 필드 필수 여부.
