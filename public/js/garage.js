// js/garage.js
// MI GARAJE (prueba ?fijosDia=1, 2026-12-06, diseno aprobado por Ricardo).
// Recordatorios del vehiculo, en Configuracion:
//   - Por millas (aceite, llantas...): suma las millas de las cargas registradas
//     desde el ultimo servicio. Aviso al 90% y al 100%. Es aproximado: los viajes
//     sin carga registrada no cuentan.
//   - Por fecha (seguro, registro...): aviso 30 y 7 dias antes, y si ya vencio.
// "Hecho" reinicia el conteo y ofrece registrar el gasto en Finanzas.
// Se guarda en users/{uid}.garage. Los avisos salen en la campanita (notifications.js).

(function () {
  const es = () => ((window.i18n && window.i18n.currentLang) || localStorage.getItem('app_language') || 'es') === 'es';
  const isoDay = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const today = () => isoDay(new Date());
  const dayNum = s => { const m = String(s || '').match(/^(\d{4})-(\d{2})-(\d{2})/); return m ? Date.UTC(+m[1], +m[2] - 1, +m[3]) / 86400000 : NaN; };
  const fmtMi = n => Math.round(Number(n) || 0).toLocaleString('en-US');
  const fmtDate = s => {
    const m = String(s || '').match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (!m) return '';
    const mes = es() ? ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic']
      : ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    return es() ? `${+m[3]} ${mes[+m[2] - 1]} ${m[1]}` : `${mes[+m[2] - 1]} ${+m[3]}, ${m[1]}`;
  };
  const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  function enabled() {
    return typeof window.fixedPerDayEnabled === 'function' && window.fixedPerDayEnabled();
  }

  // Lista de ejemplo (sin fechas: no avisa hasta que el usuario las ponga)
  function defaults() {
    return [
      { id: 'oil', icon: '🛢️', name: es() ? 'Cambio de aceite' : 'Oil change', kind: 'miles', every: 5000, lastDate: '', expType: 'maintenance' },
      { id: 'tires', icon: '🛞', name: es() ? 'Rotación de llantas' : 'Tire rotation', kind: 'miles', every: 7500, lastDate: '', expType: 'maintenance' },
      { id: 'insurance', icon: '🛡️', name: es() ? 'Renovación del seguro' : 'Insurance renewal', kind: 'date', due: '', expType: 'insurance' },
      { id: 'registration', icon: '📄', name: es() ? 'Registro / placas' : 'Registration / plates', kind: 'date', due: '', expType: 'permits' }
    ];
  }

  function getItems() {
    const g = window.currentUser?.profileData?.garage;
    return Array.isArray(g?.items) ? g.items.map(i => ({ ...i })) : defaults();
  }

  async function saveItems(items) {
    const uid = window.currentUser?.uid;
    if (!uid) return;
    window.currentUser.profileData = { ...(window.currentUser.profileData || {}), garage: { items } };
    await firebase.firestore().collection('users').doc(uid).set({ garage: { items } }, { merge: true });
    if (typeof window.slsBellRefresh === 'function') window.slsBellRefresh();
  }

  // Millas de las cargas registradas desde una fecha (incluida). Indice (userId, date ASC).
  const _milesCache = {};
  async function milesSince(date) {
    const uid = window.currentUser?.uid;
    if (!uid || !date) return 0;
    const key = uid + '|' + date;
    const c = _milesCache[key];
    if (c && Date.now() - c.t < 5 * 60 * 1000) return c.v;
    const snap = await firebase.firestore().collection('loads').where('userId', '==', uid).where('date', '>=', date).get();
    let v = 0;
    snap.forEach(d => { v += Number(d.data().totalMiles) || 0; });
    _milesCache[key] = { v, t: Date.now() };
    return v;
  }

  // Estado de cada recordatorio: level = 'off' (sin datos) | 'ok' | 'soon' | 'due'
  async function statusOf(item) {
    if (item.kind === 'miles') {
      if (!item.lastDate || !(Number(item.every) > 0)) return { level: 'off' };
      const used = await milesSince(item.lastDate);
      const every = Number(item.every);
      const pct = used / every;
      return { level: pct >= 1 ? 'due' : pct >= 0.9 ? 'soon' : 'ok', used, left: every - used, pct };
    }
    if (!item.due) return { level: 'off' };
    const days = dayNum(item.due) - dayNum(today());
    return { level: days < 0 ? 'expired' : days <= 7 ? 'due' : days <= 30 ? 'soon' : 'ok', days };
  }

  function statusText(item, st) {
    const E = es();
    if (st.level === 'off') return item.kind === 'miles'
      ? (E ? 'Pon la fecha del último servicio para empezar a contar.' : 'Set the last service date to start counting.')
      : (E ? 'Pon la fecha de vencimiento.' : 'Set the expiration date.');
    if (item.kind === 'miles') {
      const base = E ? `${fmtMi(st.used)} de ${fmtMi(item.every)} mi desde el ${fmtDate(item.lastDate)}`
        : `${fmtMi(st.used)} of ${fmtMi(item.every)} mi since ${fmtDate(item.lastDate)}`;
      if (st.level === 'due') return base + (E ? ' · ya toca' : ' · due now');
      return base + (E ? ` · faltan ~${fmtMi(st.left)} mi` : ` · ~${fmtMi(st.left)} mi left`);
    }
    if (st.level === 'expired') return E ? `Venció el ${fmtDate(item.due)}` : `Expired on ${fmtDate(item.due)}`;
    return E ? `Vence el ${fmtDate(item.due)} · faltan ${st.days} ${st.days === 1 ? 'día' : 'días'}`
      : `Expires ${fmtDate(item.due)} · ${st.days} ${st.days === 1 ? 'day' : 'days'} left`;
  }

  // ---- Avisos para la campanita ----
  async function garageAlerts() {
    if (!enabled()) return [];
    const out = [];
    for (const item of getItems()) {
      const st = await statusOf(item).catch(() => ({ level: 'off' }));
      if (!['soon', 'due', 'expired'].includes(st.level)) continue;
      const E = es();
      let title;
      if (item.kind === 'miles') title = st.level === 'due' ? (E ? `Ya toca: ${item.name}` : `Due now: ${item.name}`) : (E ? `Pronto: ${item.name}` : `Coming up: ${item.name}`);
      else title = st.level === 'expired' ? (E ? `Vencido: ${item.name}` : `Expired: ${item.name}`) : (E ? `Por vencer: ${item.name}` : `Expiring: ${item.name}`);
      // El id cambia con el nivel, asi avisa de nuevo al pasar de "pronto" a "ya toca"
      out.push({
        id: `garage_${item.id}_${st.level}_${item.kind === 'miles' ? item.lastDate : item.due}`,
        icon: item.icon || '🔧', title, text: statusText(item, st) + (item.kind === 'miles' ? (E ? ' (aprox., según tus cargas)' : ' (approx., from your loads)') : ''),
        action: 'garage', sort: 5
      });
    }
    return out;
  }

  // ---- Interfaz en Configuracion ----
  const css = `
    #garageCard .g-row{display:flex;gap:12px;align-items:flex-start;padding:12px 0;border-bottom:1px solid rgba(148,163,184,.15)}
    #garageCard .g-row:last-of-type{border-bottom:0}
    #garageCard .g-ic{font-size:22px;line-height:1.2;width:28px;text-align:center}
    #garageCard .g-main{flex:1;min-width:0;text-align:left}
    #garageCard .g-name{font-weight:700}
    #garageCard .g-st{font-size:13px;opacity:.85;margin-top:2px}
    #garageCard .g-bar{height:6px;border-radius:3px;background:rgba(148,163,184,.2);margin-top:6px;overflow:hidden}
    #garageCard .g-bar > div{height:100%;border-radius:3px}
    #garageCard .g-btns{display:flex;gap:6px;flex-wrap:wrap;justify-content:flex-end}
    #garageCard button.g-b{min-height:36px;padding:0 10px;border-radius:8px;border:1px solid rgba(148,163,184,.35);background:transparent;color:inherit;cursor:pointer;font-size:13px}
    #garageCard button.g-done{border-color:rgba(34,211,238,.6);color:#22d3ee;font-weight:700}
    #garageCard .g-form{display:grid;gap:8px;margin-top:10px;padding:12px;border:1px solid rgba(34,211,238,.35);border-radius:10px}
    #garageCard .g-form label{font-size:12px;opacity:.8}
    #garageCard .g-form input,#garageCard .g-form select{width:100%;padding:8px 10px;border-radius:8px}
    #garageCard .g-note{font-size:12px;opacity:.7;margin-top:10px}
    #garageCard .g-offer{margin-top:8px;padding:10px;border-radius:8px;background:rgba(34,211,238,.08);font-size:13px;display:flex;gap:8px;align-items:center;flex-wrap:wrap}`;

  const color = l => l === 'due' || l === 'expired' ? '#ef4444' : l === 'soon' ? '#facc15' : '#22c55e';
  let editing = null;   // id en edicion, 'new' para uno nuevo
  let offer = null;     // { id } recien marcado "Hecho": ofrecer registrar gasto

  function ensureCard() {
    const settings = document.getElementById('settings');
    if (!settings) return null;
    let card = document.getElementById('garageCard');
    if (card) return card;
    if (!document.getElementById('garageCss')) {
      const st = document.createElement('style'); st.id = 'garageCss'; st.textContent = css; document.head.appendChild(st);
    }
    card = document.createElement('div');
    card.id = 'garageCard';
    card.className = 'card-section';
    // Con pestanas: en Vehiculo, antes de Herramientas
    const vehPanel = settings.querySelector('.settings-panel[data-panel="vehicle"]');
    if (vehPanel) {
      vehPanel.insertBefore(card, vehPanel.lastElementChild);
      return card;
    }
    // Antes de los botones de Guardar (ultimo card-section de Configuracion)
    const sections = settings.querySelectorAll('.card-section');
    const last = sections[sections.length - 1];
    if (last && last.parentElement) last.parentElement.insertBefore(card, last);
    else settings.appendChild(card);
    return card;
  }

  function formHTML(item) {
    const E = es();
    const isNew = !item;
    const it = item || { kind: 'miles', every: 5000, name: '', lastDate: today(), due: '' };
    return `<div class="g-form" data-form="${isNew ? 'new' : esc(it.id)}">
      <div><label>${E ? 'Nombre' : 'Name'}</label><input data-f="name" type="text" maxlength="40" value="${esc(it.name)}" placeholder="${E ? 'Ej. Filtro de aire' : 'e.g. Air filter'}"></div>
      <div><label>${E ? 'Tipo' : 'Type'}</label><select data-f="kind">
        <option value="miles"${it.kind === 'miles' ? ' selected' : ''}>${E ? 'Por millas' : 'By miles'}</option>
        <option value="date"${it.kind === 'date' ? ' selected' : ''}>${E ? 'Por fecha de vencimiento' : 'By expiration date'}</option></select></div>
      <div data-show="miles"${it.kind === 'miles' ? '' : ' hidden'}><label>${E ? 'Cada cuántas millas' : 'Every how many miles'}</label><input data-f="every" type="number" min="100" step="100" value="${esc(it.every || '')}"></div>
      <div data-show="miles"${it.kind === 'miles' ? '' : ' hidden'}><label>${E ? 'Fecha del último servicio' : 'Last service date'}</label><input data-f="lastDate" type="date" value="${esc(it.lastDate || '')}"></div>
      <div data-show="date"${it.kind === 'date' ? '' : ' hidden'}><label>${E ? 'Fecha de vencimiento' : 'Expiration date'}</label><input data-f="due" type="date" value="${esc(it.due || '')}"></div>
      <div class="g-btns" style="justify-content:flex-start">
        <button type="button" class="g-b g-done sls-btn sls-btn-primary sls-btn-sm" data-act="save">${E ? 'Guardar' : 'Save'}</button>
        <button type="button" class="g-b sls-btn sls-btn-outline sls-btn-sm" data-act="cancel">${E ? 'Cancelar' : 'Cancel'}</button>
      </div></div>`;
  }

  async function render() {
    const card = ensureCard();
    if (!card) return;
    if (!enabled()) { card.hidden = true; return; }
    card.hidden = false;
    const E = es();
    const items = getItems();
    const sts = await Promise.all(items.map(i => statusOf(i).catch(() => ({ level: 'off' }))));
    card.innerHTML = `
      <h3 class="text-lg font-semibold mb-1">🚐 ${E ? 'Mi garaje' : 'My garage'}</h3>
      <p class="text-sm" style="opacity:.75;margin-bottom:6px">${E ? 'Recordatorios de tu vehículo. Los avisos salen en la 🔔.' : 'Reminders for your vehicle. Alerts show in the 🔔.'}</p>
      ${items.map((it, k) => {
        const st = sts[k];
        const bar = it.kind === 'miles' && st.level !== 'off'
          ? `<div class="g-bar"><div style="width:${Math.min(100, Math.round(st.pct * 100))}%;background:${color(st.level)}"></div></div>` : '';
        const dot = st.level === 'off' ? '' : `<span style="display:inline-block;width:9px;height:9px;border-radius:50%;background:${color(st.level)};margin-right:6px"></span>`;
        return `<div class="g-row" data-id="${esc(it.id)}">
          <div class="g-ic">${esc(it.icon || '🔧')}</div>
          <div class="g-main"><div class="g-name">${esc(it.name)}</div><div class="g-st">${dot}${esc(statusText(it, st))}</div>${bar}
            ${offer && offer.id === it.id ? `<div class="g-offer">✔ ${E ? 'Listo, se reinició.' : 'Done, it was reset.'} <button type="button" class="g-b g-done sls-btn sls-btn-soft sls-btn-sm" data-act="expense">${E ? 'Registrar el gasto en Finanzas' : 'Log the expense in Finances'}</button><button type="button" class="g-b sls-btn sls-btn-outline sls-btn-sm" data-act="nooffer">${E ? 'No' : 'No'}</button></div>` : ''}
            ${editing === it.id ? formHTML(it) : ''}</div>
          <div class="g-btns">
            ${st.level === 'off' ? '' : `<button type="button" class="g-b g-done sls-btn sls-btn-soft sls-btn-sm" data-act="done">✔ ${E ? 'Hecho' : 'Done'}</button>`}
            <button type="button" class="g-b sls-btn sls-btn-outline sls-btn-sm" data-act="edit" aria-label="${E ? 'Editar' : 'Edit'}">✏️</button>
            <button type="button" class="g-b sls-btn sls-btn-danger sls-btn-sm" data-act="del" aria-label="${E ? 'Quitar' : 'Remove'}">🗑</button>
          </div></div>`;
      }).join('')}
      ${editing === 'new' ? formHTML(null) : `<button type="button" class="g-b sls-btn sls-btn-outline sls-btn-sm" data-act="add" style="margin-top:10px">＋ ${E ? 'Agregar recordatorio' : 'Add reminder'}</button>`}
      <p class="g-note">${E ? 'Las millas se cuentan con las cargas que registras (incluye millas vacías de la carga). Los viajes sin carga registrada no cuentan, así que es aproximado.'
        : 'Miles are counted from the loads you log (including the load\'s deadhead). Trips without a logged load do not count, so it is approximate.'}</p>`;
    wire(card);
  }

  function readForm(form) {
    const v = f => form.querySelector(`[data-f="${f}"]`)?.value || '';
    return { name: v('name').trim(), kind: v('kind'), every: Math.round(Number(v('every')) || 0), lastDate: v('lastDate'), due: v('due') };
  }

  function addMonths(iso, n) {
    const m = String(iso || '').match(/^(\d{4})-(\d{2})-(\d{2})/);
    const d = m ? new Date(+m[1], +m[2] - 1 + n, +m[3]) : new Date(new Date().getFullYear(), new Date().getMonth() + n, new Date().getDate());
    return isoDay(d);
  }

  function wire(card) {
    card.querySelectorAll('select[data-f="kind"]').forEach(sel => {
      sel.onchange = () => {
        const form = sel.closest('.g-form');
        form.querySelectorAll('[data-show]').forEach(el => { el.hidden = el.dataset.show !== sel.value; });
      };
    });
    card.querySelectorAll('[data-act]').forEach(btn => {
      btn.onclick = async () => {
        const act = btn.dataset.act;
        const row = btn.closest('.g-row');
        const id = row?.dataset.id;
        let items = getItems();
        const idx = items.findIndex(i => i.id === id);
        const E = es();
        if (act === 'edit') { editing = editing === id ? null : id; offer = null; return render(); }
        if (act === 'add') { editing = 'new'; offer = null; return render(); }
        if (act === 'cancel') { editing = null; return render(); }
        if (act === 'nooffer') { offer = null; return render(); }
        if (act === 'del') {
          if (!confirm(E ? `¿Quitar "${items[idx]?.name}"?` : `Remove "${items[idx]?.name}"?`)) return;
          items.splice(idx, 1); editing = null; offer = null;
          await saveItems(items); return render();
        }
        if (act === 'save') {
          const form = btn.closest('.g-form');
          const f = readForm(form);
          if (!f.name) { alert(E ? 'Ponle un nombre.' : 'Give it a name.'); return; }
          if (f.kind === 'miles' && !(f.every >= 100)) { alert(E ? 'Pon cada cuántas millas (mínimo 100).' : 'Set every how many miles (at least 100).'); return; }
          if (form.dataset.form === 'new') {
            items.push({ id: 'c' + Date.now(), icon: f.kind === 'miles' ? '🔧' : '📅', name: f.name, kind: f.kind, every: f.every, lastDate: f.lastDate, due: f.due, expType: 'maintenance' });
          } else if (idx >= 0) {
            items[idx] = { ...items[idx], name: f.name, kind: f.kind, every: f.every, lastDate: f.lastDate, due: f.due };
          }
          editing = null;
          await saveItems(items); return render();
        }
        if (act === 'done' && idx >= 0) {
          const it = items[idx];
          if (it.kind === 'miles') it.lastDate = today();
          else it.due = addMonths(it.due && dayNum(it.due) > dayNum(today()) ? it.due : today(), 12);
          offer = { id: it.id };
          // Por fecha: abrir la edicion para ajustar la nueva fecha (ej. seguro de 6 meses)
          editing = it.kind === 'date' ? it.id : null;
          await saveItems(items); return render();
        }
        if (act === 'expense' && idx >= 0) {
          const it = items[idx];
          offer = null; render();
          const tab = document.querySelector(".tab-link[data-tab='finances']");
          if (tab) tab.click();
          setTimeout(async () => {
            if (typeof window.openExpenseModal !== 'function') return;
            const modal = document.getElementById('expenseModal');
            if (modal) modal.dataset.editId = '';
            await window.openExpenseModal({ date: today(), type: it.expType || 'maintenance', category: it.expType || 'maintenance', description: it.name, amount: '' });
          }, 700);
        }
      };
    });
  }

  // Abrir Configuracion en Mi garaje (desde la campanita)
  function openGarage() {
    if (typeof window.settingsOpenTab === 'function') window.settingsOpenTab('vehicle');
    else {
      const tab = document.querySelector(".tab-link[data-tab='settings']");
      if (tab) tab.click(); else if (typeof window.openTab === 'function') window.openTab('settings');
    }
    setTimeout(() => { render().then(() => document.getElementById('garageCard')?.scrollIntoView({ behavior: 'smooth', block: 'start' })); }, 400);
  }

  // Pintar al abrir Configuracion
  function start() {
    let tries = 0;
    const wait = setInterval(() => {
      tries++;
      if (window.currentUser?.uid && window.firebase?.firestore) {
        clearInterval(wait);
        if (!enabled()) return;
        render();
        document.addEventListener('click', e => {
          if (e.target.closest && e.target.closest(".tab-link[data-tab='settings']")) setTimeout(render, 300);
        });
      } else if (tries > 120) clearInterval(wait);
    }, 1000);
  }

  window.garageAlerts = garageAlerts;
  window.garageOpen = openGarage;
  window.garageRender = render;
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
})();
