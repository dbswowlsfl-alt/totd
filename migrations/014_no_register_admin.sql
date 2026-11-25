-- 가입으로 관리자가 생기지 않도록: yondew만 관리자 유지, 나머지 is_admin 해제
update accounts
set is_admin = false
where lower(username) <> 'yondew';

update accounts
set is_admin = true, approved = true
where lower(username) = 'yondew';
