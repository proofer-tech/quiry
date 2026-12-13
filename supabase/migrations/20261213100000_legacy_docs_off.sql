-- 레거시 표(티켓 0c833303): 매뉴얼(/docs, /en/docs)은 quiry.me 에서 연다. docs 줄(→ chat 301)을 끈다. 반대 방향
-- (chat.quiry.me/docs → quiry.me/docs)은 src/proxy.ts(docsRedirect)가 한다. 운영 DB 에는 사람이 적용한다. 멱등.
update public.legacy_routes set enabled = false where id = 'docs';
