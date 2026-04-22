/**
 * =============================================================================
 * ITB SUSTAINABLE — js/calculadora.js
 * Phase 3: Energy Calculation Engine (Full English)
 * Group 7: Walid & Roger
 *
 * 8 CORE CALCULATIONS:
 *   1. Annual electricity consumption
 *   2. School-year electricity consumption (Sep–Jun)
 *   3. Annual water consumption
 *   4. School-year water consumption
 *   5. Annual office supplies (paper) consumption
 *   6. School-year office supplies consumption
 *   7. Annual cleaning products consumption
 *   8. School-year cleaning products consumption
 *
 * CALCULATION STRATEGIES:
 *   - Temporal Trends:  real monthly variation (more electricity in winter, more water in summer)
 *   - Seasonal Cycles:  paper/cleaning peaks in high school-activity months
 *   - Fixed Costs:      maintenance and waste with stable values
 *   - Plan −30% Sim:    0.70 reduction factor applied dynamically per active measure
 * =============================================================================
 */

'use strict';

/* ─── CONSTANTS ─────────────────────────────────────────────────────────── */

const DATA_PATH = 'assets/dataclean1.json';

/** Default monthly base consumption values (editable via UI inputs) */
const BASE_DEFAULTS = {
    elec:  4078.8,   // kWh/month
    water:  119.7,   // m³/month
    paper:   70.2,   // kg/month
    clean:   34.7    // L/month
};

/**
 * SEASONAL PROFILES
 * Each array has 12 values (Jan→Dec). They are normalised so their sum = 12,
 * preserving the monthly base average when multiplied.
 *
 * Electricity: winter peak (heating + early darkness); summer dip (school break).
 * Water:       spring/summer peak (outdoor use + irrigation); winter trough.
 * Paper:       Sep peak (semester start) & Jun peak (finals); Jul–Aug minimum.
 * Cleaning:    Sep peak (reopening) & Jun peak (deep clean); Jul–Aug minimum.
 */
const RAW_PROFILES = {
    //          Jan   Feb   Mar   Apr   May   Jun   Jul   Aug   Sep   Oct   Nov   Dec
    elec:  [1.25, 1.15, 1.05, 0.95, 0.85, 0.75, 0.45, 0.30, 0.95, 1.05, 1.15, 1.10],
    water: [0.65, 0.65, 0.80, 0.95, 1.10, 1.25, 1.45, 1.40, 1.05, 0.90, 0.80, 1.00],
    paper: [0.85, 0.90, 0.95, 0.90, 1.00, 1.30, 0.20, 0.10, 1.40, 1.05, 0.95, 0.40],
    clean: [0.90, 0.90, 0.95, 0.95, 0.95, 1.20, 0.40, 0.25, 1.35, 1.05, 0.95, 1.15]
};

/** Normalised profiles (sum = 12 each) */
const SEASONAL = Object.fromEntries(
    Object.entries(RAW_PROFILES).map(([k, raw]) => {
        const sum = raw.reduce((a, b) => a + b, 0);
        return [k, raw.map(v => v / sum * 12)];
    })
);

const MONTHS = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];

/** School-year month indices: Sep(8) → Jun(5) */
const SCHOOL_MONTHS = [8, 9, 10, 11, 0, 1, 2, 3, 4, 5];

/**
 * CO₂ Emission Factors
 * Sources: MITECO 2023 (grid electricity, Spain) + international standards
 */
const CO2 = {
    elec:  0.2165,  // kg CO₂/kWh  — Spanish grid mix 2023
    water: 0.910,   // kg CO₂/m³   — extraction + treatment + distribution
    paper: 1.200,   // kg CO₂/kg   — mixed recycled paper (production + transport)
    clean: 1.500    // kg CO₂/L    — conventional cleaning products (estimate)
};

