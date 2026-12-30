/**
 * welfare-simulatory/assets/js/ui.js (v2.3)
 * - DOM 렌더링, 5단계 정밀심사 사다리, 1·2종 추정 배지, 탈락 사유 분해, 경계값 힌트, JSON 스냅샷 입출력 모듈
 * - 보훈급여(월남참전·국가유공자) 3종 필드 바인딩·프리셋 기본값·초기화·JSON 복원 연동
 * - 주택연금(역모기지) 간이 모의 입·출력 및 우대형 검토 표기 연동(공시지가 단일화)
 * - 생계급여 기초연금 차감 후 실제 금액(cashBenefitNetEst) 및 보장총액 보조 표기 반영
 */

import { fmtMan, fmtWon } from './engine.js';

const REGION_LABELS = {
    seoul: '서울특별시',
    gyeonggi: '경기도',
    metro: '광역시·특례시',
    other: '그 외 지역(농어촌 등)'
};

const TENURE_LABELS = {
    OWN: '자가(공시지가 기준)',
    JEONSE: '전세(보증금 95% 반영)',
    MONTHLY_RENT: '월세(보증금+월 차임)'
};

export const PRESETS = {
    homeless_dementia: {
        label: '무주택 2인·치매 4등급',
        householdSize: 2,
        isCouple: true,
        region: 'other',
        tenureType: 'JEONSE',
        housingEstateMan: 0,
        youngestAge: 65,
        generalEstateMan: 0,
        depositMan: 8000,
        monthlyRentMan: 0,
        financialMan: 3000,
        membershipMan: 0,
        recognizedDebtMan: 0,
        unrecognizedDebtMan: 0,
        npMonthlyMan: 45,
        otherIncomeMan: 0,
        veteran_national_allowance: 0,
        veteran_local_allowance: 0,
        veteran_compensation: 0,
        interestRatePct: 2.5,
        careGrade: 4,
        hasDementia: true,
        hasOccupationalPension: false,
        hasLuxuryCar: false,
        hasFoodVoucherMember: false,
        hasBonusAge: true,
        hasHighIncomeSupporter: false,
        hasGiftOrTransferRisk: false,
        hasRareOrChronicDisease: false,
        hasNoWorkAbility: true,
        isFacilityResident: false
    },
    apt_200m: {
        label: '공시가격 2억 아파트·2인',
        householdSize: 2,
        isCouple: true,
        region: 'seoul',
        tenureType: 'OWN',
        housingEstateMan: 20000,
        youngestAge: 65,
        generalEstateMan: 0,
        depositMan: 0,
        monthlyRentMan: 0,
        financialMan: 5000,
        membershipMan: 0,
        recognizedDebtMan: 4000,
        unrecognizedDebtMan: 0,
        npMonthlyMan: 80,
        otherIncomeMan: 0,
        veteran_national_allowance: 0,
        veteran_local_allowance: 0,
        veteran_compensation: 0,
        interestRatePct: 2.5,
        careGrade: 0,
        hasDementia: false,
        hasOccupationalPension: false,
        hasLuxuryCar: false,
        hasFoodVoucherMember: false,
        hasBonusAge: false,
        hasHighIncomeSupporter: false,
        hasGiftOrTransferRisk: false,
        hasRareOrChronicDisease: true,
        hasNoWorkAbility: false,
        isFacilityResident: false
    },
    apt_1000m: {
        label: '공시가격 10억 아파트·2인',
        householdSize: 2,
        isCouple: true,
        region: 'seoul',
        tenureType: 'OWN',
        housingEstateMan: 100000,
        youngestAge: 65,
        generalEstateMan: 3000,
        depositMan: 0,
        monthlyRentMan: 0,
        financialMan: 15000,
        membershipMan: 3000,
        recognizedDebtMan: 10000,
        unrecognizedDebtMan: 2000,
        npMonthlyMan: 160,
        otherIncomeMan: 40,
        veteran_national_allowance: 0,
        veteran_local_allowance: 0,
        veteran_compensation: 0,
        interestRatePct: 3.0,
        careGrade: 0,
        hasDementia: false,
        hasOccupationalPension: false,
        hasLuxuryCar: true,
        hasFoodVoucherMember: false,
        hasBonusAge: false,
        hasHighIncomeSupporter: true,
        hasGiftOrTransferRisk: true,
        hasRareOrChronicDisease: false,
        hasNoWorkAbility: false,
        isFacilityResident: false
    }
};

