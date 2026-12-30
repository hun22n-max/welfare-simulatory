# 작업지시서: 의료급여 1종/2종 공통 추정 게이트 및 4번 패널 도우미란 반영

- 문서 경로: `docs/WORK_ORDER_MEDICAL_TYPE_GATE.md`
- 대상 저장소: `welfare-simulatory`
- 상태: 반영 완료 (2026-12-30)
- 운영 원칙:
  1. **Pattern Copy & 기존 계산식 유지**: `../assets/js/engine.js`의 32%/40%/48%/50% 판정식, 재산 공제 순서(주거 → 일반 → 금융), 기존 변수명을 그대로 유지한다.
  2. **데이터 흐름(JSON) 우선**: `precisionAudit` 및 스냅샷 JSON에 `medicalTypeEst`, `medicalTypeReason`, `flags.hasNoWorkAbility`, `flags.isFacilityResident`를 포함한다.
  3. **법적 방어막 최우선**: 본 시뮬레이터 결과는 모의 추정치이며 법적 효력이 없음을 명시하고, 최종 자격·종별 확정은 읍·면·동 행정복지센터·국민연금공단·국민건강보험공단 심사 통지서를 기준으로 한다.
  4. **멀티 디바이스 Git 규율**: 작업 전 `git pull`을 선행하고 GitHub 최신 기준을 유지한다.

---

## 1. 파일 패스 및 변경 내역

| 구분 | 파일 패스 | 반영 내용 |
| :--- | :--- | :--- |
| HTML | `../index.html` | 4번 정밀심사 패널에 `hasNoWorkAbility`, `isFacilityResident` 체크란 추가, `hasRareOrChronicDisease` 재사용, 체크란 하단 `<details>` 접이식 도우미란 추가 |
| Engine | `../assets/js/engine.js` | `eligibleMedical` 통과 시 1·2단계 공통 `medicalTypeEst`, `medicalTypeReason` 산출 및 `precisionAudit.flags` 확장 |
| UI | `../assets/js/ui.js` | `PRESETS`, `readInputFromDOM`, `applyInputToDOM`에 신규 플래그 연동, 히어로/사다리/탈락사유란에 추정 결과 표시 |

---

## 2. 상세 스펙

### 2.1 `../index.html`
- **신규 체크박스**:
  - `#hasNoWorkAbility`: 가구원 전원 근로무능력(80세 이상 부부 단독, 중증장애인 포함 등)
  - `#isFacilityResident`: 시설수급·노숙인 등 특례 대상
- **재사용 체크박스**:
  - `#hasRareOrChronicDisease`: 의료차상위 질환·대상 요건 / 산정특례
- **도우미란**: `<details>` 아코디언으로 (1) 1·2종 사전 판정, (2) 장기요양·노인돌봄, (3) 바우처·부양의무자, (4) 모의 추정 면책 안내 제공.

### 2.2 `../assets/js/engine.js`
- `eligibleMedical`이 `true`일 때만 `medicalTypeEst` 계산(`null` 기본값):
  1. `hasNoWorkAbility` → `'1종 추정'` (`가구원 전원 근로무능력 요건 충족`)
  2. `hasRareOrChronicDisease || isFacilityResident` → `'1종 추정'` (`중증·희귀질환 또는 시설수급 특례 요건`)
  3. 그 외 → `'2종 추정'` (`근로능력 가구원 포함 (일반)`)
- `precisionAudit` 포함 필드: `medicalTypeEst`, `medicalTypeReason`, `flags.hasNoWorkAbility`, `flags.isFacilityResident`.

### 2.3 `../assets/js/ui.js`
- `renderAll`: `#heroFinalTier`에 `medicalTypeEst` 병기, `#heroGapText`에 `medicalTypeReason` 부가.
- `renderTierLadder`: 2단계(`medical`) 충족 시 `충족 · 1종 추정` 또는 `충족 · 2종 추정` 표시.
- `applyInputToDOM` / `readInputFromDOM`: JSON 스냅샷 복원 및 저장 시 체크 상태 누락 방지.

---

## 3. 검증 체크리스트

- [ ] **80세 이상 단독 농어촌(공시가격 1.5억, 부채 0)**: `hasNoWorkAbility` 체크 시 1·2단계 구간 내 `1종 추정` 출력 확인.
- [ ] **성인 자녀 합가 가정**: `hasNoWorkAbility` 해제·특례 미체크 시 `2종 추정` 출력 확인.
- [ ] **JSON 스냅샷 왕복 테스트**: 다운로드/복사 후 `입력 복원` 시 `hasNoWorkAbility`, `isFacilityResident` 상태 유지 확인.
- [ ] **접이식 도우미란 동작**: 4번 패널 하단 `<details>` 개폐 시 입력 폼 레이아웃 깨짐 없음 확인.

---

## 4. 커밋 가이드

```bash
git pull
git add docs/WORK_ORDER_MEDICAL_TYPE_GATE.md index.html assets/js/engine.js assets/js/ui.js
git commit -m "docs/feat: add medical 1/2 type gate work order and 4th panel helper"
git push