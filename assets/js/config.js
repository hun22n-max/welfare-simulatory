/**
 * 2026~2027 노후·기초복지 통합 시뮬레이터 설정 모듈 (v2.4)
 * - 내장 폴백(DEFAULT_CONFIG) + 외부 config/*.json 병합 및 연도별 스키마 정규화
 * - 보훈급여(월남참전·국가유공자) 연도별 상수(localExemptLimit, compBaseDeduction) 정규화·병합
 * - livingReserveDeduction·rates 단위/범위 Fail-Closed 보강
 * - Fail-Closed: 필수 키 누락·파싱 실패 시 내장 폴백으로 전환
 */

const BASE_MEDIAN_INCOME_100_2026 = {
    1: 2564238,
    2: 4199292,
    3: 5359036,
    4: 6494738,
    5: 7556719,
    6: 8555952,
    7: 9515150,
    8: 10474348,
    9: 11433546,
    10: 12392744
};

const BASE_MEDIAN_INCOME_100_2027 = {
    1: 2736042,
    2: 4480645,
    3: 5718091,
    4: 6929885,
    5: 7556719,
    6: 8555952,
    7: 9515150,
    8: 10474348,
    9: 11433546,
    10: 12392744
};

const BASE_BASIC_PENSION_2026 = {
    singleLimit: 2470000,
    coupleLimit: 3952000,
    singleMaxMonthly: 349700,
    coupleReductionRate: 0.20,
    coupleMaxMonthly: 559520,
    npLinkageThresholdEst: 530000,
    basicPropertyDeduction: {
        seoul: 135000000,
        gyeonggi: 135000000,
        metro: 135000000,
        other: 85000000
    },
    financialDeduction: 20000000,
    annualConversionRate: 0.04
};

const BASE_VETERAN_BENEFIT_BY_YEAR = {
    2026: {
        localExemptLimit: 450000,
        compBaseDeduction: 500000,
        isEstimated: true
    },
    2027: {
        localExemptLimit: 470000,
        compBaseDeduction: 520000,
        isEstimated: true
    }
};

function buildLivelihoodStandard(medianTable, confirmed2PersonWon, rate = 0.32, confirmedMap = {}) {
    const table = {};
    for (let size = 1; size <= 10; size += 1) {
        if (confirmedMap[size] !== undefined) {
            table[size] = { value: confirmedMap[size], isEstimated: false };
            continue;
        }
        if (size === 2 && confirmed2PersonWon) {
            table[size] = { value: confirmed2PersonWon, isEstimated: false };
            continue;
        }
        const m100 = medianTable[size];
        table[size] = {
            value: typeof m100 === 'number' ? Math.round(m100 * rate) : null,
            isEstimated: true
        };
    }
    return table;
}

const BASE_LIVELIHOOD_STANDARD_2026 = buildLivelihoodStandard(
    BASE_MEDIAN_INCOME_100_2026,
    1343773,
    0.32
);

const BASE_LIVELIHOOD_STANDARD_2027 = buildLivelihoodStandard(
    BASE_MEDIAN_INCOME_100_2027,
    null,
    0.32,
    { 1: 875533, 2: 1433806, 3: 1829789, 4: 2217563 }
);

