# 2026~2027 노후·기초복지 통합 시뮬레이터 (v2.3)

기초연금 · 기초생활수급자 · 5단계 정밀심사(생계·의료·주거·의료차상위·탈락) · 보훈급여(월남참전·국가유공자) · 장기요양 · 비과세종합저축 · 바우처 · 월세/전세 분리 검증용 정적 대시보드입니다.

**법적 면책 고지:** 본 시뮬레이터는 참고용 모의계산이며 법적 효력이 없습니다. 최종 수급 여부·금액은 복지로, 보건복지부, 국민건강보험공단, 지자체 공식 심사를 따릅니다. 미확인/추정 항목은 별도 배지로 표기합니다.

## 접속 주소

* [https://hun22n-max.github.io/welfare-simulator/](https://hun22n-max.github.io/welfare-simulator/)

## 주요 기능

* **2026년 / 2027년 기준 전환 및 빠른 검증 프리셋 3종 지원** (부동산 기준은 실거래가가 아닌 공시가격)
* 무주택 2인·치매 4등급 (`homeless_dementia`): 무주택·요양 4등급 기준 시나리오
* 공시가격 2억 아파트·2인 (`apt_200m`): 지역(서울/경기/광역시/농어촌) 경계 검증용
* 공시가격 10억 아파트·2인 (`apt_1000m`): 탈락 테스트용(재산 초과·제재 컷오프 검증)


* **노인부부 2인 5단계 정밀심사 사다리:** 생계(32%) · 의료(40%) · 주거(48%) · 의료차상위(50%) · 일반/탈락 판정 및 탈락·제약 사유 분해(`precisionAudit.disqualifiers`)
* **보훈급여(월남참전·국가유공자) 3종 분리 반영:**
* 국비 참전명예수당(`veteran_national_allowance`): 소득인정액 전액 제외(0원 반영)
* 지자체 참전수당(`veteran_local_allowance`): 연도별 제외 상한(`localExemptLimit`) 초과분만 반영
* 국가유공자 보상금 등(`veteran_compensation`): 연도별 기초공제액(`compBaseDeduction`) 차감 후 잔액 반영


* **경계값(턱걸이) 힌트 & 전세 중복 차감 주의:** 기준선 대비 초과/여유 시그널 및 전세 보증금·인정채무 이중 차감 경고
* **입력 기준 명확화:** 주거용/비거주 공시지가, 임차보증금/실제 월 차임, 금융재산 총액, 신고된 월 소득총액, 인정 부채/미인정 채무 분리
* **재산 공제 순서 시뮬레이션:** 주거용(월 1.04%) → 비거주 일반부동산(월 4.17%) → 금융재산(월 6.26%)
* **주거 형태 분리:** 전세(`JEONSE`), 월세(`MONTHLY_RENT`), 자가(`OWN`)별 보증금·월 차임 분리 입력
* **기초연금 3대 감액 분해:** 국민연금 연계 감액(추정), 부부감액(20%), 소득역전방지 감액
* **비과세종합저축 & 바우처 요약:** 이자소득의 재산소득 반영 경고 및 문화·농식품(아동·청소년 포함 가구 기준, 노인 단독·노인 2인 가구 제외)·에너지 바우처 안내
* **개발자/검증용 JSON 스냅샷:** 입력·판정 결과를 구조화된 JSON으로 복사·다운로드·복원(`computedAt` 분리)

## 공용 PC 방어 및 멀티 디바이스 동기화

* **데이터 비전송·비저장:** 모든 계산은 브라우저 로컬에서 수행하며, URL 쿼리스트링에 입력값을 노출하지 않고 `localStorage` 자동 저장을 사용하지 않습니다.
* **멀티 디바이스 작업 루틴:** GitHub `main`을 기준 소스로 유지하고, 웹/타 기기 수정 후 로컬·서버 복귀 시 `git pull origin main`을 먼저 실행합니다.

## 로컬 검증 및 실행

1. ES 모듈 구문 검사: `Get-ChildItem "$root\assets\js\*.js" | ForEach-Object { node --check $_.FullName }`
2. 고시 JSON·프리셋 3종 및 보훈급여 케이스 스모크 검증: `node "$root\scripts\verify-simulator.mjs"`
3. 로컬 정적 서버 실행: `python -m http.server 8000 -d $root`

## 디렉토리 구조 및 변경 내역 (ES 모듈 분할)

* `.github/workflows/validate-json.yml`
* `assets/css/simulator.css` `[수정]`
* `assets/js/{config.js,engine.js,ui.js,app.js}` `[수정]`
* `config/{index.json,2026-gosi-1.json,2027-gosi-1.json}` `[수정: localExemptLimit, compBaseDeduction 추가]`
* `docs/precision-audit-spec.md` `[수정]`
* `docs/WORK_ORDER_MEDICAL_TYPE_GATE.md`
* `docs/WORK_ORDER_VETERAN_BENEFIT.md` `[신규]`
* `scripts/verify-simulator.mjs` `[수정]`
* `index.html` `[수정]`, `LICENSE`, `README.md` `[수정]`