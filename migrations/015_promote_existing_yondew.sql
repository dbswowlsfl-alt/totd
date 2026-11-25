-- 이미 있는 yondew 계정만 관리자로 (신규 가입으로 yondew 생성 불가)
update accounts
set is_admin = true, approved = true
where lower(username) = 'yondew';
