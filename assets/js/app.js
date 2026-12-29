/**
 * welfare-simulatory/assets/js/app.js
 * - 2026~2027 노후·기초복지 통합 시뮬레이터 진입점(ES Module)
 */

import { loadYearConfig } from './config.js';
import { calculate } from './engine.js';
import {
    PRESETS,
    applyInputToDOM,
    bindEvents,
    readInputFromDOM,
    renderAll
} from './ui.js';

const state = {
    year: '2026',
    presetKey: 'apt_200m',
    configMeta: {
        config: null,
        sourceStatus: 'fallback',
        fileName: '2026-gosi-1.json'
    }
};

function syncYearButtons(year) {
    document.querySelectorAll('[data-year-btn]').forEach((btn) => {
        const active = btn.dataset.yearBtn === year;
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
}

function recomputeAndRender() {
    const input = readInputFromDOM();
    const quickRegion = document.getElementById('quickRegionSwitch');
    if (quickRegion && quickRegion.value !== input.region) {
        quickRegion.value = input.region;
    }
    const result = calculate(input, state.configMeta.config, state.year);
    renderAll(state.year, state.configMeta, result, input);
}

async function switchYear(year) {
    state.year = year === '2027' ? '2027' : '2026';
    syncYearButtons(state.year);
    state.configMeta = await loadYearConfig(state.year);
    recomputeAndRender();
}

async function init() {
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
            const preset = PRESETS[state.presetKey] || PRESETS.apt_200m;
            applyInputToDOM(preset);
            syncPresetButtons(state.presetKey);
            recomputeAndRender();
        }
    });

    applyInputToDOM(PRESETS[state.presetKey]);
    syncPresetButtons(state.presetKey);
    await switchYear(state.year);
}

init();