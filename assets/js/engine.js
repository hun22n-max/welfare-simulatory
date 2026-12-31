/**
 * 2026~2027 노후·기초복지 통합 시뮬레이터 계산 엔진 모듈 (v2.4)
 * - 기존 기초연금·생계급여·재산 공제 순서(주거 → 일반 → 금융) 유지
 * - 금융재산 공제·단위 정합성 가드(파싱/환산율 폴백/적용률 감사) 보강
 * - 보훈급여(월남참전·국가유공자) 3종 분리 반영 추가:
 *   1) veteran_national_allowance (국비 참전명예수당): 전액 제외(0원 반영)
 *   2) veteran_local_allowance (지자체 참전수당): 연도별 제외 상한(localExemptLimit) 초과분만 반영
 *   3) veteran_compensation (국가유공자 보상금 등): 연도별 기초공제액(compBaseDeduction) 차감 후 잔액 반영
 * - 5단계 정밀심사(생계 32%·의료 40%·주거 48%·의료차상위 50%·일반/탈락) 및 탈락 사유 분해 추가
 * - 1·2단계 공통 의료급여 1종/2종 사전 추정(medicalTypeEst) 추가
 * - 경계값(턱걸이) 역산 힌트 및 전세 부채 중복 차감 주의 신호 제공
 * - 주거급여 모의(housingBenefitEst) 공시지가·임대·부채·가구원 수·연도 연동 보완
 * - 주택연금(역모기지) 간이 모의(estimateHousingPensionMonthly, housingEstateWon 재사용) 및 우대형 검토 플래그 추가
 * - 생계급여 기초연금 차감 반영(cashBenefitNetEst, bpDeductedWon)
 */

import { DEFAULT_CONFIG } from './config.js';

function parseFiniteNumber(val, fallback = 0) {
    if (typeof val === 'number') return Number.isFinite(val) ? val : fallback;
    if (typeof val === 'string') {
        const cleaned = val.replace(/,/g, '').trim();
        if (!cleaned) return fallback;
        const parsed = Number(cleaned);
        return Number.isFinite(parsed) ? parsed : fallback;
    }
    return fallback;
}

export function won(man) {
    return parseFiniteNumber(man, 0) * 10000;
}

export function fmtMan(wonVal) {
    const man = Math.round(parseFiniteNumber(wonVal, 0) / 10000);
    return `${man.toLocaleString('ko-KR')}만 원`;
}

export function fmtWon(wonVal) {
    return `${Math.round(parseFiniteNumber(wonVal, 0)).toLocaleString('ko-KR')}원`;
}

/**
 * 주택연금(역모기지) 대략적 월 수령액 근사 계산
 * - 실제 HF 공사와 동일한 정밀 계리식이 아닌, 연령대별 1억 원당 단가 보간 근사치
 * - 성별 구분 및 1/2인 가구원 수 분기 없음 (가입 대상자 중 연소자 만 나이 기준)
 * @param {number} marketPriceWon 주택 기준가(원, 공시지가 재사용)
 * @param {number} minAge 부부 중 연소자 나이 (만 나이)
 */
export function estimateHousingPensionMonthly(marketPriceWon, minAge) {
    const price = parseFiniteNumber(marketPriceWon, 0);
    const age = Math.max(55, Math.min(90, parseFiniteNumber(minAge, 65)));
    if (price <= 0) return 0;

    // 1억 원당 월지급금(원) 기준 테이블 (일반·종신정액형 근사)
    const table = [
        [55, 155000],
        [60, 200000],
        [65, 240000],
        [70, 300000],
        [75, 380000],
        [80, 483000],
        [85, 600000],
        [90, 720000]
    ];

    let unitMonthly = table[table.length - 1][1];
    for (let i = 0; i < table.length - 1; i++) {
        const [a1, v1] = table[i];
        const [a2, v2] = table[i + 1];
        if (age >= a1 && age <= a2) {
            const ratio = (age - a1) / (a2 - a1);
            unitMonthly = v1 + (v2 - v1) * ratio;
            break;
        }
    }

    const unitsOf100M = price / 100000000;
    return Math.round(unitMonthly * unitsOf100M);
}