export const DEFAULT_CONFIG = {
    meta: {
        configVersion: '2026-2027-v2.4',
        effectiveDate: '2026-12-31',
        sourceNote:
            '확인된 2026~2027년 고시/설명 기준 기반. 5단계 정밀심사(생계 32%·의료 40%·주거 48%·의료차상위 50%), 보훈급여 3종 분리 반영 및 미확인/추정 항목은 별도 배지로 표기.',
        disclaimer:
            '본 결과는 참고용 모의계산이며 법적 효력이 없습니다. 최종 수급 여부 및 금액은 보건복지부·국민건강보험공단·지자체(복지로) 최신 고시 및 조사 결과에 따릅니다.'
    },
    medianIncome100: {
        2026: { ...BASE_MEDIAN_INCOME_100_2026 },
        2027: { ...BASE_MEDIAN_INCOME_100_2027 }
    },
    tierRates: {
        livelihood: 0.32, // 생계급여 32%
        medical: 0.40,    // 의료급여 40%
        housing: 0.48,    // 주거급여 48%
        nearPoor: 0.50    // 의료차상위(본인부담경감대상자) 50%
    },
    basicPension: {
        2026: { ...BASE_BASIC_PENSION_2026 },
        2027: { ...BASE_BASIC_PENSION_2026, isEstimated: true, fallbackYear: 2026 }
    },
    veteranBenefit: structuredClone(BASE_VETERAN_BENEFIT_BY_YEAR),
    livelihood: {
        standardMonthly: structuredClone(BASE_LIVELIHOOD_STANDARD_2026),
        standardMonthlyByYear: {
            2026: structuredClone(BASE_LIVELIHOOD_STANDARD_2026),
            2027: structuredClone(BASE_LIVELIHOOD_STANDARD_2027)
        },
        basicPropertyDeduction: {
            seoul: 99000000,
            gyeonggi: 80000000,
            metro: 77000000,
            other: 53000000
        },
        livingReserveDeduction: 5000000,
        longTermSavingsYearlyDed: 5000000,
        longTermSavingsMaxDed: 15000000,
        rates: {
            housingMonthly: 0.0104,
            generalMonthly: 0.0417,
            financialMonthly: 0.0626,
            depositReflectRate: 0.95
        }
    },
    housingBenefitCapMonthly: {
        seoul: 414000,
        gyeonggi: 335000,
        metro: 275000,
        other: 238000
    },
    longTermCare: {
        monthlyLimit: { 0: 0, 1: 2512900, 2: 2331200, 3: 1528200, 4: 1409700, 5: 1208900 },
        welfareEquipYearly: 1600000,
        familyAllowanceMonthly: 240450
    },
    cultureVoucher: {
        perPersonYearly: 150000,
        bonusAgeYearly: 160000
    },
    foodVoucherMonthly: {
        2026: { 1: 40000, 2: 65000, 3: 83000, 4: 100000, 5: 116000, 6: null, 7: null, 8: null, 9: null, 10: null },
        2027: { 1: 50000, 2: 81000, 3: 103000, 4: 125000, 5: 145000, 6: 163000, 7: 181000, 8: 198000, 9: 216000, 10: 233000 }
    },
    energyVoucherYearly: {
        1: 295200,
        2: 407500,
        3: 532700,
        4: 701300
    },
    taxFreeAccount: {
        limitPerPerson: 50000000,
        deadline: '2028-12-31',
        taxRateExempted: 0.154
    },
    luxuryCarThresholdWon: 40000000
};

function isPlainObject(val) {
    return Boolean(val) && typeof val === 'object' && !Array.isArray(val);
}

function sanitizePositiveRate(val, fallback) {
    const n = Number(val);
    return Number.isFinite(n) && n > 0 && n <= 2 ? n : fallback;
}

function sanitizeLivingReserveWon(val, fallback = 5000000) {
    const n = Number(val);
    // 원 단위 기준 방어 (만원 단위 오기입 500 등 차단)
    return Number.isFinite(n) && n >= 10000 ? n : fallback;
}

function validateRequiredKeys(cfg) {
    if (!isPlainObject(cfg)) throw new Error('설정 객체가 올바르지 않습니다.');
    for (const key of ['meta', 'basicPension', 'livelihood', 'housingBenefitCapMonthly']) {
        if (!isPlainObject(cfg[key])) {
            throw new Error(`필수 설정 키 누락: ${key}`);
        }
    }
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
    const bp2026Base = baseBp['2026'] || BASE_BASIC_PENSION_2026;
    const bp2027Base = baseBp['2027'] || { ...bp2026Base, isEstimated: true, fallbackYear: 2026 };
    const out = {
        2026: structuredClone(bp2026Base),
        2027: structuredClone(bp2027Base)
    };
    if (!isPlainObject(raw)) return out;

    const hasYearBuckets = isPlainObject(raw['2026']) || isPlainObject(raw['2027']);
    if (hasYearBuckets) {
        if (isPlainObject(raw['2026'])) {
            out['2026'] = {
                ...out['2026'],
                ...raw['2026'],
                basicPropertyDeduction: { ...out['2026'].basicPropertyDeduction, ...(raw['2026'].basicPropertyDeduction || {}) }
            };
        }
        if (isPlainObject(raw['2027'])) {
            out['2027'] = {
                ...out['2027'],
                ...raw['2027'],
                basicPropertyDeduction: { ...out['2027'].basicPropertyDeduction, ...(raw['2027'].basicPropertyDeduction || {}) }
            };
        }
    } else {
        out[yearKey] = {
            ...out[yearKey],
            ...raw,
            basicPropertyDeduction: { ...out[yearKey].basicPropertyDeduction, ...(raw.basicPropertyDeduction || {}) }
        };
    }
    return out;
}

