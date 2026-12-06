/**
 * @copyright 2026 SmartLoad Solution — Ricardo Galan. All rights reserved.
 * Unauthorized copying, modification, distribution, or use of this software,
 * via any medium, is strictly prohibited without prior written permission.
 * Violators may be prosecuted under applicable copyright law.
 *
 * @product    Expediter Load Calculator (SmartLoad Solution)
 * @author     Ricardo Galan <ricardogalan74@gmail.com>
 * @license    Proprietary — All Rights Reserved
 * @fingerprint SLS-2026-RG74-EXPEDITER
 */
// history.js - VERSIÓN CORREGIDA PARA CARGAS HISTÓRICAS

// IMPORTS COMENTADOS - Usando funciones globales en su lugar
// import { sanitizeHTML } from './security.js';
// import { confirmDialog, showToast } from './ui-feedback.js';
// Las funciones están disponibles globalmente desde los scripts

let allData = [];
let filteredData = [];
// Estado de ordenamiento
window.currentHistorySort = { column: 'date', asc: false }; // Por defecto: más recientes primero

// ─── Helper: obtener límite de historial del plan actual ─────────────────────
function getPlanHistoryDays() {
  const plan = window.userPlan;
  if (!plan) return -1; // sin límite si no hay plan cargado
  if (plan.limits?.isAdmin) return -1;
  const days = plan.limits?.historyDays;
  return (days === undefined || days === null) ? -1 : days;
}

// FUNCION PRINCIPAL CORREGIDA - getLoadHistory
function getLoadHistory() {
  debugLog(" Starting to load history...");

  if (!window.currentUser) {
    debugLog(" No user logged in for history");
    showHistoryMessage(window.i18n?.t('history.must_sign_in') || "Sign in to view history", "error");
    setLoadingState(false);
    return;
  }

  debugLog(" Loading history for user:", window.currentUser.uid);
  setLoadingState(true);

  if (typeof firebase === 'undefined' || !firebase.firestore) {
    debugLog(" Firebase not available");
    showHistoryMessage(window.i18n?.t('history.firebase_error') || "Error: Firebase is not available", "error");
    setLoadingState(false);
    return;
  }

  const historyDays = getPlanHistoryDays();

  // Construir query con o sin filtro de fecha según el plan
  let query = firebase.firestore()
    .collection("loads")
    .where("userId", "==", window.currentUser.uid);

  let cutoffDateStr = null;
  if (historyDays > 0) {
    const cutoff = new Date();
    cutoff.setDate(cutoff.getDate() - historyDays);
    cutoffDateStr = cutoff.toISOString().split('T')[0]; // YYYY-MM-DD
    query = query.where("date", ">=", cutoffDateStr);
    debugLog(` [HISTORY] Plan ${window.userPlan?.id} — mostrando últimos ${historyDays} días desde:`, cutoffDateStr);
  }

  // Mostrar / ocultar banner de límite de plan
  showHistoryPlanBanner(historyDays, cutoffDateStr);

  query.get()
    .then(snapshot => {
      debugLog(` Firebase returned ${snapshot.docs.length} documents for history`);

      if (snapshot.empty) {
        debugLog(" No loads found for history");
        showHistoryEmpty();
        setLoadingState(false);
        return;
      }

      // Fix para el mapeo de datos en history.js - Sección que procesa las cargas

      // En la función getLoadHistory(), reemplaza la sección de mapeo con esto:

      allData = snapshot.docs.map(doc => {
        const data = doc.data();

        // Determinar fecha
        debugLog(" Documento crudo:", doc.id, data);

        let loadDate = data.date;

        debugLog(" Antes de procesar | data.date:", data.date, " | createdAt:", data.createdAt);

        if (!loadDate && data.createdAt) {
          try {
            loadDate = data.createdAt.toDate().toISOString().split('T')[0];
          } catch (e) {
            loadDate = new Date().toISOString().split('T')[0];
          }
        } else if (!loadDate) {
          loadDate = new Date().toISOString().split('T')[0];
        }

        debugLog(" Fecha final usada:", loadDate, " (doc.id:", doc.id, ")");


        // CALCULAR CAMPOS FALTANTES BASADOS EN MILLAS
        const totalMiles = Number(data.totalMiles || data.miles || ((data.loaded || 0) + (data.deadhead || data.deadheadMiles || 0)));
        // Costo por milla activo (el mismo de la calculadora); fallback a Configuración
        const userCPM  = window.TU_COSTO_REAL?.TOTAL || window.currentUser?.costs?.totalCPM || 0.65;
        const userFuel = window.TU_COSTO_REAL?.combustible || window.currentUser?.costs?.combustible || window.currentUser?.costs?.fuelCost || 0.195;
        const operatingRate = data.operatingRate || (userCPM - userFuel);  // solo costos no-combustible
        const fuelRate = data.fuelRate || userFuel;

        // MAPEAR CAMPOS ANTIGUOS A NUEVOS FORMATOS CON FALLBACKS
        return {
          id: doc.id,
          ...data,
          date: loadDate,
          // Mapear diferentes nombres de campos
          totalMiles: totalMiles,
          loadedMiles: Number(data.loadedMiles || data.loaded || 0),
          deadheadMiles: Number(data.deadheadMiles || data.deadhead || 0),
          totalCharge: Number(data.totalCharge || data.rate || data.totalCost || 0),
          netProfit: Number(data.netProfit || data.profit || 0),
          rpm: Number(data.rpm || 0),
          // ASEGURAR CAMPOS DE COSTOS CON CÁLCULO AUTOMÁTICO SI FALTAN
          fuelCost: Number(data.fuelCost || (totalMiles * fuelRate)),
          operatingCost: Number(data.operatingCost || data.opCost || (totalMiles * operatingRate)),
          tolls: Number(data.tolls || 0),
          otherCosts: Number(data.otherCosts || 0),
          // Campos de texto
          origin: data.origin || '-',
          destination: data.destination || '-',
          loadNumber: data.loadNumber || '',
          companyName: data.companyName || '',
          notes: data.notes || '',
          // CAMPOS ADICIONALES PARA COMPATIBILIDAD
          operatingRate: operatingRate,
          fuelRate: fuelRate
        };
      });

      // ORDENAR POR FECHA (más recientes primero)
      allData.sort((a, b) => {
        const dateA = new Date(a.date || '1970-01-01');
        const dateB = new Date(b.date || '1970-01-01');
        return dateB - dateA;
      });

      debugLog(" Total processed loads for history:", allData.length);

      try {
        populateHistoryMonthSelector();
        populateHistoryYearSelector();
        renderFilteredImmediate();
        setLoadingState(false);

        if (allData.length === 0) {
          showHistoryMessage(window.i18n?.t('history.no_loads_create') || "No loads saved. Create your first load in the calculator.", "info");
        } else {
          showHistoryMessage(window.i18n?.t('history.loads_loaded_count', { count: allData.length }) || `${allData.length} loads loaded successfully`, "success");
        }

      } catch (error) {
        debugLog(" Error updating history UI components:", error);
        showHistoryMessage((window.i18n?.t('history.error_filter') || "Error updating components") + ": " + error.message, "error");
        setLoadingState(false);
      }
    })
    .catch(error => {
      debugLog(" Error loading history data:", error);
      setLoadingState(false);
      showHistoryMessage((window.i18n?.t('history.error_filter') || "Error loading history") + ": " + error.message, "error");
      setErrorState(window.i18n?.t('history.error_filter') || "Error loading data");
    });
}