function resolveMedianIncome100(config, yearKey, householdSize) {
    const raw = config?.medianIncome100;
    if (!raw) return DEFAULT_CONFIG.medianIncome100?.['2026']?.[householdSize] ?? null;
    if (raw[yearKey] && typeof raw[yearKey] === 'object') {
        return raw[yearKey][householdSize] ?? raw[yearKey][String(householdSize)] ?? null;
    }
    if (raw['2026'] && typeof raw['2026'] === 'object') {
        return raw['2026'][householdSize] ?? raw['2026'][String(householdSize)] ?? null;
    }
    return raw[householdSize] ?? raw[String(householdSize)] ?? null;
}

function resolveFoodVoucherTable(config, yearKey) {
    const raw = config?.foodVoucherMonthly;
    if (!raw) return {};
    if (raw[yearKey] && typeof raw[yearKey] === 'object') return raw[yearKey];
    if (raw['2027'] && typeof raw['2027'] === 'object' && yearKey === '2027') return raw['2027'];
    if (raw['2026'] && typeof raw['2026'] === 'object' && yearKey === '2026') return raw['2026'];
    return raw;
}

function resolveHousingBenefitCapMonthly(config, yearKey, region, householdSize) {
    const raw = config?.housingBenefitCapMonthly ?? DEFAULT_CONFIG.housingBenefitCapMonthly;
    if (!raw) return 238000;

    // 1) 연도별 중첩 구조: { "2026": { "seoul": { "2": ... } | 238000 } }
    const yearNode = raw[yearKey] && typeof raw[yearKey] === 'object'
        ? raw[yearKey]
        : (raw['2026'] && typeof raw['2026'] === 'object' ? raw['2026'] : null);

    const pickFromRegionNode = (regNode) => {
        if (typeof regNode === 'number' && Number.isFinite(regNode)) return regNode;
        if (regNode && typeof regNode === 'object') {
            const bySize = regNode[householdSize] ?? regNode[String(householdSize)] ?? regNode.default;
            if (typeof bySize === 'number' && Number.isFinite(bySize)) return bySize;
        }
        return null;
    };

    if (yearNode) {
        const fromYearRegion = pickFromRegionNode(yearNode[region] ?? yearNode.other ?? yearNode.seoul);
        if (fromYearRegion !== null) return fromYearRegion;
    }

    // 2) 평면 지역 구조: { seoul: 238000 | { "2": ... } }
    const fromFlat = pickFromRegionNode(raw[region] ?? raw.other ?? raw.seoul);
    if (fromFlat !== null) return fromFlat;

    return 238000;
}

function resolveBasicPensionYearConfig(config, yearKey) {
    const base2026 = DEFAULT_CONFIG.basicPension?.['2026'] || {};
    const cfg2026 = config?.basicPension?.['2026'] || base2026;
    if (yearKey === '2027') {
        const cfg2027 = config?.basicPension?.['2027'] || DEFAULT_CONFIG.basicPension?.['2027'] || {};
        return {
            ...base2026,
            ...cfg2026,
            ...cfg2027,
            basicPropertyDeduction: {
                ...(base2026.basicPropertyDeduction || {}),
                ...(cfg2026.basicPropertyDeduction || {}),
                ...(cfg2027.basicPropertyDeduction || {})
            },
            coupleReductionByTier: {
                low0To45: 0.10,
                upper45To70: 0.20,
                ...(cfg2027.coupleReductionByTier || {})
            },
            tierMaxMonthly: {
                tier0To30: 380000,
                tier30To45: 359000,
                tier45To70: 350000,
                ...(cfg2027.tierMaxMonthly || {})
            }
        };
    }
    return {
        ...base2026,
        ...cfg2026,
        basicPropertyDeduction: {
            ...(base2026.basicPropertyDeduction || {}),
            ...(cfg2026.basicPropertyDeduction || {})
        },
        coupleReductionByTier: {
            low0To45: 0.20,
            upper45To70: 0.20,
            ...(cfg2026.coupleReductionByTier || {})
        }
    };
}

function normalizeStandardEntry(rawEntry) {
    if (typeof rawEntry === 'number' && Number.isFinite(rawEntry)) {
        return { value: rawEntry, isEstimated: false };
    }
    if (rawEntry && typeof rawEntry === 'object') {
        const val = typeof rawEntry.value === 'number' && Number.isFinite(rawEntry.value) ? rawEntry.value : null;
        return { value: val, isEstimated: Boolean(rawEntry.isEstimated) };
    }
    return { value: null, isEstimated: true };
}