function normalizeVeteranBenefit(raw, baseVet, yearKey) {
    const base = baseVet || BASE_VETERAN_BENEFIT_BY_YEAR;
    const out = {
        2026: { ...(base['2026'] || BASE_VETERAN_BENEFIT_BY_YEAR['2026']) },
        2027: { ...(base['2027'] || BASE_VETERAN_BENEFIT_BY_YEAR['2027']) }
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

function mergeConfig(base, ext, yearKey) {
    const cloned = structuredClone(base);
    if (!isPlainObject(ext)) return cloned;

    const extLh = isPlainObject(ext.livelihood) ? ext.livelihood : {};
    const mergedStdByYear = normalizeYearMap(
        extLh.standardMonthlyByYear || extLh.standardMonthly,
        cloned.livelihood.standardMonthlyByYear || {
            2026: cloned.livelihood.standardMonthly,
            2027: cloned.livelihood.standardMonthly
        },
        yearKey
    );

    const extVeteranRaw = isPlainObject(ext.veteranBenefit)
        ? ext.veteranBenefit
        : (isPlainObject(ext.veteranBenefits) ? ext.veteranBenefits : null);

    const rawRates = {
        ...cloned.livelihood.rates,
        ...(extLh.rates || {})
    };

    const merged = {
        ...cloned,
        ...ext,
        meta: { ...cloned.meta, ...(ext.meta || {}) },
        tierRates: { ...cloned.tierRates, ...(ext.tierRates || {}) },
        basicPension: normalizeBasicPension(ext.basicPension, cloned.basicPension, yearKey),
        veteranBenefit: normalizeVeteranBenefit(extVeteranRaw, cloned.veteranBenefit, yearKey),
        medianIncome100: normalizeYearMap(ext.medianIncome100, cloned.medianIncome100, yearKey),
        foodVoucherMonthly: normalizeYearMap(ext.foodVoucherMonthly, cloned.foodVoucherMonthly, yearKey),
        housingBenefitCapMonthly: { ...cloned.housingBenefitCapMonthly, ...(ext.housingBenefitCapMonthly || {}) },
        longTermCare: {
            ...cloned.longTermCare,
            ...(ext.longTermCare || {}),
            monthlyLimit: { ...cloned.longTermCare.monthlyLimit, ...(ext.longTermCare?.monthlyLimit || {}) }
        },
        cultureVoucher: { ...cloned.cultureVoucher, ...(ext.cultureVoucher || {}) },
        energyVoucherYearly: { ...cloned.energyVoucherYearly, ...(ext.energyVoucherYearly || {}) },
        taxFreeAccount: { ...cloned.taxFreeAccount, ...(ext.taxFreeAccount || {}) },
        livelihood: {
            ...cloned.livelihood,
            ...extLh,
            livingReserveDeduction: sanitizeLivingReserveWon(
                extLh.livingReserveDeduction,
                cloned.livelihood.livingReserveDeduction
            ),
            standardMonthlyByYear: mergedStdByYear,
            standardMonthly: {
                ...(mergedStdByYear[yearKey] || cloned.livelihood.standardMonthly),
                ...(isPlainObject(extLh.standardMonthly) && !isPlainObject(extLh.standardMonthly['2026'])
                    ? extLh.standardMonthly
                    : {})
            },
            basicPropertyDeduction: {
                ...cloned.livelihood.basicPropertyDeduction,
                ...(extLh.basicPropertyDeduction || {})
            },
            rates: {
                housingMonthly: sanitizePositiveRate(rawRates.housingMonthly, 0.0104),
                generalMonthly: sanitizePositiveRate(rawRates.generalMonthly, 0.0417),
                financialMonthly: sanitizePositiveRate(rawRates.financialMonthly, 0.0626),
                depositReflectRate: sanitizePositiveRate(rawRates.depositReflectRate, 0.95)
            }
        }
    };

    validateRequiredKeys(merged);
    return merged;
}

/**
 * 연도별 외부 config/*.json 로드 및 병합
 * @param {string} year - '2026' | '2027'
 * @returns {Promise<{ config: object, sourceStatus: 'external' | 'fallback', fileName: string }>}
 */
export async function loadYearConfig(year) {
    const yearKey = String(year) === '2027' ? '2027' : '2026';
    const fallbackFile = `${yearKey}-gosi-1.json`;
    try {
        const indexRes = await fetch('./config/index.json', { cache: 'no-store' });
        if (!indexRes.ok) throw new Error('index.json 로드 실패');
        const manifest = await indexRes.json();
        const fileName = manifest?.files?.[yearKey] || fallbackFile;

        const cfgRes = await fetch(`./config/${fileName}`, { cache: 'no-store' });
        if (!cfgRes.ok) throw new Error(`${fileName} 로드 실패`);
        const externalCfg = await cfgRes.json();

        return {
            config: mergeConfig(DEFAULT_CONFIG, externalCfg, yearKey),
            sourceStatus: 'external',
            fileName
        };
    } catch (_err) {
        const fallbackCfg = structuredClone(DEFAULT_CONFIG);
        if (fallbackCfg.livelihood?.standardMonthlyByYear?.[yearKey]) {
            fallbackCfg.livelihood.standardMonthly = structuredClone(
                fallbackCfg.livelihood.standardMonthlyByYear[yearKey]
            );
        }
        return {
            config: fallbackCfg,
            sourceStatus: 'fallback',
            fileName: fallbackFile
        };
    }
}