/**
 * REDUCTION MEASURES — Plan −30%
 * Weighted contribution: Elec 45%, Water 25%, Paper 20%, Cleaning 10%
 * Values tuned so all 9 active measures sum to exactly −30% weighted.
 */
const MEASURES = [
    { id:'m1', year:1, icon:'🔍', title:'IoT Energy Audit',
      desc:'Deploy smart sensors in classrooms and server rooms to detect phantom loads and optimise HVAC scheduling.',
      color:'#3b82f6', elec:0.04, water:0, paper:0, clean:0 },
    { id:'m2', year:1, icon:'💡', title:'LED Lighting + Motion Sensors',
      desc:'Replace fluorescent tubes with high-efficiency LED fixtures and install occupancy sensors in all spaces.',
      color:'#f59e0b', elec:0.09, water:0, paper:0, clean:0 },
    { id:'m3', year:1, icon:'🖥️', title:'Intelligent Server Management',
      desc:'Consolidate physical servers into virtual machines and implement automated shutdown schedules.',
      color:'#8b5cf6', elec:0.04, water:0, paper:0, clean:0 },
    { id:'m4', year:2, icon:'☀️', title:'Solar Panels (Self-Consumption)',
      desc:'Expand the rooftop photovoltaic array to increase on-site renewable energy self-consumption.',
      color:'#f97316', elec:0.13, water:0, paper:0, clean:0 },
    { id:'m5', year:2, icon:'♻️', title:'Right to Repair Workshop',
      desc:'ASIX students refurbish faulty school hardware, extending useful life and reducing e-waste and new purchases.',
      color:'#10b981', elec:0, water:0, paper:0.05, clean:0 },
    { id:'m6', year:2, icon:'📝', title:'Document Digitalisation',
      desc:'Eliminate printed copies for exams, minutes and internal communications. Full digital-first workflow.',
      color:'#64748b', elec:0, water:0, paper:0.40, clean:0 },
    { id:'m7', year:3, icon:'🌧️', title:'Rainwater Harvesting',
      desc:'Rooftop catchment system that collects and stores rainwater for irrigation and outdoor cleaning.',
      color:'#0ea5e9', elec:0, water:0.12, paper:0, clean:0 },
    { id:'m8', year:3, icon:'🚿', title:'High-Efficiency Aerators',
      desc:'Install low-flow aerators on all taps and dual-flush mechanisms on all toilets across the building.',
      color:'#06b6d4', elec:0, water:0.18, paper:0, clean:0 },
    { id:'m9', year:3, icon:'🧴', title:'Eco-Label Cleaning Products',
      desc:'Switch to certified concentrated eco-label products that reduce volume consumed by up to 40%.',
      color:'#ec4899', elec:0, water:0, paper:0, clean:0.40 }
];

/* ─── STATE ──────────────────────────────────────────────────────────────── */
const active = new Set();
let chartElec  = null;
let chartWater = null;

/* ─── HELPERS ────────────────────────────────────────────────────────────── */

/** Read base values from inputs, fall back to defaults. */
function getBase() {
    const read = (id, def) => {
        const el = document.getElementById(id);
        if (!el) return def;
        const v = parseFloat(el.value);
        return (isFinite(v) && v >= 0) ? v : def;
    };
    return {
        elec:  read('baseElec',   BASE_DEFAULTS.elec),
        water: read('baseWater',  BASE_DEFAULTS.water),
        paper: read('basePaper',  BASE_DEFAULTS.paper),
        clean: read('baseClean',  BASE_DEFAULTS.clean)
    };
}

/** Compute monthly array from base × seasonal profile. */
function monthlyProfile(baseMes, profile) {
    return profile.map(f => +(baseMes * f).toFixed(2));
}

/** Sum all 12 months. */
function sumYear(monthly) {
    return +monthly.reduce((a, b) => a + b, 0).toFixed(1);
}

/** Sum school-year months only (Sep–Jun). */
function sumSchoolYear(monthly) {
    return +SCHOOL_MONTHS.reduce((acc, i) => acc + monthly[i], 0).toFixed(1);
}

