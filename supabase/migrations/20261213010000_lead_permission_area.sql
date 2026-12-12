-- 고객 권한 6개(contact.read, edit, pii.read, merge, export, delete)를 고객 서비스(lead) 묶음으로 옮긴다. 키 이름은 그대로다.
update public.permissions set area = 'lead' where key like 'contact.%';
