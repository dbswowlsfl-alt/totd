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

## 스택

- Next.js (App Router)
- TypeScript
- Tailwind CSS
- shadcn/ui
