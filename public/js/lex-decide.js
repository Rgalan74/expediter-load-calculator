// js/lex-decide.js
// "¿ESPERO O ME MUEVO?" (prueba de fijos por dia, 2026-12-05, decision de Ricardo):
// no es una formula, es razonamiento segun la situacion. Este modulo arma el
// CONTEXTO con los datos reales del conductor para que Lex razone con el:
// dia y hora, costo de cada dia parado, meta por dia, marcador del mes, lo que
// pagan las cargas que SALEN de cada estado, cuanto suele esperar alli, zonas
// dificiles, extras pasados y las ofertas que tiene en la mano.

(function () {
  const isEs = () => (window.i18n?.currentLang || 'en') === 'es';
  const money = n => (n < 0 ? '-$' : '$') + Math.abs(Math.round(Number(n) || 0)).toLocaleString('en-US');
  const r2 = n => (Math.round((Number(n) || 0) * 100) / 100).toFixed(2);

  // Estado del pickup de una oferta ("Miami, FL" -> "FL")
  function offerOriginState(o) {
    if (!o) return '';
    if (o.originState) return o.originState;
    const s = String(o.origin || '');
    const m = s.match(/,\s*([A-Z]{2})\b/);
    if (m) return m[1];
    return typeof window.getStateCode === 'function' ? (window.getStateCode(s) || '') : '';
  }
  window.offerOriginState = offerOriginState;

  // Lo que el historial dice de un estado como punto de SALIDA
  function stateOutlook(st) {
    const es = isEs();
    if (!st) return es ? '  (estado desconocido)' : '  (unknown state)';
    const ex = window._userExitStats || {};
    const out = ex.byState?.[st];
    const wait = ex.waitByState?.[st];
    const cpm = typeof window.getActiveCpmInfo === 'function' ? window.getActiveCpmInfo().cpm : 0;
    const trap = typeof window.userTrapInfo === 'function' ? window.userTrapInfo(st, cpm) : null;
    const extras = typeof window.userDestExtras === 'function' ? window.userDestExtras(st, st) : null;
    const lines = [];
    if (out && out.loads > 0) {
      lines.push(es
        ? `  - Cargas que SALEN de ${st} (tu historial 12 meses): ${out.loads}, RPM promedio $${r2(out.avgRPM)}/mi, ${Math.round(out.avgMiles)} mi de promedio`
        : `  - Loads LEAVING ${st} (your 12-month history): ${out.loads}, avg RPM $${r2(out.avgRPM)}/mi, avg ${Math.round(out.avgMiles)} mi`);
    } else {
      lines.push(es ? `  - Sin cargas tuyas saliendo de ${st} todavía` : `  - No loads of yours leaving ${st} yet`);
    }
    if (wait && wait.n > 0) {
      lines.push(es
        ? `  - Espera típica en ${st} hasta la siguiente carga: ${(Math.round(wait.avgDays * 10) / 10)} días (${wait.n} veces)`
        : `  - Typical wait in ${st} until the next load: ${(Math.round(wait.avgDays * 10) / 10)} days (${wait.n} times)`);
    }
    if (trap) lines.push(es ? `  - ⚠️ Zona difícil de salir para ti (paga por debajo de tu costo o de tu promedio)` : `  - ⚠️ Hard zone to leave for you (pays below your cost or average)`);
    if (extras) {
      lines.push(es
        ? `  - Extras al entregar allí: ${extras.count} vez/veces${extras.avgHours ? `, ${(Math.round(extras.avgHours * 10) / 10)} h perdidas de promedio` : ''}`
        : `  - Extras when delivering there: ${extras.count} time(s)${extras.avgHours ? `, ${(Math.round(extras.avgHours * 10) / 10)} h lost on average` : ''}`);
    }
    return lines.join('\n');
  }

  // opts: { currentState, waitingDays, offers: [ {origin, destination, destState, pago, millas, neto, dias, porDia, frenteMeta} ], extra }
  async function buildWaitOrMoveContext(opts = {}) {
    const es = isEs();
    const now = new Date();
    const dias = es ? ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'] : ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
    const weekend = now.getDay() === 0 || now.getDay() === 6 || (now.getDay() === 5 && now.getHours() >= 14);
    const last = window._userLastLoad;
    // Donde esta (decision de Ricardo, 2026-12-05): lo que diga el conductor; si no,
    // el ORIGEN (pickup) de sus ofertas; solo sin ofertas, el destino de la ultima
    // carga (puede haberse movido vacio desde entonces).
    const pickupState = (Array.isArray(opts.offers) ? opts.offers : []).map(o => offerOriginState(o)).find(Boolean) || '';
    const current = opts.currentState || pickupState || last?.destinationState || '';
    const currentSrc = opts.currentState ? 'user' : pickupState ? 'pickup' : (last?.destinationState ? 'last' : '');
    const fixedMonthly = typeof window.configFixedMonthly === 'function' ? window.configFixedMonthly() : 0;
    const perDay = fixedMonthly > 0 ? fixedMonthly / 30 : 0;
    const goal = typeof window.dailyProfitGoal === 'function' ? window.dailyProfitGoal() : 0;
    let tracker = '';
    try {
      if (typeof window.computeMonthTracker === 'function') tracker = window.monthTrackerText(await window.computeMonthTracker(), es).replace(/\*\*/g, '');
    } catch (e) { /* opcional */ }

    const L = [];
    L.push(es ? 'SITUACIÓN: ¿ESPERAR AQUÍ O MOVERSE CON UNA CARGA?' : 'SITUATION: WAIT HERE OR MOVE WITH A LOAD?');
    L.push(es
      ? `- Ahora: ${dias[now.getDay()]} ${now.toLocaleDateString('es')} ${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}${weekend ? ' (fin de semana: menos cargas)' : ''}`
      : `- Now: ${dias[now.getDay()]} ${now.toLocaleDateString('en-US')} ${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}${weekend ? ' (weekend: fewer loads)' : ''}`);
    L.push(es
      ? `- Dónde está: ${current || 'no lo sé'}${currentSrc === 'pickup' ? ' (origen/pickup de sus ofertas)' : currentSrc === 'last' ? ` (destino de su última carga, ${last.destination}, ${last.date}; puede haberse movido desde entonces)` : ''}`
      : `- Where: ${current || 'unknown'}${currentSrc === 'pickup' ? ' (origin/pickup of the offers)' : currentSrc === 'last' ? ` (destination of last load, ${last.destination}, ${last.date}; may have moved since)` : ''}`);
    if (opts.waitingDays) L.push(es ? `- Lleva esperando: ${opts.waitingDays} días` : `- Waiting so far: ${opts.waitingDays} days`);
    if (perDay > 0) L.push(es ? `- Cada día parado le cuesta ${money(perDay)} de fijos (${money(fixedMonthly)}/mes ÷ 30)` : `- Each idle day costs ${money(perDay)} in fixed costs (${money(fixedMonthly)}/mo ÷ 30)`);
    if (goal > 0) L.push(es ? `- Su meta de ganancia: ${money(goal)} por día de carga` : `- Profit goal: ${money(goal)} per load day`);
    if (tracker) L.push(`- ${tracker}`);
    L.push(es ? `\nDONDE ESTÁ (${current || '?'}):` : `\nWHERE THEY ARE (${current || '?'}):`);
    L.push(stateOutlook(current));

    const offers = Array.isArray(opts.offers) ? opts.offers : [];
    if (offers.length) {
      L.push(es ? '\nOFERTAS QUE TIENE (cifras del panel de la app, NO las recalcules):' : '\nOFFERS IN HAND (app panel figures, do NOT recompute):');
      offers.forEach((o, i) => {
        const letter = 'ABC'[i] || String(i + 1);
        L.push(es
          ? `${letter}) ${o.origin} → ${o.destination}: paga ${money(o.pago)}, ${Math.round(o.millas)} mi, le deja ${money(o.neto)} en ${(Math.round((o.dias || 0) * 10) / 10)} días (~${money(o.porDia)}/día)${o.frenteMeta !== null && o.frenteMeta !== undefined ? `, frente a su meta ${o.frenteMeta >= 0 ? '+' : ''}${money(o.frenteMeta)}` : ''}`
          : `${letter}) ${o.origin} → ${o.destination}: pays ${money(o.pago)}, ${Math.round(o.millas)} mi, nets ${money(o.neto)} in ${(Math.round((o.dias || 0) * 10) / 10)} days (~${money(o.porDia)}/day)${o.frenteMeta !== null && o.frenteMeta !== undefined ? `, vs goal ${o.frenteMeta >= 0 ? '+' : ''}${money(o.frenteMeta)}` : ''}`);
        L.push(es ? `   Si la toma, termina en ${o.destState || '?'}:` : `   If taken, ends in ${o.destState || '?'}:`);
        L.push(stateOutlook(o.destState).replace(/^ {2}/gm, '     '));
      });
    } else {
      L.push(es ? '\nNo tiene ofertas concretas todavía.' : '\nNo concrete offers yet.');
    }
    if (opts.extra) L.push(es ? `\nLo que cuenta el conductor: "${opts.extra}"` : `\nWhat the driver says: "${opts.extra}"`);

    L.push(es
      ? `\nACLARACIONES:
- Los datos de "SALEN de" son de cargas que salen de ese estado (lo que importa para la siguiente carga). No los confundas con los "mejores/peores estados" del perfil, que son el RPM al LLEGAR a un estado.
- El RPM promedio del conductor NO es una meta. Su meta es la ganancia por día de carga indicada arriba.
- Aquí no repitas el veredicto del panel: tu recomendación es ESPERAR o TOMAR una oferta (A, B…).

CÓMO RESPONDER: razona como un expediter con experiencia, no como una fórmula, usando las cifras de arriba. Máximo 120 palabras, exactamente con este formato:
**Esperar:** lo que le cuesta (días × costo por día) y qué tan probable es conseguir algo mejor aquí.
**Tomar [letra]:** lo que deja y cómo queda posicionado para la siguiente carga (una línea por oferta).
**Yo haría:** la decisión en una frase y el motivo principal.
**Si esperas, no bajes de:** $X (o "no aplica").`
      : `\nCLARIFICATIONS:
- "LEAVING" data are loads that leave that state (what matters for the next load). Do not confuse them with the profile's "best/worst states", which are RPM when ARRIVING in a state.
- The driver's average RPM is NOT a goal. The goal is the profit per load day shown above.
- Do not repeat the panel verdict here: your recommendation is WAIT or TAKE an offer (A, B…).

HOW TO ANSWER: reason like an experienced expediter, not a formula, using the figures above. Maximum 120 words, exactly in this format:
**Wait:** what it costs (days × cost per day) and how likely something better shows up here.
**Take [letter]:** what it nets and how well positioned it leaves them for the next load (one line per offer).
**I would:** the decision in one sentence and the main reason.
**If you wait, don't go below:** $X (or "n/a").`);
    return L.join('\n');
  }

  window.buildWaitOrMoveContext = buildWaitOrMoveContext;
})();
