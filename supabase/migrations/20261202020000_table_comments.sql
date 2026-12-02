-- 테이블과 컬럼 설명(COMMENT). 데이터와 구조는 바꾸지 않는다(2026-12-02 임한솔 요청).
-- 여러 번 돌려도 같은 결과(멱등). 새 테이블이나 컬럼을 만들 때는 이 형식으로 설명을 같이 단다.

-- ============================================================ 워크스페이스와 사이트
comment on table public.workspaces is '워크스페이스(고객사 한 곳). 플랜, 기본 디자인, 운영 정보, 알림 기본값을 가진다. 사이트(widgets)는 여기 값을 기본으로 따른다';
comment on column public.workspaces.id is '워크스페이스 id';
comment on column public.workspaces.slug is '콘솔 주소와 설치 코드 data-workspace 에 쓰는 키(영문 소문자, 숫자, 하이픈 2~40자)';
comment on column public.workspaces.name is '워크스페이스 이름(회사 이름)';
comment on column public.workspaces.owner_account_id is '소유자 계정(accounts.id)';
comment on column public.workspaces.theme is '모든 사이트의 기본 디자인(color, radius, font, launcher, logo, name)';
comment on column public.workspaces.settings is '워크스페이스 설정 묶음(jsonb). 상담원 표시, 영업시간, 알림 방식, 위젯 언어 같은 키';
comment on column public.workspaces.created_at is '만든 시각';
comment on column public.workspaces.deleted_at is '삭제 표시 시각. 값이 있으면 지운 워크스페이스';
comment on column public.workspaces.privacy_url is '고객에게 보여 줄 개인정보 처리방침 주소(https)';
comment on column public.workspaces.agent_source is '상담원 표시를 어디 값으로 할지 기본값: site(사이트별) | workspace(워크스페이스 공통)';
comment on column public.workspaces.agent_display is '고객에게 보이는 상담원 이름 방식: name(멤버 이름) | company(회사) | company_name(회사와 이름)';
comment on column public.workspaces.agent_avatar is '고객에게 보이는 상담원 사진: member(멤버 사진) | logo(로고)';
comment on column public.workspaces.widget_locale is '위젯 언어 기본값: ko | en | auto(방문자 브라우저 언어)';
comment on column public.workspaces.business_hours is '운영 시간 기본값(jsonb: tz, days, start, end 등)';
comment on column public.workspaces.intro_title is '새 대화 소개 카드 제목 기본값(80자 이하)';
comment on column public.workspaces.intro_body is '새 대화 소개 카드 본문 기본값(500자 이하)';
comment on column public.workspaces.faq is '자주 묻는 질문 기본값(jsonb 배열)';
comment on column public.workspaces.notify_operator is '운영자 알림 방식 기본값(jsonb: debounceSec 등)';
comment on column public.workspaces.notify_contact is '고객 알림 방식 기본값(jsonb: channels, delaySec, minIntervalSec, activeWindowSec)';
comment on column public.workspaces.mail_from_name is '알림 메일 보내는 이름 기본값(1~60자)';
comment on column public.workspaces.mail_reply_to is '알림 메일 답장 받을 주소 기본값';
comment on column public.workspaces.defaults_seeded_at is '워크스페이스 기본값과 사이트 덮어쓰기(overrides)를 처음 채운 시각. 비어 있을 때만 다시 채운다';
comment on column public.workspaces.plan is '플랜: free | partner. partner 는 협의 뒤 운영이 켠다';
comment on column public.workspaces.contact_limit_notified_at is 'Free 연락처 한도 도달을 콘솔에 알린 시각';
comment on column public.workspaces.contact_limit_mailed_at is 'Free 연락처 한도 도달 메일을 보낸 시각. 같은 이벤트로 두 번 보내지 않게 막는 표지';
comment on column public.workspaces.locked_at is '잠긴 시각(Free 워크스페이스가 여러 개일 때 남기지 않은 것). 위젯과 앱에서 사라지고 새 문의를 받지 않으며 콘솔은 내보내기만 된다';
comment on column public.workspaces.keep_required_at is '소유자가 남길 Free 워크스페이스를 골라야 하게 된 시각. 7일 안에 안 고르면 자동으로 고른다';

