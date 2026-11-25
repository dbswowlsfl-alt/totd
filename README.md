# totd — Task of the Day

신입·직장인을 위한 **데스크 팝업형** 오늘 할 일 체크 도구입니다.

출근 → 할 일 체크 → 배운 것 기록 → 퇴근 요약까지 한 흐름으로 관리하고,  
캘린더·Tips! 탭으로 지난 기록을 다시 볼 수 있습니다.

## 기능

- **오늘** 탭: 출근/퇴근 모드, 할 일 체크, 오늘 배운 것
- 출근 시 랜덤 응원 문구 + **KST** 시각 기록
- 퇴근 시 “오늘은 ~을 했어요” 요약 + 고생 문구
- **캘린더** 탭: 날짜별 기록, 할 일 개수로 바쁨 색 표시  
  (0 없음 / 1–2 덜 바쁨 / 3–5 보통 / 6+ 바쁨)
- **Tips** 탭: 날짜별로 적은 배운 것 모아보기
- 반차·반반차·대체반차·대체반반차는 오전/오후 선택 (선택 시 다른 옵션이 글라이드되며 사라짐)
- 캘린더 **All / Work / Personal**: 근무형태·휴무와 개인 일정을 같이 관리
- 한달 스케줄 입력 → 주말 8H/4H/2H·금요일 야근 기준으로 **대체 잔여** 자동 계산
  (대체휴무는 반차로 쪼개 쓰기 불가 · 원근무일 연결)
- PWA 설치로 Chrome 주소창 없는 독립 창
- 데이터는 Postgres에 저장 (로컬 개발은 PGlite)

## 실행

```bash
npm install
env -u DATABASE_URL npm run dev -- -p 3847
```

브라우저에서 [http://localhost:3847](http://localhost:3847) 을 엽니다.  
로컬에서는 Cursor identity 시뮬레이터(`cursor/identity.dev`)로 로그인된 것처럼 동작합니다.

## 주소창 없는 완전 분리 창으로 쓰기

브라우저 팝업은 보안상 주소창을 없앨 수 없어요. Cursor처럼 쓰려면:

1. Chrome으로 https://totd.apps.grok.bot 접속
2. 주소창 오른쪽 **설치** (또는 메뉴 → 앱 설치)
3. 시작 메뉴/독/작업 표시줄의 **totd** 로 실행 → 주소창 없는 창

이미 설치돼 있다면 삭제 후 다시 설치해야 `borderless` 표시가 적용돼요.  
임시로만 보려면 배너의 **일단 작은 창으로**를 쓰면 되지만, 주소창은 남을 수 있어요.

## 스택

- Next.js (App Router)
- TypeScript · Tailwind · shadcn/ui
- Postgres (`DATABASE_URL`) / 로컬 PGlite
- Cursor app identity (private 앱 로그인)