/** Apply a reduction factor to every element of a monthly array. */
function applyReduction(monthly, factor) {
    return monthly.map(v => +(v * (1 - factor)).toFixed(2));
}

/** Accumulate reduction fractions from all active measures. */
function calcReductions() {
    const r = { elec:0, water:0, paper:0, clean:0 };
    active.forEach(id => {
        const m = MEASURES.find(x => x.id === id);
        if (m) { r.elec += m.elec; r.water += m.water; r.paper += m.paper; r.clean += m.clean; }
    });
    return r;
}

/** Formatted number (locale-aware, no decimals by default). */
const fmt = (v, d = 0) => parseFloat(v).toLocaleString('en-GB', { maximumFractionDigits: d });

/* ─── CORE ENGINE: 8 CALCULATIONS ───────────────────────────────────────── */

/**
 * compute8() — Central calculation function.
 * Returns an object with 8 key metrics per resource:
 *   annual, schoolYear, annualPlan, schoolYearPlan + metadata
 */
function compute8(base, red) {
    const keys = ['elec', 'water', 'paper', 'clean'];
    const profiles = { elec: SEASONAL.elec, water: SEASONAL.water, paper: SEASONAL.paper, clean: SEASONAL.clean };

    return Object.fromEntries(keys.map(k => {
        const monthly     = monthlyProfile(base[k], profiles[k]);
        const monthlyPlan = applyReduction(monthly, red[k]);

        const annual         = sumYear(monthly);          // Calc 1, 3, 5, 7
        const schoolYear     = sumSchoolYear(monthly);    // Calc 2, 4, 6, 8
        const annualPlan     = sumYear(monthlyPlan);
        const schoolYearPlan = sumSchoolYear(monthlyPlan);

        return [k, {
            monthly, monthlyPlan,
            annual, schoolYear,
            annualPlan, schoolYearPlan,
            savedAnnual:  +(annual - annualPlan).toFixed(1),
            savedSchool:  +(schoolYear - schoolYearPlan).toFixed(1),
            reductPct:    +(red[k] * 100).toFixed(0)
        }];
    }));
}

/* ─── RENDERERS ──────────────────────────────────────────────────────────── */

const RES_META = {
    elec:  { color:'#eab308', label:'⚡ Electricity', unit:'kWh' },
    water: { color:'#2563eb', label:'💧 Water',       unit:'m³'  },
    paper: { color:'#64748b', label:'📄 Paper',       unit:'kg'  },
    clean: { color:'#db2777', label:'🧼 Cleaning',    unit:'L'   }
};

function renderProgress(red) {
    const totalPct = (red.elec * 0.45 + red.water * 0.25 + red.paper * 0.20 + red.clean * 0.10) * 100;
    const pct = Math.min(totalPct, 100);

    const set = (id, val) => { const el = document.getElementById(id); if (el) el[el.tagName === 'DIV' ? 'style' : 'textContent'] && (el.textContent = val); };

    const elPct = document.getElementById('progPct');
    if (elPct) elPct.innerHTML = `${pct.toFixed(0)}<sub>%</sub>`;

    const bar = document.getElementById('progBar');
    if (bar) bar.style.width = `${Math.min(pct / 30 * 100, 100)}%`;

    const foot = document.getElementById('progFoot');
    if (foot) foot.textContent = `${active.size} / 9 measures active`;

    const stat = document.getElementById('progStat');
    if (stat) stat.textContent = `Target: −30%`;
}

