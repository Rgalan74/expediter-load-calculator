//  main.js - VERSIÍ CORREGIDA SIN BUCLE INFINITO

// Estado global de la aplicación
let appState = {
    currentTab: 'calculator',
    isLoading: false
};

// HELPER FUNCTION - Esperar a que una función esté disponible (resuelve race conditions)
function waitForFunction(funcName, timeout = 5000) {
    return new Promise((resolve, reject) => {
        const start = Date.now();
        let attempts = 0;

        const check = () => {
            attempts++;
            const elapsed = Date.now() - start;

            if (typeof window[funcName] === 'function') {
                debugLog(` [MAIN] Function '${funcName}' available after ${attempts} attempts (${elapsed}ms)`);
                resolve();
            } else if (elapsed > timeout) {
                debugLog(` [MAIN] Timeout: '${funcName}' not available after ${timeout}ms`);
                reject(new Error(`Timeout waiting for ${funcName}`));
            } else {
                setTimeout(check, 50); // Revisar cada 50ms
            }
        };

        check();
    });
}

//  FUNCIÍ PRINCIPAL - openTab (MEJORADA)
function openTab(tabId) {
    debugLog(` [MAIN] Opening tab: ${tabId}`);

    try {
        if (appState.isLoading) {
            debugLog("[MAIN] App is loading, ignoring tab change");
            return;
        }

        // Ocultar todas las tabs
        document.querySelectorAll('.tab-content').forEach(tab => {
            tab.classList.remove('tab-active');
            tab.classList.add('hidden');
        });

        // Mostrar la tab seleccionada
        const targetTab = document.getElementById(tabId);
        if (targetTab) {
            targetTab.classList.add('tab-active');
            targetTab.classList.remove('hidden');
            appState.currentTab = tabId;
            syncNavButtons(tabId);
            if (tabId !== 'zones' && typeof svgMapLoaded !== 'undefined') svgMapLoaded = false;
            debugLog(` [MAIN] Tab ${tabId} activated`);
        } else {
            debugLog(`Â [MAIN] Tab element not found: ${tabId}`);
            return;
        }

        //  CARGAR DATOS CON VERIFICACIÍ DE USUARIO
        if (window.currentUser) {
            loadTabData(tabId);
        } else {
            debugLog(` [MAIN] No user available for tab ${tabId}, will load when user is ready`);
        }

    } catch (error) {
        debugLog(`Â [MAIN] Error opening tab ${tabId}:`, error);
        showMessage("Error al cambiar de pestaña", "error");
    }
}