comment on table public.widgets is '사이트(워크스페이스 안의 위젯 하나). 설치 코드 data-widget 이 가리키는 단위. 섹션마다 워크스페이스 기본값을 따르거나 따로 둔다';
comment on column public.widgets.id is '사이트 id';
comment on column public.widgets.workspace_id is '워크스페이스';
comment on column public.widgets.key is '설치 코드 data-widget 과 콘솔 주소에 쓰는 키(영문 소문자, 숫자, 하이픈 2~40자)';
comment on column public.widgets.name is '사이트 이름(콘솔에서 보는 이름)';
comment on column public.widgets.allowed_origins is '위젯을 띄울 수 있는 도메인 목록(https://...)';
comment on column public.widgets.theme_override is '이 사이트만 따로 둔 디자인 키(color, radius, font, launcher). 없으면 워크스페이스 theme';
comment on column public.widgets.settings is '사이트 설정 묶음(jsonb)';
comment on column public.widgets.identity_secret is '로그인 사이트 연결(Quiry.identify) 서명 비밀값(HMAC-SHA256)';
comment on column public.widgets.created_at is '만든 시각';
comment on column public.widgets.favicon is '설치된 사이트에서 읽어 온 파비콘(data URL, 100KB 이하)';
comment on column public.widgets.favicon_origin is '파비콘을 읽어 온 사이트 주소. 성공했을 때만 채워져 받은 적 있음 표시로도 쓴다';
comment on column public.widgets.favicon_fetched_at is '파비콘 받기를 마지막으로 시도한 시각. 실패해도 갱신해 재시도 폭주를 막는다';
comment on column public.widgets.favicon_png is '메일용 파비콘(32px PNG data URL)';
comment on column public.widgets.faq is '자주 묻는 질문(jsonb 배열). faq 를 덮어쓸 때 쓴다';
comment on column public.widgets.display_name is '고객에게 보이는 사이트 이름(비면 name)';
comment on column public.widgets.favicon_url is '직접 올린 파비콘 주소. 비면 favicon 또는 favicon_png';
comment on column public.widgets.agent_source is '상담원 표시를 사이트 값으로 할지: site | workspace';
comment on column public.widgets.agent_display is '고객에게 보이는 상담원 이름 방식: name | company | company_name';
comment on column public.widgets.agent_avatar is '고객에게 보이는 상담원 사진: member | logo';
comment on column public.widgets.widget_locale is '위젯 언어: ko | en | auto';
comment on column public.widgets.business_hours is '운영 시간(jsonb: tz, days, start, end 등)';
comment on column public.widgets.privacy_url is '고객에게 보여 줄 개인정보 처리방침 주소';
comment on column public.widgets.intro_title is '새 대화 소개 카드 제목(80자 이하)';
comment on column public.widgets.intro_body is '새 대화 소개 카드 본문(500자 이하)';
comment on column public.widgets.notify_operator is '운영자 알림 방식(jsonb: debounceSec 등)';
comment on column public.widgets.notify_contact is '고객 알림 방식(jsonb: channels, delaySec, minIntervalSec, activeWindowSec)';
comment on column public.widgets.mail_from_name is '알림 메일 보내는 이름(1~60자)';
comment on column public.widgets.mail_reply_to is '알림 메일 답장 받을 주소';
comment on column public.widgets.settings_copied_at is '워크스페이스 값을 이 사이트로 한 번 복사한 시각. 비어 있을 때만 복사한다';
comment on column public.widgets.page_slug is '문의 페이지 주소 quiry.me/c/<page_slug>. 전체에서 유일';
comment on column public.widgets.app_listed is '설치 화면의 "quiry 앱 문의함에 표시" 설정(page_slug 와 함께 저장)';
comment on column public.widgets.show_in_app is 'quiry 앱(/c) 문의함과 서비스 서랍에 이 사이트를 보일지. 꺼도 /c/:site 와 위젯은 그대로';
comment on column public.widgets.overrides is '워크스페이스와 다르게 둔 섹션 목록(responder, locale, hours, privacy, color, launcher, intro, faq, timing, mail). 빈 배열이면 모두 따른다';
comment on column public.widgets.overrides_seen is '한 번이라도 따로 둔 섹션. 같게로 돌아갔다가 다시 따로 두면 예전 사이트 값을 보인다';
comment on column public.widgets.first_seen_at is '위젯이 처음 로드된 시각(설정 요청이 처음 닿은 때). 첫 설치 화면이 붙었어요로 바뀌는 신호';

comment on table public.widget_page_aliases is '바꾸기 전 문의 페이지 주소. 예전 /c/<slug> 를 새 주소로 넘긴다(기한 없음)';
comment on column public.widget_page_aliases.slug is '예전 page_slug';
comment on column public.widget_page_aliases.widget_id is '지금 그 주소를 가진 사이트';
comment on column public.widget_page_aliases.created_at is '주소를 바꾼 시각';

comment on table public.channel_adapters is '알림 경로 설정. 운영자(메일, 웹 푸시, 웹훅)와 고객(메일, 문자)으로 나뉜다';
comment on column public.channel_adapters.id is '경로 id';
comment on column public.channel_adapters.workspace_id is '워크스페이스';
comment on column public.channel_adapters.kind is '경로 종류: email | web_push | webhook | sms';
comment on column public.channel_adapters.name is '콘솔에 보이는 이름';
comment on column public.channel_adapters.audience is '받는 쪽: operator | contact';
comment on column public.channel_adapters.config is '경로별 설정(jsonb). 웹훅이면 주소, 서명 비밀값 등';
comment on column public.channel_adapters.enabled is '켜짐 여부';
comment on column public.channel_adapters.created_at is '만든 시각';
comment on column public.channel_adapters.widget_id is '이 사이트에만 쓰는 경로. null 이면 모든 사이트 공통';