function el(id) {
    return document.getElementById(id);
}

function setText(id, text) {
    const node = el(id);
    if (node) node.textContent = text;
}

function numVal(id, fallback = 0) {
    const node = el(id);
    if (!node) return fallback;
    const v = Number(node.value);
    return Number.isFinite(v) ? Math.max(0, v) : fallback;
}

function boolVal(id) {
    const node = el(id);
    return Boolean(node && node.checked);
}

export function readInputFromDOM() {
    return {
        householdSize: numVal('householdSize', 2),
        isCouple: boolVal('isCouple'),
        region: el('region')?.value || 'seoul',
        tenureType: el('tenureType')?.value || 'OWN',
        housingEstateMan: numVal('housingEstateMan', 0),
        youngestAge: numVal('youngestAge', 65),
        generalEstateMan: numVal('generalEstateMan', 0),
        depositMan: numVal('depositMan', 0),
        monthlyRentMan: numVal('monthlyRentMan', 0),
        financialMan: numVal('financialMan', 0),
        membershipMan: numVal('membershipMan', 0),
        recognizedDebtMan: numVal('recognizedDebtMan', 0),
        unrecognizedDebtMan: numVal('unrecognizedDebtMan', 0),
        npMonthlyMan: numVal('npMonthlyMan', 0),
        otherIncomeMan: numVal('otherIncomeMan', 0),
        veteran_national_allowance: numVal('veteran_national_allowance', 0),
        veteran_local_allowance: numVal('veteran_local_allowance', 0),
        veteran_compensation: numVal('veteran_compensation', 0),
        interestRatePct: numVal('interestRatePct', 2.5),
        careGrade: numVal('careGrade', 0),
        hasDementia: boolVal('hasDementia'),
        hasOccupationalPension: boolVal('hasOccupationalPension'),
        hasLuxuryCar: boolVal('hasLuxuryCar'),
        hasFoodVoucherMember: boolVal('hasFoodVoucherMember'),
        hasBonusAge: boolVal('hasBonusAge'),
        hasHighIncomeSupporter: boolVal('hasHighIncomeSupporter'),
        hasGiftOrTransferRisk: boolVal('hasGiftOrTransferRisk'),
        hasRareOrChronicDisease: boolVal('hasRareOrChronicDisease'),
        hasNoWorkAbility: boolVal('hasNoWorkAbility'),
        isFacilityResident: boolVal('isFacilityResident')
    };
}

export function applyInputToDOM(preset) {
    if (!preset || typeof preset !== 'object') return;
    const mapNum = [
        'householdSize',
        'housingEstateMan',
        'youngestAge',
        'generalEstateMan',
        'depositMan',
        'monthlyRentMan',
        'financialMan',
        'membershipMan',
        'recognizedDebtMan',
        'unrecognizedDebtMan',
        'npMonthlyMan',
        'otherIncomeMan',
        'veteran_national_allowance',
        'veteran_local_allowance',
        'veteran_compensation',
        'interestRatePct',
        'careGrade'
    ];
    for (const key of mapNum) {
        const node = el(key);
        if (node) {
            const val = preset[key] !== undefined ? preset[key] : 0;
            node.value = String(val);
        }
    }
    const mapBool = [
        'isCouple',
        'hasDementia',
        'hasOccupationalPension',
        'hasLuxuryCar',
        'hasFoodVoucherMember',
        'hasBonusAge',
        'hasHighIncomeSupporter',
        'hasGiftOrTransferRisk',
        'hasRareOrChronicDisease',
        'hasNoWorkAbility',
        'isFacilityResident'
    ];
    for (const key of mapBool) {
        const node = el(key);
        if (node && preset[key] !== undefined) node.checked = Boolean(preset[key]);
    }
    if (el('region') && preset.region) {
        el('region').value = preset.region;
        if (el('quickRegionSwitch')) el('quickRegionSwitch').value = preset.region;
    }
    if (el('tenureType') && preset.tenureType) el('tenureType').value = preset.tenureType;
    syncTenureFields();
}