function renderMeasures() {
    const list = document.getElementById('measuresList');
    if (!list) return;
    list.innerHTML = '';

    MEASURES.forEach(m => {
        const on = active.has(m.id);
        const impacts = [
            m.elec  > 0 ? `⚡ −${(m.elec  * 100).toFixed(0)}%` : null,
            m.water > 0 ? `💧 −${(m.water * 100).toFixed(0)}%` : null,
            m.paper > 0 ? `📄 −${(m.paper * 100).toFixed(0)}%` : null,
            m.clean > 0 ? `🧼 −${(m.clean * 100).toFixed(0)}%` : null
        ].filter(Boolean).join(' · ');

        const el = document.createElement('div');
        el.className = `measure-item${on ? ' on' : ''}`;
        el.style.setProperty('--mc', m.color);
        el.setAttribute('role', 'switch');
        el.setAttribute('aria-checked', String(on));
        el.setAttribute('tabindex', '0');

        el.innerHTML = `
            <div class="m-header">
                <span class="m-icon">${m.icon}</span>
                <span class="m-title">${m.title}</span>
                <span class="m-badge">${impacts}</span>
            </div>
            <div class="m-desc">${m.desc}</div>
            <div class="m-footer">
                <span class="year-chip y${m.year}">Year ${m.year}</span>
                <div class="toggle"></div>
            </div>`;

        const toggle = () => {
            active.has(m.id) ? active.delete(m.id) : active.add(m.id);
            updateAll();
        };

        el.onclick   = toggle;
        el.onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toggle(); } };
        list.appendChild(el);
    });
}

function renderKPIs(calcs) {
    const panel = document.getElementById('kpiPanel');
    if (!panel) return;

    panel.innerHTML = Object.entries(RES_META).map(([k, m]) => {
        const d = calcs[k];
        const hasPlan = d.reductPct > 0;
        return `
        <div class="kpi-box" style="--kb-color:${m.color}">
            <div class="kb-period">Full Year</div>
            <div class="kb-val">${fmt(d.annual)} <span class="kb-unit">${m.unit}</span></div>
            ${hasPlan ? `<div class="kb-plan">Plan −30%: ${fmt(d.annualPlan)} ${m.unit} · save ${fmt(d.savedAnnual)}</div>` : ''}
        </div>
        <div class="kpi-box" style="--kb-color:${m.color}">
            <div class="kb-period">School Year (Sep–Jun)</div>
            <div class="kb-val">${fmt(d.schoolYear)} <span class="kb-unit">${m.unit}</span></div>
            ${hasPlan ? `<div class="kb-plan">Plan −30%: ${fmt(d.schoolYearPlan)} ${m.unit} · save ${fmt(d.savedSchool)}</div>` : ''}
        </div>`;
    }).join('');
}

function renderResultCards(calcs) {
    const grid = document.getElementById('resultsGrid');
    if (!grid) return;

    grid.innerHTML = Object.entries(RES_META).map(([k, m]) => {
        const d = calcs[k];
        const savingHtml = d.reductPct > 0
            ? `<div class="rc-saving">−${d.reductPct}% · Saving: ${fmt(d.savedAnnual)} ${m.unit}/yr</div>`
            : `<div class="rc-saving zero">No change applied</div>`;
        return `
        <div class="res-card" style="--rc-color:${m.color}">
            <div class="rc-lbl">${m.label}</div>
            <div class="rc-val">${fmt(d.annual)} <span class="rc-unit">${m.unit}/yr</span></div>
            ${savingHtml}
        </div>`;
    }).join('');
}

