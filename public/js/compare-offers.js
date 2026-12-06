// js/compare-offers.js
// COMPARAR OFERTAS (prueba de fijos por dia, 2026-12-05, decision de Ricardo):
// hasta 3 ofertas calculadas en la calculadora, lado a lado en un modal.
// No elige un ganador a secas: muestra mas dinero, mejor por hora y donde terminas.
// Solo visible con la prueba activa (?fijosDia=1). Las ofertas viven solo en
// memoria: se vacian con "Limpiar" de la calculadora, con "Vaciar" o al recargar.
// Para comparar, se cambian los datos y se recalcula (no hace falta Limpiar).
// No se guarda nada en la cuenta.

(function () {
  const MAX = 3;
  let OFFERS = [];
  const isEs = () => (window.i18n?.currentLang || 'en') === 'es';
  const money = n => (n < 0 ? '-$' : '$') + Math.abs(Math.round(Number(n) || 0)).toLocaleString('en-US');
  const enabled = () => typeof window.fixedPerDayEnabled === 'function' && window.fixedPerDayEnabled();

  function load() { return OFFERS.slice(); }
  function save(list) { OFFERS = list.slice(); updateButton(); }

  function snapshot() {
    const d = window._lastDecisionData;
    if (!d || !d.compare || !(d.totalMiles > 0) || !(d.totalCharge > 0)) return null;
    const c = d.compare;
    const short = s => String(s || '').replace(/,\s*(USA|EE\. ?UU\.?|United States)$/i, '');
    return {
      id: Date.now(),
      origin: short(c.origin), destination: short(c.destination),
      destState: d.destinationState || '',
      pago: d.totalCharge, millas: d.totalMiles, rpm: d.actualRPM,
      gastos: c.totalExpenses, neto: d.netProfit,
      horas: c.horas, dias: c.dias,
      porDia: c.gananciaDia, porHora: c.gananciaHora,
      metaDia: c.metaDia, frenteMeta: c.frenteMeta,
      destinoVsProm: c.destinoVsProm, destinoDificil: c.destinoDificil,
      decision: d.decision
    };
  }

  function updateButton() {
    const btn = document.getElementById('compareOffersBtn');
    if (!btn) return;
    btn.style.display = enabled() ? '' : 'none';
    const n = load().length;
    const lbl = btn.querySelector('span');
    if (lbl) lbl.textContent = isEs()
      ? (n ? `Añadir y comparar (${n}/${MAX})` : 'Comparar con otra oferta')
      : (n ? `Add and compare (${n}/${MAX})` : 'Compare with another offer');
  }

  // Boton: añade la carga actual (si no esta ya) y abre el modal
  function addCurrentAndOpen() {
    const s = snapshot();
    let list = load();
    if (s) {
      const dup = list.some(o => o.origin === s.origin && o.destination === s.destination &&
        Math.round(o.pago) === Math.round(s.pago) && Math.round(o.millas) === Math.round(s.millas));
      if (!dup) {
        if (list.length >= MAX) list = list.slice(1); // sale la mas antigua
        list.push(s);
        save(list);
      }
    }
    openModal();
  }

  function decisionLabel(dec) {
    const es = isEs();
    return ({
      'ACCEPT': es ? '✅ ACEPTAR' : '✅ ACCEPT',
      'ALMOST ACCEPT': es ? '🟡 CASI' : '🟡 ALMOST',
      'EVALUATE': es ? '🟠 EVALÚA' : '🟠 EVALUATE',
      'REJECT': es ? '❌ RECHAZA' : '❌ REJECT'
    })[dec] || dec;
  }

  function el(tag, text, css) {
    const e = document.createElement(tag);
    if (text !== undefined && text !== null) e.textContent = text;
    if (css) e.style.cssText = css;
    return e;
  }

  function closeModal() {
    document.getElementById('compareOffersModal')?.remove();
  }

  function openModal() {
    closeModal();
    const es = isEs();
    const list = load();
    const ov = el('div', null, 'position:fixed;inset:0;z-index:10000;background:rgba(2,6,23,.78);display:flex;align-items:center;justify-content:center;padding:12px;');
    ov.id = 'compareOffersModal';
    ov.addEventListener('click', e => { if (e.target === ov) closeModal(); });
    const box = el('div', null, 'width:100%;max-width:860px;max-height:calc(100dvh - 24px);overflow:auto;background:#0b1220;border:1px solid rgba(34,211,238,.45);border-radius:16px;color:#e5e7eb;font-family:Inter,sans-serif;box-shadow:0 0 40px rgba(34,211,238,.25);');
    ov.appendChild(box);

    const head = el('div', null, 'display:flex;justify-content:space-between;align-items:center;padding:14px 16px;border-bottom:1px solid #1f2937;position:sticky;top:0;background:#0b1220;');
    head.appendChild(el('div', es ? '⚖️ Comparar ofertas' : '⚖️ Compare offers', 'font-weight:800;font-size:18px;'));
    const x = el('button', '✕', 'background:none;border:none;color:#9ca3af;font-size:20px;cursor:pointer;');
    x.onclick = closeModal;
    head.appendChild(x);
    box.appendChild(head);

    const body = el('div', null, 'padding:14px 16px;');
    box.appendChild(body);

    if (list.length < 2) {
      body.appendChild(el('p', es
        ? `Tienes ${list.length} oferta guardada. Cierra esta ventana, calcula otra oferta en la calculadora y pulsa de nuevo "Comparar". Hasta ${MAX} ofertas.`
        : `You have ${list.length} offer saved. Close this window, calculate another offer and press "Compare" again. Up to ${MAX} offers.`,
        'margin:6px 0 12px;line-height:1.5;'));
    }

    if (list.length) {
      const wrap = el('div', null, 'overflow-x:auto;');
      const t = el('table', null, 'width:100%;border-collapse:collapse;font-size:13px;color:#e5e7eb;min-width:' + (100 + list.length * 112) + 'px;');
      const letters = ['A', 'B', 'C'];
      const tr = (label, cells, strong) => {
        const r = el('tr', null, 'border-bottom:1px solid #1f2937;');
        r.appendChild(el('td', label, 'padding:8px 4px;color:#9ca3af;'));
        cells.forEach(c => r.appendChild(el('td', c, 'padding:8px 4px;text-align:center;color:#e5e7eb;' + (strong ? 'font-weight:800;color:#f9fafb;' : ''))));
        t.appendChild(r);
      };
      // Cabecera
      const hr = el('tr');
      hr.appendChild(el('th', ''));
      list.forEach((o, i) => {
        const th = el('th', null, 'padding:8px 6px;text-align:center;vertical-align:top;');
        th.appendChild(el('div', letters[i], 'font-size:18px;font-weight:800;color:#22D3EE;'));
        th.appendChild(el('div', `${o.origin} → ${o.destination}`, 'font-size:12px;font-weight:600;color:#cbd5e1;'));
        const rm = el('button', es ? 'Quitar' : 'Remove', 'margin-top:4px;font-size:11px;line-height:1.2;min-height:0;height:auto;background:none;border:1px solid #374151;color:#9ca3af;border-radius:6px;padding:2px 8px;cursor:pointer;');
        rm.onclick = () => { save(load().filter(z => z.id !== o.id)); openModal(); };
        th.appendChild(rm);
        hr.appendChild(th);
      });
      t.appendChild(hr);

      const h = n => { const hh = Math.floor(n), mm = Math.round((n - hh) * 60); return `${hh}h ${String(mm).padStart(2, '0')}m`; };
      tr(es ? 'Pago' : 'Pay', list.map(o => money(o.pago)));
      tr(es ? 'Millas (con vacías)' : 'Miles (with empty)', list.map(o => Math.round(o.millas).toLocaleString('en-US')));
      tr('RPM', list.map(o => '$' + Number(o.rpm).toFixed(2)));
      tr(es ? 'Gastos' : 'Expenses', list.map(o => money(o.gastos)));
      tr(es ? 'Te deja' : 'Net', list.map(o => money(o.neto)), true);
      tr(es ? 'Tiempo' : 'Time', list.map(o => `${(Math.round(o.dias * 10) / 10)} ${es ? 'días' : 'days'} (${h(o.horas)})`));
      tr(es ? '$ por día' : '$ per day', list.map(o => money(o.porDia)));
      tr(es ? '$ por hora' : '$ per hour', list.map(o => money(o.porHora)), true);
      tr(es ? 'Frente a tu meta' : 'Vs your goal', list.map(o => o.frenteMeta === null ? '—' : (o.frenteMeta >= 0 ? '+' : '') + money(o.frenteMeta)));
      tr(es ? 'Destino' : 'Destination', list.map(o => {
        const parts = [];
        if (o.destinoVsProm !== null) parts.push(`${o.destState} ${o.destinoVsProm >= 0 ? '+' : ''}${Math.round(o.destinoVsProm)}%`);
        if (o.destinoDificil) parts.push(es ? '⚠️ difícil salir' : '⚠️ hard to leave');
        return parts.join(' · ') || o.destState || '—';
      }));
      tr(es ? 'Veredicto' : 'Verdict', list.map(o => decisionLabel(o.decision)), true);
      wrap.appendChild(t);
      body.appendChild(wrap);

      // Resumen: mas dinero, mejor por hora, donde terminas
      if (list.length >= 2) {
        const best = (key) => list.reduce((b, o, i) => (o[key] > list[b][key] ? i : b), 0);
        const iNet = best('neto'), iHora = best('porHora');
        const sorted = list.map(o => o.neto).sort((a, b) => b - a);
        const sum = el('div', null, 'margin-top:14px;padding:12px;border:1px solid #1f2937;border-radius:10px;background:rgba(34,211,238,.06);line-height:1.7;');
        sum.appendChild(el('div', es
          ? `🏆 Más dinero: ${letters[iNet]} (${money(list[iNet].neto)}, +${money(sorted[0] - sorted[1])} sobre la siguiente)`
          : `🏆 Most money: ${letters[iNet]} (${money(list[iNet].neto)}, +${money(sorted[0] - sorted[1])} over the next)`));
        sum.appendChild(el('div', es
          ? `⚡ Mejor por hora: ${letters[iHora]} (${money(list[iHora].porHora)}/h)${iHora !== iNet ? ' — te deja más tiempo para otra carga' : ''}`
          : `⚡ Best per hour: ${letters[iHora]} (${money(list[iHora].porHora)}/h)${iHora !== iNet ? ' — leaves you more time for another load' : ''}`));
        // Cuales cumplen la meta por dia (si la prueba la calcula)
        const conMeta = list.map((o, i) => (o.frenteMeta !== null && o.frenteMeta >= 0) ? letters[i] : null).filter(Boolean);
        if (list.some(o => o.frenteMeta !== null)) {
          sum.appendChild(el('div', es
            ? (conMeta.length ? `🎯 Cumple tu meta por día: ${conMeta.join(', ')}` : '🎯 Ninguna cumple tu meta por día: negocia o busca otra')
            : (conMeta.length ? `🎯 Meets your daily goal: ${conMeta.join(', ')}` : '🎯 None meets your daily goal: negotiate or look for another')));
        }
        list.forEach((o, i) => {
          if (o.destinoDificil) sum.appendChild(el('div', es
            ? `📍 Ojo: ${letters[i]} termina en ${o.destState}, donde según tu historial cuesta salir`
            : `📍 Note: ${letters[i]} ends in ${o.destState}, which your history says is hard to leave`));
        });
        body.appendChild(sum);
      }
    }

    const foot = el('div', null, 'display:flex;gap:8px;justify-content:flex-end;padding:12px 16px;border-top:1px solid #1f2937;');
    if (list.length) {
      const clr = el('button', es ? 'Vaciar' : 'Clear', 'background:none;border:1px solid #374151;color:#9ca3af;border-radius:8px;padding:8px 14px;cursor:pointer;');
      clr.onclick = () => { save([]); openModal(); };
      foot.appendChild(clr);
    }
    const ok = el('button', es ? 'Cerrar' : 'Close', 'background:#22D3EE;color:#06222A;border:none;border-radius:8px;padding:8px 16px;font-weight:700;cursor:pointer;');
    ok.onclick = closeModal;
    foot.appendChild(ok);
    box.appendChild(foot);
    document.body.appendChild(ov);
  }

  try { sessionStorage.removeItem('sls_compare_offers'); } catch (e) { /* nada */ }
  // Limpiar de la calculadora empieza de cero: tambien vacia la comparacion
  window.compareOffersClear = () => { closeModal(); save([]); };
  window.compareOffersList = () => load();
  window.compareOffersSnapshot = snapshot;
  window.compareOffersAdd = addCurrentAndOpen;
  window.compareOffersOpen = openModal;
  document.addEventListener('DOMContentLoaded', updateButton);
  document.addEventListener('languageChanged', updateButton);
  setTimeout(updateButton, 1500);
})();
