/**
 * 2026~2027 노후·기초복지 통합 시뮬레이터 설정 모듈
 * - 내장 폴백(DEFAULT_CONFIG) + 외부 config/*.json 병합
 * - 할루시에이션 제로: 미확인/추정 값은 명시적 플래그로 관리
 */

export const DEFAULT_CONFIG = {
    meta: {
        configVersion: '2026-2027-v2.2',
        effectiveDate: '2026-12-29',
        sourceNote:
            '확인된 2026~2027년 고시/설명 기준 기반. 5단계 정밀심사(생계 32%·의료 40%·주거 48%·의료차상위 50%) 및 미확인/추정 항목은 별도 배지로 표기.',
        disclaimer:
            '본 결과는 참고용 모의계산이며 법적 효력이 없습니다. 최종 수급 여부 및 금액은 보건복지부·국민건강보험공단·지자체(복지로) 최신 고시 및 조사 결과에 따릅니다.'
    },
    medianIncome100: {
        2026: {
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
        },
        2027: {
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
        }
    },
    tierRates: {
        livelihood: 0.32, // 생계급여 32%
        medical: 0.40,    // 의료급여 40%
        housing: 0.48,    // 주거급여 48%
        nearPoor: 0.50    // 의료차상위(본인부담경감대상자) 50%
    },
    basicPension: {
        2026: {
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
        }
    },
    livelihood: {
        standardMonthly: {
            1: { value: 820556, isEstimated: true },
            2: { value: 1343773, isEstimated: false },
            3: { value: null, isEstimated: true },
            4: { value: null, isEstimated: true },
            5: { value: null, isEstimated: true },
            6: { value: null, isEstimated: true },
            7: { value: null, isEstimated: true },
            8: { value: null, isEstimated: true },
            9: { value: null, isEstimated: true },
            10: { value: null, isEstimated: true }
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

function mergeConfig(base, ext) {
    const cloned = structuredClone(base);
    if (!ext || typeof ext !== 'object') return cloned;
    return {
        ...cloned,
        ...ext,
        meta: { ...cloned.meta, ...(ext.meta || {}) },
        tierRates: { ...cloned.tierRates, ...(ext.tierRates || {}) },
        medianIncome100: {
            ...cloned.medianIncome100,
            ...(ext.medianIncome100 || {})
        },
        livelihood: {
            ...cloned.livelihood,
            ...(ext.livelihood || {}),
            rates: {
                ...cloned.livelihood.rates,
                ...(ext.livelihood?.rates || {})
            }
        }
    };
}

/**
 * 연도별 외부 config/*.json 로드 및 병합
 * @param {string} year - '2026' | '2027'
 * @returns {Promise<{ config: object, sourceStatus: 'external' | 'fallback', fileName: string }>}
 */
export async function loadYearConfig(year) {
    const fallbackFile = `${year}-gosi-1.json`;
    try {
        const indexRes = await fetch('./config/index.json', { cache: 'no-store' });
        if (!indexRes.ok) throw new Error('index.json 로드 실패');
        const manifest = await indexRes.json();
        const fileName = manifest?.files?.[year] || fallbackFile;

        const cfgRes = await fetch(`./config/${fileName}`, { cache: 'no-store' });
        if (!cfgRes.ok) throw new Error(`${fileName} 로드 실패`);
        const externalCfg = await cfgRes.json();

        return {
            config: mergeConfig(DEFAULT_CONFIG, externalCfg),
            sourceStatus: 'external',
            fileName
        };
    } catch (_err) {
        return {
            config: structuredClone(DEFAULT_CONFIG),
            sourceStatus: 'fallback',
            fileName: fallbackFile
        };
    }
}