export function syncTenureFields() {
    const tenure = el('tenureType')?.value || 'OWN';
    const ownBox = el('ownEstateField');
    const depositBox = el('depositField');
    const rentBox = el('monthlyRentField');

    if (ownBox) ownBox.classList.toggle('hidden', tenure !== 'OWN');
    if (depositBox) depositBox.classList.toggle('hidden', tenure === 'OWN');
    if (rentBox) rentBox.classList.toggle('hidden', tenure !== 'MONTHLY_RENT');
}

function syncYearButtons(year) {
    const target = String(year);
    document.querySelectorAll('[data-year-btn]').forEach((btn) => {
        const active = String(btn.dataset.yearBtn) === target;
        btn.setAttribute('aria-pressed', active ? 'true' : 'false');
        btn.classList.toggle('is-active', active);
    });
}

function renderTierLadder(result) {
    const container = el('tierLadder');
    if (!container) return;

    const audit = result?.precisionAudit;
    if (!audit) {
        container.innerHTML = '';
        return;
    }

    const limits = audit.tierLimits || {};
    const incomeRecog = result?.livelihood?.incomeRecogWon ?? 0;
    const flags = audit.flags || {};
    const assetBlocked = Boolean(flags.hasLuxuryCar || flags.hasMembership);
    const supporterBlocked = Boolean(flags.hasHighIncomeSupporter);
    const finalTier = String(audit.finalTier || '');

    const steps = [
        {
            key: 'livelihood',
            title: '1단계 · 생계',
            rate: '32%',
            limit: limits.livelihood,
            ok: Boolean(audit.eligibleLivelihood),
            blocked: assetBlocked || supporterBlocked,
            active: finalTier.startsWith('1단계')
        },
        {
            key: 'medical',
            title: '2단계 · 의료',
            rate: '40%',
            limit: limits.medical,
            ok: Boolean(audit.eligibleMedical),
            blocked: assetBlocked || supporterBlocked,
            active: finalTier.startsWith('2단계')
        },
        {
            key: 'housing',
            title: '3단계 · 주거',
            rate: '48%',
            limit: limits.housing,
            ok: Boolean(audit.eligibleHousing),
            blocked: assetBlocked,
            active: finalTier.startsWith('3단계')
        },
        {
            key: 'nearPoor',
            title: '4단계 · 의료차상위',
            rate: '50%',
            limit: limits.nearPoor,
            ok: Boolean(audit.eligibleMedicalNearPoor),
            blocked: assetBlocked || !flags.hasRareOrChronicDisease,
            active: finalTier.startsWith('4단계')
        },
        {
            key: 'general',
            title: '5단계 · 일반/탈락',
            rate: '50%+',
            limit: null,
            ok: false,
            blocked: false,
            active: finalTier.startsWith('5단계')
        }
    ];

    container.innerHTML = steps
        .map((s) => {
            const cls = ['tier-step'];
            if (s.active) cls.push('tier-step--active');
            if (s.ok) cls.push('tier-step--pass');
            else if (s.blocked) cls.push('tier-step--blocked');
            else if (s.limit && incomeRecog <= s.limit * 1.1) cls.push('tier-step--borderline');

            const statusLabel = s.ok
                ? (s.key === 'medical' && audit.medicalTypeEst ? `충족 · ${audit.medicalTypeEst}` : '충족')
                : s.key === 'general'
                    ? (s.active ? '현재 위치' : '기준선')
                    : s.blocked
                        ? '제약/요건확인'
                        : '초과';

            const limitText = s.limit ? `선정 ${fmtMan(s.limit)}` : '차상위 초과·일반';

            return `
        <div class="${cls.join(' ')}">
          <div class="flex items-center justify-between gap-1 mb-1">
            <span class="text-xs font-bold">${s.title}</span>
            <span class="badge-tier">${s.rate}</span>
          </div>
          <div class="text-[11px] font-semibold">${statusLabel}</div>
          <div class="text-[10px] opacity-80 mt-0.5">${limitText}</div>
          ${s.active ? '<div class="tier-pin mt-1.5">현재 판정</div>' : ''}
        </div>
      `;
        })
        .join('');
}

