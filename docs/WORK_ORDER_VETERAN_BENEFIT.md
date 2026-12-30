# 작업지시서: 보훈급여(월남참전·국가유공자) 3종 분리 반영 (v2.3)

- **문서 경로:** `welfare-simulatory/docs/WORK_ORDER_VETERAN_BENEFIT.md`
- **작성일:** 2026-12-31
- **대상 버전:** v2.2 → **v2.3**
- **법적 면책:** 본 문서는 모의계산 시뮬레이터 기능 구현용 명세이며 법적 효력이 없습니다. 실제 수급 여부 및 보훈급여 소득 반영액은 보건복지부 기초생활보장 사업안내 지침 및 관할 행정복지센터(행복e음)·국가보훈부 공식 심사를 따릅니다.

---

## 1. 작업 목적 및 배경

기초생활보장(생계·의료·주거·의료차상위) 및 기초연금 모의계산 시, **월남참전명예수당 등 보훈급여**를 일반 기타소득(`otherIncomeMan`)에 합산하면 실제 수급 기준보다 소득인정액이 과다 산정되는 문제가 발생합니다.

이에 보훈급여를 **3종 필드로 분리 입력**하고, 연도별 상수(`localExemptLimit`, `compBaseDeduction`)를 `config/*.json`으로 외부화하여 데이터 기반 계산 로직을 적용합니다.

---

## 2. 변경 대상 파일 패스

```text
welfare-simulatory/README.md                               # [수정] v2.3 기능 안내 및 보훈급여 반영 요약
welfare-simulatory/index.html                              # [수정] 보훈급여 3종 입력 UI(3-1) 및 상식 백과(8종) 추가
welfare-simulatory/assets/css/simulator.css                # [수정] .badge-veteran, .veteran-card 스타일 추가
welfare-simulatory/assets/js/config.js                     # [수정] DEFAULT_CONFIG.veteranBenefit 및 normalizeVeteranBenefit 추가
welfare-simulatory/assets/js/engine.js                     # [수정] 보훈급여 3종 차감 로직 및 result.veteranBenefit 반환
welfare-simulatory/assets/js/ui.js                         # [수정] PRESETS, DOM 바인딩, 탈락·제약 사유 영역 반영 요약 표기
welfare-simulatory/assets/js/app.js                        # [수정] normalizeVeteranInput 및 veteranBenefitSummary 호환 처리
welfare-simulatory/config/2026-gosi-1.json                 # [수정] veteranBenefit.2026 상수 추가 (dto-v2.3)
welfare-simulatory/config/2027-gosi-1.json                 # [수정] veteranBenefit.2027 상수 추가 (dto-v2.3)
welfare-simulatory/docs/WORK_ORDER_VETERAN_BENEFIT.md      # [신규] 본 작업지시서
welfare-simulatory/docs/precision-audit-spec.md            # [수정] 보훈급여 제외·공제·초과반영 검증 항목 추가 (권장)
welfare-simulatory/scripts/verify-simulator.mjs            # [수정] 보훈급여 3종 케이스 스모크 검증 추가 (권장)