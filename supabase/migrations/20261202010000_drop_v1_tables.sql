-- v1 시절 테이블 정리(2026-12-02 임한솔 승인). 코드, 마이그레이션, 함수, 뷰, 트리거, cron 어디에서도 쓰지 않고
-- 마지막 기록은 2026-11-28. 고객 30명은 모두 새 contacts 에 있다. 백업: 팀 WS 프로젝트/quiry/백업/20261202-v1-테이블-백업.json
drop table if exists public.v1_messages;
drop table if exists public.v1_conversations;
drop table if exists public.v1_contacts;
drop table if exists public.v1_sites;