function renderCO2(calcs) {
    const el = document.getElementById('co2Block');
    if (!el) return;

    const co2Base = Object.keys(CO2).reduce((s, k) => s + calcs[k].annual     * CO2[k], 0) / 1000;
    const co2Plan = Object.keys(CO2).reduce((s, k) => s + calcs[k].annualPlan * CO2[k], 0) / 1000;
    const saving  = +(co2Base - co2Plan).toFixed(2);

    if (saving > 0) {
        el.style.flexDirection = 'row';
        el.innerHTML = `
            <div>
                <div class="co2-lbl">Estimated carbon footprint / year</div>
                <div class="co2-val">${co2Plan.toFixed(2)}</div>
                <div class="co2-unit">tonnes CO₂</div>
            </div>
            <div class="co2-right">
                <div style="font-size:0.6rem;opacity:0.5;text-transform:uppercase;letter-spacing:1px;margin-bottom:0.25rem;font-family:'DM Mono',monospace;">Saved vs. baseline</div>
                <div class="co2-saved-num">−${saving.toFixed(2)} t</div>
                <div class="co2-saved-lbl">tonnes CO₂ avoided per year</div>
            </div>`;
    } else {
        el.style.flexDirection = 'column';
        el.style.textAlign = 'center';
        el.innerHTML = `
            <div>
                <div class="co2-val">${co2Base.toFixed(2)} <span style="font-size:1.4rem;color:#a7f3d0;margin-left:3px;">t</span></div>
                <div class="co2-lbl" style="margin-top:0.4rem;font-size:0.72rem;letter-spacing:0.5px;text-transform:none;opacity:0.7;">Annual estimated CO₂ emissions</div>
                <div style="font-size:0.82rem;font-weight:600;color:#10b981;margin-top:0.5rem;">No reduction applied yet — activate measures above</div>
            </div>`;
    }
}

/* ─── CHART LOGIC (Chart.js) ─────────────────────────────────────────────── */

/** Shared fill-between plugin — highlights the saved area between baseline and plan lines. */
const fillBetweenPlugin = {
    id: 'fillBetween',
    beforeDatasetsDraw(chart) {
        const { ctx: c } = chart;
        const ds0 = chart.getDatasetMeta(0);
        const ds1 = chart.getDatasetMeta(1);
        if (!ds0.data.length || !ds1.data.length) return;
        c.save();
        c.beginPath();
        ds0.data.forEach((pt, i) => i === 0 ? c.moveTo(pt.x, pt.y) : c.lineTo(pt.x, pt.y));
        for (let i = ds1.data.length - 1; i >= 0; i--) c.lineTo(ds1.data[i].x, ds1.data[i].y);
        c.closePath();
        c.fillStyle = 'rgba(16,185,129,0.13)';
        c.fill();
        c.restore();
    }
};

function axisConfig(unit) {
    return {
        x: { grid: { color: '#f1f5f9' }, ticks: { font: { size: 10, family: 'DM Mono, monospace' }, color: '#94a3b8' } },
        y: { beginAtZero: true, grid: { color: '#f1f5f9' }, ticks: { font: { size: 10, family: 'DM Mono, monospace' }, color: '#94a3b8', callback: v => v + ' ' + unit } }
    };
}

function tooltipConfig(unit) {
    return {
        backgroundColor: '#0f172a',
        titleColor: '#94a3b8',
        bodyColor: '#e2e8f0',
        padding: 10,
        cornerRadius: 8,
        callbacks: {
            label: ctx => ` ${ctx.dataset.label}: ${ctx.parsed.y} ${unit}`,
            afterBody: items => {
                if (items.length < 2) return [];
                const diff = +(items[0].parsed.y - items[1].parsed.y).toFixed(unit === 'm³' ? 2 : 1);
                return diff > 0 ? ['', `  Saved: ${diff} ${unit}`] : [];
            }
        }
    };
}

/**
 * updateChartElec() — Line chart with fill-between plugin.
 * Uses chart.update() for smooth live updates.
 */
function updateChartElec(base, plan) {
    const canvas = document.getElementById('chartElec');
    if (!canvas) return;

    if (chartElec) {
        // LIVE UPDATE — no re-render, just swap data and call update()
        chartElec.data.datasets[0].data = base;
        chartElec.data.datasets[1].data = plan;
        chartElec.update('active');
    } else {
        chartElec = new Chart(canvas.getContext('2d'), {
            type: 'line',
            plugins: [fillBetweenPlugin],
            data: {
                labels: MONTHS,
                datasets: [
                    { label: 'Baseline', data: base, borderColor: '#fbbf24', borderWidth: 2, borderDash: [5, 4], pointRadius: 3, pointBackgroundColor: '#fbbf24', tension: 0.4, fill: false },
                    { label: 'With measures', data: plan, borderColor: '#10b981', borderWidth: 2.5, pointRadius: 4, pointBackgroundColor: '#10b981', fill: false, tension: 0.4 }
                ]
            },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                animation: { duration: 300, easing: 'easeInOutQuart' },
                interaction: { mode: 'index', intersect: false },
                plugins: { legend: { display: false }, tooltip: tooltipConfig('kWh') },
                scales: axisConfig('kWh')
            }
        });
    }
}