-- ============================================================ 운영자 계정과 권한
comment on table public.accounts is '운영자 계정(Supabase Auth 사용자와 같은 id)';
comment on column public.accounts.id is '계정 id(auth.users.id)';
comment on column public.accounts.email is '로그인 이메일';
comment on column public.accounts.name is '표시 이름';
comment on column public.accounts.avatar_url is '올린 프로필 사진 주소';
comment on column public.accounts.created_at is '가입 시각';
comment on column public.accounts.avatar_animal is '사진이 없을 때 쓰는 기본 그림(동물)';
comment on column public.accounts.avatar_color is '기본 그림 배경색';
comment on column public.accounts.locale is '콘솔 언어: ko | en';
comment on column public.accounts.deleted_at is '탈퇴 시각. 30일 뒤 계정과 개인정보를 지운다';

comment on table public.memberships is '계정이 어느 워크스페이스의 멤버인지';
comment on column public.memberships.workspace_id is '워크스페이스';
comment on column public.memberships.account_id is '계정';
comment on column public.memberships.status is '상태: active | suspended(정지) | withdrawn(탈퇴)';
comment on column public.memberships.created_at is '합류 시각';

comment on table public.invitations is '멤버 초대. 받은 사람이 수락하면 memberships 가 생긴다';
comment on column public.invitations.id is '초대 id';
comment on column public.invitations.workspace_id is '워크스페이스';
comment on column public.invitations.email is '초대 받는 이메일';
comment on column public.invitations.group_ids is '수락하면 들어갈 권한 그룹들';
comment on column public.invitations.invited_by is '초대한 계정';
comment on column public.invitations.accepted_at is '수락 시각';
comment on column public.invitations.expires_at is '만료 시각(기본 14일)';
comment on column public.invitations.created_at is '초대 시각';

comment on table public.permissions is '권한 목록(고정). 권한 그룹이 이 키를 묶는다';
comment on column public.permissions.key is '권한 키(예: conversation.reply)';
comment on column public.permissions.area is '영역: conversation | contact | member | notification | site | workspace';
comment on column public.permissions.description is '권한 설명';
comment on column public.permissions.scope is '적용 범위: workspace(워크스페이스 전체) | site(그룹의 사이트 범위 안)';

comment on table public.permission_groups is '권한 그룹. 멤버는 하나 이상의 그룹에 속한다';
comment on column public.permission_groups.id is '그룹 id';
comment on column public.permission_groups.workspace_id is '워크스페이스';
comment on column public.permission_groups.name is '그룹 이름';
comment on column public.permission_groups.description is '그룹 설명';
comment on column public.permission_groups.created_at is '만든 시각';
comment on column public.permission_groups.site_scope is '사이트 범위: all(모든 사이트) | selected(permission_group_sites 에 고른 사이트만)';

comment on table public.permission_group_items is '권한 그룹에 든 권한';
comment on column public.permission_group_items.group_id is '권한 그룹';
comment on column public.permission_group_items.permission_key is '권한 키(permissions.key)';

comment on table public.permission_group_sites is 'site_scope=selected 인 권한 그룹이 볼 수 있는 사이트';
comment on column public.permission_group_sites.group_id is '권한 그룹';
comment on column public.permission_group_sites.widget_id is '사이트';
comment on column public.permission_group_sites.workspace_id is '워크스페이스';

comment on table public.membership_groups is '멤버를 권한 그룹에 묶는 표';
comment on column public.membership_groups.workspace_id is '워크스페이스';
comment on column public.membership_groups.account_id is '멤버 계정';
comment on column public.membership_groups.group_id is '권한 그룹';

comment on table public.terms_acceptances is '약관과 개인정보 처리 위탁 계약 동의 기록';
comment on column public.terms_acceptances.id is '기록 id';
comment on column public.terms_acceptances.account_id is '동의한 계정';
comment on column public.terms_acceptances.workspace_id is '동의가 걸린 워크스페이스(계정 단위 동의면 null)';
comment on column public.terms_acceptances.doc is '문서: terms(이용약관) | dpa(개인정보 처리 위탁 계약)';
comment on column public.terms_acceptances.edition is '동의한 판(시행일, 예: 2026-11-29)';
comment on column public.terms_acceptances.accepted_at is '동의 시각';

