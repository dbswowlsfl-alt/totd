-- 관리자는 yondew만 (영원히)
update accounts
set is_admin = false
where lower(username) <> 'yondew';

update accounts
set is_admin = true, approved = true
where lower(username) = 'yondew';