function renderFilteredImmediate() {
  try {
    const originFilter = document.getElementById('filterOrigin')?.value.toLowerCase() || '';
    const destFilter = document.getElementById('filterDestination')?.value.toLowerCase() || '';
    const year = document.getElementById('historyYearSelect')?.value || '';
    const month = document.getElementById('historyMonthSelect')?.value || '';

    filteredData = allData.filter(load => {
      const originMatch = !originFilter || (load.origin?.toLowerCase().includes(originFilter));
      const destMatch = !destFilter || (load.destination?.toLowerCase().includes(destFilter));
      const yearMatch = !year || (load.date && load.date.startsWith(year));
      const monthMatch = !month || (load.date && load.date.startsWith(month));
      return originMatch && destMatch && yearMatch && monthMatch;
    });

    // APLICAR ORDENAMIENTO
    if (window.currentHistorySort && window.currentHistorySort.column) {
      const { column, asc } = window.currentHistorySort;
      filteredData.sort((a, b) => {
        let valA = a[column];
        let valB = b[column];

        // Manejo de nulos
        if (valA === undefined || valA === null) valA = '';
        if (valB === undefined || valB === null) valB = '';

        // Comparación numérica 
        if (column === 'totalMiles' || column === 'rpm' || column === 'totalCharge' || column === 'netProfit') {
          return asc ? (Number(valA) - Number(valB)) : (Number(valB) - Number(valA));
        }

        // Comparación de fechas
        if (column === 'date') {
          const dateA = new Date(valA || '1970-01-01');
          const dateB = new Date(valB || '1970-01-01');
          return asc ? dateA - dateB : dateB - dateA;
        }

        // Comparación de texto por defecto
        return asc ? String(valA).localeCompare(String(valB)) : String(valB).localeCompare(String(valA));
      });
    }

    updateCounts();
    updateSummaryStats();
    renderHistoryTable();

    debugLog(` History filtered and rendered: ${filteredData.length} loads from ${allData.length} total`);
  } catch (error) {
    debugLog("Error filtering history data:", error);
    showHistoryMessage(window.i18n?.t('history.error_filter') || "Error filtering data", "error");
  }
}

function setLoadingState(isLoading) {
  const loadList = document.getElementById('loadList');
  if (!loadList) return;

  if (isLoading) {
    loadList.innerHTML = `
 <tr>
 <td colspan="9" class="p-4 text-center text-gray-500">
 <div class="spinner mx-auto mb-2"></div>
 ${window.i18n?.t('history.loading') || 'Loading history...'}
 </td>
 </tr>
 `;
  }
}

function showHistoryEmpty() {
  const loadList = document.getElementById('loadList');
  if (!loadList) return;

  loadList.innerHTML = `
 <tr>
 <td colspan="9" class="p-4 text-center text-gray-500">
 ${window.i18n?.t('history.empty_history') || 'No loads to analyze. Create some loads first!'}
 </td>
 </tr>
 `;

  updateElement('filteredCount', '0');
  updateElement('totalCount', '0');
  updateElement('sumTotal', '0');
  updateElement('sumMiles', '0');
  updateElement('sumProfit', '$0.00');
  updateElement('sumRpm', '$0.00');
}

function setErrorState(message) {
  const loadList = document.getElementById('loadList');
  if (!loadList) return;

  loadList.innerHTML = `
 <tr>
 <td colspan="9" class="p-4 text-center">
 <div class="bg-red-50 border border-red-200 rounded p-4">
 <p class="text-red-600 font-semibold"> ${message}</p>
 <button onclick="getLoadHistory()" class="mt-3 bg-red-500 text-white px-4 py-2 rounded text-sm hover:bg-red-600">
 ${window.i18n?.t('history.retry') || 'Retry'}
 </button>
 </div>
 </td>
 </tr>
 `;
}

// ─── Banner de límite de plan ─────────────────────────────────────────────────
function showHistoryPlanBanner(historyDays, cutoffDateStr) {
  // Eliminar banner anterior si existe
  const existingBanner = document.getElementById('historyPlanBanner');
  if (existingBanner) existingBanner.remove();

  // Sin límite → no mostrar banner
  if (!historyDays || historyDays <= 0) return;

  const isEn = window.i18n?.currentLang === 'en';
  const planName = window.userPlan?.name || (isEn ? 'your plan' : 'tu plan');
  const cutoffFormatted = cutoffDateStr
    ? new Date(cutoffDateStr + 'T00:00:00').toLocaleDateString(
        isEn ? 'en-US' : 'es-US',
        { year: 'numeric', month: 'long', day: 'numeric' }
      )
    : '';

  const message = isEn
    ? `<strong>${planName}</strong> includes the last <strong>${historyDays} days</strong> of history (from ${cutoffFormatted}).`
    : `El plan <strong>${planName}</strong> incluye los últimos <strong>${historyDays} días</strong> de historial (desde ${cutoffFormatted}).`;
  const ctaText = isEn ? 'Upgrade for unlimited history →' : 'Mejorar plan para historial ilimitado →';

  const banner = document.createElement('div');
  banner.id = 'historyPlanBanner';
  banner.style.cssText = 'margin:0 0 12px;padding:12px 16px;background:rgba(255,109,74,0.08);border:1px solid rgba(255,109,74,0.35);border-radius:10px;display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;';
  banner.innerHTML = `
    <span style="font-size:13px;color:#94a3b8;">🔒 ${message}</span>
    <button class="sls-plan-cta" onclick="window.location.href='plans.html'"
      style="background:#FF6D4A;color:#fff;border:none;padding:8px 16px;border-radius:6px;font-size:12px;font-weight:700;cursor:pointer;white-space:nowrap;">
      ${ctaText}
    </button>`;

  // Insertar encima de la tabla del historial
  const tableWrapper = document.getElementById('loadList')?.closest('table, [id*="history"], section, .tab-content');
  const insertTarget = document.getElementById('historyPlanBannerAnchor') || tableWrapper?.parentElement;
  if (insertTarget) {
    insertTarget.insertBefore(banner, insertTarget.firstChild);
  } else {
    // Fallback: arriba del cuerpo de la tabla
    const loadList = document.getElementById('loadList');
    if (loadList) loadList.parentElement?.insertAdjacentElement('beforebegin', banner);
  }
}