-- ============================================================ 고객과 대화
comment on table public.contacts is '고객(문의를 남긴 사람). 워크스페이스마다 따로 있다';
comment on column public.contacts.id is '고객 id';
comment on column public.contacts.workspace_id is '워크스페이스';
comment on column public.contacts.name is '이름';
comment on column public.contacts.memo is '운영자 메모';
comment on column public.contacts.external_id is '고객사 서비스의 회원 id(Quiry.identify 로 연결)';
comment on column public.contacts.merged_into is '다른 고객에 합쳐졌으면 합쳐진 고객 id. 값이 있으면 목록과 한도 계산에서 뺀다';
comment on column public.contacts.last_seen_at is '위젯에서 마지막으로 본 시각';
comment on column public.contacts.source is '출처: quiry | channeltalk | v1';
comment on column public.contacts.source_id is '출처 시스템의 id(이관 중복 방지)';
comment on column public.contacts.raw is '이관 원본 데이터(jsonb)';
comment on column public.contacts.created_at is '처음 생긴 시각';
comment on column public.contacts.locale is '고객 언어: ko | en';
comment on column public.contacts.avatar_animal is '기본 그림(동물)';
comment on column public.contacts.avatar_color is '기본 그림 배경색';
comment on column public.contacts.locked_at is 'Free 한도(1,000명)를 넘어 잠긴 시각. Partner 로 바꾸면 풀린다';
comment on column public.contacts.import_id is '가져오기로 생겼으면 그 가져오기(imports.id). 되돌리기에 쓴다';

comment on table public.contact_identities is '고객 연락처(이메일, 전화). 알림을 보내는 곳';
comment on column public.contact_identities.id is '연락처 id';
comment on column public.contact_identities.workspace_id is '워크스페이스';
comment on column public.contact_identities.contact_id is '고객';
comment on column public.contact_identities.kind is '종류: email | phone';
comment on column public.contact_identities.value is '이메일 주소나 전화번호';
comment on column public.contact_identities.verified_at is '인증한 시각. 비면 인증 전';
comment on column public.contact_identities.notify is '이 연락처로 알림을 받을지';
comment on column public.contact_identities.created_at is '등록 시각';

comment on table public.conversations is '문의 한 건(고객과 운영자의 대화)';
comment on column public.conversations.id is '문의 id';
comment on column public.conversations.workspace_id is '워크스페이스';
comment on column public.conversations.widget_id is '문의가 들어온 사이트';
comment on column public.conversations.contact_id is '고객';
comment on column public.conversations.status is '상태: open(진행 중) | snoozed(미룸) | closed(종료)';
comment on column public.conversations.snoozed_until is '미룬 문의가 다시 열리는 시각';
comment on column public.conversations.assignee_account_id is '담당 운영자';
comment on column public.conversations.spot is '어느 버튼에서 열었는지(Quiry.open 의 spot, 위젯 버튼이면 launcher)';
comment on column public.conversations.page_url is '문의를 시작한 페이지 주소';
comment on column public.conversations.last_message_at is '마지막 메시지 시각(목록 정렬)';
comment on column public.conversations.last_message_preview is '마지막 메시지 앞부분(목록 표시)';
comment on column public.conversations.last_message_sender is '마지막 메시지를 보낸 쪽(contact, operator 등)';
comment on column public.conversations.contact_last_read_at is '고객이 마지막으로 읽은 시각';
comment on column public.conversations.contact_unread_count is '고객이 안 읽은 운영자 메시지 수';
comment on column public.conversations.operator_unread_count is '운영자가 안 읽은 고객 메시지 수';
comment on column public.conversations.has_full_history is '전체 대화가 있는지. false 면 이관 때 앞부분을 못 가져와 이전 메시지 없음을 보인다';
comment on column public.conversations.source is '출처: quiry | channeltalk | v1';
comment on column public.conversations.source_id is '출처 시스템의 id';
comment on column public.conversations.raw is '이관 원본 데이터(jsonb)';
comment on column public.conversations.created_at is '문의 시작 시각';
comment on column public.conversations.import_id is '가져오기로 생겼으면 그 가져오기';

comment on table public.messages is '대화 메시지. 고객, 운영자, 봇, 시스템이 보낸 것과 운영자 메모';
comment on column public.messages.id is '메시지 id';
comment on column public.messages.workspace_id is '워크스페이스';
comment on column public.messages.conversation_id is '문의';
comment on column public.messages.sender_type is '보낸 쪽: contact | operator | bot | system';
comment on column public.messages.sender_contact_id is '고객이 보냈으면 그 고객';
comment on column public.messages.sender_account_id is '운영자가 보냈으면 그 계정';
comment on column public.messages.kind is '종류: message(고객에게 보임) | note(운영자 메모, 고객에게 안 보임)';
comment on column public.messages.body is '본문(8,000자 이하). 첨부만 있으면 빈 문자열';
comment on column public.messages.attachments is '첨부 목록(jsonb 배열: 파일 경로, 이름, 크기, 형식)';
comment on column public.messages.source is '출처: quiry | channeltalk | v1';
comment on column public.messages.source_id is '출처 시스템의 id';
comment on column public.messages.created_at is '보낸 시각';
comment on column public.messages.client_key is '보내는 쪽이 만든 키(8~64자). 같은 메시지가 두 번 저장되지 않게 막는다';
comment on column public.messages.import_id is '가져오기로 생겼으면 그 가져오기';

