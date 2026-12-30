/**
 * welfare-simulatory/assets/js/app.js (v2.3)
 * - 2026~2027 노후·기초복지 통합 시뮬레이터 진입점(ES Module)
 * - 브라우저 로컬 연산·비전송, URL 쿼리스트링 미노출, localStorage 자동저장 비활성화 유지
 * - 프리셋 컷오프 안내 배너(#presetCutoffNote) 동기화, 보훈급여(veteran_*) 파이프라인 호환 및 housingPension 호환 확인
 */

import { loadYearConfig } from './config.js';
import { calculate } from './engine.js';
import {
    PRESETS,
    applyInputToDOM,
    bindEvents,
    readInputFromDOM,
    renderAll,
    syncTenureFields
} from './ui.js';

const VETERAN_FIELDS = Object.freeze([
    'veteran_national_allowance',
    'veteran_local_allowance',
    'veteran_compensation'
]);

const state = {
    year: '2026',
    presetKey: 'apt_200m',
    configMeta: {
        config: null,
        sourceStatus: 'fallback',
        fileName: '2026-gosi-1.json'
    }
};

let yearRequestSeq = 0;

function normalizeYear(year) {
    return String(year) === '2027' ? '2027' : '2026';
}

function normalizeNonNegativeNumber(value) {
    const num = Number(value);
    return Number.isFinite(num) && num > 0 ? num : 0;
}

function normalizeVeteranInput(rawInput) {
    const base = rawInput && typeof rawInput === 'object' ? rawInput : {};
    const normalized = { ...base };
    for (const key of VETERAN_FIELDS) {
        normalized[key] = normalizeNonNegativeNumber(base[key]);
    }
    return normalized;
}

function getFallbackPreset(key) {
    const map = PRESETS || {};
    const preset = map[key] || map.apt_200m || Object.values(map)[0] || {};
    return normalizeVeteranInput(preset);
}

function syncYearButtons(year) {
    const target = normalizeYear(year);
    document.querySelectorAll('[data-year-btn]').forEach((btn) => {
        const active = String(btn.dataset.yearBtn) === target;
        btn.setAttribute('aria-pressed', active ? 'true' : 'false');
        btn.classList.toggle('bg-blue-600', active);
        btn.classList.toggle('text-white', active);
        btn.classList.toggle('bg-slate-100', !active);
        btn.classList.toggle('text-slate-700', !active);
    });
}

function syncPresetButtons(presetKey) {
    document.querySelectorAll('[data-preset-key]').forEach((btn) => {
        const active = btn.dataset.presetKey === presetKey;
        btn.classList.toggle('ring-2', active);
        btn.classList.toggle('ring-blue-600', active);
        btn.classList.toggle('bg-blue-50', active);
    });
    const cutoffNote = document.getElementById('presetCutoffNote');
    if (cutoffNote) {
        cutoffNote.classList.toggle('hidden', presetKey !== 'apt_1000m');
    }
}

function recomputeAndRender() {
    try {
        const input = normalizeVeteranInput(readInputFromDOM());
        const quickRegion = document.getElementById('quickRegionSwitch');
        if (quickRegion && input?.region && quickRegion.value !== input.region) {
            quickRegion.value = input.region;
        }

        const activeYear = normalizeYear(state.year);
        const activeConfig = state.configMeta?.config ?? null;
        const result = calculate(input, activeConfig, activeYear);

        // 2026 vs 2027 검증 시 스냅샷·콘솔에서 실제 적용 연도/설정 파일·보훈급여 반영 요약 확인용
        if (result && typeof result === 'object') {
            result.appliedYear = activeYear;
            result.appliedConfigFile = state.configMeta?.fileName ?? null;
            if (!result.veteranBenefitSummary) {
                result.veteranBenefitSummary = {
                    nationalExempt: input.veteran_national_allowance,
                    localInput: input.veteran_local_allowance,
                    compensationInput: input.veteran_compensation
                };
            }
        }

        renderAll(activeYear, state.configMeta, result, input);
    } catch (err) {
        console.error('[welfare-simulatory] 계산/렌더링 오류:', err);
        const badge = document.getElementById('configStatusBadge');
        if (badge) badge.textContent = '렌더 오류 · 콘솔 확인 필요';
    }
}

async function switchYear(year) {
    const seq = ++yearRequestSeq;
    const targetYear = normalizeYear(year);
    state.year = targetYear;
    syncYearButtons(targetYear);

    const loaded = await loadYearConfig(targetYear);
    if (seq !== yearRequestSeq) return;

    state.configMeta = loaded || {
        config: null,
        sourceStatus: 'fallback',
        fileName: targetYear === '2027' ? '2027-gosi-1.json' : '2026-gosi-1.json'
    };
    recomputeAndRender();
}

async function init() {
    try {
        bindEvents({
            onYearChange: async (year) => {
                await switchYear(year);
            },
            onPresetSelect: (key) => {
                state.presetKey = key;
                syncPresetButtons(key);
            },
            onStateChange: () => {
                recomputeAndRender();
            },
            onReset: () => {
                const preset = getFallbackPreset(state.presetKey);
                applyInputToDOM(preset);
                syncPresetButtons(state.presetKey);
                recomputeAndRender();
            }
        });

        const initialPreset = getFallbackPreset(state.presetKey);
        applyInputToDOM(initialPreset);
        syncTenureFields();
        syncPresetButtons(state.presetKey);
        await switchYear(state.year);
    } catch (err) {
        console.error('[welfare-simulatory] 초기화 오류:', err);
        const badge = document.getElementById('configStatusBadge');
        if (badge) badge.textContent = '초기화 오류 · 내장 폴백 확인 필요';
    }
}

init();