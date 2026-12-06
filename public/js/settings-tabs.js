// js/settings-tabs.js
// CONFIGURACION EN PESTANAS (prueba ?fijosDia=1, 2026-12-06, aprobado por Ricardo).
// No reescribe el formulario: MUEVE las secciones que ya existen a 4 pestanas,
// asi los ids, los oninput y saveUserConfiguration() siguen igual.
//   🚐 Vehiculo : perfil + combustible + Mi garaje + Recargar / Plantilla
//   💰 Costos   : fijos del mes + costos por milla
//   🎯 Metas    : meta por dia (o margen), RPM minimo, millas, dispatcher
//   👑 Mi plan  : plan y suscripcion
// Un solo boton Guardar, fijo abajo, para todas las pestanas (menos Mi plan).
// Si la estructura del HTML cambia y falta una seccion, se deja la lista normal.

(function () {
  const es = () => ((window.i18n && window.i18n.currentLang) || localStorage.getItem('app_language') || 'es') === 'es';
  const KEY = 'sls_settings_tab';
  const TABS = ['vehicle', 'costs', 'goals', 'plan'];

  function enabled() {
    return typeof window.fixedPerDayEnabled === 'function' && window.fixedPerDayEnabled();
  }

  const css = `
    #settingsTabs{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:6px;padding:6px;border-radius:12px;
      background:rgba(15,23,42,.6);border:1px solid rgba(148,163,184,.18);position:sticky;top:0;z-index:20;backdrop-filter:blur(6px)}
    #settingsTabs button{display:flex;flex-direction:column;align-items:center;gap:2px;min-height:52px;border:0;border-radius:9px;
      background:transparent;color:#94a3b8;font:600 12px/1.2 Inter,system-ui,sans-serif;cursor:pointer;position:relative;padding:6px 4px}
    #settingsTabs button .ti{font-size:18px;line-height:1}
    #settingsTabs button[aria-selected="true"]{background:rgba(34,211,238,.14);color:#22d3ee;box-shadow:inset 0 -2px 0 #22d3ee}
    #settingsTabs button .warn{position:absolute;top:4px;right:8px;font-size:12px}
    @media (min-width:768px){#settingsTabs button{flex-direction:row;justify-content:center;gap:8px;font-size:14px;min-height:46px}}
    #settings .settings-panel[hidden]{display:none !important}
    #settings .settings-panel{display:flex;flex-direction:column;gap:16px;margin-top:16px}
    #settingsSaveBar{position:sticky;bottom:76px;z-index:20;padding:10px !important;margin-top:8px;
      background:rgba(11,26,51,.92) !important;backdrop-filter:blur(6px);box-shadow:0 -6px 20px rgba(0,0,0,.35)}
    #settingsSaveBar button{min-height:44px;padding-top:8px !important;padding-bottom:8px !important}
    @media (min-width:768px){#settingsSaveBar{bottom:12px}}
    #settingsSaveBar .config-sync{display:none}
    #settings .sls-fuel-moved > h4{display:none}`;

  let built = false;

  function build() {
    if (built || !enabled()) return;
    const root = document.getElementById('settings');
    if (!root) return;
    const card = key => root.querySelector(`h3[data-i18n="${key}"]`)?.closest('.card-section');
    const plan = card('account.section_plan');
    const profile = card('settings.section_profile');
    const costs = card('settings.section_costs');
    const variable = card('settings.section_variable_costs');
    const prefs = card('settings.section_preferences');
    const saveBtn = root.querySelector('button[onclick="saveUserConfiguration()"]');
    const buttons = saveBtn?.closest('.card-section');
    if (!plan || !profile || !costs || !variable || !prefs || !buttons) return; // estructura distinta: lista normal
    built = true;

    if (!document.getElementById('settingsTabsCss')) {
      const st = document.createElement('style'); st.id = 'settingsTabsCss'; st.textContent = css; document.head.appendChild(st);
    }
    const E = es();
    const host = plan.parentElement;

    // Barra de pestanas
    const bar = document.createElement('div');
    bar.id = 'settingsTabs';
    bar.setAttribute('role', 'tablist');
    const labels = {
      vehicle: ['🚐', E ? 'Vehículo' : 'Vehicle'],
      costs: ['💰', E ? 'Costos' : 'Costs'],
      goals: ['🎯', E ? 'Metas' : 'Goals'],
      plan: ['👑', E ? 'Mi plan' : 'My plan']
    };
    TABS.forEach(t => {
      const b = document.createElement('button');
      b.type = 'button';
      b.setAttribute('role', 'tab');
      b.dataset.stab = t;
      b.innerHTML = `<span class="ti" aria-hidden="true">${labels[t][0]}</span><span>${labels[t][1]}</span>`;
      b.onclick = () => openTab(t);
      bar.appendChild(b);
    });
    host.insertBefore(bar, plan);

    // Paneles
    const panels = {};
    let after = bar;
    TABS.forEach(t => {
      const p = document.createElement('div');
      p.className = 'settings-panel';
      p.dataset.panel = t;
      p.setAttribute('role', 'tabpanel');
      host.insertBefore(p, after.nextSibling);
      after = p;
      panels[t] = p;
    });

    // Combustible: sale de "costos por milla" a su propia tarjeta en Vehiculo
    const fuel = variable.querySelector('h4[data-i18n="finances.expense_fuel"]')?.closest('.bg-yellow-50');
    let fuelCard = null;
    if (fuel) {
      fuelCard = document.createElement('div');
      fuelCard.className = 'card-section';
      fuelCard.innerHTML = `<h3 class="text-lg font-semibold mb-4">⛽ ${E ? 'Combustible' : 'Fuel'}</h3>`;
      fuel.classList.add('sls-fuel-moved');
      fuelCard.appendChild(fuel);
    }

    // Recargar / Plantilla pasan a Vehiculo; Guardar queda fijo abajo
    const tools = document.createElement('div');
    tools.className = 'card-section';
    tools.innerHTML = `<h3 class="text-lg font-semibold mb-2">🧰 ${E ? 'Herramientas' : 'Tools'}</h3>
      <p class="text-sm" style="opacity:.75;margin-bottom:10px">${E ? 'Plantilla = valores de ejemplo según el tipo de vehículo. Recargar = volver a lo último guardado.' : 'Template = example values for the vehicle type. Reload = go back to the last saved values.'}</p>
      <div class="flex flex-col md:flex-row gap-3"></div>`;
    const toolsRow = tools.querySelector('div.flex');
    buttons.querySelectorAll('button').forEach(b => { if (b !== saveBtn) toolsRow.appendChild(b); });
    buttons.id = 'settingsSaveBar';
    buttons.querySelector('p')?.closest('div')?.classList.add('config-sync');

    panels.vehicle.append(profile);
    if (fuelCard) panels.vehicle.append(fuelCard);
    const garage = document.getElementById('garageCard');
    if (garage) panels.vehicle.append(garage);
    panels.vehicle.append(tools);
    panels.costs.append(costs, variable);
    panels.goals.append(prefs);
    panels.plan.append(plan);
    host.insertBefore(buttons, panels.plan.nextSibling);

    let last = 'vehicle';
    try { last = localStorage.getItem(KEY) || 'vehicle'; } catch (e) { /* sin storage */ }
    // Sin fijos del mes: empezar en Costos, que es lo que falta
    if (!(typeof window.configFixedMonthly === 'function' && window.configFixedMonthly() > 0)) last = 'costs';
    openTab(TABS.includes(last) ? last : 'vehicle', true);
    updateWarn();
  }

  function openTab(t, quiet) {
    if (!built) { build(); if (!built) return; }
    document.querySelectorAll('#settingsTabs button').forEach(b => b.setAttribute('aria-selected', b.dataset.stab === t ? 'true' : 'false'));
    document.querySelectorAll('#settings .settings-panel').forEach(p => { p.hidden = p.dataset.panel !== t; });
    const save = document.getElementById('settingsSaveBar');
    if (save) save.hidden = t === 'plan';
    try { localStorage.setItem(KEY, t); } catch (e) { /* sin storage */ }
    if (!quiet) document.getElementById('settingsTabs')?.scrollIntoView({ block: 'nearest' });
  }

  // ⚠️ en Costos si faltan los fijos del mes
  function updateWarn() {
    const b = document.querySelector('#settingsTabs button[data-stab="costs"]');
    if (!b) return;
    const missing = !(typeof window.configFixedMonthly === 'function' && window.configFixedMonthly() > 0);
    let w = b.querySelector('.warn');
    if (missing && !w) {
      w = document.createElement('span'); w.className = 'warn'; w.textContent = '⚠️';
      w.title = es() ? 'Faltan tus costos fijos del mes' : 'Your monthly fixed costs are missing';
      b.appendChild(w);
    } else if (!missing && w) w.remove();
  }

  // Abrir Configuracion en una pestana (desde la calculadora, la campanita...)
  window.settingsOpenTab = function (t) {
    const tab = document.querySelector(".tab-link[data-tab='settings']");
    if (tab) tab.click(); else if (typeof window.openTab === 'function') window.openTab('settings');
    setTimeout(() => { build(); openTab(t); }, 250);
  };

  function start() {
    // calculator.js define fixedPerDayEnabled: esperar un poco a que este
    setTimeout(build, 1200);
    document.addEventListener('click', e => {
      if (e.target.closest && e.target.closest(".tab-link[data-tab='settings']")) setTimeout(build, 100);
    });
    document.addEventListener('configSaved', () => setTimeout(updateWarn, 60));
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
})();
