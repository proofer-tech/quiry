-- 같은 도메인을 워크스페이스마다 따로 pending 으로 둘 수 있게 유일 제약을 맞춘다: (workspace_id, domain) 은 유일, verified 는 도메인당 하나.
-- 소유는 TXT(_quiry) 와 DKIM 이 증명하므로 미인증 선점은 진짜 소유자가 인증하면 넘어온다.
-- 배포 순서: 이 마이그레이션은 새 코드와 함께 낸다. 옛 코드는 domain 하나로 행을 찾아 maybeSingle 이 여러 행에서 실패할 수 있어, 같은 도메인의 두 번째 pending 행이 생기기 전에 새 코드가 떠 있어야 한다.
create unique index if not exists send_mail_domains_ws_domain_key on public.send_mail_domains (workspace_id, domain);
create unique index if not exists send_mail_domains_verified_domain_key on public.send_mail_domains (domain) where status = 'verified';
alter table public.send_mail_domains drop constraint if exists send_mail_domains_domain_key;
