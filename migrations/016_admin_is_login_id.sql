-- 관리자는 로그인 아이디 dkisdokkgi (닉네임 yondew 아님)
update accounts
set is_admin = false
where lower(username) <> 'dkisdokkgi';

update accounts
set is_admin = true, approved = true
where lower(username) = 'dkisdokkgi';
