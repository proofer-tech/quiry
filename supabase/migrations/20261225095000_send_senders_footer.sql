-- 보내는 사람별 답장 주소와 꼬리말(회사, 주소, 연락처). 비우면 워크스페이스 공통 값(send_sender)을 쓴다. 더하기만, nullable 이라 옛 코드는 이 열을 몰라도 돈다.
alter table public.send_senders add column if not exists reply_to text;
alter table public.send_senders add column if not exists company text;
alter table public.send_senders add column if not exists address text;
alter table public.send_senders add column if not exists contact text;
