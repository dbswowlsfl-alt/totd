# totd — Task of the Day

신입·직장인을 위한 **데스크 팝업형** 오늘 할 일 체크 도구입니다.

출근 → 할 일 체크 → 퇴근 요약까지 한 흐름으로 관리하고,  
캘린더·Tips 탭으로 지난 기록을 다시 볼 수 있습니다.

## 기능

- **오늘** 탭: 출근/퇴근, 할 일 체크, 사진 응원 카드
- 오늘 할 일은 **업무** + **선택 마감일·마감시각**, 드래그로 순서 변경, 접는 업무 미니캘린더 + 마감 임박 목록
- 오늘 할 일에 **카테고리**(이름·색) 부여 — 설정에서 분류 관리
- 출근·퇴근 시 X감성 한 줄 + **KST** 시각 기록
- **캘린더** 탭: 날짜별 기록, 할 일 개수로 바쁨 색 표시  
  (0 없음 / 1–2 덜 바쁨 / 3–5 보통 / 6+ 바쁨), 마감 할 일은 파란 점
- **타임라인**: 날짜를 **가로**로 나열하고, 각 날짜 아래 **근무 → 할 일**을 세로로 쌓아 흐름 확인
- 출근 근무일 **옵카** 자동 등록 · 채널관리 날 **피드백** 자동 등록
- **Tips** 탭: 오늘 배운 것 작성, 일자별 리스트, 키워드로 점프
- 반차·반반차·대체반차·대체반반차는 오전/오후 선택
- 한달 스케줄 입력 → 대체 잔여 자동 계산
- 캘린더는 **근무·휴무**만 등록 (전체/개인 필터 없음)
- **Windows exe** (Electron) 또는 PWA 설치로 독립 창
- **아이디·비밀번호** 계정 로그인 → PC가 달라도 같은 서버 데이터
- 업무 일정 시작 **10분·5분 전** 알림 (개인 일정 제외)
- 웹·클라우드 exe는 Postgres, 로컬 개발은 PGlite

## 웹으로 실행

```bash
npm install
env -u DATABASE_URL npm run dev -- -p 3847
```

브라우저에서 [http://localhost:3847](http://localhost:3847) 을 엽니다.

## Windows exe (Cursor 없이)

Electron이 로컬 Next 서버 + PGlite를 띄우고, 400×760 팝업 창으로 엽니다.  
데이터는 PC의 `%APPDATA%/totd/pglite` 에 남습니다.

### 개발 (미리보기)

터미널 두 개:

```bash
npm run desktop:dev
npm run desktop
```

### exe 만들기 (Windows PC에서)

```bash
npm install
npm run desktop:dist
```

끝나면 `release/totd-0.1.0-portable.exe` 가 생깁니다.  
설치 없이 더블클릭으로 실행하는 portable exe 입니다.

> Linux/mac에서 Windows exe를 뽑으려면 Wine이 필요할 수 있어요.  
> 가장 확실한 건 Windows에서 `npm run desktop:dist` 하는 것입니다.

## PWA로 쓰기

1. Chrome으로 웹 앱 접속
2. **설치** → 시작 메뉴에서 **totd** 실행

## 스택

- Next.js (App Router) · TypeScript · Tailwind · shadcn/ui
- Postgres (`DATABASE_URL`) / 로컬·데스크톱 PGlite
- Electron (Windows portable exe)
- Cursor app identity (호스팅된 private 웹 앱)

## 롤백

### UI anti-slop polish 되돌리기 (A·C·D, 이모지 유지)

브랜치 `cursor/anti-slop-polish-4095`에만 있을 때 — `main`을 그대로 쓰면 됩니다.

`main`에 merge한 뒤 되돌리려면 polish **직전** 커밋:

`71ee30ff2140` (블록 탭 레인 수정)

```bash
git revert dfe5a7df5ee17a6e67e908180a2a2ae983cb044f   # 한 번에 되돌리기 (권장)
# 또는
git reset --hard 71ee30ff2140
git push -u origin main --force-with-lease
```

상세 규칙은 [DESIGN.md](./DESIGN.md) 참고.

### 오늘 탭 캘린더 실험만 되돌리기 (추천)

오늘 탭에 미니캘린더/마감 시트를 넣기 **직전** 커밋:

`ee5abf45a124246e0a44cfb990ebe47e9bc59df4`

```bash
git reset --hard ee5abf45a124246e0a44cfb990ebe47e9bc59df4
git push -u origin main --force-with-lease
```

이 시점에는 업무 + 선택 마감일만 있고, 오늘 탭 캘린더는 없습니다.

### UI만 끄기

`src/lib/features.ts`

- `FEATURE_TODAY_DUE_SHEET = false` → 마감 시트/달력 버튼만 숨김
- `FEATURE_TASK_WORK_DESK = false` → 업무·마감 UI 전체 숨김

### 업무 데스크 자체까지 되돌리기

`43b47521956bc65067a27e99333b16d423181a32`
