# 디자인 리드 시안 (`/desktop-design-lead`)

프로덕션 **`/desktop`**·모바일 **`/`** 와 **완전 분리**된 PC 미리보기입니다. 병합·퍼블리시 전까지 라이브 사용자에게 영향 없음.

## 브리프 요약 (R1 유틸리티)

| 항목 | 결정 |
|------|------|
| 제품 | totd — 오늘 할 일·근무·시험을 한 화면에 |
| 언어 | 한국어, 과업 동사 내비 |
| 레지스터 | R1 유틸리티 |
| 액센트 | `#3182F6` 단일 (보라 `#6E44FF` 제거) |
| 기억할 한 가지 | «오늘 한 화면» — 3열 제품 UI, 장식 최소 |

## 적용 범위

- `src/components/desktop-design-lead/*` — `/desktop` 복제본 + 토큰/이모지/표면 수정
- `src/styles/design-lead-scope.css` — 공유 패널(Today 등)에만 스코프 오버라이드
- `TodayPanel`의 `designLeadPreview` — 기본값 `false`, 시안 라우트에서만 `true`

## 비교

| URL | 용도 |
|-----|------|
| `/desktop` | 프로덕션 PC |
| `/desktop-design-lead` | 디자인 리드 시안 |
| `/` | 모바일 (시안 미적용) |

## 판정 (초안)

- **1440**: REVISE 진행 중 — 보라 제거·14px·ring/shadow 분리·이모지→Lucide(사이드바)
- **768 / 390**: 미검증 (와이드 PC 라우트 기준)

PR 머지 후 프로덕션 반영 여부는 별도 결정.