comment on table public.devices is '위젯을 연 브라우저(고객 기기). 위젯 접속 상태와 지금 보는 대화를 담는다';
comment on column public.devices.id is '기기 id(위젯이 기억하는 값)';
comment on column public.devices.workspace_id is '워크스페이스';
comment on column public.devices.contact_id is '이 기기의 고객';
comment on column public.devices.auth_user_id is '예전 익명 인증 사용자 연결(지금 코드에서 쓰지 않음)';
comment on column public.devices.user_agent is '브라우저 정보';
comment on column public.devices.last_active_at is '마지막 활동 시각. 45초 안이면 접속 중으로 본다';
comment on column public.devices.created_at is '처음 본 시각';
comment on column public.devices.active_conversation_id is '보고 있던 대화(지금 코드에서 쓰지 않음)';
comment on column public.devices.panel_open is '위젯 창이 열려 있는지';

comment on table public.verification_codes is '위젯에서 고객 연락처를 인증하는 코드(해시만 저장, 10분)';
comment on column public.verification_codes.id is '코드 id';
comment on column public.verification_codes.workspace_id is '워크스페이스';
comment on column public.verification_codes.device_id is '요청한 기기';
comment on column public.verification_codes.kind is '종류: email | phone';
comment on column public.verification_codes.value is '인증할 이메일이나 전화번호';
comment on column public.verification_codes.code_hash is '코드 해시';
comment on column public.verification_codes.attempts is '틀린 횟수';
comment on column public.verification_codes.expires_at is '만료 시각(기본 10분)';
comment on column public.verification_codes.consumed_at is '사용한 시각';
comment on column public.verification_codes.created_at is '보낸 시각';

comment on table public.link_tokens is '알림 메일의 대화 이어가기 링크 토큰. 원문은 저장하지 않고 SHA-256 해시만 둔다(7일)';
comment on column public.link_tokens.token_hash is '토큰 해시(주소의 quiry_key 원문은 저장 안 함)';
comment on column public.link_tokens.workspace_id is '워크스페이스';
comment on column public.link_tokens.conversation_id is '이어갈 대화';
comment on column public.link_tokens.contact_id is '고객';
comment on column public.link_tokens.kind is '링크를 보낸 연락처 종류(email 등)';
comment on column public.link_tokens.value is '링크를 보낸 연락처 값';
comment on column public.link_tokens.created_at is '만든 시각';
comment on column public.link_tokens.expires_at is '만료 시각';

comment on table public.saved_searches is '운영자가 받은 문의에 저장해 둔 검색';
comment on column public.saved_searches.id is '검색 id';
comment on column public.saved_searches.workspace_id is '워크스페이스';
comment on column public.saved_searches.account_id is '저장한 운영자';
comment on column public.saved_searches.name is '검색 이름(1~60자)';
comment on column public.saved_searches.query is '검색어(1,000자 이하)';
comment on column public.saved_searches.created_at is '저장 시각';

-- ============================================================ 운영자 상태와 알림
comment on table public.operator_reads is '운영자별로 대화를 어디까지 읽었는지';
comment on column public.operator_reads.conversation_id is '문의';
comment on column public.operator_reads.account_id is '운영자';
comment on column public.operator_reads.last_read_at is '마지막으로 읽은 시각';

comment on table public.operator_presence is '운영자가 지금 보고 있는 대화(같은 문의를 여는 다른 운영자 표시, 입력 중 표시)';
comment on column public.operator_presence.account_id is '운영자';
comment on column public.operator_presence.conversation_id is '보고 있는 문의';
comment on column public.operator_presence.workspace_id is '워크스페이스';
comment on column public.operator_presence.last_seen_at is '마지막 신호 시각';

comment on table public.events is '모든 변화의 이벤트 기록(문의, 답장, 상태 변경 등). 알림, 웹훅, MCP, 실시간 화면이 이 기록을 받아 움직인다';
comment on column public.events.id is '이벤트 번호(증가)';
comment on column public.events.workspace_id is '워크스페이스';
comment on column public.events.type is '이벤트 종류(예: conversation.opened, message.from_contact)';
comment on column public.events.aggregate_type is '대상 종류(conversation, contact, workspace 등)';
comment on column public.events.aggregate_id is '대상 id';
comment on column public.events.actor is '누가 했는지(jsonb: type, id)';
comment on column public.events.payload is '이벤트 내용(jsonb)';
comment on column public.events.created_at is '발생 시각';

comment on table public.notifications is '이벤트에서 만들어진 알림 한 건(누구에게 무엇을)';
comment on column public.notifications.id is '알림 id';
comment on column public.notifications.workspace_id is '워크스페이스';
comment on column public.notifications.event_id is '원인 이벤트';
comment on column public.notifications.type is '알림 종류(이벤트 종류와 같은 이름)';
comment on column public.notifications.audience is '받는 쪽: operator | contact';
comment on column public.notifications.recipient_account_id is '받는 운영자';
comment on column public.notifications.recipient_contact_id is '받는 고객';
comment on column public.notifications.conversation_id is '관련 문의';
comment on column public.notifications.payload is '알림 내용(jsonb)';
comment on column public.notifications.created_at is '만든 시각';

