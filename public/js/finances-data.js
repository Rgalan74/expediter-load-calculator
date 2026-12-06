/**
 * finances-data.js
 * Data loading and processing for financial module
 * Extracted from finances.js - Consolidates duplicate load functions
 * Version: 1.0.0
 */

// ============================
//  PAYMENT FIELDS PROCESSOR
// ============================

/**
 * Ensure all loads have payment status fields
 * Calculates expected payment dates automatically
 * @param {Array} loads - Array of load objects
 * @returns {Array} Loads with payment fields ensured
 */
function ensurePaymentFields(loads) {
    return loads.map(load => {
        if (!load.paymentStatus) {
            // Same term as calculator.js calculatePaymentDate: load date + 15 days.
            // YYYY-MM-DD is a local calendar day, not a UTC instant.
            const PAYMENT_TERM_DAYS = 15;
            const m = String(load.date || '').match(/^(\d{4})-(\d{2})-(\d{2})/);
            const paymentDate = m ? new Date(+m[1], +m[2] - 1, +m[3], 12) : new Date(load.date);
            let expectedPaymentDate = null;
            if (Number.isFinite(paymentDate.getTime())) {
                paymentDate.setDate(paymentDate.getDate() + PAYMENT_TERM_DAYS);
                expectedPaymentDate = formatDateLocal(paymentDate);
            }

            return {
                ...load,
                paymentStatus: 'pending',
                expectedPaymentDate,
                actualPaymentDate: null,
            };
        }
        return load;
    });
}

// ============================
//  DATA PROCESSORS
// ============================

/**
 * Process a Firestore load document
 * @param {Object} doc - Firestore document
 * @returns {Object} Processed load object
 */
function processLoadDocument(doc) {
    const data = doc.data();
    let date = data.date;

    if (!date && data.createdAt) {
        try {
            date = data.createdAt.toDate().toISOString().split("T")[0];
        } catch (e) {
            date = new Date().toISOString().split("T")[0];
        }
    }
    if (!date) date = new Date().toISOString().split("T")[0];

    return {
        id: doc.id,
        date: date,
        loadNumber: data.loadNumber || "",
        companyName: data.companyName || "",
        origin: data.origin || "-",
        destination: data.destination || "-",

        // Financial fields
        totalMiles: Number(data.totalMiles || 0),
        totalCharge: Number(data.totalCharge || 0),
        netProfit: Number(data.netProfit || 0),
        rpm: Number(data.rpm || 0),
        operatingCost: Number(data.operatingCost || 0),
        fuelCost: Number(data.fuelCost || 0),
        tolls: Number(data.tolls || 0),
        otherCosts: Number(data.otherCosts || 0),
        loadedMiles: Number(data.loadedMiles || 0),

        // Payment fields
        paymentStatus: data.paymentStatus || "pending",
        actualPaymentDate: data.actualPaymentDate || null,
        paymentDate: data.paymentDate || null,
        expectedPaymentDate: data.expectedPaymentDate || null
    };
}

/**
 * Process a Firestore expense document
 * @param {Object} doc - Firestore document
 * @returns {Object} Processed expense object
 */
function processExpenseDocument(doc) {
    const data = doc.data();
    let date = data.date;

    if (!date && data.createdAt) {
        try {
            date = data.createdAt.toDate().toISOString().split("T")[0];
        } catch (e) {
            date = new Date().toISOString().split("T")[0];
        }
    }
    if (!date) date = new Date().toISOString().split("T")[0];

    return {
        id: doc.id,
        date: date,
        amount: Number(data.amount || 0),
        type: data.type || "",
        category: data.category || data.type || "",
        description: data.description || "",
        deductible: data.deductible || false
    };
}

/**
 * Filter data by period
 * @param {Array} items - Array of items with date field
 * @param {string} period - 'all', 'YYYY', or 'YYYY-MM'
 * @returns {Array} Filtered items
 */
function filterByPeriod(items, period) {
    if (period === "all") return items;
    // Semana: "YYYY-MM-DD~YYYY-MM-DD" (lunes a domingo, incluidos)
    if (typeof period === "string" && period.includes("~")) {
        const [from, to] = period.split("~");
        return items.filter(item => {
            const d = String(item.date || "").slice(0, 10);
            return d >= from && d <= to;
        });
    }

    return items.filter(item => {
        const itemDate = item.date;
        if (period.includes("-")) {
            return itemDate.startsWith(period); // YYYY-MM
        } else {
            return itemDate.startsWith(period); // YYYY
        }
    });
}