function populateHistoryMonthSelector() {
  const selector = document.getElementById("historyMonthSelect");
  if (!selector) {
    debugLog("Month selector not found");
    return;
  }

  // Si hay un año seleccionado, solo mostrar meses de ese año
  const selectedYear = document.getElementById('historyYearSelect')?.value || '';

  const months = new Set();
  (allData || []).forEach(load => {
    if (selectedYear && !(load.date?.startsWith(selectedYear))) return;
    const month = normalizeDate(load.date, "month");
    if (month) months.add(month);
  });

  const sortedMonths = Array.from(months).sort((a, b) => b.localeCompare(a));

  selector.innerHTML = `<option value="">${window.i18n?.t('history.all_months') || 'All Months'}</option>`;

  sortedMonths.forEach(month => {
    const option = document.createElement("option");
    option.value = month;
    option.textContent = month;
    selector.appendChild(option);
  });

  debugLog(` Populated month selector with ${sortedMonths.length} months (year: ${selectedYear || 'all'})`);
}

function populateHistoryYearSelector() {
  const selector = document.getElementById('historyYearSelect');
  if (!selector) return;

  const years = new Set();
  (allData || []).forEach(load => {
    const year = load.date?.substring(0, 4);
    if (year && year.length === 4) years.add(year);
  });

  const sortedYears = Array.from(years).sort((a, b) => b.localeCompare(a));

  selector.innerHTML = `<option value="">${window.i18n?.t('history.all_years') || 'All Years'}</option>`;
  sortedYears.forEach(year => {
    const option = document.createElement('option');
    option.value = year;
    option.textContent = year;
    selector.appendChild(option);
  });

  debugLog(` Populated year selector with ${sortedYears.length} years`);
}


function renderFiltered() {
  renderFilteredImmediate();
}

function updateCounts() {
  const label = document.getElementById('historyCountLabel');
  if (label) {
    const showing = window.i18n?.t('history.showing') || 'Showing';
    const of = window.i18n?.t('history.showing_of') || 'of';
    const loads = window.i18n?.t('history.showing_loads') || 'loads';
    label.innerHTML = `${showing} <span id="filteredCount">${filteredData.length}</span> ${of} <span id="totalCount">${allData.length}</span> ${loads}`;
  } else {
    const filteredCountEl = document.getElementById('filteredCount');
    const totalCountEl = document.getElementById('totalCount');
    if (filteredCountEl) filteredCountEl.textContent = filteredData.length;
    if (totalCountEl) totalCountEl.textContent = allData.length;
  }
}

async function updateSummaryStats() {
  try {
    debugLog('📊 updateSummaryStats iniciado');

    let totalMiles = 0;
    let totalRevenue = 0; // ingresos totales

    filteredData.forEach(load => {
      totalMiles += Number(load.totalMiles || 0);
      totalRevenue += Number(load.totalCharge || 0); // sumar ingresos
    });

    debugLog('📊 Calculado revenue:', totalRevenue, 'miles:', totalMiles);

    // Ganancia estimada de las cargas filtradas: suma de la ganancia neta de cada
    // carga (la misma de la Calculadora y de cada fila). Funciona con cualquier
    // filtro (mes, origen, destino). La ganancia real con los gastos registrados
    // esta en Finanzas.
    let totalProfit = 0;
    filteredData.forEach(load => {
      const np = Number(load.netProfit) || 0;
      if (np === 0 && Number(load.totalExpenses) > 0) {
        // Cargas antiguas sin netProfit guardado: ingreso - gastos guardados de la carga
        totalProfit += Number(load.totalCharge || 0) - Number(load.totalExpenses);
      } else {
        totalProfit += np;
      }
    });

    // RPM ponderado por millas (igual que Finances) - más preciso
    const avgRpm = totalMiles > 0 ? totalRevenue / totalMiles : 0;

    debugLog('📊 KPIs finales:', { totalProfit, avgRpm });

    updateElement('sumTotal', filteredData.length);
    updateElement('sumMiles', totalMiles.toLocaleString());
    updateElement('sumRevenue', formatCurrency(totalRevenue)); // mostrar ingresos
    updateElement('sumProfit', formatCurrency(totalProfit));  // Ganancia neta real
    updateElement('sumRpm', formatCurrency(avgRpm));

    debugLog('✅ updateSummaryStats completado');
  } catch (error) {
    debugLog('❌ ERROR CRÍTICO en updateSummaryStats:', error);
    // Fallback: mostrar al menos los valores básicos
    updateElement('sumTotal', filteredData?.length || 0);
    updateElement('sumMiles', '0');
    updateElement('sumRevenue', '$0.00');
    updateElement('sumProfit', '$0.00');
    updateElement('sumRpm', '$0.00');
  }
}


