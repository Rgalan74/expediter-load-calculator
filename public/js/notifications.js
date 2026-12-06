// js/notifications.js
// CAMPANITA DE AVISOS (prueba ?fijosDia=1, 2026-12-06, recomendacion aceptada por Ricardo).
// Junta en un solo lugar los avisos que antes solo se veian al abrir Lex:
//   💵 Pago vencido por compania (cargas sin pagar con fecha esperada ya pasada)
//   📅 Como vas en el mes (fijos cubiertos / vas atrasado)  — usa month-tracker.js
//   🚐 Sin cargas en 2 dias        — alerta del servidor (lexDailyAlerts)
//   📉 Bajo tu RPM de la semana    — alerta del servidor (lexDailyAlerts)
//   🔧 Mi garaje (aceite, seguro...) — garage.js
// Lo leido se guarda por usuario en localStorage; las alertas del servidor se
// marcan leidas en Firestore (como hace Lex). Solo lee: indice (userId, date ASC).

(function () {
  const es = () => ((window.i18n && window.i18n.currentLang) || localStorage.getItem('app_language') || 'es') === 'es';
  const money = n => '$' + Math.round(Number(n) || 0).toLocaleString('en-US');
  const isoDay = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const dayNum = s => { const m = String(s || '').match(/^(\d{4})-(\d{2})-(\d{2})/); return m ? Date.UTC(+m[1], +m[2] - 1, +m[3]) / 86400000 : NaN; };
  const PAYMENT_TERM_DAYS = 15; // igual que calculator.js / finances-data.js

  let items = [];          // avisos actuales
  let serverDoc = null;    // { items } de alerts/{uid}

  function enabled() {
    return typeof window.fixedPerDayEnabled === 'function' && window.fixedPerDayEnabled();
  }
  function readKey() { return 'sls_bell_read_' + (window.currentUser?.uid || 'x'); }
  function readSet() {
    try { return new Set(JSON.parse(localStorage.getItem(readKey()) || '[]')); } catch (e) { return new Set(); }
  }
  function saveRead(set) {
    try { localStorage.setItem(readKey(), JSON.stringify([...set].slice(-300))); } catch (e) { /* sin storage */ }
  }

  // ---- Fuentes de avisos ----
  async function overdueAlerts(uid) {
    const since = isoDay(new Date(Date.now() - 180 * 86400000));
    const snap = await firebase.firestore().collection('loads')
      .where('userId', '==', uid).where('date', '>=', since).get();
    const today = dayNum(isoDay(new Date()));
    // Solo para quien usa Cuentas: si nunca marco una carga como pagada, todas
    // sus cargas viejas saldrian "vencidas" y el aviso no tendria sentido.
    let usesAccounts = false;
    snap.forEach(doc => { const l = doc.data(); if (l.paymentStatus === 'paid' || l.actualPaymentDate) usesAccounts = true; });
    if (!usesAccounts) return [];
    const byCo = {};
    snap.forEach(doc => {
      const l = doc.data();
      if (l.paymentStatus === 'paid' || l.actualPaymentDate) return;
      const amt = Number(l.totalCharge) || 0;
      if (amt <= 0) return;
      const due = l.expectedPaymentDate ? dayNum(l.expectedPaymentDate) : dayNum(l.date) + PAYMENT_TERM_DAYS;
      if (!Number.isFinite(due) || today - due <= 0) return;
      const co = String(l.companyName || '').trim() || (es() ? 'Sin compañía' : 'No company');
      const c = byCo[co] || (byCo[co] = { amt: 0, n: 0, maxDays: 0 });
      c.amt += amt; c.n++; c.maxDays = Math.max(c.maxDays, today - due);
    });
    return Object.entries(byCo).sort(([, a], [, b]) => b.amt - a.amt).map(([co, c]) => ({
      id: `overdue_${co}_${c.n}_${Math.round(c.amt)}`,
      icon: '💵',
      title: es() ? `Pago vencido: ${co}` : `Overdue payment: ${co}`,
      text: es()
        ? `${money(c.amt)} sin pagar (${c.n} ${c.n === 1 ? 'carga' : 'cargas'}, hasta ${c.maxDays} ${c.maxDays === 1 ? 'día' : 'días'} de atraso).`
        : `${money(c.amt)} unpaid (${c.n} ${c.n === 1 ? 'load' : 'loads'}, up to ${c.maxDays} ${c.maxDays === 1 ? 'day' : 'days'} late).`,
      action: 'accounts', sort: 1
    }));
  }

  async function monthAlerts() {
    if (typeof window.computeMonthTracker !== 'function') return [];
    const t = await window.computeMonthTracker();
    if (!t || !t.ok) return [];
    const ym = isoDay(new Date()).slice(0, 7);
    if (t.faltan <= 0) {
      return [{
        id: `month_covered_${ym}`, icon: '🎉',
        title: es() ? `Fijos de ${t.mes} cubiertos` : `${t.mes} fixed costs covered`,
        text: es() ? `Ya cubriste ${money(t.fixedMonthly)} de fijos. Desde aquí, lo que dejen las cargas es ganancia limpia.`
          : `You covered ${money(t.fixedMonthly)} in fixed costs. From here, what loads leave is net profit.`,
        action: 'finances', sort: 2
      }];
    }
    // Atrasado: lo cubierto va por debajo de lo que deberia llevar a esta altura del mes
    const pace = t.dia / t.daysInMonth;
    const covered = t.cubiertos / t.fixedMonthly;
    if (t.dia >= 7 && covered < pace - 0.15) {
      const week = Math.ceil(t.dia / 7);
      return [{
        id: `month_behind_${ym}_w${week}`, icon: '📅',
        title: es() ? `Vas atrasado en ${t.mes}` : `Behind in ${t.mes}`,
        text: es() ? `Día ${t.dia} de ${t.daysInMonth}: llevas ${money(t.cubiertos)} de ${money(t.fixedMonthly)} en fijos (${Math.round(covered * 100)}%). Faltan ${money(t.faltan)}.`
          : `Day ${t.dia} of ${t.daysInMonth}: ${money(t.cubiertos)} of ${money(t.fixedMonthly)} fixed covered (${Math.round(covered * 100)}%). ${money(t.faltan)} left.`,
        action: 'finances', sort: 2
      }];
    }
    return [];
  }

  async function serverAlerts(uid) {
    const snap = await firebase.firestore().collection('alerts').doc(uid).get();
    serverDoc = snap.exists ? (snap.data() || {}) : null;
    const list = (serverDoc?.items || []).filter(a => !a.read);
    return list.map(a => {
      if (a.type === 'no_loads') return {
        id: 'srv_' + a.id, srvId: a.id, icon: '🚐',
        title: es() ? 'Sin cargas en 2 días' : 'No loads in 2 days',
        text: es() ? 'Llevas más de 2 días sin registrar una carga. Si estás esperando, Lex te ayuda a decidir si esperar o moverte.'
          : 'No load logged in over 2 days. If you are waiting, Lex can help you decide whether to wait or move.',
        action: 'waitmove', sort: 3
      };
      if (a.type === 'rpm_drop') return {
        id: 'srv_' + a.id, srvId: a.id, icon: '📉',
        title: es() ? `Tu RPM bajó ${a.dropPct}%` : `Your RPM dropped ${a.dropPct}%`,
        text: es() ? `Esta semana $${a.avgThisWeek}/mi contra $${a.avgLastWeek}/mi la semana pasada.`
          : `This week $${a.avgThisWeek}/mi vs $${a.avgLastWeek}/mi last week.`,
        action: 'zones', sort: 4
      };
      return null;
    }).filter(Boolean);
  }

  async function refresh() {
    const uid = window.currentUser?.uid;
    if (!uid || !enabled() || !window.firebase?.firestore) return;
    const parts = await Promise.all([
      overdueAlerts(uid).catch(() => []),
      monthAlerts().catch(() => []),
      serverAlerts(uid).catch(() => []),
      (typeof window.garageAlerts === 'function' ? window.garageAlerts() : Promise.resolve([])).catch(() => [])
    ]);
    items = parts.flat().sort((a, b) => a.sort - b.sort);
    render();
  }

  // ---- Interfaz ----
  const css = `
    #slsBellBtn{position:relative;background:transparent;border:0;color:#cbd5e1;width:36px;height:36px;border-radius:6px;
      display:flex;align-items:center;justify-content:center;cursor:pointer;font-size:18px;line-height:1}
    #slsBellBtn:hover{background:rgba(255,255,255,.08);color:#fff}
    #slsBellBadge{position:absolute;top:2px;right:2px;min-width:17px;height:17px;padding:0 4px;border-radius:9px;background:#22d3ee;
      color:#04121f;font:700 11px/17px Inter,system-ui,sans-serif;text-align:center}
    #slsBellPanel{position:fixed;z-index:9500;top:64px;right:12px;width:min(380px,calc(100vw - 24px));max-height:70vh;overflow:auto;
      background:#0b1a33;border:1px solid rgba(34,211,238,.45);border-radius:12px;box-shadow:0 14px 40px rgba(0,0,0,.5);
      color:#e2e8f0;font:400 14px/1.4 Inter,system-ui,sans-serif}
    @media (min-width:1024px){#slsBellPanel{top:auto;right:auto;bottom:70px;left:244px}}
    #slsBellPanel .hd{display:flex;justify-content:space-between;align-items:center;padding:12px 14px;border-bottom:1px solid rgba(148,163,184,.2);font-weight:700}
    #slsBellPanel .hd button{background:transparent;border:0;color:#94a3b8;font-size:20px;cursor:pointer;line-height:1}
    #slsBellPanel .it{display:flex;gap:10px;padding:12px 14px;border-bottom:1px solid rgba(148,163,184,.12);cursor:pointer}
    #slsBellPanel .it:hover{background:rgba(34,211,238,.06)}
    #slsBellPanel .it.new{box-shadow:inset 3px 0 0 #22d3ee}
    #slsBellPanel .ic{font-size:20px;line-height:1.2}
    #slsBellPanel .tt{font-weight:700;color:#f1f5f9}
    #slsBellPanel .tx{color:#cbd5e1;font-size:13px;margin-top:2px}
    #slsBellPanel .empty{padding:22px 14px;text-align:center;color:#94a3b8}
    #slsBellPanel .ft{padding:8px 14px;font-size:11px;color:#64748b}`;

  function ensureButton() {
    if (document.getElementById('slsBellBtn')) return true;
    const lang = document.getElementById('langToggle');
    const host = lang ? lang.parentElement : null;
    if (!host) return false;
    if (!document.getElementById('slsBellCss')) {
      const st = document.createElement('style'); st.id = 'slsBellCss'; st.textContent = css; document.head.appendChild(st);
    }
    const b = document.createElement('button');
    b.id = 'slsBellBtn';
    b.type = 'button';
    b.setAttribute('aria-label', es() ? 'Avisos' : 'Notifications');
    b.title = es() ? 'Avisos' : 'Notifications';
    b.innerHTML = '<span aria-hidden="true">🔔</span><span id="slsBellBadge" hidden></span>';
    b.onclick = e => { e.stopPropagation(); togglePanel(); };
    host.insertBefore(b, host.firstChild);
    return true;
  }

  function unreadCount() {
    const read = readSet();
    return items.filter(i => !read.has(i.id)).length;
  }

  function render() {
    if (!ensureButton()) return;
    const n = unreadCount();
    const badge = document.getElementById('slsBellBadge');
    if (badge) { badge.hidden = n === 0; badge.textContent = n > 9 ? '9+' : String(n); }
    if (document.getElementById('slsBellPanel')) fillPanel();
  }

  function fillPanel() {
    const p = document.getElementById('slsBellPanel');
    if (!p) return;
    const read = readSet();
    const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
    p.innerHTML = `<div class="hd"><span>🔔 ${es() ? 'Avisos' : 'Notifications'}</span><button type="button" aria-label="${es() ? 'Cerrar' : 'Close'}">×</button></div>` +
      (items.length ? items.map((i, k) => `<div class="it${read.has(i.id) ? '' : ' new'}" data-k="${k}"><div class="ic">${i.icon}</div><div><div class="tt">${esc(i.title)}</div><div class="tx">${esc(i.text)}</div></div></div>`).join('')
        : `<div class="empty">${es() ? 'Todo en orden. No hay avisos.' : 'All good. No notifications.'}</div>`) +
      `<div class="ft">${es() ? 'Toca un aviso para ir a donde se resuelve.' : 'Tap a notification to go where it is handled.'}</div>`;
    p.querySelector('.hd button').onclick = closePanel;
    p.querySelectorAll('.it').forEach(el => { el.onclick = () => go(items[Number(el.dataset.k)]); });
  }

  function markAllRead() {
    const read = readSet();
    items.forEach(i => read.add(i.id));
    saveRead(read);
    // Alertas del servidor: marcarlas leidas (igual que Lex)
    const uid = window.currentUser?.uid;
    const srv = new Set(items.filter(i => i.srvId).map(i => i.srvId));
    if (uid && serverDoc && srv.size) {
      const updated = (serverDoc.items || []).map(a => srv.has(a.id) ? { ...a, read: true } : a);
      serverDoc.items = updated;
      firebase.firestore().collection('alerts').doc(uid).update({ items: updated }).catch(() => {});
    }
  }

  function togglePanel() {
    if (document.getElementById('slsBellPanel')) { closePanel(); return; }
    const p = document.createElement('div');
    p.id = 'slsBellPanel';
    p.setAttribute('role', 'dialog');
    p.onclick = e => e.stopPropagation();
    document.body.appendChild(p);
    fillPanel();
    // Abrir = visto: el numero se apaga, los nuevos siguen marcados mientras el panel esta abierto
    markAllRead();
    const badge = document.getElementById('slsBellBadge');
    if (badge) badge.hidden = true;
    setTimeout(() => document.addEventListener('click', closePanel, { once: true }), 0);
  }

  function closePanel() {
    const p = document.getElementById('slsBellPanel');
    if (p) p.remove();
  }

  function clickTab(tab) {
    const b = document.querySelector(`.tab-link[data-tab='${tab}']`);
    if (b) b.click(); else if (typeof window.openTab === 'function') window.openTab(tab);
  }

  function go(item) {
    closePanel();
    if (!item) return;
    if (item.action === 'accounts') {
      clickTab('finances');
      setTimeout(() => document.querySelector(".fin-subtab[data-subtab='accounts']")?.click(), 600);
    } else if (item.action === 'finances') {
      clickTab('finances');
      setTimeout(() => document.querySelector(".fin-subtab[data-subtab='summary']")?.click(), 600);
    } else if (item.action === 'garage') {
      if (typeof window.garageOpen === 'function') window.garageOpen(); else clickTab('settings');
    } else if (item.action === 'zones') {
      clickTab('zones');
    } else if (item.action === 'waitmove') {
      // Igual que Zonas: abrir Lex y lanzar "¿Espero o me muevo?"
      if (typeof window.openLexChatModal === 'function') {
        window.openLexChatModal();
        setTimeout(() => { if (typeof window.lexWaitOrMoveStart === 'function') window.lexWaitOrMoveStart(); }, 900);
      } else clickTab('calculator');
    }
  }

  // ---- Arranque: cuando haya usuario; refresca cada 30 min y al volver a la app ----
  let started = false;
  function start() {
    if (started) return;
    let tries = 0;
    const wait = setInterval(() => {
      tries++;
      if (window.currentUser?.uid && window.firebase?.firestore) {
        clearInterval(wait);
        if (!enabled()) return;
        started = true;
        setTimeout(refresh, 3000);
        setInterval(refresh, 30 * 60 * 1000);
        document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') refresh(); });
      } else if (tries > 120) clearInterval(wait);
    }, 1000);
  }

  window.slsBellRefresh = refresh;
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
})();