//  FUNCIÍ MEJORADA - Cargar datos de tab
async function loadTabData(tabId) {
    debugLog(` [MAIN] Loading data for tab: ${tabId}`);

    // Verificar que la tab esté visible
    const tabElement = document.getElementById(tabId);
    if (!tabElement || tabElement.classList.contains('hidden')) {
        debugLog(` [MAIN] Tab ${tabId} not visible, skipping data load`);
        return;
    }

    if (!window.currentUser && tabId !== 'calculator') {
        debugLog(` [MAIN] No user available for ${tabId}, skipping data load`);
        return;
    }

    try {
        switch (tabId) {
            case 'calculator':
                debugLog(" [MAIN] Calculator tab - no data loading needed");
                break;

            case 'history':
                debugLog(" [MAIN] Loading history data...");
                if (typeof getLoadHistory === 'function') getLoadHistory();
                break;

            case 'finances':
                debugLog(" [MAIN] Tab Finanzas abierta, activando Resumen...");
                if (typeof window.renderMonthTracker === 'function') window.renderMonthTracker();
                initPeriodSelectors("global");

                // La carga de datos ahora usa caché inteligente
                const y = document.getElementById('yearSelect')?.value;
                const m = document.getElementById('monthSelect')?.value;
                const period = typeof window.periodFromSelectors === 'function'
                    ? window.periodFromSelectors('global')
                    : ((y && m) ? `${y}-${String(m).padStart(2, '0')}` : "all");

                // SOLUCIÃ“N RACE CONDITION: Esperar a que loadFinancesData esté disponible
                try {
                    debugLog(" [MAIN] Esperando loadFinancesData...");
                    await waitForFunction('loadFinancesData', 5000);

                    debugLog(" [MAIN] Auto-cargando Finanzas con período:", period);
                    const result = await window.loadFinancesData(period);

                    updateFinancialKPIs(result.kpis);
                    updateExpenseCategories();
                    renderExpensesList(result.expenses);
                    updateFinancialCharts("global");
                    updateBusinessMetrics();

                    debugLog(" [MAIN] Datos financieros cargados exitosamente");
                } catch (err) {
                    debugLog(" [MAIN] Error cargando datos financieros:", err);
                    if (typeof showMessage === 'function') {
                        showMessage("Error al cargar datos financieros. Por favor recarga la página.", "error");
                    }
                }
                break;

            case 'reports':
                debugLog(" [MAIN] Opening Finances REPORTS tab");
                setTimeout(() => {
                    initPeriodSelectors("reports");
                    // No generar reporte automáticamente - el usuario debe hacer clic en el botón
                }, 200);
                break;

            case 'accounts':
                debugLog(" [MAIN] Opening Finances ACCOUNTS tab");
                setTimeout(() => {
                    initPeriodSelectors("accounts");
                    if (typeof loadAccountsData === "function") loadAccountsData();
                }, 200);
                break;

            case 'zones':
                debugLog(" [MAIN] Loading zones data...");
                if (typeof loadZonesData === 'function') loadZonesData();
                if (typeof loadMarketNotes === 'function') loadMarketNotes();
                if (typeof initNoteZoneAutocomplete === 'function') initNoteZoneAutocomplete();
                break;

            case 'settings':
                debugLog(" [MAIN] Loading settings...");
                if (typeof loadSettings === 'function') loadSettings();
                break;

            default:
                debugLog(` [MAIN] No specific handler for tab: ${tabId}`);
        }
    } catch (error) {
        debugLog(`Â [MAIN] Error loading data for tab ${tabId}:`, error);
        if (typeof showMessage === 'function') {
            showMessage(`Error cargando ${tabId}`, "error");
        }
    }
}



//  Setup navegación
function setupNavigation() {
    debugLog(" [MAIN] Setting up navigation");

    const tabButtons = document.querySelectorAll(".tab-link, .tab-btn:not(.dropdown-finanzas .tab-btn)");

    debugLog(` [MAIN] Found ${tabButtons.length} tab buttons`);

    tabButtons.forEach((btn) => {
        const tabId = btn.getAttribute("data-tab");

        //  Si no tiene data-tab, ignorar el botón (ej: Finanzas 
        if (!tabId) {
            debugLog("[MAIN] Tab button missing data-tab attribute, skipping:", btn);
            return;
        }

        // Remover listeners previos para evitar duplicados
        const newBtn = btn.cloneNode(true);
        btn.parentNode.replaceChild(newBtn, btn);

        newBtn.addEventListener("click", (e) => {
            e.preventDefault();
            e.stopPropagation();
            debugLog(` [MAIN] Tab button clicked: ${tabId}`);

            // Actualizar estado visual
            updateTabButtonState(newBtn);

            // Abrir la tab correspondiente
            openTab(tabId);

            // Cerrar menú móvil si está abierto
            const mobileMenu = document.getElementById('mobileMenu');
            if (mobileMenu && !mobileMenu.classList.contains('hidden')) {
                mobileMenu.classList.add('hidden');
                mobileMenu.classList.remove('scale-y-100', 'opacity-100');
                mobileMenu.classList.add('scale-y-0', 'opacity-0');
            }

            //  Si el botón pertenece al menú desplegable de Finanzas  cerrar menú
            const dropdown = document.querySelector(".dropdown-finanzas");
            if (dropdown && dropdown.contains(newBtn)) {
                dropdown.classList.add("hidden");
                debugLog(" [MAIN] Dropdown de Finanzas cerrado tras seleccionar:", tabId);
            }
            if (newBtn.classList.contains("tab-btn")) {
                const parentDropdown = newBtn.closest(".dropdown-finanzas");
                if (parentDropdown) {
                    parentDropdown.querySelectorAll(".tab-btn").forEach((subBtn) => {
                        subBtn.classList.remove("bg-blue-50", "text-blue-600", "font-bold");
                    });
                    newBtn.classList.add("bg-blue-50", "text-blue-600", "font-bold");
                }
            }

        });

    });

    debugLog(" [MAIN] Navigation setup completed");
}
//  Toggle para el menú de Finanzas usando posición FIXED
document.addEventListener("DOMContentLoaded", () => {
    initializeOnce('main-finances-dropdown', () => {
        const finanzasBtn = document.getElementById("finanzasMenuBtn");
        const dropdown = document.querySelector(".dropdown-finanzas");

        if (finanzasBtn && dropdown) {
            finanzasBtn.addEventListener("click", (e) => {
                e.preventDefault();

                // Calcular posición bajo el botón
                const rect = finanzasBtn.getBoundingClientRect();
                dropdown.style.top = `${rect.bottom + 5}px`; // 5px de espacio
                dropdown.style.left = `${rect.left}px`;

                dropdown.classList.toggle("hidden");
            });

            //  Cerrar al hacer click fuera
            document.addEventListener("click", (e) => {
                if (!finanzasBtn.contains(e.target) && !dropdown.contains(e.target)) {
                    dropdown.classList.add("hidden");
                }
            });
        }
    });
});


