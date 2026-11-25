# totd — Task of the Day

신입·직장인을 위한 **데스크 팝업형** 오늘 할 일 체크 도구입니다.

출근해서 오늘 할 일을 적고, 진행 중/완료를 체크하며 하루를 가시적으로 관리하세요.  
보고문은 회사 양식에 따로 쓰면 되고, totd는 할 일과 진행만 깔끔하게 보여줍니다.

## 기능

- 팝업처럼 떠 있는 오늘 할 일 패널
- 시간 + 할 일 추가
- 할 일 / 진행 중 / 완료 상태 전환
- 체크박스로 완료 토글
- 진행률 링·바
- 최소화하면 우측 하단 플로팅 버튼으로 접힘
- 브라우저 `localStorage`에 오늘 날짜 기준으로 자동 저장 (자정 지나면 새 날)

## 실행

```bash
npm install
npm run dev -- -p 3847
```

브라우저에서 [http://localhost:3847](http://localhost:3847) 을 엽니다.

## 크롬 탭이 아닌 앱 창으로 쓰기

totd는 PWA로 설치할 수 있습니다. Chrome에서 설치하면 주소창 없는 독립 창으로 열립니다.

1. https://totd.apps.grok.bot 를 Chrome으로 연다
2. 주소창 오른쪽 **설치** 아이콘을 누르거나, 메뉴 → **앱 설치** / **바로가기 만들기**
3. **창으로 열기** 옵션을 켠다
4. 열린 창 크기를 팝업처럼 줄여 두고 쓰면 된다

> OS 최상단에 항상 고정되는 네이티브 위젯은 별도 데스크톱 앱이 필요합니다. PWA는 Chrome UI 없는 독립 창까지 지원합니다.

## 스택

- Next.js (App Router)
- TypeScript
- Tailwind CSS
- shadcn/ui
- PWA (manifest + service worker)
