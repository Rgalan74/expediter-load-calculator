// js/month-tracker.js
// MARCADOR DEL MES (prueba de fijos por dia, 2026-12-05, decision de Ricardo):
// responde "¿al final el negocio me es rentable?" con datos reales del mes en curso.
//   Fijos del mes   = fijos de Configuracion (van, seguro, permisos, otros)
//   Aporte de cada carga = pago - combustible guardado - peajes - otros costos
//                          variables por milla (mantenimiento, hospedaje...)
//   Cubiertos = min(aporte, fijos) · Faltan = fijos - cubiertos
//   Ganancia limpia del mes = aporte - fijos (puede ser negativa)
// No adivina millas ni dias futuros. Solo con la prueba activa (?fijosDia=1).

(function () {
  const money = n => (n < 0 ? '-$' : '$') + Math.abs(Math.round(n)).toLocaleString('en-US');

  // Otros costos variables por milla (sin combustible y sin la parte fija)
  function variableCpmSinFuel() {
    const costs = typeof window.getUsersCosts === 'function' ? window.getUsersCosts() : {};
    const src = typeof window.getActiveCpmInfo === 'function' ? window.getActiveCpmInfo().source : 'default';
    let fixedIncl = 0;
    if (src === 'real') fixedIncl = costs.fixedFromConfig ? (Number(costs.fixedPerMile) || 0) : 0;
    else if (src === 'config') fixedIncl = Number(costs.costosFijos) || 0;
    return (Number(costs.mantenimiento) || 0) + (Number(costs.comida) || 0) +
      Math.max(0, (Number(costs.costosFijos) || 0) - fixedIncl);
  }

  async function computeMonthTracker() {
    const uid = window.currentUser?.uid;
    const fixedMonthly = typeof window.configFixedMonthly === 'function' ? window.configFixedMonthly() : 0;
    if (!uid || !(fixedMonthly > 0)) return { ok: false, fixedMonthly };

    const now = new Date();
    const y = now.getFullYear(), m = now.getMonth();
    const first = `${y}-${String(m + 1).padStart(2, '0')}-01`;
    const daysInMonth = new Date(y, m + 1, 0).getDate();
    // Indice existente (userId, date ASC)
    const snap = await firebase.firestore().collection('loads')
      .where('userId', '==', uid).where('date', '>=', first).get();

    const varCpm = variableCpmSinFuel();
    let aporte = 0, cargas = 0;
    snap.forEach(doc => {
      const l = doc.data();
      if (String(l.date || '').slice(0, 7) !== first.slice(0, 7)) return;
      const pago = Number(l.totalCharge) || 0;
      const millas = Number(l.totalMiles) || 0;
      aporte += pago - (Number(l.fuelCost) || 0) - (Number(l.tolls) || 0) - millas * varCpm - (Number(l.commissionTotal) || 0);
      cargas++;
    });
    const cubiertos = Math.max(0, Math.min(aporte, fixedMonthly));
    return {
      ok: true, fixedMonthly, aporte, cargas, cubiertos,
      faltan: Math.max(0, fixedMonthly - cubiertos),
      ganancia: aporte - fixedMonthly,
      dia: now.getDate(), daysInMonth,
      mes: now.toLocaleString((window.i18n?.currentLang || 'en') === 'es' ? 'es' : 'en-US', { month: 'long' })
    };
  }

  // Texto corto para Lex
  function trackerText(t, isEs) {
    if (!t || !t.ok) return '';
    const mes = t.mes.charAt(0).toUpperCase() + t.mes.slice(1);
    return isEs
      ? `📅 **${mes}** (día ${t.dia} de ${t.daysInMonth}): fijos **${money(t.fixedMonthly)}** · cubiertos **${money(t.cubiertos)}** · faltan **${money(t.faltan)}** · ganancia limpia del mes **${money(t.ganancia)}**`
      : `📅 **${mes}** (day ${t.dia} of ${t.daysInMonth}): fixed **${money(t.fixedMonthly)}** · covered **${money(t.cubiertos)}** · left **${money(t.faltan)}** · month net profit **${money(t.ganancia)}**`;
  }

  async function renderMonthTracker() {
    const box = document.getElementById('monthTracker');
    if (!box) return;
    const enabled = typeof window.fixedPerDayEnabled === 'function' && window.fixedPerDayEnabled();
    if (!enabled) { box.style.display = 'none'; return; }
    const isEs = (window.i18n?.currentLang || 'en') === 'es';
    let t;
    try { t = await computeMonthTracker(); } catch (e) { debugLog('[MONTH] error:', e); box.style.display = 'none'; return; }
    box.style.display = '';
    box.textContent = '';
    const add = (tag, text, css) => { const el = document.createElement(tag); el.textContent = text; if (css) el.style.cssText = css; box.appendChild(el); return el; };
    if (!t.ok) {
      add('p', isEs ? '📅 Pon tus gastos fijos (van, seguro, permisos) en Configuración para ver cuánto te falta cubrir este mes.'
                    : '📅 Enter your fixed costs (van, insurance, permits) in Settings to see how much is left to cover this month.');
      return;
    }
    const mes = t.mes.charAt(0).toUpperCase() + t.mes.slice(1);
    add('div', isEs ? `📅 ${mes} · día ${t.dia} de ${t.daysInMonth} · ${t.cargas} cargas (prueba)` : `📅 ${mes} · day ${t.dia} of ${t.daysInMonth} · ${t.cargas} loads (test)`,
      'font-weight:700;margin-bottom:6px;');
    const pct = Math.min(100, Math.round(t.cubiertos / t.fixedMonthly * 100));
    const bar = add('div', '', 'height:10px;border-radius:6px;background:rgba(148,163,184,.25);overflow:hidden;margin:6px 0;');
    const fill = document.createElement('div');
    fill.style.cssText = `height:100%;width:${pct}%;background:${pct >= 100 ? '#34d399' : '#22D3EE'};`;
    bar.appendChild(fill);
    add('div', isEs
      ? `Fijos del mes ${money(t.fixedMonthly)} · cubiertos ${money(t.cubiertos)} (${pct}%) · faltan ${money(t.faltan)}`
      : `Month fixed ${money(t.fixedMonthly)} · covered ${money(t.cubiertos)} (${pct}%) · left ${money(t.faltan)}`);
    add('div', isEs ? `Ganancia limpia del mes hasta hoy: ${money(t.ganancia)}` : `Month net profit so far: ${money(t.ganancia)}`,
      `font-weight:700;margin-top:4px;color:${t.ganancia >= 0 ? '#34d399' : '#f87171'};`);
    add('div', isEs
      ? 'Aporte de cada carga = pago − combustible − peajes − otros costos por milla. Lo que pase de los fijos es ganancia.'
      : 'Each load contributes pay − fuel − tolls − other per-mile costs. Anything above fixed costs is profit.',
      'font-size:12px;opacity:.7;margin-top:6px;');
  }

  window.computeMonthTracker = computeMonthTracker;
  window.monthTrackerText = trackerText;
  window.renderMonthTracker = renderMonthTracker;
})();