comment on table public.deliveries is '알림을 실제로 보낸 기록(경로별 한 줄). 재시도와 실패 원인을 남긴다';
comment on column public.deliveries.id is '발송 id';
comment on column public.deliveries.notification_id is '알림';
comment on column public.deliveries.adapter_id is '보낸 경로(channel_adapters)';
comment on column public.deliveries.subscription_id is '보낸 구독(subscriptions)';
comment on column public.deliveries.target is '보낸 곳(jsonb: 주소, 엔드포인트 등)';
comment on column public.deliveries.status is '상태: pending | sent | failed | skipped';
comment on column public.deliveries.attempts is '시도 횟수';
comment on column public.deliveries.last_error is '마지막 오류';
comment on column public.deliveries.sent_at is '보낸 시각';
comment on column public.deliveries.created_at is '만든 시각';
comment on column public.deliveries.response_status is '웹훅 응답 코드';
comment on column public.deliveries.duration_ms is '응답까지 걸린 시간(ms)';
comment on column public.deliveries.test is '시험 발송인지';

comment on table public.subscriptions is '운영자 알림 구독. 어떤 알림을 어떤 경로로 받을지(웹 푸시, 웹훅 등)';
comment on column public.subscriptions.id is '구독 id';
comment on column public.subscriptions.workspace_id is '워크스페이스';
comment on column public.subscriptions.adapter_id is '경로(channel_adapters)';
comment on column public.subscriptions.account_id is '구독한 운영자(웹훅처럼 공용이면 null)';
comment on column public.subscriptions.target is '받는 곳(jsonb: 푸시 구독 정보 등)';
comment on column public.subscriptions.notification_types is '받을 알림 종류 목록';
comment on column public.subscriptions.enabled is '켜짐 여부';
comment on column public.subscriptions.created_at is '만든 시각';
comment on column public.subscriptions.disabled_at is '꺼진 시각(만료된 푸시 등)';
comment on column public.subscriptions.widget_id is '이 사이트 알림만. null 이면 모든 사이트';

comment on table public.notify_site_prefs is '운영자가 사이트별로 알림을 끈 설정';
comment on column public.notify_site_prefs.workspace_id is '워크스페이스';
comment on column public.notify_site_prefs.account_id is '운영자';
comment on column public.notify_site_prefs.widget_id is '사이트';
comment on column public.notify_site_prefs.muted is '알림 끔 여부';
comment on column public.notify_site_prefs.created_at is '설정 시각';

comment on table public.operator_notify_state is '대화별 운영자 알림 묶어 보내기 상태(짧은 시간 여러 메시지를 한 번에)';
comment on column public.operator_notify_state.conversation_id is '문의';
comment on column public.operator_notify_state.pending_since is '보낼 알림이 쌓이기 시작한 시각. 값이 있으면 예약이 살아 있다';
comment on column public.operator_notify_state.last_sent_at is '마지막으로 보낸 시각';
comment on column public.operator_notify_state.updated_at is '갱신 시각. 예약 작업의 토큰으로 써서 낡은 작업을 무시한다';

comment on table public.contact_notify_state is '대화별 고객 알림 묶어 보내기 상태(운영자 답장을 모아 메일이나 문자로)';
comment on column public.contact_notify_state.conversation_id is '문의';
comment on column public.contact_notify_state.pending_since is '보낼 알림이 쌓이기 시작한 시각. 값이 있으면 예약이 살아 있다';
comment on column public.contact_notify_state.last_sent_at is '마지막으로 보낸 시각';
comment on column public.contact_notify_state.updated_at is '갱신 시각. 예약 작업의 토큰으로 써서 낡은 작업을 무시한다';

comment on table public.mail_usage is '워크스페이스별 월 메일 발송 수(사용량 경보용)';
comment on column public.mail_usage.workspace_id is '워크스페이스';
comment on column public.mail_usage.month is '월(YYYY-MM)';
comment on column public.mail_usage.sent is '보낸 메일 수';

-- ============================================================ 고객 앱(quiry.me/c)
comment on table public.customer_accounts is '고객 앱 계정(여러 워크스페이스의 고객 기록을 이메일로 묶는다)';
comment on column public.customer_accounts.id is '고객 계정 id';
comment on column public.customer_accounts.created_at is '가입 시각';
comment on column public.customer_accounts.email_notify is '답장 알림 메일을 받을지';

comment on table public.customer_emails is '고객 앱 계정의 이메일(인증한 것만, 소문자)';
comment on column public.customer_emails.id is 'id';
comment on column public.customer_emails.account_id is '고객 계정';
comment on column public.customer_emails.email is '이메일(소문자)';
comment on column public.customer_emails.verified_at is '인증 시각';
comment on column public.customer_emails.created_at is '추가 시각';