// FUNCION CORREGIDA - renderHistoryTable
function renderHistoryTable() {
  const table = document.getElementById("loadList");
  if (!table) {
    debugLog(" Load list table not found");
    return;
  }

  if (!Array.isArray(filteredData) || filteredData.length === 0) {
    table.innerHTML = `<tr><td colspan="9" class="p-4 text-center text-gray-500">${window.i18n?.t('history.no_data_filters') || 'No data available with current filters.'}</td></tr>`;
    return;
  }

  try {
    const rows = filteredData.map(load => {
      const safeLoad = {
        id: load.id || '',
        date: load.date || '-',
        loadNumber: load.loadNumber || '', // AGREGADO - Número de carga
        origin: load.origin || '-',
        destination: load.destination || '-',
        companyName: load.companyName || '-',
        totalMiles: load.totalMiles || 0,
        rpm: load.rpm || 0,
        totalCharge: load.totalCharge || 0,
        netProfit: load.netProfit || 0,
        fuelCost: load.fuelCost || 0
      };

      // Prueba de fijos por dia: $/hora real de la carga (manejo + paradas +
      // carga/descarga + tiempo extra registrado) y los extras cobrados
      let _realHora = '';
      if (typeof window.fixedPerDayEnabled === 'function' && window.fixedPerDayEnabled() && safeLoad.totalMiles > 0) {
        const _m = Number(safeLoad.totalMiles);
        const _h = _m / 60 + Math.floor(_m / 300) * 0.5 + 2 + (Number(load.extraHours) || 0);
        const _xp = Number(load.extraPay) || 0;
        _realHora = `<div style="font-size:11px;opacity:.75">~$${Math.round(Number(safeLoad.netProfit) / _h)}/h${_xp > 0 ? ` · +$${Math.round(_xp)} extra` : ''}${Number(load.extraHours) > 0 ? ` · +${Number(load.extraHours)} h` : ''}</div>`;
      }


      return `
 <tr class="bg-blue-50 hover:bg-blue-100 transition-colors">
 <td class="px-4 py-3 text-sm border-b border-blue-100 whitespace-nowrap">${safeLoad.date}</td>
 <td class="px-4 py-3 text-sm border-b border-blue-100 whitespace-nowrap">${safeLoad.loadNumber || "-"}</td>
 <td class="px-4 py-3 text-sm border-b border-blue-100 whitespace-nowrap">${safeLoad.origin}</td>
 <td class="px-4 py-3 text-sm border-b border-blue-100 whitespace-nowrap">${safeLoad.destination}</td>
 <td class="px-4 py-3 text-sm border-b border-blue-100 whitespace-nowrap">${safeLoad.companyName}</td>
 <td class="px-4 py-3 text-sm border-b border-blue-100 whitespace-nowrap">${safeLoad.totalMiles.toLocaleString()}</td>
 <td class="px-4 py-3 text-sm border-b border-blue-100 whitespace-nowrap">$${formatAmount(safeLoad.rpm)}</td>
 <td class="px-4 py-3 text-sm border-b border-blue-100 whitespace-nowrap">$${formatAmount(safeLoad.totalCharge)}${_realHora}</td>
 <td class="px-4 py-3 text-sm border-b border-blue-100 flex gap-2 whitespace-nowrap">
 <button class="text-blue-600 hover:text-blue-800 font-medium" onclick="editLoad('${safeLoad.id}')">${window.i18n?.t('history.btn_edit') || 'Edit'}</button>
 <button class="text-red-600 hover:text-red-800 font-medium" onclick="deleteLoad('${safeLoad.id}')">${window.i18n?.t('history.btn_delete') || 'Delete'}</button>
 </td>
 </tr>
`;

    });

    table.innerHTML = rows.join('');

    debugLog(` History table rendered successfully with ${filteredData.length} rows`);

    // On mobile, scroll the table card into view so users see the filtered results
    if (window.innerWidth <= 768 && window._historyScrollToTable) {
      const card = table.closest('.card-section');
      if (card) setTimeout(() => card.scrollIntoView({ behavior: 'smooth', block: 'nearest' }), 150);
    }
    window._historyScrollToTable = false;
  } catch (error) {
    debugLog(" Error rendering history table:", error);
    table.innerHTML = `<tr><td colspan="9" class="p-4 text-center text-red-500">${window.i18n?.t('history.error_render') || 'Error displaying data.'}</td></tr>`;
  }
}

function deleteLoad(loadId) {
  if (!loadId) {
    showHistoryMessage(window.i18n?.t('history.invalid_load_id') || "Invalid load ID", "error");
    return;
  }

  // Use modern confirm dialog instead of window.confirm
  confirmDialog(
    window.i18n?.t('history.confirm_delete_action') || "Are you sure you want to delete this load? This action cannot be undone.",
    () => {
      // onConfirm - Execute delete
      executeDeleteLoad(loadId);
    },
    () => {
      // onCancel - Do nothing
      debugLog("Delete cancelled by user");
    }
  );
}

// Extracted delete logic
function executeDeleteLoad(loadId) {

  debugLog(" Deleting load:", loadId);

  firebase.firestore()
    .collection("loads")
    .doc(loadId)
    .delete()
    .then(() => {
      allData = allData.filter(l => l.id !== loadId);
      renderFilteredImmediate();
      showToast(window.i18n?.t('history.delete_success') || "Load deleted successfully", "success");
      debugLog(" Load deleted successfully");
      // ✅ Actualizar perfil de Lex después de borrar carga
      if (window.initializeLexProfile) window.initializeLexProfile();
      // ✅ Limpiar cache de CPM Engine
      if (window.CPMEngine) window.CPMEngine.clearCache();
    })
    .catch(error => {
      debugLog(" Error deleting load:", error);
      showToast((window.i18n?.t('history.delete_error') || "Error deleting load: ") + error.message, "error");
    });
}