function renderDisqualifiers(result) {
    const listNode = el('disqualifierList');
    if (!listNode) return;

    const audit = result?.precisionAudit || {};
    const items = [...(audit.disqualifiers || [])];
    if (result?.propertyDeductionOrder?.jeonseDebtOverlapWarning) {
        items.push('전세 보증금·인정채무 중복 입력 주의(실제 대출/선순위 채권 이중 차감 여부 확인)');
    }

    const vet = result?.veteranBenefit;
    if (vet && (vet.nationalAllowanceWon > 0 || vet.localAllowanceWon > 0 || vet.compensationWon > 0)) {
        items.push(
            `보훈급여 반영: 국비 제외 ${fmtMan(vet.nationalExemptWon)} · 지자체 초과분 ${fmtMan(vet.localReflectedWon)} · 보상금 잔액 ${fmtMan(vet.compReflectedWon)}`
        );
    }

    if (items.length === 0) {
        const typeNote = audit.medicalTypeEst
            ? ` · ${audit.medicalTypeEst}(${audit.medicalTypeReason || ''})`
            : '';
        listNode.innerHTML = `<li class="text-emerald-700 font-medium">현재 입력 기준 치명적 배제 사유 없음${typeNote}(공식 심사 서류 확인 필요)</li>`;
        return;
    }

    listNode.innerHTML = items
        .map((item) => {
            const isVetNote = String(item).startsWith('보훈급여 반영:');
            const cls = isVetNote ? 'text-sky-800 font-medium' : 'text-red-700 font-medium';
            return `<li class="${cls}">• ${item}</li>`;
        })
        .join('');
}

function renderBoundaryHints(result) {
    const hints = result?.boundaryHints;
    if (!hints) return;

    const lines = [
        hints.livelihood?.signal,
        hints.nearPoor?.signal,
        hints.basicPension?.signal
    ].filter(Boolean);

    setText('boundaryHintText', lines.join(' | '));
}

export function renderAll(year, configMeta, result, input) {
    if (!result || typeof result !== 'object') return;

    const meta = configMeta || { fileName: `${year}-gosi-1.json`, sourceStatus: 'fallback' };
    const statusLabel = meta.sourceStatus === 'external' ? 'JSON' : 'FALLBACK';

    syncYearButtons(year);
    setText('configStatusBadge', `${year}년 · ${meta.fileName} (${statusLabel})`);

    const audit = result.precisionAudit || {};
    const tierWithType = audit.medicalTypeEst
        ? `${audit.finalTier || '-'} (${audit.medicalTypeEst})`
        : (audit.finalTier || '-');
    setText('heroFinalTier', tierWithType);

    setText('heroRegionLabel', REGION_LABELS[result.region] || result.region || '-');
    setText('heroTenureLabel', TENURE_LABELS[result.tenureType] || result.tenureType || '-');

    const gap = audit.gapToNearPoor;
    const typeReasonText = audit.medicalTypeReason ? ` · ${audit.medicalTypeReason}` : '';
    setText(
        'heroGapText',
        (gap === null || gap === undefined
            ? '기준중위소득 미확인'
            : gap > 0
                ? `차상위(50%) 기준선 대비 월 ${fmtWon(gap)} 초과`
                : '차상위(50%) 소득 기준선 이내') + typeReasonText
    );

    renderTierLadder(result);
    renderDisqualifiers(result);
    renderBoundaryHints(result);

    const lh = result.livelihood || {};
    const bp = result.basicPension || {};
    const hp = result.housingPension || {};
    const ltc = result.longTermCare || {};
    const tax = result.taxFreeAccount || {};
    const prop = result.propertyDeductionOrder || {};

    setText('incomeRecogVal', fmtWon(lh.incomeRecogWon));
    setText('basicPensionVal', `${fmtWon(bp.finalMonthly)} / 월`);

    if (lh.housingTrack === 'REPAIR_MAINTENANCE' && audit.eligibleHousing) {
        setText('housingBenefitVal', '자가·수선유지급여 별도');
    } else {
        setText('housingBenefitVal', `${fmtWon(lh.housingBenefitEst)} / 월`);
    }

    if (result.tenureType !== 'OWN') {
        setText('housingPensionVal', '자가 전용');
    } else {
        const prefBadge = hp.isPreferentialCandidate ? ' · 우대형 검토' : '';
        setText('housingPensionVal', `${fmtWon(hp.estMonthly)} / 월${prefBadge}`);
    }

    const netCash = lh.cashBenefitNetEst ?? lh.cashBenefitEst ?? 0;
    const deducted = lh.bpDeductedWon ?? 0;
    setText('livelihoodCashVal', `${fmtWon(netCash)} / 월`);
    setText(
        'livelihoodCashSub',
        deducted > 0
            ? `보장총액 ${fmtWon(lh.cashBenefitEst)} − 기초연금 ${fmtWon(deducted)}`
            : `보장총액 ${fmtWon(lh.cashBenefitEst)}`
    );

    setText('careLimitVal', `${fmtWon(ltc.careLimitMonthly)} / 월`);
    setText('taxSavedVal', `${fmtWon(tax.taxSavedYearlyWon)} / 연`);

    setText('dedHousingEq', fmtWon(prop.housing?.monthlyEq));
    setText('dedGeneralEq', fmtWon(prop.general?.monthlyEq));
    setText('dedFinancialEq', fmtWon(prop.financial?.monthlyEq));
    setText('unabsorbedDebtVal', fmtWon(prop.remainingDebtUnabsorbed));
    setText('unrecognizedDebtVal', fmtWon(prop.unrecognizedDebtWon));

    const snapshot = {
        meta: {
            year,
            fileName: meta.fileName,
            sourceStatus: meta.sourceStatus,
            computedAt: new Date().toISOString()
        },
        input,
        output: result
    };
    const jsonBox = el('jsonSnapshotBox');
    if (jsonBox) jsonBox.value = JSON.stringify(snapshot, null, 2);
}