// ============================
//  MAIN DATA LOADING FUNCTION
//  ⚠️ CONSOLIDATED from loadFinancialData + loadFinancesData
// ============================

/**
 * Load financial data from Firebase
 * Consolidates two previous duplicate functions into one
 * @param {string} period - Period filter ('all', 'YYYY', or 'YYYY-MM')
 * @returns {Promise<Object>} {loads, expenses, kpis}
 */
async function loadFinancialData(period = "all", forceReload = false) {
    if (!window.currentUser) {
        throw new Error("Usuario no autenticado");
    }

    const uid = window.currentUser.uid;

    // --- CACHE: reutilizar datos en memoria si ya se cargaron ---
    if (!forceReload && window.financesLoaded &&
        Array.isArray(window._allFinancesRaw) && Array.isArray(window._allExpensesRaw)) {
        debugFinances('[FINANCES] Cache hit — sin Firestore');
        const filteredLoads = filterByPeriod(window._allFinancesRaw, period);
        const filteredExpenses = filterByPeriod(window._allExpensesRaw, period);
        window.financesData = filteredLoads;
        window.expensesData = filteredExpenses;
        window.currentFinancesData = { loads: filteredLoads, expenses: filteredExpenses };
        const kpis = calculateKPIs(filteredLoads, filteredExpenses);
        return { loads: filteredLoads, expenses: filteredExpenses, kpis };
    }

    debugFinances("🔄 Cargando TODOS los datos sin filtrar...");

    try {
        // Load all loads from Firebase
        const loadSnapshot = await window.db
            .collection("loads")
            .where("userId", "==", uid)
            .get();

        // Process and ensure payment fields
        allFinancesData = ensurePaymentFields(
            loadSnapshot.docs.map(doc => processLoadDocument(doc))
        );

        // Load all expenses from Firebase
        const expenseSnapshot = await window.db
            .collection("expenses")
            .where("userId", "==", uid)
            .get();

        allExpensesData = expenseSnapshot.docs.map(doc => processExpenseDocument(doc));

        // Guardar copia raw para cache
        window._allFinancesRaw = allFinancesData;
        window._allExpensesRaw = allExpensesData;

        // Filter by period
        const filteredLoads = filterByPeriod(allFinancesData, period);
        const filteredExpenses = filterByPeriod(allExpensesData, period);

        // Update global variables
        window.financesData = filteredLoads;
        window.expensesData = filteredExpenses;
        window.allFinancesData = allFinancesData;
        window.allExpensesData = allExpensesData;

        // Marcar como cargado y guardar referencia del período actual
        window.financesLoaded = true;
        window.currentFinancesData = { loads: filteredLoads, expenses: filteredExpenses };

        debugFinances(`✅ Datos cargados: ${filteredLoads.length} cargas, ${filteredExpenses.length} gastos`);
        debugFinances(`📊 Cargas con actualPaymentDate: ${allFinancesData.filter(load => load.actualPaymentDate).length}`);

        // Calculate KPIs
        const kpis = calculateKPIs(filteredLoads, filteredExpenses);

        return {
            loads: filteredLoads,
            expenses: filteredExpenses,
            kpis: kpis
        };

    } catch (error) {
        debugLog("❌ Error cargando datos financieros:", error);
        throw error;
    }
}

// ============================
//  LEGACY COMPATIBILITY
//  Keep old function name as alias
// ============================

/**
 * @deprecated Use loadFinancialData instead
 * Kept for backward compatibility
 */
async function loadFinancesData(period = "all", forceReload = false) {
    debugFinances("⚠️ loadFinancesData is deprecated, using loadFinancialData");
    return await loadFinancialData(period, forceReload);
}

// ============================
//  EXPOSE GLOBALLY
// ============================
if (typeof window !== 'undefined') {
    window.loadFinancialData = loadFinancialData;
    window.loadFinancesData = loadFinancesData; // Legacy support
    window.ensurePaymentFields = ensurePaymentFields;
    window.processLoadDocument = processLoadDocument;
    window.processExpenseDocument = processExpenseDocument;
    window.filterByPeriod = filterByPeriod;
}

debugFinances("✅ Data module loaded successfully");