function exportToCSV() {
  if (!Array.isArray(filteredData) || filteredData.length === 0) {
    showHistoryMessage(window.i18n?.t('history.no_data_export') || "No data to export", "error");
    return;
  }

  try {
    const headers = (window.i18n?.t('history.csv_headers') || 'Date,Load #,Origin,Destination,Miles,RPM,Rate,Company,Fuel,Tolls,Other expenses,Total expenses,Net profit').split(',');
    const money = (v) => (Number(v) || 0).toFixed(2);
    const csvContent = [
      headers.join(','),
      ...filteredData.map(load => {
        // Costos guardados con la carga (los mismos que muestra Historial)
        const fuel = Number(load.fuelCost) || 0;
        const tolls = Number(load.tolls) || 0;
        const totalExp = Number(load.totalExpenses) || 0;
        const other = Math.max(0, totalExp - fuel - tolls);
        const profit = Number.isFinite(Number(load.netProfit)) ? Number(load.netProfit) : (Number(load.totalCharge) || 0) - totalExp;
        return [
          load.date || '',
          load.loadNumber || '',
          `"${(load.origin || '').replace(/"/g, '""')}"`,
          `"${(load.destination || '').replace(/"/g, '""')}"`,
          load.totalMiles || 0,
          (Number(load.rpm) || 0).toFixed(3),
          money(load.totalCharge),
          `"${(load.companyName || '').replace(/"/g, '""')}"`,
          money(fuel),
          money(tolls),
          money(other),
          money(totalExp),
          money(profit)
        ].join(',');
      })
    ].join('\n');

    // BOM UTF-8 para que Excel muestre bien acentos (Número, Compañía)
    const blob = new Blob(['\uFEFF' + csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `expediter-loads-${new Date().toISOString().split('T')[0]}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    window.URL.revokeObjectURL(url);

    showHistoryMessage(window.i18n?.t('history.csv_exported', { count: filteredData.length }) || `${filteredData.length} loads exported`, "success");
    debugLog(" CSV exported successfully");
  } catch (error) {
    debugLog("Error exporting CSV:", error);
    showHistoryMessage(window.i18n?.t('history.export_error') || "Error exporting CSV", "error");
  }
}

// Enviar carga a la calculadora
function loadIntoCalculator(loadId) {
  const load = allData.find(l => l.id === loadId);
  if (!load) {
    showHistoryMessage(window.i18n?.t('history.load_not_found') || "Load not found", "error");
    return;
  }

  debugLog(" Cargando en calculadora:", loadId, load);

  if (typeof openTab === 'function') {
    openTab('calculator');
  } else {
    const calculatorTab = document.querySelector('[data-tab="calculator"]');
    if (calculatorTab) calculatorTab.click();
  }

  setTimeout(() => {
    const fields = {
      'origin': load.origin || '',
      'destination': load.destination || '',
      'loadedMiles': load.loadedMiles || '',
      'deadheadMiles': load.deadheadMiles || '',
      'rpm': load.rpm || '',
      'tolls': load.tolls || '',
      'otherCosts': load.otherCosts || '',
      'loadNumber': load.loadNumber || '',
      'companyName': load.companyName || '',
      'notes': load.notes || ''
    };

    Object.entries(fields).forEach(([id, value]) => {
      const element = document.getElementById(id);
      if (element) {
        element.value = value;
        element.classList.add('bg-blue-50');
        setTimeout(() => element.classList.remove('bg-blue-50'), 1000);
      }
    });

    setTimeout(() => {
      if (typeof calculate === 'function') {
        calculate();
      }
    }, 100);

    showHistoryMessage(window.i18n?.t('history.loaded_to_calculator') || "Load loaded into calculator", "success");
  }, 200);
}

// Función para abrir modal de edición
let currentEditingLoad = null;

function editLoad(loadId) {
  const load = allData.find(l => l.id === loadId);
  if (!load) {
    showHistoryMessage(window.i18n?.t('history.load_not_found') || "Load not found", "error");
    return;
  }

  debugLog(" Editando carga:", loadId, load);
  currentEditingLoad = { ...load, id: loadId }; // Aquí SIEMPRE guardamos el id

  // Llenar los campos del modal
  populateEditForm(load);

  // Mostrar modal
  document.getElementById('editModal').classList.remove('hidden');

  // Configurar auto-cálculo
  setupEditModalCalculations();
}

// Llenar formulario de edición
function populateEditForm(load) {
  // Campos básicos
  document.getElementById('editDate').value = load.date || '';
  document.getElementById('editLoadNumber').value = load.loadNumber || '';
  document.getElementById('editOrigin').value = load.origin || '';
  document.getElementById('editDestination').value = load.destination || '';

  // Millas
  document.getElementById('editLoadedMiles').value = load.loadedMiles || 0;
  document.getElementById('editDeadheadMiles').value = load.deadheadMiles || 0;
  document.getElementById('editTotalMiles').value = load.totalMiles || 0;

  // Financiero
  // RPM: se muestra redondeado a 3 decimales; si no se toca, al guardar se usa
  // el valor exacto (redondear cambiaria la tarifa: 1.36 x 664 = 903.04, no 900).
  {
    const _rpmEl = document.getElementById('editRpm');
    const _r = Number(load.rpm) || 0;
    _rpmEl.value = _r ? String(Math.round(_r * 1000) / 1000) : 0;
    _rpmEl.dataset.orig = String(_r);
    _rpmEl.dataset.shown = _rpmEl.value;
  }
  document.getElementById('editTotalCharge').value = load.totalCharge || 0;
  document.getElementById('editTolls').value = load.tolls || 0;
  document.getElementById('editOtherCosts').value = load.otherCosts || 0;

  // Empresa y notas
  document.getElementById('editCompanyName').value = load.companyName || '';
  document.getElementById('editNotes').value = load.notes || '';
  document.getElementById('editRepositionMiles').value = load.repositionMiles || 0;

  // Extras de esta carga (prueba de fijos por dia): visibles solo con la prueba
  const _xWrap = document.getElementById('editExtrasWrap');
  if (_xWrap) {
    _xWrap.style.display = (typeof window.fixedPerDayEnabled === 'function' && window.fixedPerDayEnabled()) ? '' : 'none';
    document.getElementById('editExtraReason').value = load.extraReason || '';
    document.getElementById('editExtraPay').value = load.extraPay || '';
    document.getElementById('editExtraHours').value = load.extraHours || '';
  }

  // Actualizar cálculos iniciales (si existe la función)
  if (typeof updateEditCalculations === "function") {
    updateEditCalculations();
  }
}

let lastEditedField = null; // variable global dentro de history.js

// RPM del modal: el exacto original si el campo no se cambio, si no lo escrito
function readEditRpm() {
  const el = document.getElementById('editRpm');
  if (!el) return 0;
  if (el.dataset.shown !== undefined && el.value === el.dataset.shown) return Number(el.dataset.orig) || 0;
  return parseFloat(el.value) || 0;
}

// Actualizar cálculos en tiempo real (flexible)
function updateEditCalculations() {
  const loadedMiles = parseFloat(document.getElementById('editLoadedMiles')?.value) || 0;
  const deadheadMiles = parseFloat(document.getElementById('editDeadheadMiles')?.value) || 0;
  let rpm = readEditRpm();
  let totalCharge = parseFloat(document.getElementById('editTotalCharge')?.value) || 0;
  const tolls = parseFloat(document.getElementById('editTolls')?.value) || 0;
  // Ingresos extra = cargos extra al cliente + pago extra acordado despues (espera, layover...)
  const otherCosts = (parseFloat(document.getElementById('editOtherCosts')?.value) || 0) +
    (parseFloat(document.getElementById('editExtraPay')?.value) || 0);

  const totalMiles = loadedMiles + deadheadMiles;

  // Usar el último campo editado para decidir
  if (['editRpm', 'editOtherCosts', 'editExtraPay'].includes(lastEditedField) && totalMiles > 0) {
    totalCharge = (rpm * totalMiles) + otherCosts;
    document.getElementById('editTotalCharge').value = totalCharge.toFixed(2);
  }
  else if (lastEditedField === 'editTotalCharge' && totalMiles > 0) {
    rpm = (totalCharge - otherCosts) / totalMiles;
    document.getElementById('editRpm').value = rpm.toFixed(2);
  }

  // Cálculos de costos — usar CPM real del usuario
  const costs = window.currentUser?.costs || {};
  // Misma formula que saveEditedLoad(): la vista previa debe mostrar lo que se guarda
  // (antes sumaba totalCPM + mantenimiento + costos fijos, contando costos dos veces).
  // Misma formula que la Calculadora (calculateTotalExpenses) cuando esta cargada.
  const _route = typeof window.loadRouteStates === 'function'
    ? { states: window.loadRouteStates(document.getElementById('editOrigin')?.value || '', document.getElementById('editDestination')?.value || '') } : null;
  const _exp = typeof window.calculateTotalExpenses === 'function'
    ? window.calculateTotalExpenses(totalMiles, tolls, _route, { total: totalCharge, rate: totalCharge - otherCosts }) : null;
  const cpm = Number(window.TU_COSTO_REAL?.TOTAL || costs.totalCPM || 0.65);
  const fuelCPM = Number(window.TU_COSTO_REAL?.combustible || costs.combustible || costs.fuelCost || 0.195);
  const fuelCost = _exp ? _exp.fuelCost : totalMiles * fuelCPM;
  const operatingCost = _exp ? _exp.maintenanceCost + _exp.foodCost + _exp.fixedCosts : totalMiles * (cpm - fuelCPM);
  // Tolls son gasto de la carga; "otros" es ingreso (ya esta en totalCharge)
  const totalExpenses = fuelCost + operatingCost + tolls + (_exp?.commissionTotal || 0);
  const netProfit = totalCharge - totalExpenses;
  const profitMargin = totalCharge > 0 ? (netProfit / totalCharge) * 100 : 0;

  // Actualizar campos calculados
  document.getElementById('editTotalMiles').value = totalMiles;
  document.getElementById('editOperatingCost').textContent = '$' + operatingCost.toFixed(2);
  document.getElementById('editFuelCost').textContent = '$' + fuelCost.toFixed(2);
  document.getElementById('editNetProfit').textContent = '$' + netProfit.toFixed(2);
  document.getElementById('editProfitMargin').textContent = profitMargin.toFixed(1) + '%';
}


// Configurar auto-cálculo
function setupEditModalCalculations() {
  const fieldsToWatch = [
    'editLoadedMiles',
    'editDeadheadMiles',
    'editRpm',
    'editTotalCharge',
    'editTolls',
    'editOtherCosts',
    'editExtraPay'
  ];

  fieldsToWatch.forEach(fieldId => {
    const field = document.getElementById(fieldId);
    if (field) {
      field.addEventListener('input', () => {
        lastEditedField = fieldId; // recordar cuál fue modificado
        updateEditCalculations();
      });
    }
  });
}

// Guardar cambios desde el modal de edición
async function saveEditedLoad() {
  try {
    if (!currentEditingLoad || !currentEditingLoad.id) {
      throw new Error(" No hay carga válida para editar");
    }

    const user = firebase.auth().currentUser;
    if (!user) throw new Error("Usuario no autenticado");

    debugLog(" saveEditedLoad ejecutado, currentEditingLoad:", currentEditingLoad);

    // Leer valores del modal
    const loadedMiles = parseFloat(document.getElementById('editLoadedMiles')?.value) || 0;
    const deadheadMiles = parseFloat(document.getElementById('editDeadheadMiles')?.value) || 0;
    const totalMiles = loadedMiles + deadheadMiles;

    let rpm = readEditRpm();
    let totalCharge = parseFloat(document.getElementById('editTotalCharge')?.value) || 0;
    const tolls = parseFloat(document.getElementById('editTolls')?.value) || 0;
    const otherCosts = parseFloat(document.getElementById('editOtherCosts')?.value) || 0;
    // Extras de esta carga: el pago extra es ingreso, como los cargos extra
    const extraReason = document.getElementById('editExtraReason')?.value || '';
    const extraPay = Math.max(0, parseFloat(document.getElementById('editExtraPay')?.value) || 0);
    const extraHours = Math.max(0, parseFloat(document.getElementById('editExtraHours')?.value) || 0);
    const incomeExtra = otherCosts + extraPay;
    const repositionMiles = parseFloat(document.getElementById('editRepositionMiles')?.value) || 0;

    const companyName = document.getElementById('editCompanyName')?.value.trim() || '';
    const notes = document.getElementById('editNotes')?.value.trim() || '';
    const editedDate = document.getElementById('editDate')?.value || new Date().toISOString().split('T')[0];
    const loadNumber = document.getElementById('editLoadNumber')?.value.trim() || '';
    const origin = document.getElementById('editOrigin')?.value.trim() || '';
    const destination = document.getElementById('editDestination')?.value.trim() || '';

    if (!origin || !destination) throw new Error(window.i18n?.t('history.origin_dest_required') || 'Origin and destination are required');
    if (totalMiles <= 0) throw new Error(window.i18n?.t('history.total_miles_required') || 'Total miles must be greater than 0');

    // Recalcular flexible RPM Total
    // Cobro = tarifa (rpm x millas) + otros (cargos extra al cliente, ingreso).
    // Tolls = gasto. Misma formula que calculate() y saveLoad() en calculator.js.
    if (lastEditedField === 'editRpm' && totalMiles > 0) {
      totalCharge = (rpm * totalMiles) + incomeExtra;
    } else if (lastEditedField === 'editTotalCharge' && totalMiles > 0) {
      rpm = (totalCharge - incomeExtra) / totalMiles;
    } else if (rpm > 0 && totalMiles > 0) {
      totalCharge = (rpm * totalMiles) + incomeExtra;
    }

    // Costos y ganancias — usar CPM real del usuario
    const costs = window.currentUser?.costs || {};
    const _route = typeof window.loadRouteStates === 'function' ? { states: window.loadRouteStates(origin, destination) } : null;
    if (window.SLSFuelPrices) await window.SLSFuelPrices.load();
    const _exp = typeof window.calculateTotalExpenses === 'function'
      ? window.calculateTotalExpenses(totalMiles, tolls, _route, { total: totalCharge, rate: totalCharge - incomeExtra }) : null;
    // Comision (prueba) se recalcula siempre: depende del cobro, que pudo cambiar
    const commissionTotal = _exp?.commissionTotal || 0;
    const cpm = Number(window.TU_COSTO_REAL?.TOTAL || costs.totalCPM || 0.65);
    const fuelCPM = Number(window.TU_COSTO_REAL?.combustible || costs.combustible || costs.fuelCost || 0.195);
    // Si no cambian millas, peajes ni ruta, se conservan los costos guardados de la carga
    // (editar empresa, notas o tarifa no debe recalcular con los precios de hoy).
    const prev = currentEditingLoad;
    const keepCosts = Number(prev.totalMiles) === totalMiles && Number(prev.tolls || 0) === tolls &&
      (prev.origin || '') === origin && (prev.destination || '') === destination &&
      Number.isFinite(Number(prev.totalExpenses)) && Number(prev.totalExpenses) > 0;
    const fuelCost = keepCosts ? Number(prev.fuelCost || 0) : (_exp ? _exp.fuelCost : totalMiles * fuelCPM);
    const operatingCost = keepCosts ? Number(prev.totalExpenses) - Number(prev.fuelCost || 0) - tolls - (Number(prev.commissionTotal) || 0)
      : (_exp ? _exp.maintenanceCost + _exp.foodCost + _exp.fixedCosts : totalMiles * (cpm - fuelCPM));
    // Tolls son gasto de la carga; "otros" es ingreso (ya esta en totalCharge)
    const totalExpenses = fuelCost + operatingCost + tolls + commissionTotal;
    const netProfit = totalCharge - totalExpenses;
    const profitMargin = totalCharge > 0 ? (netProfit / totalCharge) * 100 : 0;

    // Objeto actualizado
    const updatedData = {
      date: editedDate,
      loadNumber,
      origin,
      destination,
      loadedMiles,
      deadheadMiles,
      totalMiles,
      rpm,
      totalCharge,
      tolls,
      otherCosts,
      // Solo se escriben si el usuario uso la seccion de extras
      ...((extraReason || extraPay || extraHours || currentEditingLoad.extraPay || currentEditingLoad.extraHours)
        ? { extraReason, extraPay, extraHours } : {}),
      ...((commissionTotal > 0 || Number(currentEditingLoad.commissionTotal) > 0)
        ? { dispatchCost: _exp?.dispatchCost || 0, factoringCost: _exp?.factoringCost || 0, commissionTotal } : {}),
      repositionMiles,
      operatingCost,
      fuelCost,
      totalExpenses,
      netProfit,
      profit: netProfit,
      profitPerMile: totalMiles > 0 ? netProfit / totalMiles : 0,
      profitMargin,
      companyName,
      notes,
      updatedAt: firebase.firestore.FieldValue.serverTimestamp()
    };

    // Guardar en Firestore
    const docRef = firebase.firestore().collection("loads").doc(currentEditingLoad.id);
    await docRef.set(updatedData, { merge: true });

    // Actualizar en memoria
    const loadIndex = allData.findIndex(l => l.id === currentEditingLoad.id);
    if (loadIndex !== -1) {
      allData[loadIndex] = { ...allData[loadIndex], ...updatedData };
    }

    closeEditModal();
    showHistoryMessage(window.i18n?.t('history.load_updated') || "Load updated successfully", "success");
    renderFilteredImmediate();

    setTimeout(() => {
      if (currentEditingLoad && currentEditingLoad.id) {
        document.dispatchEvent(new CustomEvent('loadSaved', {
          detail: { loadId: currentEditingLoad.id, action: 'updated' }
        }));
      }
    }, 500);

  } catch (error) {
    debugLog(" Error en saveEditedLoad:", error);
    showHistoryMessage(" Error: " + error.message, "error");
  }
}


// Cerrar modal
function closeEditModal() {
  const modal = document.getElementById('editModal');
  if (modal) {
    modal.classList.add('hidden');
  }
  currentEditingLoad = null;
}

// Cerrar con clic fuera del modal
document.addEventListener('click', function (event) {
  const modal = document.getElementById('editModal');
  if (modal && event.target === modal) {
    closeEditModal();
  }
});



debugLog(" Funciones completas del modal cargadas");

// Re-render dynamic history content on language change
document.addEventListener('languageChanged', () => {
  if (allData.length > 0) {
    populateHistoryMonthSelector();
    populateHistoryYearSelector();
    renderHistoryTable();
    updateCounts();
  }
});

// Event listeners
document.addEventListener("DOMContentLoaded", () => {
  initializeOnce('history-filter-listeners', () => {
    debugLog(" History.js DOM loaded");

    const filterInputs = ['filterOrigin', 'filterDestination', 'historyMonthSelect'];

    filterInputs.forEach(id => {
      const input = document.getElementById(id);
      if (input) {
        let timeoutId;
        const handler = () => {
          clearTimeout(timeoutId);
          window._historyScrollToTable = true;
          timeoutId = setTimeout(renderFilteredImmediate, 300);
        };

        input.addEventListener('change', handler);
        input.addEventListener('keyup', handler);
        input.addEventListener('input', handler); // mobile keyboards fire input, not always keyup
        debugLog(` Filter event listener added to ${id}`);
      }
    });

    // Año: repoblar meses filtrados + limpiar mes + re-renderizar
    const yearSelect = document.getElementById('historyYearSelect');
    if (yearSelect) {
      yearSelect.addEventListener('change', () => {
        const monthSelect = document.getElementById('historyMonthSelect');
        if (monthSelect) monthSelect.value = ''; // limpiar mes al cambiar año
        populateHistoryMonthSelector(); // repoblar solo meses del año elegido
        window._historyScrollToTable = true;
        renderFilteredImmediate();
      });
      debugLog(' Filter event listener added to historyYearSelect (with month repopulate)');
    }

    debugLog(" History event listeners configured");
  });
});

// ===============================
// LISTENERS PARA BOTONES DE HISTORIAL
// ===============================
document.addEventListener("DOMContentLoaded", () => {
  initializeOnce('history-button-listeners', () => {
    // Botón Filtrar
    document.getElementById("filterBtn")?.addEventListener("click", () => {
      debugLog(" Botón Filtrar clicado");
      window._historyScrollToTable = true;
      if (typeof renderFiltered === "function") {
        renderFiltered();
      } else {
        debugLog(" La función renderFiltered no está definida");
      }
    });

    // Botón Exportar a CSV
    document.getElementById("exportExcelBtn")?.addEventListener("click", () => {
      debugLog(" Botón Exportar a CSV clicado");
      if (typeof exportToCSV === "function") {
        exportToCSV(); // ejecuta tu función real
      } else {
        debugLog(" La función exportToCSV no está definida");
      }
    });

  });
});

// ======================================================
// LEX: Analizar historial desde la burbuja
// ======================================================
window.analyzeLexHistory = async function () {
  try {
    debugLog(" [LEX-HISTORY] Iniciando análisis de historial con Lex...");

    // Asegurar que LexAI exista (ya no necesitamos 'new LexAI' por lex-learning.js)
    if (!window.lexAI) {
      window.lexAI = {};
    }

    // Elegir qué datos usar: primero el filtro, si no, todo
    let dataToAnalyze = [];

    if (Array.isArray(filteredData) && filteredData.length > 0) {
      dataToAnalyze = filteredData;
      debugLog(` [LEX-HISTORY] Usando ${filteredData.length} cargas filtradas`);
    } else if (Array.isArray(allData) && allData.length > 0) {
      dataToAnalyze = allData;
      debugLog(` [LEX-HISTORY] Usando todas las ${allData.length} cargas`);
    } else {
      // Si no hay datos cargados todavía, intentamos cargarlos
      if (typeof getLoadHistory === 'function') {
        debugLog(" [LEX-HISTORY] No había datos, llamando getLoadHistory...");
        await getLoadHistory();

        if (Array.isArray(filteredData) && filteredData.length > 0) {
          dataToAnalyze = filteredData;
        } else if (Array.isArray(allData) && allData.length > 0) {
          dataToAnalyze = allData;
        }
      }
    }

    // Si sigue sin haber nada, avisamos
    if (!dataToAnalyze || dataToAnalyze.length === 0) {
      debugLog(" [LEX-HISTORY] No hay cargas para analizar");
      if (window.setLexState) {
        window.setLexState('sad', {
          message: window.i18n?.t('history.lex_no_loads_state') || 'No history loads to analyze yet 😕',
          duration: 4000
        });
      }
      alert(window.i18n?.t('history.lex_no_loads_alert') || 'No history loads to analyze with Lex.');
      return null;
    }

    // Animación / estado de Lex
    if (window.setLexState) {
      window.setLexState('thinking', {
        message: `${window.i18n?.t('history.lex_analyzing') || 'Analyzing'} ${dataToAnalyze.length} ${window.i18n?.t('history.lex_analyzing_loads') || 'loads from your history'} 📚`,
        duration: 4000
      });
    }

    // Llamar al cerebro de Lex (método de la clase LexAI)
    if (window.lexAI && typeof window.lexAI.analyzeHistoryLoads === 'function') {
      const result = await window.lexAI.analyzeHistoryLoads(dataToAnalyze);
      return result;
    } else {
      debugLog("[LEX-HISTORY] lexAI o analyzeHistoryLoads no disponibles");
      if (window.setLexState) {
        window.setLexState('warning', {
          message: window.i18n?.t('history.lex_unavailable') || 'Could not access Lex history analysis ⚙️',
          duration: 4000
        });
      }
      return null;
    }
  } catch (err) {
    debugLog('[LEX-HISTORY] Error en analyzeLexHistory:', err);
    if (window.setLexState) {
      window.setLexState('warning', {
        message: 'Algo falló al analizar el historial con Lex 🛠️',
        duration: 5000
      });
    }
    return null;
  }
};

debugLog(" History.js loaded successfully (CORRECTED VERSION)");

// ========================================
// CUSTOM MONTH PICKER MODAL - Optimizado para móvil
// ========================================

// Abrir el modal de selección de meses
function openMonthPicker() {
  const modal = document.getElementById('monthPickerModal');
  if (!modal) return;

  populateMonthPickerModal();
  modal.classList.remove('hidden');
  document.body.style.overflow = 'hidden';
}

// Cerrar el modal de selección de meses
function closeMonthPicker() {
  const modal = document.getElementById('monthPickerModal');
  if (modal) {
    modal.classList.add('hidden');
    document.body.style.overflow = '';
  }
}

// Poblar el modal con los meses disponibles
function populateMonthPickerModal() {
  const container = document.getElementById('monthButtonsContainer');
  if (!container) return;

  const months = new Set();
  (allData || []).forEach(load => {
    const month = normalizeDate(load.date, "month");
    if (month) months.add(month);
  });

  const sortedMonths = Array.from(months).sort((a, b) => b.localeCompare(a));

  let html = `
    <button onclick="selectMonth('')" class="w-full py-4 px-4 bg-gradient-to-r from-blue-500 to-blue-600 text-white font-semibold rounded-xl hover:from-blue-600 hover:to-blue-700 transition shadow-md flex items-center justify-center gap-2">
      <span>📅</span> ${window.i18n?.t('history.all_months') || 'All Months'}
    </button>
  `;

  sortedMonths.forEach(month => {
    html += `
      <button onclick="selectMonth('${month}')" class="w-full py-3 px-4 rounded-xl font-medium transition flex items-center justify-between" style="background-color: rgba(30, 58, 138, 0.7); color: white; border: 2px solid rgba(96, 165, 250, 0.4);">
        <span class="flex items-center gap-2">
          <span class="text-lg">📆</span> ${month}
        </span>
        <span style="color: rgba(255,255,255,0.6);">→</span>
      </button>
    `;
  });

  if (sortedMonths.length === 0) {
    html = `
      <div class="text-center py-8 text-gray-500">
        <span class="text-4xl mb-2 block">📭</span>
        <p>${window.i18n?.t('history.no_months_registered') || 'No months with registered loads'}</p>
      </div>
    `;
  }

  container.innerHTML = html;
}

// Seleccionar un mes y aplicar el filtro
function selectMonth(month) {
  const selector = document.getElementById('historyMonthSelect');
  if (selector) {
    selector.value = month;
  }

  // Actualizar el botón de mostrar con el mes seleccionado
  const triggerBtn = document.getElementById('monthPickerTrigger');
  if (triggerBtn) {
    triggerBtn.textContent = month || (window.i18n?.t('history.all_months') || 'All Months');
  }

  closeMonthPicker();

  // Aplicar filtro automáticamente
  window._historyScrollToTable = true;
  if (typeof applyFilters === 'function') {
    applyFilters();
  } else if (typeof renderFiltered === 'function') {
    renderFiltered();
  }
}

// Inicializar el trigger button para el month picker en móvil
function initMobileMonthPicker() {
  const selector = document.getElementById('historyMonthSelect');
  if (!selector) return;

  // Detectar si es móvil
  const isMobile = window.innerWidth <= 768;

  if (isMobile) {
    // Prevenir que se abra el select nativo
    selector.addEventListener('mousedown', function (e) {
      if (window.innerWidth <= 768) {
        e.preventDefault();
        openMonthPicker();
      }
    });

    selector.addEventListener('touchstart', function (e) {
      if (window.innerWidth <= 768) {
        e.preventDefault();
        openMonthPicker();
      }
    });
  }
}

// Inicializar cuando se cargue la página
document.addEventListener('DOMContentLoaded', initMobileMonthPicker);

window.getLoadHistory = getLoadHistory;
window.renderFiltered = renderFiltered;
window.exportToCSV = exportToCSV;
window.editLoad = editLoad;
window.deleteLoad = deleteLoad;
window.openMonthPicker = openMonthPicker;
window.closeMonthPicker = closeMonthPicker;
window.selectMonth = selectMonth;

// Función de ordenamiento pública
function sortHistoryBy(column) {
  if (window.currentHistorySort.column === column) {
    window.currentHistorySort.asc = !window.currentHistorySort.asc;
  } else {
    window.currentHistorySort.column = column;
    window.currentHistorySort.asc = true; // Default asc for new column

    // Excepciones: Fecha y montos suelen ser mejor desc por defecto
    if (['date', 'totalCharge', 'profit', 'totalMiles', 'rpm'].includes(column)) {
      window.currentHistorySort.asc = false;
    }
  }

  // Actualizar indicadores visuales (flechas)
  updateSortIndicators();

  // Re-renderizar
  renderFilteredImmediate();
}

function updateSortIndicators() {
  // Resetear todos
  document.querySelectorAll('.history-sort-icon').forEach(el => el.textContent = '↕');

  // Setear el activo
  const activeIcon = document.getElementById(`sort-hist-${window.currentHistorySort.column}`);
  if (activeIcon) {
    activeIcon.textContent = window.currentHistorySort.asc ? '↑' : '↓';
    activeIcon.className = 'history-sort-icon ml-1 text-blue-600 font-bold';
  }
}

// Exponer globalmente
window.sortHistoryBy = sortHistoryBy;
window.updateSortIndicators = updateSortIndicators;
