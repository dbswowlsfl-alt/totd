# totd 디자인 가이드 (anti-slop)

토스(앱뱅크) 톤을 기본으로, **AI slop**(그라데이션·발광 버튼·과한 그림자·만능 카피)을 피합니다.

## 토큰

- **배경**: `#f4f5f7` / 카드 `#ffffff` — 그라데이션 없음
- **강조색**: `#3182f6` 하나. 보라·청록은 **기능 토글·라벨 점**에만 (면 채우기 남발 X)
- **radius**: 기본 `--radius: 0.75rem` (12px). 앱 쉘 ~22px, 카드 ~12–16px
- **그림자**: primary 버튼은 얇은 sm 또는 없음. 패널은 **ring/border** 로 층 구분
- **이모지**: 제품 캐릭터(🍙 😑 등)는 **유지** — 아이콘 대체하지 않음

## 컴포넌트

- 버튼: shadcn `default` / `outline` / `ghost`, primary는 **단색·10px radius**
- 탭·세그먼트: 활성 = **흰 배경 + 1px border**, shadow·full bleed 색칠 지양
- 할 일 토글(일시·마감·링크): 활성 = **흰 배경 + ring** (색은 아이콘/글자만)
- 타이포: 본문 13–14px, 캡션 11–12px, 큰 제목만 22–26px

## 퍼블리시 전 체크

- [ ] primary에 파란 **glow** shadow 없음
- [ ] 하단/nav **backdrop-blur** 장식 남용 없음
- [ ] Unlock / Powered by AI 류 카피 없음
- [ ] 이모지 UI 의도적으로 유지한 경우만 사용

## 롤백

이 가이드와 함께 들어온 **anti-slop polish** 한 덩어리 되돌리기:

```bash
git log --oneline -5   # polish 커밋 SHA 확인
git revert <anti-slop-commit-sha>
```

또는 브랜치 없이 이전 main:

```bash
git checkout main
git reset --hard 71ee30f   # polish 직전 (예시 — README 롤백 절의 SHA 따름)
```

브랜치 `cursor/anti-slop-polish-4095`만 썼다면 `main`에 merge 안 하면 영향 없음.