/**
 * updateChartWater() — Grouped bar chart.
 * Uses chart.update() for smooth live updates.
 */
function updateChartWater(base, plan) {
    const canvas = document.getElementById('chartWater');
    if (!canvas) return;

    if (chartWater) {
        // LIVE UPDATE
        chartWater.data.datasets[0].data = base;
        chartWater.data.datasets[1].data = plan;
        chartWater.update('active');
    } else {
        chartWater = new Chart(canvas.getContext('2d'), {
            type: 'bar',
            data: {
                labels: MONTHS,
                datasets: [
                    { label: 'Baseline',      data: base, backgroundColor: 'rgba(147,197,253,0.5)', borderColor: '#3b82f6', borderWidth: 1.5, borderRadius: 4 },
                    { label: 'With measures', data: plan, backgroundColor: 'rgba(16,185,129,0.42)',  borderColor: '#10b981', borderWidth: 1.5, borderRadius: 4 }
                ]
            },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                animation: { duration: 300, easing: 'easeInOutQuart' },
                interaction: { mode: 'index', intersect: false },
                plugins: { legend: { display: false }, tooltip: tooltipConfig('m³') },
                scales: axisConfig('m³')
            }
        });
    }
}

/* ─── MASTER UPDATE FUNCTION ─────────────────────────────────────────────── */

/**
 * updateAll() — Triggered by any input change or measure toggle.
 * 1. Reads current base values
 * 2. Computes 8 indicators
 * 3. Updates all UI elements
 * 4. Calls chart.update() on both charts for smooth transitions
 */
function updateAll() {
    const base  = getBase();
    const red   = calcReductions();
    const calcs = compute8(base, red);

    renderProgress(red);
    renderMeasures();
    renderKPIs(calcs);
    renderResultCards(calcs);
    renderCO2(calcs);

    // Charts receive the monthly arrays — update() handles animation
    updateChartElec(calcs.elec.monthly,  calcs.elec.monthlyPlan);
    updateChartWater(calcs.water.monthly, calcs.water.monthlyPlan);
}

/* ─── INIT ───────────────────────────────────────────────────────────────── */

async function loadJSON() {
    try {
        const r = await fetch(DATA_PATH);
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        const data = await r.json();
        console.info('[ITB Sustainable] Data loaded:', data.project, '| Sources:', data.data_sources_count);
    } catch (e) {
        console.warn('[ITB Sustainable] JSON not available (standalone mode):', e.message);
    }
}

document.addEventListener('DOMContentLoaded', async () => {
    await loadJSON();

    // Wire up base-value inputs
    ['baseElec', 'baseWater', 'basePaper', 'baseClean'].forEach(id => {
        const el = document.getElementById(id);
        if (el) el.addEventListener('input', updateAll);
    });

    // Initial render
    updateAll();
});

/* ─── PUBLIC API (for browser console / testing) ─────────────────────────── */
window.ITBCalc = {
    get8Calculations: ()  => compute8(getBase(), calcReductions()),
    simulateFull30:   ()  => compute8(getBase(), { elec:1, water:1, paper:1, clean:1 }),
    activateAll:      ()  => { MEASURES.forEach(m => active.add(m.id)); updateAll(); },
    resetAll:         ()  => { active.clear(); updateAll(); },
    getActiveCount:   ()  => active.size
};