function updateTabButtonState(activeButton) {
    // Remover estado activo de todos los botones
    document.querySelectorAll(".tab-link").forEach((b) => {
        b.classList.remove("tab-pill-active");
        b.classList.add("tab-pill-inactive");
        // Clean up old utility classes just in case
        b.classList.remove("text-blue-600", "font-bold", "bg-blue-100", "shadow-sm");
    });

    // Activar el botón seleccionado y sus gemelos (menú lateral, menú móvil, barra inferior)
    activeButton.classList.remove("tab-pill-inactive");
    activeButton.classList.add("tab-pill-active");
    syncNavButtons(activeButton.getAttribute("data-tab"));
}

// Marca como activos todos los botones de navegación de una pestaña
function syncNavButtons(tabId) {
    if (!tabId) return;
    document.querySelectorAll(".tab-link[data-tab]").forEach((b) => {
        const on = b.getAttribute("data-tab") === tabId;
        b.classList.toggle("tab-pill-active", on);
        b.classList.toggle("tab-pill-inactive", !on);
        if (on) b.setAttribute("aria-current", "page"); else b.removeAttribute("aria-current");
    });
}
window.syncNavButtons = syncNavButtons;

//  Setup del logout button
function setupLogout() {
    // Definir funcion global para el boton movil (onclick="logout()")
    window.logout = async () => {
        debugLog(" [MAIN] Logging out...");
        try {
            if (auth) {
                await auth.signOut();
                debugLog(" [MAIN] User signed out successfully");
                window.location.href = 'auth.html';
            }
        } catch (error) {
            debugLog("  [MAIN] Error signing out:", error);
            if (typeof showMessage === 'function') {
                showMessage("Error al cerrar sesión", "error");
            } else {
                alert("Error al cerrar sesión");
            }
        }
    };

    // Boton Desktop
    const logoutBtn = document.getElementById('logoutBtn');
    if (logoutBtn) {
        logoutBtn.addEventListener('click', (e) => {
            e.preventDefault();
            window.logout();
        });
        debugLog(" [MAIN] Desktop Logout button configured");
    }

    // Boton Movil (listener adicional por si acaso)
    const mobileLogoutBtn = document.getElementById('mobileLogoutBtn');
    if (mobileLogoutBtn) {
        mobileLogoutBtn.addEventListener('click', (e) => {
            e.preventDefault();
            window.logout();
        });
        debugLog(" [MAIN] Mobile Logout button configured");
    }
}

