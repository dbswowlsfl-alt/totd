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

## 크롬 탭이 아닌 팝업처럼 쓰기

1. 배포된 totd를 Chrome으로 연다
2. 주소창 **설치** 또는 메뉴 → **앱 설치**
3. 예전에 설치했다면 앱을 삭제한 뒤 다시 설치 (타이틀바 없는 borderless 반영)
4. 바로가기의 “창으로 열기”만 쓰면 테두리가 남을 수 있어요 — **앱 설치**를 권장

## 스택

- Next.js (App Router)
- TypeScript · Tailwind · shadcn/ui
- Postgres (`DATABASE_URL`) / 로컬 PGlite
- Cursor app identity (private 앱 로그인)
