/**
 * 2026~2027 노후·기초복지 통합 시뮬레이터 계산 엔진 모듈
 * - 기존 기초연금·생계급여·재산 공제 순서(주거 → 일반 → 금융) 유지
 * - 5단계 정밀심사(생계 32%·의료 40%·주거 48%·의료차상위 50%·일반/탈락) 및 탈락 사유 분해 추가
 * - 경계값(턱걸이) 역산 힌트 및 전세 부채 중복 차감 주의 신호 제공
 */

import { DEFAULT_CONFIG } from './config.js';

export function won(man) {
    return (Number(man) || 0) * 10000;
}

export function fmtMan(wonVal) {
    const man = Math.round((Number(wonVal) || 0) / 10000);
    return `${man.toLocaleString('ko-KR')}만 원`;
}

export function fmtWon(wonVal) {
    return `${Math.round(Number(wonVal) || 0).toLocaleString('ko-KR')}원`;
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
    const bpCfg = config.basicPension?.[yearKey] || config.basicPension?.['2026'] || DEFAULT_CONFIG.basicPension['2026'];
    const lhCfg = config.livelihood || DEFAULT_CONFIG.livelihood;
    const rates = lhCfg.rates || DEFAULT_CONFIG.livelihood.rates;

    const householdSize = Math.max(1, Math.min(10, Number(input.householdSize) || 2));
    const isCouple = Boolean(input.isCouple);
    const region = input.region || 'seoul';
    const tenureType = input.tenureType || 'OWN';

    // 1. 공시지가·보증금·금융재산·부채 원화 변환 (기존 변수·의미 유지)
    const housingEstateWon = tenureType === 'OWN' ? won(input.housingEstateMan) : 0;
    const generalEstateWon = won(input.generalEstateMan);
    const depositWon = tenureType !== 'OWN' ? won(input.depositMan) : 0;
    const monthlyRentWon = tenureType === 'MONTHLY_RENT' ? won(input.monthlyRentMan) : 0;
    const financialWon = won(input.financialMan);
    const membershipWon = won(input.membershipMan);
    const recognizedDebtWon = won(input.recognizedDebtMan);
    const unrecognizedDebtWon = won(input.unrecognizedDebtMan);

    const npMonthlyWon = won(input.npMonthlyMan);
    const otherIncomeWon = won(input.otherIncomeMan);
    const hasOccupationalPension = Boolean(input.hasOccupationalPension);
    const hasLuxuryCar = Boolean(input.hasLuxuryCar);

    // 정밀심사 추가 입력 플래그 (기본값 false로 하위 호환)
    const hasHighIncomeSupporter = Boolean(input.hasHighIncomeSupporter);
    const hasGiftOrTransferRisk = Boolean(input.hasGiftOrTransferRisk);
    const hasRareOrChronicDisease = Boolean(input.hasRareOrChronicDisease);

    // 2. 비과세종합저축 & 이자소득 계산
    const taxFreeLimitTotal = householdSize * (config.taxFreeAccount?.limitPerPerson || 50000000);
    const taxFreeUsedWon = Math.min(financialWon, taxFreeLimitTotal);
    const interestRate = (Number(input.interestRatePct) || 0) / 100;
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
    const financialBasicDed = lhCfg.livingReserveDeduction ?? 5000000;
    const financialNetWon = Math.max(0, financialWon - financialDebtDed - financialBasicDed);
    const financialMonthlyIncomeEq = Math.round(financialNetWon * rates.financialMonthly);

    const totalPropertyIncomeEq = housingMonthlyIncomeEq + generalMonthlyIncomeEq + financialMonthlyIncomeEq;
    const earnedOrOtherIncomeWon = npMonthlyWon + otherIncomeWon + monthlyInterestWon;
    const lhTotalIncomeRecog = Math.round(earnedOrOtherIncomeWon + totalPropertyIncomeEq);

    // 4. 생계급여 기준액 및 역산
    const lhStandardEntry =
        lhCfg.standardMonthly?.[householdSize] ||
        lhCfg.standardMonthly?.[String(householdSize)] ||
        { value: null, isEstimated: true };
    const lhStandardWon = typeof lhStandardEntry.value === 'number' ? lhStandardEntry.value : null;
    const lhEligibleByIncome = lhStandardWon !== null ? lhTotalIncomeRecog <= lhStandardWon : false;
    const lhCashBenefitEst =
        lhStandardWon !== null && lhEligibleByIncome
            ? Math.max(0, lhStandardWon - lhTotalIncomeRecog)
            : 0;

    // 5. 기초연금 계산 (직역연금 배제 + 3대 감액 분해)
    const bpLimit = isCouple ? bpCfg.coupleLimit : bpCfg.singleLimit;
    const bpPropertyBasicDed = bpCfg.basicPropertyDeduction?.[region] ?? 85000000;
    const bpFinancialDed = bpCfg.financialDeduction ?? 20000000;
    const bpAnnualRate = bpCfg.annualConversionRate ?? 0.04;

    const bpPropertyBase = Math.max(
        0,
        housingEstateWon + generalEstateWon + depositWon + membershipWon - recognizedDebtWon - bpPropertyBasicDed
    );
    const bpFinancialBase = Math.max(0, financialWon - bpFinancialDed);
    const bpPropertyMonthlyEq = Math.round(((bpPropertyBase + bpFinancialBase) * bpAnnualRate) / 12);
    const bpIncomeRecog = Math.round(npMonthlyWon + otherIncomeWon + monthlyInterestWon + bpPropertyMonthlyEq);

    let bpEligible = !hasOccupationalPension && bpIncomeRecog <= bpLimit;
    let bpBaseAmount = isCouple ? bpCfg.coupleMaxMonthly : bpCfg.singleMaxMonthly;
    let npLinkageReduction = 0;
    let coupleReduction = 0;
    let inversionReduction = 0;

    if (bpEligible) {
        const linkageThreshold = bpCfg.npLinkageThresholdEst || 530000;
        if (npMonthlyWon > linkageThreshold) {
            npLinkageReduction = Math.round((npMonthlyWon - linkageThreshold) * 0.25);
            npLinkageReduction = Math.min(npLinkageReduction, Math.round(bpBaseAmount * 0.5));
        }
        const afterLinkage = Math.max(0, bpBaseAmount - npLinkageReduction);

        // coupleMaxMonthly는 이미 부부감액(20%)이 반영된 합산 상한값이므로 이중 차감하지 않고 분해용으로만 기록
        if (isCouple) {
            const singleMax = bpCfg.singleMaxMonthly ?? Math.round(bpBaseAmount / 0.8 / 2);
            const rawCoupleTotal = singleMax * 2;
            coupleReduction = Math.max(0, rawCoupleTotal - bpBaseAmount);
        }

        const excessOverLimit = Math.max(0, bpIncomeRecog - (bpLimit - 100000));
        if (excessOverLimit > 0 && afterLinkage > 0) {
            inversionReduction = Math.min(afterLinkage, Math.round(excessOverLimit * 0.3));
        }
    } else {
        bpBaseAmount = 0;
    }

    const bpFinalMonthly = bpEligible
        ? Math.max(0, bpBaseAmount - npLinkageReduction - inversionReduction)
        : 0;

    // 6. 5단계 정밀심사 (생계 32% / 의료 40% / 주거 48% / 의료차상위 50% / 일반·탈락)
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
        basicPension: hasOccupationalPension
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

    // 8. 주거급여·장기요양·바우처
    const housingCapMonthly = config.housingBenefitCapMonthly?.[region] ?? 238000;
    const housingBenefitEst = eligibleHousing
        ? Math.min(housingCapMonthly, tenureType === 'MONTHLY_RENT' ? monthlyRentWon + Math.round(depositWon * 0.004) : housingCapMonthly)
        : 0;

    const careGrade = Math.max(0, Math.min(5, Number(input.careGrade) || 0));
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
        propertyDeductionOrder: {
            housing: { base: housingBaseWon, debtDed: housingDebtDed, basicDed: housingBasicDed, net: housingNetWon, monthlyEq: housingMonthlyIncomeEq },
            general: { base: generalBaseWon, debtDed: generalDebtDed, net: generalNetWon, monthlyEq: generalMonthlyIncomeEq },
            financial: { base: financialWon, debtDed: financialDebtDed, basicDed: financialBasicDed, net: financialNetWon, monthlyEq: financialMonthlyIncomeEq },
            remainingDebtUnabsorbed: remainingDebt,
            unrecognizedDebtWon,
            jeonseDebtOverlapWarning
        },
        livelihood: {
            standardWon: lhStandardWon,
            isEstimated: Boolean(lhStandardEntry.isEstimated),
            incomeRecogWon: lhTotalIncomeRecog,
            eligibleByIncome: lhEligibleByIncome,
            cashBenefitEst: lhCashBenefitEst,
            housingBenefitEst
        },
        basicPension: {
            eligible: bpEligible,
            hasOccupationalPension,
            limitWon: bpLimit,
            incomeRecogWon: bpIncomeRecog,
            baseAmount: bpBaseAmount,
            npLinkageReduction,
            coupleReduction,
            inversionReduction,
            finalMonthly: bpFinalMonthly
        },
        precisionAudit: {
            medianIncome100: m100,
            tierLimits,
            eligibleLivelihood,
            eligibleMedical,
            eligibleHousing,
            eligibleMedicalNearPoor,
            finalTier,
            gapToNearPoor,
            disqualifiers,
            flags: {
                hasHighIncomeSupporter,
                hasGiftOrTransferRisk,
                hasRareOrChronicDisease,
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