//  Setup inicial de la app
function setupInitialApp() {
    debugLog(" [MAIN] Setting up initial app...");

    try {
        setupNavigation();
        setupLogout();

        // NUEVO: Verificar si hay un hash en la URL (ej: #settings)
        const hash = window.location.hash.substring(1); // Eliminar el #
        let initialTab = 'calculator';

        if (hash && document.getElementById(hash)) {
            initialTab = hash;
            debugLog(` [MAIN] URL hash detected, opening tab: ${hash}`);
        }

        // Setup tab inicial (calculadora o la del hash)
        const defaultBtn = document.querySelector(`[data-tab="${initialTab}"]`);
        if (defaultBtn) {
            updateTabButtonState(defaultBtn);
            openTab(initialTab);
            debugLog(` [MAIN] Tab inicial abierta: ${initialTab}`);
        }

        debugLog(" [MAIN] Initial app setup completed");
    } catch (error) {
        debugLog("Â [MAIN] Error during app setup:", error);
    }
    //  Avisar que main.js ya terminó de inicializar
    window.mainJsReady = true;
    document.dispatchEvent(new Event("mainJsReady"));
    if (typeof debugLog === "function") {
        debugLog(" mainJsReady disparado desde main.js");
    } else {
        debugLog(" mainJsReady disparado desde main.js");
    }


}

//  FUNCIÍ MEJORADA - loadInitialData
function loadInitialData() {
    debugLog(" [MAIN] Loading initial data after authentication");

    if (window.currentUser && appState.currentTab) {
        debugLog(` [MAIN] Loading data for current tab: ${appState.currentTab}`);
        loadTabData(appState.currentTab);
    } else {
        debugLog(" [MAIN] Cannot load initial data:", {
            user: !!window.currentUser,
            currentTab: appState.currentTab
        });
    }
}

//  FUNCIÍ DE DEBUG SIMPLIFICADA (ADAPTADA A 3 SUBTABS)
function debugFinancesSetup() {
    debugLog(" [MAIN] === DEBUGGING FINANCES SETUP ===");
    debugLog(" DOM elements check:");

    const criticalElements = [
        // Resumen
        'yearSelect',
        'monthSelect',

        // Reportes
        'reportYear',
        'reportMonth',

        // Cuentas
        'accountsYear',
        'accountsMonth',

        // KPIs y grÍ¡ficos
        'totalRevenue',
        'totalExpenses',
        'netProfit',
        'profitMarginPercent',
        'cashFlowChart',
        'expenseBreakdownChart'
    ];

    criticalElements.forEach(id => {
        const element = document.getElementById(id);
        debugLog(` ${id}: ${element ? ' Found' : 'Â Missing'}`);
    });

    debugLog(" Functions check:");
    debugLog(` loadFinancesData: ${typeof loadFinancesData}`);
    debugLog(` firebase: ${typeof firebase}`);
    debugLog(` Chart: ${typeof Chart}`);

    debugLog(" User check:");
    debugLog(` currentUser: ${window.currentUser?.email || 'null'}`);

    debugLog("=====================================");
}

//  Event listeners para refrescar cuando se guarde una carga
document.addEventListener('loadSaved', () => {
    debugLog(" [MAIN] Load saved, refreshing current tab data");
    if (window.currentUser && appState.currentTab) {
        loadTabData(appState.currentTab);
    }
});

//  NUEVO EVENT LISTENER - Cuando el usuario se autentica
document.addEventListener('userStateChanged', (event) => {
    const { user } = event.detail || {};
    debugLog(" [MAIN] User state changed:", user?.email || 'logged out');

    if (user) {
        debugLog(" [MAIN] User authenticated, loading current tab data");
        setTimeout(() => {
            loadInitialData();
        }, 1000);
    }
});

//  Inicialización cuando DOM esté listo
document.addEventListener("DOMContentLoaded", () => {
    initializeOnce('main-setup-app', () => {
        debugLog(" [MAIN] DOM loaded - Setting up app");

        // Setup inmediato
        setupInitialApp();
    });
});

// NUEVO: Escuchar cambios en el hash (para navegación con #)
window.addEventListener('hashchange', () => {
    const hash = window.location.hash.substring(1);
    if (hash && document.getElementById(hash)) {
        debugLog(` [MAIN] Hash changed to: ${hash}, switching tab`);
        const btn = document.querySelector(`[data-tab="${hash}"]`);
        if (btn) {
            updateTabButtonState(btn);
            openTab(hash);
        }
    }
});


