# 2026~2027 노후·기초복지 통합 시뮬레이터 — 정밀심사 규격서 (`precision-audit-spec`)

- **문서 상태:** v2.3 기준 확정 (모의판정·검증용)
- **대상 저장소:** `welfare-simulatory`
- **핵심 원칙:** 프로그램 언어·화면은 수단이고, JSON 스냅샷(`input` / `output.precisionAudit` / `output.veteranBenefit`)이 판정 이력의 기준이며, 법적 면책 및 미확인/추정치 고지를 최우선으로 유지합니다.

---

## 1. 법적 면책 및 데이터 신뢰도 원칙

1. 본 시뮬레이터는 공개된 고시·안내 기준 및 사용자 입력값을 바탕으로 한 **모의계산 도구**이며 법적 효력이 없습니다.
2. 최종 수급 여부·급여액·본인부담 경감은 복지로·보건복지부·국민건강보험공단·지자체 공식 조사 및 고시에 따릅니다.
3. 확인되지 않았거나 연도별 미확정인 항목은 `null` 또는 `isEstimated: true`로 두고, 화면에는 **추정/미확인 배지**를 노출합니다.

---

## 2. 5단계 정밀심사 사다리 (노인부부 2인 기준 주력)

판정 엔진(`assets/js/engine.js`)은 `medianIncome100[year][householdSize]`와 `tierRates`를 기준으로 아래 5단계를 산출합니다.

| 단계 | 판정 라벨 | 중위소득 기준 | 부양의무자 적용 | 자산·배제 게이트 |
| :---: | :--- | :---: | :---: | :--- |
| **1단계** | 생계·의료급여 대상 | **32% 이하** | **적용** | 고급차·회원권·증여 리스크 차단 |
| **2단계** | 의료급여 단독 대상 | **32% 초과 ~ 40% 이하** | **적용** | 고급차·회원권·증여 리스크 차단 |
| **3단계** | 주거급여 단독 대상 | **48% 이하** | **미적용** | 고급차·회원권 배제(임대료·보증금 구조 반영) |
| **4단계** | 의료차상위(본인부담경감) 대상 | **50% 이하** | 별도 고시·대상 기준 | `hasRareOrChronicDisease` 요건 확인 필요 |
| **5단계** | 일반 건강보험 / 탈락 | **50% 초과 또는 배제** | - | `disqualifiers` 배열에 사유 분해 기록 |

### 사다리 우선순위 및 표기 규칙
- `eligibleLivelihood` → `1단계: 생계·의료급여 대상`
- `eligibleMedical` → `2단계: 의료급여 단독 대상`
- `eligibleMedicalNearPoor` → `4단계: 의료차상위(본인부담경감) 대상`
- `eligibleHousing` → `3단계: 주거급여 단독 대상`
- 그 외 → `5단계: 일반 건강보험 / 탈락`
- `gapToNearPoor`: `Math.max(0, lhTotalIncomeRecog - tierLimits.nearPoor)`로 차상위(50%) 기준선 대비 초과액을 표시합니다.

---

## 3. 탈락·제약 사유 분해 (`precisionAudit.disqualifiers`)

금액 기준(소득인정액) 통과 여부와 별개로 아래 플래그를 분해해 사용자에게 원인을 분리 안내합니다.

- `hasLuxuryCar`: 고급자동차(4,000만 원 이상 기준) 보유
- `membershipWon > 0`: 콘도·골프 회원권 보유
- `hasHighIncomeSupporter`: 부양의무자 기준 해당(생계·의료급여 제한; **주거급여·기초연금에는 미적용**)
- `hasGiftOrTransferRisk`: 최근 증여·처분 재산 소명 리스크(기타재산 합산 우려)
- `lhTotalIncomeRecog > tierLimits.nearPoor`: 소득인정액 중위소득 50% 초과

---

## 4. 보훈급여(월남참전·국가유공자) 3종 산정 규격 (v2.3)

`config/2026-gosi-1.json` 및 `config/2027-gosi-1.json`의 `veteranBenefit[year]` 상수를 기준으로 아래 규칙을 적용합니다.

| 필드 ID | 명목 | 기초수급 소득인정액 반영식 | 기초연금 반영식 |
| :--- | :--- | :--- | :--- |
| `veteran_national_allowance` | 국비 참전명예수당 | **전액 제외 (0원 반영)** | 전액 제외 |
| `veteran_local_allowance` | 지자체 참전수당 (지방비) | `Math.max(0, 수당 - localExemptLimit)` | 전액 제외 |
| `veteran_compensation` | 국가유공자 보상금 등 | `Math.max(0, 보상금 - compBaseDeduction)` | 공제 후 잔액 참고 반영 |

- 출력 감사 객체: `output.veteranBenefit` (`nationalExemptWon`, `localReflectedWon`, `compReflectedWon`, `totalReflectedWon`, `isEstimated`).
- 중복 입력 금지: `npMonthlyMan`·`otherIncomeMan`과 합산하지 않습니다.

---

## 5. 입력 금액 기준 명확화 사전 (오해 차단)

| 필드 ID | 화면 라벨 | 판정 기준 설명 |
| :--- | :--- | :--- |
| `housingEstateMan` | 주거용 공시지가(주택공시가격·만원) | 실거래가·시세 아님, 부채 차감 전 공시 기준액 |
| `generalEstateMan` | 비거주 공시지가(토지·상가·만원) | 거주 외 부동산 공시 기준액(부채 차감 전) |
| `depositMan` | 임차보증금(계약서 기준·만원) | 전세 95% 반영, 월세 보증금 분리 |
| `monthlyRentMan` | 실제 월 차임(세금·관리비 제외·만원) | `MONTHLY_RENT`일 때만 반영 |
| `financialMan` | 금융재산 총액(만원) | 예·적금·증권 잔액 합산 |
| `npMonthlyMan` | 월 국민연금 수령액(만원) | 공적연금 월 기준 |
| `otherIncomeMan` | 신고된 월 기타소득총액(만원) | 근로·사업·임대 신고 합산 |
| `veteran_national_allowance` | 국비 참전명예수당(월·만원) | 전액 제외(0원 반영) |
| `veteran_local_allowance` | 지자체 참전수당(만원) | 제외 상한 초과분만 반영 |
| `veteran_compensation` | 국가유공자 보상금(만원) | 기초공제 차감 후 잔액 반영 |
| `recognizedDebtMan` | 인정 부채 총액(만원) | 주담대·공제회·법원채무 등 서류 입증 부채 |
| `unrecognizedDebtMan` | 미인정 채무(차감 제외·만원) | 마통·카드론·차용증 등 공제 제외 대상 |

---

## 6. 재산 공제 순서 및 회귀 검증 포인트

1. **공제 순서 고정:** `주거용재산` → `비거주 일반부동산` → `금융재산` (잔여 부채 순차 흡수).
2. **검증 시나리오:**
   - `homeless_dementia`: 무주택 2인·치매 4등급 기준선 확인
   - `apt_200m`: 공시가격 2억 아파트·2인에서 **서울 ↔ 농어촌** 경계 스위치 전환 검증
   - `apt_1000m`: 고가 주택·배제 플래그 결합 시 5단계 탈락 및 `disqualifiers` 출력 검증
   - `veteran_cases`: 국비 단독(0원 반영), 지방비 한도 내/초과, 보상금 기초공제 초과분 반영 검증
3. **JSON 스냅샷:** `assets/js/ui.js`의 복사/다운로드/복원 기능으로 `{ meta, input, output }` 구조를 왕복 검증합니다.