comment on table public.customer_contacts is '고객 계정과 워크스페이스별 고객 기록(contacts)의 연결';
comment on column public.customer_contacts.account_id is '고객 계정';
comment on column public.customer_contacts.contact_id is '고객 기록';
comment on column public.customer_contacts.created_at is '연결 시각';

comment on table public.customer_codes is '고객 앱 로그인과 이메일 추가 코드(해시만 저장, 10분)';
comment on column public.customer_codes.id is '코드 id';
comment on column public.customer_codes.email is '코드를 보낸 이메일';
comment on column public.customer_codes.purpose is '용도: login | add(이메일 추가)';
comment on column public.customer_codes.account_id is 'add 일 때 대상 계정';
comment on column public.customer_codes.code_hash is '코드 해시';
comment on column public.customer_codes.attempts is '틀린 횟수';
comment on column public.customer_codes.expires_at is '만료 시각(기본 10분)';
comment on column public.customer_codes.consumed_at is '사용한 시각';
comment on column public.customer_codes.created_at is '보낸 시각';

comment on table public.customer_sessions is '고객 앱 로그인 세션(토큰 해시만 저장)';
comment on column public.customer_sessions.id is '세션 id';
comment on column public.customer_sessions.account_id is '고객 계정';
comment on column public.customer_sessions.token_hash is '세션 토큰 해시';
comment on column public.customer_sessions.expires_at is '만료 시각';
comment on column public.customer_sessions.created_at is '로그인 시각';

comment on table public.customer_handoffs is '위젯 방문자를 고객 앱(/c)으로 넘기는 일회용 코드(해시, 10분, 한 번 쓰면 폐기)';
comment on column public.customer_handoffs.id is 'id';
comment on column public.customer_handoffs.workspace_id is '워크스페이스';
comment on column public.customer_handoffs.contact_id is '넘길 고객';
comment on column public.customer_handoffs.code_hash is '코드 해시';
comment on column public.customer_handoffs.expires_at is '만료 시각(기본 10분)';
comment on column public.customer_handoffs.created_at is '만든 시각';

comment on table public.customer_last_seen is '고객 계정별로 마지막에 본 문의 하나(앱을 다시 열 때 /c/last 가 이동)';
comment on column public.customer_last_seen.account_id is '고객 계정';
comment on column public.customer_last_seen.conversation_id is '마지막에 본 문의. 문의가 지워지면 비운다';
comment on column public.customer_last_seen.updated_at is '갱신 시각';

comment on table public.customer_push_subs is '고객 앱 웹 푸시 구독';
comment on column public.customer_push_subs.id is '구독 id';
comment on column public.customer_push_subs.account_id is '고객 계정';
comment on column public.customer_push_subs.session_id is '구독한 세션. 세션이 지워지면 함께 지워진다';
comment on column public.customer_push_subs.endpoint is '푸시 엔드포인트';
comment on column public.customer_push_subs.subscription is '브라우저 푸시 구독 정보(jsonb)';
comment on column public.customer_push_subs.created_at is '구독 시각';

-- ============================================================ 외부 연동(MCP, API)
comment on table public.oauth_clients is 'MCP OAuth 클라이언트(Claude, ChatGPT 등). 동적 등록, CIMD, 사전 등록 클라이언트';
comment on column public.oauth_clients.client_id is '클라이언트 id(내부 uuid)';
comment on column public.oauth_clients.client_name is '클라이언트 이름';
comment on column public.oauth_clients.redirect_uris is '허용 리디렉트 주소';
comment on column public.oauth_clients.created_at is '등록 시각';
comment on column public.oauth_clients.client_uri is 'CIMD 클라이언트의 https client_id 주소';
comment on column public.oauth_clients.fetched_at is 'CIMD 메타데이터를 마지막으로 받은 시각';
comment on column public.oauth_clients.workspace_id is '사전 등록 클라이언트면 연결할 수 있는 워크스페이스. null 이면 제한 없음';
comment on column public.oauth_clients.client_secret_hash is '사전 등록 클라이언트 비밀값 해시';
comment on column public.oauth_clients.created_by is '사전 등록한 계정';
comment on column public.oauth_clients.revoked_at is '폐기 시각';

comment on table public.oauth_codes is 'MCP OAuth 인가 코드(PKCE, 해시만 저장, 짧게 유효)';
comment on column public.oauth_codes.code_hash is '코드 해시';
comment on column public.oauth_codes.client_id is '클라이언트';
comment on column public.oauth_codes.redirect_uri is '돌려보낼 주소';
comment on column public.oauth_codes.code_challenge is 'PKCE code_challenge';
comment on column public.oauth_codes.workspace_id is '연결할 워크스페이스';
comment on column public.oauth_codes.account_id is '허락한 계정';
comment on column public.oauth_codes.permission_keys is '허락한 권한 키';
comment on column public.oauth_codes.expires_at is '만료 시각';
comment on column public.oauth_codes.used_at is '토큰으로 바꾼 시각';