// Debug utilities — solo disponibles cuando DEBUG_MODE está activo
if (window.DEBUG_MODE) {
    window.appState = appState;
    window.debugApp = () => {
        debugLog("[MAIN] Debug:", {
            currentTab: appState.currentTab,
            currentUser: window.currentUser?.email || 'null',
            availableFunctions: {
                getLoadHistory: typeof getLoadHistory,
                loadDashboardData: typeof loadDashboardData,
                loadFinancesData: typeof loadFinancesData,
                loadZonesData: typeof loadZonesData,
                openTab: typeof openTab
            },
            domElements: {
                financesPeriodSelect: !!document.getElementById('financesPeriodSelect'),
                totalRevenue: !!document.getElementById('totalRevenue'),
                cashFlowChart: !!document.getElementById('cashFlowChart')
            },
            libraries: {
                firebase: typeof firebase,
                Chart: typeof Chart
            }
        });
    };
    window.manualLoadFinances = () => {
        if (typeof loadFinancesData === 'function' && window.currentUser) {
            debugLog("[MAIN] Manual finances load...");
            loadFinancesData();
        } else {
            debugLog("[MAIN] Cannot load finances manually:", {
                function: typeof loadFinancesData,
                user: !!window.currentUser
            });
        }
    };
}
//  Submenu interno de Finanzas
document.addEventListener("DOMContentLoaded", () => {
    initializeOnce('main-finances-subtabs', () => {
        const subtabButtons = document.querySelectorAll(".fin-subtab");
        const subtabContents = document.querySelectorAll(".fin-subcontent");

        function activateSubtab(target) {
            debugLog(" DEBUG activateSubtab  target:", target);

            // Resetear botones - Estilo "Pill" inactivo
            subtabButtons.forEach(b => {
                b.classList.remove("bg-white", "text-blue-600", "shadow-sm", "font-bold");
                b.classList.add("text-gray-600", "hover:text-gray-900");
            });

            const btn = document.querySelector(`.fin-subtab[data-subtab='${target}']`);
            if (btn) {
                // Estilo "Pill" activo
                btn.classList.remove("text-gray-600", "hover:text-gray-900");
                btn.classList.add("bg-white", "text-blue-600", "shadow-sm", "font-bold");
            }

            // Mostrar solo el contenido seleccionado
            subtabContents.forEach(c => c.classList.add("hidden"));
            const content = document.getElementById(`finances-${target}`);
            debugLog(" DEBUG subtab content:", content);
            if (content) {
                content.classList.remove("hidden");
            }

            debugLog(` [FINANCES] Subtab activado: ${target}`);

            if (target === "summary") {
                debugLog(" [FINANCES] Entrando a summary");
                initPeriodSelectors("global");
                setTimeout(() => {
                    debugLog(" [FINANCES] Ejecutando loadFinancesData desde summary");
                    window.loadFinancesData?.("all");
                }, 200);
            }

            if (target === "reports") {
                debugLog(" [FINANCES] Entrando a reports");
                initPeriodSelectors("reports");
                // No generar reporte automáticamente - el usuario debe hacer clic en el botón
            }

            if (target === "accounts") {
                debugLog(" [FINANCES] Entrando a accounts");
                initPeriodSelectors("accounts");
                if (typeof loadAccountsData === "function") {
                    loadAccountsData();
                } else {
                    debugLog(" loadAccountsData no existe");
                }
            }
        }

        // Evento click en botones
        subtabButtons.forEach(btn => {
            btn.addEventListener("click", () => {
                const target = btn.getAttribute("data-subtab");
                activateSubtab(target);
            });
        });

        //  Mostrar "Resumen" por defecto al entrar en Finanzas
        document.addEventListener("financesOpened", () => {
            activateSubtab("summary");
        });
        // Estado inicial: solo marcar "Resumen" como activo (antes ninguna se veía
        // activa). No llama a activateSubtab para no cargar datos antes del login.
        const _summaryBtn = document.querySelector(".fin-subtab[data-subtab='summary']");
        if (_summaryBtn) {
            _summaryBtn.classList.remove("text-gray-600", "hover:text-gray-900");
            _summaryBtn.classList.add("bg-white", "text-blue-600", "shadow-sm", "font-bold");
        }
    });
});



// Exponer globalmente para que config.js la llame de forma defensiva
window.loadInitialData = loadInitialData;