function resolveLivelihoodYearConfig(config, yearKey) {
    const base = DEFAULT_CONFIG.livelihood || {};
    const cfg = config?.livelihood || {};
    const yearStd =
        cfg.standardMonthlyByYear?.[yearKey] ||
        cfg.standardMonthly?.[yearKey] ||
        base.standardMonthlyByYear?.[yearKey] ||
        null;

    return {
        ...base,
        ...cfg,
        rates: {
            housingMonthly: 0.0104,
            generalMonthly: 0.0417,
            financialMonthly: 0.0626,
            depositReflectRate: 0.95,
            ...(base.rates || {}),
            ...(cfg.rates || {})
        },
        basicPropertyDeduction: {
            ...(base.basicPropertyDeduction || {}),
            ...(cfg.basicPropertyDeduction || {})
        },
        standardMonthly: yearStd || cfg.standardMonthly || base.standardMonthly || {}
    };
}

function resolveVeteranBenefitYearConfig(config, yearKey) {
    const defaultsByYear = {
        '2026': { localExemptLimit: 450000, compBaseDeduction: 500000, isEstimated: true },
        '2027': { localExemptLimit: 470000, compBaseDeduction: 520000, isEstimated: true }
    };
    const fallback = defaultsByYear[yearKey] || defaultsByYear['2026'];

    const cfgRoot = config?.veteranBenefit || config?.veteranBenefits || {};
    const yearNode = cfgRoot?.[yearKey] && typeof cfgRoot[yearKey] === 'object' ? cfgRoot[yearKey] : {};
    const flatNode = cfgRoot && typeof cfgRoot === 'object' ? cfgRoot : {};

    const localExemptLimitRaw = yearNode.localExemptLimit ?? flatNode.localExemptLimit ?? fallback.localExemptLimit;
    const compBaseDeductionRaw = yearNode.compBaseDeduction ?? flatNode.compBaseDeduction ?? fallback.compBaseDeduction;

    return {
        localExemptLimit: Math.max(0, parseFiniteNumber(localExemptLimitRaw, 0)),
        compBaseDeduction: Math.max(0, parseFiniteNumber(compBaseDeductionRaw, 0)),
        isEstimated: Boolean(yearNode.isEstimated ?? flatNode.isEstimated ?? fallback.isEstimated)
    };
}

function buildBoundaryHint({ label, excessWon, rateMonthly, assetDeductionRate = 0.04, fallbackNote }) {
    if (!Number.isFinite(excessWon)) {
        return { label, status: 'UNKNOWN', excessWon: null, signal: fallbackNote || '기준값 미확인' };
    }
    if (excessWon <= 0) {
        return {
            label,
            status: 'PASS',
            excessWon: 0,
            marginWon: Math.abs(Math.round(excessWon)),
            signal: `${label} 기준 충족 (여유 ${fmtMan(Math.abs(excessWon))})`
        };
    }

    const debtHintWon = rateMonthly > 0 ? Math.round(excessWon / rateMonthly) : null;
    const assetHintWon = assetDeductionRate > 0 ? Math.round((excessWon * 12) / assetDeductionRate) : null;
    const parts = [`${label} ${fmtMan(excessWon)} 초과`];
    if (debtHintWon && debtHintWon > 0) parts.push(`인정채무 약 ${fmtMan(debtHintWon)} 반영 필요`);
    if (assetHintWon && assetHintWon > 0) parts.push(`순자산 환산 약 ${fmtMan(assetHintWon)} 축소 검토`);

    return {
        label,
        status: 'OVER',
        excessWon: Math.round(excessWon),
        marginWon: 0,
        debtHintWon,
        assetHintWon,
        signal: parts.join(' · ')
    };
}

