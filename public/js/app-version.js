/**
 * app-version.js — Version de la APP (calculadora, finanzas, zonas...).
 *
 * Formato X.Y.Z:
 *   X = cambio grande (rediseno, etapa nueva)
 *   Y = funcion nueva
 *   Z = arreglo pequeno
 *
 * Al desplegar la app: subir SLS_APP_VERSION aqui, "app" en /version.json
 * y el ?v= de este script en app.html. La web tiene su propia version ("web").
 */
window.SLS_APP_VERSION = '3.0.1';

(function () {
  const V = window.SLS_APP_VERSION;
  const es = () => ((window.i18n && window.i18n.currentLang) || localStorage.getItem('app_language') || 'es') === 'es';

  const css = `
    .sls-ver{font:500 11px/1.3 'JetBrains Mono',ui-monospace,monospace;color:var(--sls-muted,#94a3b8);letter-spacing:.04em;opacity:.75}
    .sls-ver-side{display:none}
    @media (min-width:1024px){:root:not(#sls) body header.header-n8n #slsVerSide{display:block !important;margin:auto 0 0 !important;padding:0 8px !important}
      :root:not(#sls) body header.header-n8n #slsVerSide + div{margin-top:8px !important}}
    .sls-ver-settings{text-align:center;margin:28px 0 12px}
    #slsUpdateBar{position:fixed;left:50%;transform:translateX(-50%);bottom:84px;z-index:9999;display:flex;gap:12px;align-items:center;
      background:#0b1a33;border:1px solid #22d3ee;color:#e2e8f0;padding:10px 14px;border-radius:10px;
      box-shadow:0 8px 24px rgba(0,0,0,.45);font:500 14px/1.3 Inter,system-ui,sans-serif;max-width:calc(100% - 32px)}
    @media (min-width:1024px){#slsUpdateBar{bottom:24px;margin-left:116px}}
    #slsUpdateBar button{border:0;border-radius:6px;cursor:pointer;font-weight:700}
    #slsUpdateBar .go{background:#22d3ee;color:#04121f;padding:7px 12px}
    #slsUpdateBar .x{background:transparent;color:#94a3b8;font-size:18px;padding:0 4px}`;

  function place() {
    if (!document.getElementById('slsVerCss')) {
      const st = document.createElement('style');
      st.id = 'slsVerCss';
      st.textContent = css;
      document.head.appendChild(st);
    }
    // Menu lateral (escritorio)
    const side = document.querySelector('#appContent > header.header-n8n > div:first-child');
    if (side && !document.getElementById('slsVerSide')) {
      const s = document.createElement('div');
      s.id = 'slsVerSide';
      s.className = 'sls-ver sls-ver-side';
      s.textContent = 'App v' + V;
      // Encima de los botones del pie (Mi Cuenta / Salir), que deben seguir siendo el ultimo hijo
      side.insertBefore(s, side.lastElementChild);
    }
    // Configuracion (todas las pantallas)
    const settings = document.getElementById('settings');
    if (settings && !document.getElementById('slsVerSettings')) {
      const s = document.createElement('div');
      s.id = 'slsVerSettings';
      s.className = 'sls-ver sls-ver-settings';
      s.textContent = 'Smart Load Solution \u00b7 App v' + V;
      settings.appendChild(s);
    }
  }

  // a es mas nueva que b? (X.Y.Z)
  function newer(a, b) {
    const pa = String(a).split('.').map(Number), pb = String(b).split('.').map(Number);
    for (let i = 0; i < 3; i++) {
      const x = pa[i] || 0, y = pb[i] || 0;
      if (x !== y) return x > y;
    }
    return false;
  }

  let dismissed = false;
  function showBar(remote) {
    if (dismissed || document.getElementById('slsUpdateBar')) return;
    const bar = document.createElement('div');
    bar.id = 'slsUpdateBar';
    bar.setAttribute('role', 'status');
    const txt = document.createElement('span');
    txt.textContent = es() ? `Hay una versi\u00f3n nueva (v${remote})` : `A new version is available (v${remote})`;
    const go = document.createElement('button');
    go.className = 'go';
    go.textContent = es() ? 'Actualizar' : 'Update';
    go.onclick = async () => {
      go.disabled = true;
      try {
        const reg = navigator.serviceWorker && await navigator.serviceWorker.getRegistration();
        if (reg) await reg.update();
      } catch (e) { /* sin service worker: basta con recargar */ }
      location.reload();
    };
    const x = document.createElement('button');
    x.className = 'x';
    x.setAttribute('aria-label', es() ? 'Cerrar' : 'Close');
    x.textContent = '\u00d7';
    x.onclick = () => { dismissed = true; bar.remove(); };
    bar.append(txt, go, x);
    document.body.appendChild(bar);
  }

  async function check() {
    try {
      const r = await fetch('/version.json?nc=' + Date.now(), { cache: 'no-store' });
      if (!r.ok) return;
      const j = await r.json();
      if (j && j.app && newer(j.app, V)) showBar(j.app);
    } catch (e) { /* sin red: no pasa nada */ }
  }

  function start() {
    place();
    setTimeout(check, 5000);
    setInterval(check, 30 * 60 * 1000);
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') check(); });
  }

  window.slsCheckAppVersion = check;
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
})();