comment on table public.oauth_tokens is 'MCP OAuth 액세스, 리프레시 토큰(해시만 저장)';
comment on column public.oauth_tokens.id is '토큰 id';
comment on column public.oauth_tokens.client_id is '클라이언트';
comment on column public.oauth_tokens.workspace_id is '워크스페이스';
comment on column public.oauth_tokens.account_id is '계정';
comment on column public.oauth_tokens.permission_keys is '허락한 권한 키';
comment on column public.oauth_tokens.access_hash is '액세스 토큰 해시';
comment on column public.oauth_tokens.access_expires_at is '액세스 토큰 만료';
comment on column public.oauth_tokens.refresh_hash is '리프레시 토큰 해시';
comment on column public.oauth_tokens.refresh_expires_at is '리프레시 토큰 만료';
comment on column public.oauth_tokens.last_used_at is '마지막 사용 시각';
comment on column public.oauth_tokens.revoked_at is '연결 끊은 시각';
comment on column public.oauth_tokens.created_at is '발급 시각';

comment on table public.api_tokens is '워크스페이스 API 토큰(해시만 저장, 권한 지정)';
comment on column public.api_tokens.id is '토큰 id';
comment on column public.api_tokens.workspace_id is '워크스페이스';
comment on column public.api_tokens.name is '토큰 이름';
comment on column public.api_tokens.token_hash is '토큰 해시';
comment on column public.api_tokens.permission_keys is '허락한 권한 키';
comment on column public.api_tokens.created_by is '만든 계정';
comment on column public.api_tokens.last_used_at is '마지막 사용 시각';
comment on column public.api_tokens.revoked_at is '폐기 시각';
comment on column public.api_tokens.created_at is '만든 시각';

-- ============================================================ 데이터 이관과 개인정보
comment on table public.imports is '고객, 대화 가져오기 작업(CSV, 채널톡). 되돌릴 수 있다';
comment on column public.imports.id is '가져오기 id';
comment on column public.imports.workspace_id is '워크스페이스';
comment on column public.imports.kind is '종류: contacts | conversations';
comment on column public.imports.file_name is '올린 파일 이름';
comment on column public.imports.account_id is '실행한 계정';
comment on column public.imports.via is '실행 경로: console | mcp';
comment on column public.imports.status is '상태: running | applied | undone';
comment on column public.imports.counts is '건수 요약(jsonb: 새로, 바뀜, 건너뜀 등)';
comment on column public.imports.created_at is '시작 시각';
comment on column public.imports.applied_at is '적용 시각';
comment on column public.imports.undone_at is '되돌린 시각';

comment on table public.import_changes is '가져오기로 바뀐 기존 고객의 이전 값과 이후 값(되돌리기용)';
comment on column public.import_changes.import_id is '가져오기';
comment on column public.import_changes.contact_id is '바뀐 고객';
comment on column public.import_changes.before is '바뀌기 전 값(jsonb: name, memo, external_id)';
comment on column public.import_changes.after is '바뀐 뒤 값(jsonb)';
comment on column public.import_changes.added_identities is '이 가져오기로 더한 연락처 id(되돌리면 지운다)';

comment on table public.processing_log is '개인정보 처리 기록(열람, 수정, 병합 등)과 권한 변경 기록. 보관 기간이 지나면 파기 cron 이 지운다';
comment on column public.processing_log.id is '기록 번호';
comment on column public.processing_log.workspace_id is '워크스페이스';
comment on column public.processing_log.account_id is '처리한 계정';
comment on column public.processing_log.actor_email is '처리한 사람 이메일(계정이 지워져도 남긴다)';
comment on column public.processing_log.action is '행위(예: contact.view, contact.edit, contact.merge)';
comment on column public.processing_log.target_type is '대상 종류';
comment on column public.processing_log.target_id is '대상 id';
comment on column public.processing_log.meta is '추가 정보(jsonb)';
comment on column public.processing_log.kind is '기록 종류: processing(처리, 2년 보관) | permission(권한, 3년 보관)';
comment on column public.processing_log.created_at is '처리 시각';
comment on column public.processing_log.expires_at is '파기 예정 시각';

comment on table public.deletion_log is '삭제 기록. 누가 언제 무엇을 몇 건 지웠는지만 남기고 지운 내용은 남기지 않는다. 워크스페이스가 지워져도 남게 외래 키가 없다';
comment on column public.deletion_log.id is '기록 번호';
comment on column public.deletion_log.at is '삭제 시각';
comment on column public.deletion_log.kind is '삭제 종류: workspace | account | contact | purge(보관 기간이 지난 자동 파기)';
comment on column public.deletion_log.workspace_id is '워크스페이스';
comment on column public.deletion_log.actor_account_id is '지운 계정. 자동 파기는 null';
comment on column public.deletion_log.counts is '지운 건수(jsonb)';
