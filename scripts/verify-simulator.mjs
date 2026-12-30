/**
 * welfare-simulatory/scripts/verify-simulator.mjs (v2.3)
 * - 2026/2027 고시 JSON 스키마·정규화, 보훈급여(veteranBenefit) 3종 산정 및 3종 프리셋 계산 무결성 스모크 검증
 * - 실행: node .\scripts\verify-simulator.mjs
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { DEFAULT_CONFIG } from '../assets/js/config.js';
import { calculate } from '../assets/js/engine.js';
import { PRESETS } from '../assets/js/ui.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');

function assert(cond, message) {
    if (!cond) {
        throw new Error(`ASSERTION FAILED: ${message}`);
    }
}

function isPlainObject(v) {
    return Boolean(v) && typeof v === 'object' && !Array.isArray(v);
}

function readJson(relPath) {
    const abs = path.join(ROOT, relPath);
    const raw = fs.readFileSync(abs, 'utf-8');
    return JSON.parse(raw);
}

function normalizeYearMap(raw, fallbackByYear, yearKey) {
    const out = {
        2026: { ...(fallbackByYear['2026'] || {}) },
        2027: { ...(fallbackByYear['2027'] || fallbackByYear['2026'] || {}) }
    };
    if (!isPlainObject(raw)) return out;
    const hasYearBuckets = isPlainObject(raw['2026']) || isPlainObject(raw['2027']);
    if (hasYearBuckets) {
        if (isPlainObject(raw['2026'])) out['2026'] = { ...out['2026'], ...raw['2026'] };
        if (isPlainObject(raw['2027'])) out['2027'] = { ...out['2027'], ...raw['2027'] };
    } else {
        out[yearKey] = { ...out[yearKey], ...raw };
    }
    return out;
}

function normalizeBasicPension(raw, baseBp, yearKey) {
    const bp2026Base = baseBp['2026'];
    const bp2027Base = baseBp['2027'] || { ...bp2026Base, isEstimated: true, fallbackYear: 2026 };
    const out = {
        2026: structuredClone(bp2026Base),
        2027: structuredClone(bp2027Base)
    };
    if (!isPlainObject(raw)) return out;
    const hasYearBuckets = isPlainObject(raw['2026']) || isPlainObject(raw['2027']);
    if (hasYearBuckets) {
        if (isPlainObject(raw['2026'])) out['2026'] = { ...out['2026'], ...raw['2026'] };
        if (isPlainObject(raw['2027'])) out['2027'] = { ...out['2027'], ...raw['2027'] };
    } else {
        out[yearKey] = { ...out[yearKey], ...raw };
    }
    return out;
}

function normalizeVeteranBenefit(raw, baseVet, yearKey) {
    const base = baseVet || {
        2026: { localExemptLimit: 450000, compBaseDeduction: 500000, isEstimated: true },
        2027: { localExemptLimit: 470000, compBaseDeduction: 520000, isEstimated: true }
    };
    const out = {
        2026: { ...(base['2026'] || {}) },
        2027: { ...(base['2027'] || {}) }
    };
    if (!isPlainObject(raw)) return out;
    const hasYearBuckets = isPlainObject(raw['2026']) || isPlainObject(raw['2027']);
    if (hasYearBuckets) {
        if (isPlainObject(raw['2026'])) out['2026'] = { ...out['2026'], ...raw['2026'] };
        if (isPlainObject(raw['2027'])) out['2027'] = { ...out['2027'], ...raw['2027'] };
    } else {
        out[yearKey] = { ...out[yearKey], ...raw };
    }
    return out;
}

function buildNormalizedConfig(ext, yearKey) {
    const base = structuredClone(DEFAULT_CONFIG);
    const extVeteranRaw = isPlainObject(ext.veteranBenefit)
        ? ext.veteranBenefit
        : (isPlainObject(ext.veteranBenefits) ? ext.veteranBenefits : null);

    return {
        ...base,
        ...ext,
        meta: { ...base.meta, ...(ext.meta || {}) },
        tierRates: { ...base.tierRates, ...(ext.tierRates || {}) },
        basicPension: normalizeBasicPension(ext.basicPension, base.basicPension, yearKey),
        veteranBenefit: normalizeVeteranBenefit(extVeteranRaw, base.veteranBenefit, yearKey),
        medianIncome100: normalizeYearMap(ext.medianIncome100, base.medianIncome100, yearKey),
        foodVoucherMonthly: normalizeYearMap(ext.foodVoucherMonthly, base.foodVoucherMonthly, yearKey),
        housingBenefitCapMonthly: { ...base.housingBenefitCapMonthly, ...(ext.housingBenefitCapMonthly || {}) },
        longTermCare: {
            ...base.longTermCare,
            ...(ext.longTermCare || {}),
            monthlyLimit: { ...base.longTermCare.monthlyLimit, ...(ext.longTermCare?.monthlyLimit || {}) }
        },
        livelihood: {
            ...base.livelihood,
            ...(ext.livelihood || {}),
            standardMonthly: { ...base.livelihood.standardMonthly, ...(ext.livelihood?.standardMonthly || {}) },
            basicPropertyDeduction: { ...base.livelihood.basicPropertyDeduction, ...(ext.livelihood?.basicPropertyDeduction || {}) },
            rates: { ...base.livelihood.rates, ...(ext.livelihood?.rates || {}) }
        }
    };
}

function assertFiniteResult(result, label) {
    const numericValues = [
        result.livelihood.incomeRecogWon,
        result.livelihood.cashBenefitEst,
        result.livelihood.housingBenefitEst,
        result.basicPension.incomeRecogWon,
        result.basicPension.finalMonthly,
        result.propertyDeductionOrder.housing.monthlyEq,
        result.propertyDeductionOrder.general.monthlyEq,
        result.propertyDeductionOrder.financial.monthlyEq,
        result.propertyDeductionOrder.remainingDebtUnabsorbed,
        result.longTermCare.careLimitMonthly,
        result.taxFreeAccount.taxSavedYearlyWon,
        result.vouchers.foodVoucherMonthly,
        result.vouchers.cultureVoucherYearly,
        result.vouchers.energyVoucherYearly,
        result.veteranBenefit?.totalReflectedWon ?? 0
    ];
    for (const v of numericValues) {
        assert(typeof v === 'number' && Number.isFinite(v), `${label}: 비유한수/NaN 발견 (${v})`);
    }
    assert(typeof result.precisionAudit.finalTier === 'string' && result.precisionAudit.finalTier.length > 0, `${label}: finalTier 누락`);
    assert(result.boundaryHints && result.boundaryHints.livelihood && result.boundaryHints.basicPension, `${label}: boundaryHints 누락`);
}

function main() {
    assert(!fs.existsSync(path.join(ROOT, 'config', 'config')), '중첩 폴더 config/config 감지됨');

    const indexJson = readJson('config/index.json');
    assert(isPlainObject(indexJson.files), 'config/index.json 에 files 매핑 누락');

    const requiredKeys = [
        'meta',
        'basicPension',
        'veteranBenefit',
        'livelihood',
        'housingBenefitCapMonthly',
        'longTermCare',
        'foodVoucherMonthly',
        'medianIncome100',
        'tierRates'
    ];

    const years = ['2026', '2027'];
    const configsByYear = {};

    for (const year of years) {
        const fileName = indexJson.files[year] || `${year}-gosi-1.json`;
        const rawCfg = readJson(`config/${fileName}`);
        for (const k of requiredKeys) {
            assert(k in rawCfg, `${fileName} 필수 키 누락: ${k}`);
        }
        configsByYear[year] = buildNormalizedConfig(rawCfg, year);
        console.log(`[OK] config/${fileName} 정규화 완료`);
    }

    const presetKeys = Object.keys(PRESETS);
    assert(presetKeys.length === 3, `프리셋 3종 기대, 실제 ${presetKeys.length}종`);

    for (const year of years) {
        const cfg = configsByYear[year];
        for (const key of presetKeys) {
            const preset = PRESETS[key];
            const res = calculate(preset, cfg, year);
            const tag = `${year}/${key}`;
            assertFiniteResult(res, tag);

            if (key === 'homeless_dementia') {
                assert(res.propertyDeductionOrder.jeonseDebtOverlapWarning === false, `${tag}: 채무 0인데 전세 중복 경고 발생`);
                if (year === '2026') {
                    assert(res.basicPension.finalMonthly === 559520, `${tag}: 2026 부부 기초연금 559,520원 기대, 실제 ${res.basicPension.finalMonthly}원`);
                }
            }
            if (key === 'apt_1000m') {
                assert(res.precisionAudit.disqualifiers.length >= 3, `${tag}: 탈락 사유 분해 부족`);
            }

            console.log(
                `[PASS] ${tag} -> ${res.precisionAudit.finalTier} | 인정액 ${res.livelihood.incomeRecogWon.toLocaleString('ko-KR')}원 | 기초연금 ${res.basicPension.finalMonthly.toLocaleString('ko-KR')}원`
            );
        }
    }

    // 지역 경계 검증 (apt_200m: seoul vs other)
    const cfg2026 = configsByYear['2026'];
    const resSeoul = calculate({ ...PRESETS.apt_200m, region: 'seoul' }, cfg2026, '2026');
    const resOther = calculate({ ...PRESETS.apt_200m, region: 'other' }, cfg2026, '2026');
    assert(resSeoul.livelihood.incomeRecogWon !== resOther.livelihood.incomeRecogWon, '지역 전환 시 소득인정액 변화 없음');
    console.log(
        `[PASS] 지역 경계 검증(2026 apt_200m) -> 서울 ${resSeoul.livelihood.incomeRecogWon.toLocaleString('ko-KR')}원 vs 농어촌 ${resOther.livelihood.incomeRecogWon.toLocaleString('ko-KR')}원`
    );

    // 보훈급여 3종 산정 검증 (2026: localExemptLimit=450,000, compBaseDeduction=500,000)
    const baseVetInput = { ...PRESETS.homeless_dementia };
    const resBase = calculate(baseVetInput, cfg2026, '2026');

    // A. 국비 참전명예수당 45만 원 단독 -> 전액 제외(0원 반영)
    const resNational = calculate({ ...baseVetInput, veteran_national_allowance: 45 }, cfg2026, '2026');
    assert(resNational.veteranBenefit.nationalReflectedWon === 0, '국비 참전명예수당 반영액 0 기대');
    assert(resNational.livelihood.incomeRecogWon === resBase.livelihood.incomeRecogWon, '국비 참전명예수당으로 소득인정액 변동 발생');

    // B. 지자체 참전수당 한도 내(40만) vs 초과(60만 -> 15만 원 반영)
    const resLocalIn = calculate({ ...baseVetInput, veteran_local_allowance: 40 }, cfg2026, '2026');
    assert(resLocalIn.veteranBenefit.localReflectedWon === 0, '지자체 참전수당 한도 내 0원 반영 기대');
    const resLocalOver = calculate({ ...baseVetInput, veteran_local_allowance: 60 }, cfg2026, '2026');
    assert(resLocalOver.veteranBenefit.localReflectedWon === 150000, '지자체 참전수당 초과분 150,000원 기대');

    // C. 국가유공자 보상금 80만 -> 기초공제 50만 차감 후 30만 원 반영
    const resComp = calculate({ ...baseVetInput, veteran_compensation: 80 }, cfg2026, '2026');
    assert(resComp.veteranBenefit.compReflectedWon === 300000, '국가유공자 보상금 잔액 300,000원 기대');
    assert(resComp.livelihood.incomeRecogWon === resBase.livelihood.incomeRecogWon + 300000, '보상금 잔액이 소득인정액에 미반영');

    console.log(
        `[PASS] 보훈급여 3종 검증(2026) -> 국비 제외 ${resNational.veteranBenefit.nationalExemptWon.toLocaleString('ko-KR')}원 | 지방비 초과 ${resLocalOver.veteranBenefit.localReflectedWon.toLocaleString('ko-KR')}원 | 보상금 잔액 ${resComp.veteranBenefit.compReflectedWon.toLocaleString('ko-KR')}원`
    );

    console.log('ALL VERIFICATION CHECKS PASSED.');
}

main();