export function calculate(inputData, configInput, year = '2026') {
    const input = inputData || {};
    const config = configInput || DEFAULT_CONFIG;
    const yearKey = String(year) === '2027' ? '2027' : '2026';
    const bpCfg = resolveBasicPensionYearConfig(config, yearKey);
    const lhCfg = resolveLivelihoodYearConfig(config, yearKey);
    const vetCfg = resolveVeteranBenefitYearConfig(config, yearKey);
    const rates = lhCfg.rates;

    const householdSize = Math.max(1, Math.min(10, parseFiniteNumber(input.householdSize, 2)));
    const isCouple = Boolean(input.isCouple);
    const region = input.region || 'seoul';
    const tenureType = input.tenureType || 'OWN';

    // 1. 공시지가·보증금·금융재산·부채 원화 변환 (기존 변수·의미 유지)
    const housingEstateWon = tenureType === 'OWN' ? Math.max(0, won(input.housingEstateMan)) : 0;
    const generalEstateWon = Math.max(0, won(input.generalEstateMan));
    const depositWon = tenureType !== 'OWN' ? Math.max(0, won(input.depositMan)) : 0;
    const monthlyRentWon = tenureType === 'MONTHLY_RENT' ? Math.max(0, won(input.monthlyRentMan)) : 0;
    const financialWon = Math.max(0, won(input.financialMan));
    const membershipWon = Math.max(0, won(input.membershipMan));
    const recognizedDebtWon = Math.max(0, won(input.recognizedDebtMan));
    const unrecognizedDebtWon = Math.max(0, won(input.unrecognizedDebtMan));

    const npMonthlyWon = Math.max(0, won(input.npMonthlyMan));
    const otherIncomeWon = Math.max(0, won(input.otherIncomeMan));
    const hasOccupationalPension = Boolean(input.hasOccupationalPension);
    const hasLuxuryCar = Boolean(input.hasLuxuryCar);

    // 1-1. 보훈급여(월남참전·국가유공자) 3종 분리 산정
    const veteranNationalWon = Math.max(0, won(input.veteran_national_allowance));
    const veteranLocalWon = Math.max(0, won(input.veteran_local_allowance));
    const veteranCompWon = Math.max(0, won(input.veteran_compensation));

    const veteranNationalReflectedWon = 0; // 국비 참전명예수당 전액 제외
    const veteranLocalReflectedWon = Math.max(0, veteranLocalWon - vetCfg.localExemptLimit);
    const veteranCompReflectedWon = Math.max(0, veteranCompWon - vetCfg.compBaseDeduction);
    const veteranTotalReflectedWon = veteranNationalReflectedWon + veteranLocalReflectedWon + veteranCompReflectedWon;

    // 정밀심사 추가 입력 플래그 (기본값 false로 하위 호환)
    const hasHighIncomeSupporter = Boolean(input.hasHighIncomeSupporter);
    const hasGiftOrTransferRisk = Boolean(input.hasGiftOrTransferRisk);
    const hasRareOrChronicDisease = Boolean(input.hasRareOrChronicDisease);
    const hasNoWorkAbility = Boolean(input.hasNoWorkAbility);
    const isFacilityResident = Boolean(input.isFacilityResident);

    // 2. 비과세종합저축 & 이자소득 계산
    const taxFreeLimitTotal = householdSize * (config.taxFreeAccount?.limitPerPerson || 50000000);
    const taxFreeUsedWon = Math.min(financialWon, taxFreeLimitTotal);
    const interestRate = Math.max(0, parseFiniteNumber(input.interestRatePct, 0)) / 100;
    const annualInterestWon = financialWon * interestRate;
    const monthlyInterestWon = annualInterestWon / 12;
    const taxSavedYearlyWon = Math.round(taxFreeUsedWon * interestRate * (config.taxFreeAccount?.taxRateExempted || 0.154));

    // 3. 재산 공제 순서 시뮬레이션: 주거용 -> 비거주 일반부동산 -> 금융재산
    let remainingDebt = recognizedDebtWon;

    const housingBaseWon = housingEstateWon + (tenureType === 'JEONSE' ? depositWon * rates.depositReflectRate : 0);
    const housingDebtDed = Math.min(remainingDebt, housingBaseWon);
    remainingDebt -= housingDebtDed;
    const housingBasicDed = lhCfg.basicPropertyDeduction?.[region] ?? 53000000;
    const housingNetWon = Math.max(0, housingBaseWon - housingDebtDed - housingBasicDed);
    const housingMonthlyIncomeEq = Math.round(housingNetWon * rates.housingMonthly);

    const generalBaseWon = generalEstateWon + membershipWon + (tenureType === 'MONTHLY_RENT' ? depositWon * rates.depositReflectRate : 0);
    const generalDebtDed = Math.min(remainingDebt, generalBaseWon);
    remainingDebt -= generalDebtDed;
    const generalNetWon = Math.max(0, generalBaseWon - generalDebtDed);
    const generalMonthlyIncomeEq = Math.round(generalNetWon * rates.generalMonthly);

    const financialDebtDed = Math.min(remainingDebt, financialWon);
    remainingDebt -= financialDebtDed;
    const financialBasicDed = Math.max(0, parseFiniteNumber(lhCfg.livingReserveDeduction, 5000000));
    const financialNetWon = Math.max(0, financialWon - financialDebtDed - financialBasicDed);
    const financialMonthlyIncomeEq = Math.round(financialNetWon * rates.financialMonthly);

    const totalPropertyIncomeEq = housingMonthlyIncomeEq + generalMonthlyIncomeEq + financialMonthlyIncomeEq;
    const earnedOrOtherIncomeWon = npMonthlyWon + otherIncomeWon + monthlyInterestWon + veteranTotalReflectedWon;
    const lhTotalIncomeRecog = Math.round(earnedOrOtherIncomeWon + totalPropertyIncomeEq);

    // 4. 5단계 정밀심사 기준액 (생계 32% / 의료 40% / 주거 48% / 의료차상위 50% / 일반·탈락)
    const m100 = resolveMedianIncome100(config, yearKey, householdSize);
    const tierRates = config.tierRates || DEFAULT_CONFIG.tierRates;
    const tierLimits = m100
        ? {
            livelihood: Math.round(m100 * tierRates.livelihood),
            medical: Math.round(m100 * tierRates.medical),
            housing: Math.round(m100 * tierRates.housing),
            nearPoor: Math.round(m100 * tierRates.nearPoor)
        }
        : null;

    // 생계급여 기준액 및 역산 (고시 기준액 우선, 없으면 중위소득 32% 폴백)
    const rawStdEntry =
        lhCfg.standardMonthly?.[householdSize] ??
        lhCfg.standardMonthly?.[String(householdSize)] ??
        null;
    const normalizedStd = normalizeStandardEntry(rawStdEntry);
    const fallbackLivelihoodLine = tierLimits ? tierLimits.livelihood : null;
    const lhStandardWon = normalizedStd.value !== null ? normalizedStd.value : fallbackLivelihoodLine;
    const lhStandardIsEstimated = normalizedStd.value !== null ? normalizedStd.isEstimated : true;

    const lhEligibleByIncome = lhStandardWon !== null ? lhTotalIncomeRecog <= lhStandardWon : false;
    const lhCashBenefitEst =
        lhStandardWon !== null && lhEligibleByIncome
            ? Math.max(0, lhStandardWon - lhTotalIncomeRecog)
            : 0;

    // 5. 기초연금 계산 (보훈 참전명예수당은 기초연금 소득인정액 제외 · 보상금 잔액만 참고 반영)
    const bpLimit = isCouple ? bpCfg.coupleLimit : bpCfg.singleLimit;
    const bpPropertyBasicDed = bpCfg.basicPropertyDeduction?.[region] ?? 85000000;
    const bpFinancialDed = Math.max(0, parseFiniteNumber(bpCfg.financialDeduction, 20000000));
    const bpAnnualRate = bpCfg.annualConversionRate ?? 0.04;

    const bpPropertyBase = Math.max(
        0,
        housingEstateWon + generalEstateWon + depositWon + membershipWon - recognizedDebtWon - bpPropertyBasicDed
    );
    const bpFinancialBase = Math.max(0, financialWon - bpFinancialDed);
    const bpPropertyMonthlyEq = Math.round(((bpPropertyBase + bpFinancialBase) * bpAnnualRate) / 12);
    const bpIncomeRecog = Math.round(npMonthlyWon + otherIncomeWon + monthlyInterestWon + veteranCompReflectedWon + bpPropertyMonthlyEq);

    const ratioToLimit = bpLimit > 0 ? bpIncomeRecog / bpLimit : 1;
    const isLowIncomeTier2027 = ratioToLimit <= (45 / 70);
    const bpTierApplied = yearKey === '2027'
        ? (ratioToLimit <= (30 / 70) ? '0-30%' : isLowIncomeTier2027 ? '30-45%' : '45-70%')
        : 'standard-70%';

    // 2027년 7월 이후 직역연금 저소득(하위 0~45%) 예외 플래그(기본 차단 유지, 감사 정보로 노출)
    const occupationalPensionWaiver2027 = yearKey === '2027' && isLowIncomeTier2027;
    const bpOccupationalBlocked = hasOccupationalPension && !(occupationalPensionWaiver2027 && Boolean(bpCfg.allowLowIncomeOccupationalPension2027));

    const bpEligible = !bpOccupationalBlocked && bpIncomeRecog <= bpLimit;

    let singleMaxForCalc = bpCfg.singleMaxMonthly ?? 349700;
    if (yearKey === '2027' && bpCfg.tierMaxMonthly) {
        if (bpTierApplied === '0-30%') singleMaxForCalc = bpCfg.tierMaxMonthly.tier0To30 ?? 380000;
        else if (bpTierApplied === '30-45%') singleMaxForCalc = bpCfg.tierMaxMonthly.tier30To45 ?? 359000;
        else singleMaxForCalc = bpCfg.tierMaxMonthly.tier45To70 ?? 350000;
    }

    const coupleReductionRate = isCouple
        ? (yearKey === '2027'
            ? (isLowIncomeTier2027
                ? (bpCfg.coupleReductionByTier?.low0To45 ?? 0.10)
                : (bpCfg.coupleReductionByTier?.upper45To70 ?? 0.20))
            : (bpCfg.coupleReductionRate ?? 0.20))
        : 0;

    let bpBaseAmount = 0;
    let npLinkageReduction = 0;
    let coupleReduction = 0;
    let inversionReduction = 0;

    if (bpEligible) {
        if (isCouple) {
            const rawCoupleTotal = singleMaxForCalc * 2;
            const configuredCoupleMax = yearKey === '2026' ? bpCfg.coupleMaxMonthly : null;
            if (typeof configuredCoupleMax === 'number' && !bpCfg.tierMaxMonthly && bpTierApplied === 'standard-70%') {
                bpBaseAmount = configuredCoupleMax;
                coupleReduction = Math.max(0, rawCoupleTotal - bpBaseAmount);
            } else {
                coupleReduction = Math.round(rawCoupleTotal * coupleReductionRate);
                bpBaseAmount = Math.max(0, rawCoupleTotal - coupleReduction);
            }
        } else {
            bpBaseAmount = singleMaxForCalc;
        }

        const linkageThreshold = bpCfg.npLinkageThresholdEst || 530000;
        if (npMonthlyWon > linkageThreshold) {
            npLinkageReduction = Math.round((npMonthlyWon - linkageThreshold) * 0.25);
            npLinkageReduction = Math.min(npLinkageReduction, Math.round(bpBaseAmount * 0.5));
        }
        const afterLinkage = Math.max(0, bpBaseAmount - npLinkageReduction);

        const excessOverLimit = Math.max(0, bpIncomeRecog - (bpLimit - 100000));
        if (excessOverLimit > 0 && afterLinkage > 0) {
            inversionReduction = Math.min(afterLinkage, Math.round(excessOverLimit * 0.3));
        }
    }

    const bpFinalMonthly = bpEligible
        ? Math.max(0, bpBaseAmount - npLinkageReduction - inversionReduction)
        : 0;

    // 5-1. 생계급여 기초연금 차감 반영 (실제 생계급여 현금 추정)
    const bpDeductedWon = bpEligible ? bpFinalMonthly : 0;
    const lhCashBenefitNetEst = Math.max(0, lhCashBenefitEst - bpDeductedWon);

    // 5-2. 주택연금(역모기지) 간이 모의 (자가 OWN 전용 · 기존 housingEstateWon 재사용)
    const youngestAge = Math.max(55, Math.min(90, parseFiniteNumber(input.youngestAge, 65)));
    const marketPriceWon = tenureType === 'OWN' ? housingEstateWon : 0;
    const housingPensionEstMonthly = tenureType === 'OWN'
        ? estimateHousingPensionMonthly(marketPriceWon, youngestAge)
        : 0;
    const isPreferentialCandidate =
        tenureType === 'OWN' &&
        bpEligible &&
        marketPriceWon > 0 &&
        marketPriceWon < 250000000;

    // 6. 탈락·제약 및 5단계 판정
    const disqualifiers = [];
    if (hasLuxuryCar) disqualifiers.push('고급자동차(4,000만 원 이상) 보유');
    if (membershipWon > 0) disqualifiers.push(`회원권 보유(${fmtMan(membershipWon)})`);
    if (hasHighIncomeSupporter) disqualifiers.push('부양의무자 기준 해당(생계·의료 제한)');
    if (hasGiftOrTransferRisk) disqualifiers.push('증여·처분 재산 소명 리스크');
    if (tierLimits && lhTotalIncomeRecog > tierLimits.nearPoor) disqualifiers.push('소득인정액 중위소득 50% 초과');

    const assetBlocked = hasLuxuryCar || membershipWon > 0;
    const supporterBlocked = hasHighIncomeSupporter;

    const eligibleLivelihood = Boolean(tierLimits && lhTotalIncomeRecog <= tierLimits.livelihood && !supporterBlocked && !assetBlocked);
    const eligibleMedical = Boolean(tierLimits && lhTotalIncomeRecog <= tierLimits.medical && !supporterBlocked && !assetBlocked);
    const eligibleHousing = Boolean(tierLimits && lhTotalIncomeRecog <= tierLimits.housing && !assetBlocked);
    const eligibleMedicalNearPoor = Boolean(
        tierLimits &&
        !eligibleMedical &&
        lhTotalIncomeRecog <= tierLimits.nearPoor &&
        hasRareOrChronicDisease &&
        !assetBlocked
    );

    // 의료급여 1종 / 2종 사전 추정 (1단계·2단계 공통 적용)
    let medicalTypeEst = null;
    let medicalTypeReason = '';
    if (eligibleMedical) {
        if (hasNoWorkAbility) {
            medicalTypeEst = '1종 추정';
            medicalTypeReason = '가구원 전원 근로무능력 요건 충족';
        } else if (hasRareOrChronicDisease || isFacilityResident) {
            medicalTypeEst = '1종 추정';
            medicalTypeReason = '중증·희귀질환 또는 시설수급 특례 요건';
        } else {
            medicalTypeEst = '2종 추정';
            medicalTypeReason = '근로능력 가구원 포함 (일반)';
        }
    }

    let finalTier = '5단계: 일반 건강보험 / 탈락';
    if (eligibleLivelihood) finalTier = '1단계: 생계·의료급여 대상';
    else if (eligibleMedical) finalTier = '2단계: 의료급여 단독 대상';
    else if (eligibleMedicalNearPoor) finalTier = '4단계: 의료차상위(본인부담경감) 대상';
    else if (eligibleHousing) finalTier = '3단계: 주거급여 단독 대상';

    const gapToNearPoor = tierLimits ? Math.max(0, lhTotalIncomeRecog - tierLimits.nearPoor) : null;

    // 7. 경계값(턱걸이) 힌트 & 전세 중복 차감 경고
    const jeonseDebtOverlapWarning = tenureType === 'JEONSE' && recognizedDebtWon > 0;
    const boundaryHints = {
        livelihood: buildBoundaryHint({
            label: '생계급여 기준선',
            excessWon: lhStandardWon !== null ? lhTotalIncomeRecog - lhStandardWon : null,
            rateMonthly: rates.financialMonthly,
            assetDeductionRate: bpAnnualRate,
            fallbackNote: '생계급여 기준액 미확인(추정/null)'
        }),
        nearPoor: buildBoundaryHint({
            label: '의료차상위(중위 50%)',
            excessWon: tierLimits ? lhTotalIncomeRecog - tierLimits.nearPoor : null,
            rateMonthly: rates.financialMonthly,
            assetDeductionRate: bpAnnualRate
        }),
        basicPension: bpOccupationalBlocked
            ? {
                label: '기초연금 선정기준액',
                status: 'BLOCKED',
                excessWon: null,
                signal: '직역연금 수급으로 기초연금 대상에서 제외'
            }
            : buildBoundaryHint({
                label: '기초연금 선정기준액',
                excessWon: bpIncomeRecog - bpLimit,
                rateMonthly: bpAnnualRate / 12,
                assetDeductionRate: bpAnnualRate
            })
    };

    // 8. 주거급여·장기요양·바우처 (공시지가·임대·부채·가구원 수·연도 연동)
    const housingCapMonthly = resolveHousingBenefitCapMonthly(config, yearKey, region, householdSize);
    const housingLineWon = tierLimits?.housing ?? null;
    const housingSelfShareEst =
        housingLineWon !== null
            ? Math.max(0, Math.round((lhTotalIncomeRecog - (lhStandardWon ?? 0)) * 0.3))
            : 0;

    let housingBenefitEst = 0;
    let housingTrack = 'NONE';
    if (eligibleHousing) {
        if (tenureType === 'OWN') {
            housingTrack = 'REPAIR_MAINTENANCE';
            housingBenefitEst = 0;
        } else {
            housingTrack = 'RENT_SUBSIDY';
            const imputedRentWon = tenureType === 'JEONSE'
                ? Math.round(depositWon * 0.004)
                : monthlyRentWon + Math.round(depositWon * 0.004);
            const rawSubsidy = Math.max(0, Math.min(housingCapMonthly, imputedRentWon) - housingSelfShareEst);
            housingBenefitEst = Math.min(housingCapMonthly, rawSubsidy);
        }
    }

    const careGrade = Math.max(0, Math.min(5, parseFiniteNumber(input.careGrade, 0)));
    const careLimitMonthly = config.longTermCare?.monthlyLimit?.[careGrade] ?? 0;
    const hasDementia = Boolean(input.hasDementia);

    const voucherTable = resolveFoodVoucherTable(config, yearKey);
    const foodVoucherUnit = voucherTable[householdSize] ?? voucherTable[String(householdSize)] ?? null;
    const foodVoucherMonthly =
        input.hasFoodVoucherMember && foodVoucherUnit !== null && (eligibleLivelihood || eligibleMedical)
            ? foodVoucherUnit
            : 0;

    const cultureVoucherYearly =
        householdSize * (config.cultureVoucher?.perPersonYearly || 150000) +
        (input.hasBonusAge ? (config.cultureVoucher?.bonusAgeYearly || 160000) : 0);

    const energyVoucherYearly =
        eligibleLivelihood || eligibleMedical || eligibleMedicalNearPoor
            ? config.energyVoucherYearly?.[Math.min(4, householdSize)] ?? 0
            : 0;

    return {
        year: yearKey,
        householdSize,
        isCouple,
        region,
        tenureType,
        veteranBenefit: {
            nationalAllowanceWon: veteranNationalWon,
            nationalExemptWon: veteranNationalWon,
            nationalReflectedWon: veteranNationalReflectedWon,
            localAllowanceWon: veteranLocalWon,
            localExemptLimitWon: vetCfg.localExemptLimit,
            localReflectedWon: veteranLocalReflectedWon,
            compensationWon: veteranCompWon,
            compBaseDeductionWon: vetCfg.compBaseDeduction,
            compReflectedWon: veteranCompReflectedWon,
            totalReflectedWon: veteranTotalReflectedWon,
            isEstimated: vetCfg.isEstimated
        },
        propertyDeductionOrder: {
            housing: { base: housingBaseWon, debtDed: housingDebtDed, basicDed: housingBasicDed, net: housingNetWon, monthlyEq: housingMonthlyIncomeEq },
            general: { base: generalBaseWon, debtDed: generalDebtDed, net: generalNetWon, monthlyEq: generalMonthlyIncomeEq },
            financial: {
                base: financialWon,
                debtDed: financialDebtDed,
                basicDed: financialBasicDed,
                net: financialNetWon,
                monthlyEq: financialMonthlyIncomeEq,
                appliedRate: rates.financialMonthly
            },
            remainingDebtUnabsorbed: remainingDebt,
            unrecognizedDebtWon,
            jeonseDebtOverlapWarning
        },
        livelihood: {
            standardWon: lhStandardWon,
            isEstimated: lhStandardIsEstimated,
            incomeRecogWon: lhTotalIncomeRecog,
            eligibleByIncome: lhEligibleByIncome,
            cashBenefitEst: lhCashBenefitEst,
            cashBenefitNetEst: lhCashBenefitNetEst,
            bpDeductedWon,
            housingBenefitEst,
            housingTrack,
            housingSelfShareEst
        },
        basicPension: {
            eligible: bpEligible,
            hasOccupationalPension,
            occupationalPensionWaiver2027,
            tierApplied: bpTierApplied,
            coupleReductionRate,
            limitWon: bpLimit,
            incomeRecogWon: bpIncomeRecog,
            baseAmount: bpBaseAmount,
            npLinkageReduction,
            coupleReduction,
            inversionReduction,
            finalMonthly: bpFinalMonthly
        },
        housingPension: {
            estMonthly: housingPensionEstMonthly,
            marketPriceWon,
            youngestAge,
            isPreferentialCandidate
        },
        precisionAudit: {
            medianIncome100: m100,
            tierLimits,
            eligibleLivelihood,
            eligibleMedical,
            eligibleHousing,
            eligibleMedicalNearPoor,
            medicalTypeEst,
            medicalTypeReason,
            finalTier,
            gapToNearPoor,
            disqualifiers,
            flags: {
                hasHighIncomeSupporter,
                hasGiftOrTransferRisk,
                hasRareOrChronicDisease,
                hasNoWorkAbility,
                isFacilityResident,
                hasLuxuryCar,
                hasMembership: membershipWon > 0
            }
        },
        boundaryHints,
        longTermCare: {
            careGrade,
            careLimitMonthly,
            hasDementia
        },
        taxFreeAccount: {
            taxFreeUsedWon,
            monthlyInterestWon: Math.round(monthlyInterestWon),
            taxSavedYearlyWon
        },
        vouchers: {
            foodVoucherMonthly,
            foodVoucherUnit,
            cultureVoucherYearly,
            energyVoucherYearly
        }
    };
}