export function bindEvents({ onYearChange, onPresetSelect, onStateChange, onReset }) {
    document.querySelectorAll('[data-year-btn]').forEach((btn) => {
        btn.addEventListener('click', () => onYearChange?.(btn.dataset.yearBtn));
    });

    document.querySelectorAll('[data-preset-key]').forEach((btn) => {
        btn.addEventListener('click', () => {
            const key = btn.dataset.presetKey;
            if (PRESETS[key]) {
                applyInputToDOM(PRESETS[key]);
                onPresetSelect?.(key);
                onStateChange?.();
            }
        });
    });

    el('tenureType')?.addEventListener('change', () => {
        syncTenureFields();
        onStateChange?.();
    });

    el('quickRegionSwitch')?.addEventListener('change', (e) => {
        if (el('region')) el('region').value = e.target.value;
        onStateChange?.();
    });

    const formArea = el('simulatorInputs');
    formArea?.addEventListener('input', () => onStateChange?.());
    formArea?.addEventListener('change', () => onStateChange?.());

    el('btnReset')?.addEventListener('click', () => {
        onReset?.();
    });

    el('btnCopyJson')?.addEventListener('click', async () => {
        const text = el('jsonSnapshotBox')?.value || '';
        try {
            if (!navigator.clipboard?.writeText) throw new Error('clipboard unavailable');
            await navigator.clipboard.writeText(text);
            setText('jsonActionMsg', 'JSON 스냅샷을 클립보드에 복사했습니다.');
        } catch (_e) {
            setText('jsonActionMsg', '복사 실패: 브라우저 권한을 확인하거나 텍스트 영역에서 직접 복사해 주세요.');
        }
    });

    el('btnDownloadJson')?.addEventListener('click', () => {
        try {
            const text = el('jsonSnapshotBox')?.value || '{}';
            const blob = new Blob([text], { type: 'application/json;charset=utf-8' });
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = 'welfare-precision-snapshot.json';
            a.click();
            URL.revokeObjectURL(url);
            setText('jsonActionMsg', 'JSON 파일을 다운로드했습니다.');
        } catch (_e) {
            setText('jsonActionMsg', '다운로드 실패: 브라우저 파일 저장 권한을 확인해 주세요.');
        }
    });

    el('btnRestoreJson')?.addEventListener('click', () => {
        try {
            const parsed = JSON.parse(el('jsonSnapshotBox')?.value || '{}');
            if (!parsed || typeof parsed !== 'object' || !parsed.input || typeof parsed.input !== 'object') {
                setText('jsonActionMsg', '복원 실패: 스냅샷에 유효한 input 객체가 없습니다.');
                return;
            }
            applyInputToDOM(parsed.input);
            onStateChange?.();
            setText('jsonActionMsg', 'JSON 스냅샷 입력값을 복원했습니다.');
        } catch (_e) {
            setText('jsonActionMsg', '복원 실패: JSON 형식이 올바르지 않습니다.');
        }
    });
}