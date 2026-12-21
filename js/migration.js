/* ==========================================================================
   LifeSync — Local-First Cache & Safe Legacy LocalStorage Audit/Migration
   ========================================================================== */

(function (global) {
  const S = global.LifeSyncStore;
  const LEGACY_KEYS = ["lifesync_2027_planner_v1", "solene_2027_planner_v1"];
  const SEED_LOG_DATES = new Set(["2027-01-01", "2027-01-02", "2027-01-03", "2027-01-04", "2027-01-05"]);

  function getCacheKey(userId) {
    return `lifesync_cache_${userId}`;
  }

  function saveCache(userId, plannerState, financeState) {
    if (!userId) return;
    try {
      global.localStorage.setItem(
        getCacheKey(userId),
        JSON.stringify({
          cachedAt: new Date().toISOString(),
          planner: plannerState,
          finance: financeState
        })
      );
    } catch {
      // Ignore quota errors
    }
  }

  function loadCache(userId) {
    if (!userId) return null;
    try {
      const raw = global.localStorage.getItem(getCacheKey(userId));
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  }

  function clearCache(userId) {
    if (!userId) return;
    try {
      global.localStorage.removeItem(getCacheKey(userId));
    } catch {
      // Ignore
    }
  }

  /**
   * Checks whether an ID matches LifeSync/Solene's uid(prefix) generator:
   * `${prefix}_${Date.now().toString(36)}_${random5}`
   * with a plausible creation timestamp (>= Nov 2023).
   */
  function hasValidLegacyUid(id) {
    if (typeof id !== "string") return false;
    const m = id.match(/^[a-z]{1,4}_([0-9a-z]+)_[0-9a-z]{4,8}$/);
    if (!m) return false;
    const ts = parseInt(m[1], 36);
    return Number.isFinite(ts) && ts >= 1700000000000 && ts <= Date.now() + 86400000;
  }

  function isSeedMatch(item, seedList, compareFields) {
    if (!item || !item.id) return false;
    const match = seedList.find((x) => x.id === item.id);
    if (!match) return false;
    return compareFields.every((f) => String(item[f] ?? "") === String(match[f] ?? ""));
  }

  function emptyBucket() {
    return {
      tasks: [],
      savedNotes: [],
      brainDumps: [],
      routines: { morning: [], night: [], skincareAM: [], skincarePM: [], habits: [], logs: {} },
      goals: [],
      books: [],
      supplements: [],
      supplementLogs: {},
      wellnessLogs: {},
      finance: { transactions: [], savingsGoals: [], bills: [] }
    };
  }

  function auditLocalStorage() {
    let raw = null;
    let sourceKey = "";
    for (const key of LEGACY_KEYS) {
      const val = global.localStorage.getItem(key);
      if (val) {
        raw = val;
        sourceKey = key;
        break;
      }
    }

    if (!raw) return null;
    let parsed = null;
    try {
      parsed = JSON.parse(raw);
    } catch {
      return null;
    }
    if (!parsed || typeof parsed !== "object") return null;

    const seed = S.createSeedState();
    const seedFin = S.createSeedFinance();

    const result = {
      sourceKey,
      defaults: {
        waterGoal: parsed.meta?.waterGoal,
        readingGoal2027: parsed.meta?.readingGoal2027,
        currency: parsed.meta?.currency
      },
      excludedMenstrualKeys: [
        ...(parsed.meta?.cycleLength !== undefined ? ["meta.cycleLength"] : []),
        ...(parsed.meta?.periodLength !== undefined ? ["meta.periodLength"] : []),
        ...(parsed.health?.lastPeriodStart ? ["health.lastPeriodStart"] : []),
        ...(parsed.health?.periodDates ? ["health.periodDates"] : []),
        ...(parsed.health?.viewMonth ? ["health.viewMonth"] : [])
      ],
      seeded: [],
      genuine: emptyBucket(),
      ambiguous: emptyBucket()
    };

    const classifyArray = (arr, seedArr, fields, targetKey, subGroup = null) => {
      for (const item of arr || []) {
        if (!item || typeof item !== "object") continue;
        const hasSeedId = seedArr.some((s) => s.id === item.id);
        if (hasSeedId && isSeedMatch(item, seedArr, fields)) {
          result.seeded.push({ type: targetKey, id: item.id });
        } else if (!hasSeedId && hasValidLegacyUid(item.id)) {
          if (subGroup) result.genuine[subGroup][targetKey].push(item);
          else result.genuine[targetKey].push(item);
        } else {
          // Altered seed ID or custom/unknown ID without legacy uid() provenance -> Ambiguous
          if (subGroup) result.ambiguous[subGroup][targetKey].push(item);
          else result.ambiguous[targetKey].push(item);
        }
      }
    };

    classifyArray(parsed.tasks, seed.tasks, ["title", "category"], "tasks");
    classifyArray(parsed.savedNotes, seed.savedNotes, ["text", "category"], "savedNotes");
    classifyArray(parsed.brainDumps, seed.brainDumps, ["raw"], "brainDumps");
    classifyArray(parsed.goals, seed.goals, ["title", "timeframe"], "goals");
    classifyArray(parsed.books, seed.books, ["title", "author"], "books");
    classifyArray(parsed.health?.supplements, seed.health.supplements, ["name", "dosage"], "supplements");

    if (parsed.finance) {
      classifyArray(parsed.finance.transactions, seedFin.transactions, ["title", "amount", "date"], "transactions", "finance");
      classifyArray(parsed.finance.savingsGoals, seedFin.savingsGoals, ["title", "target"], "savingsGoals", "finance");
      classifyArray(parsed.finance.bills, seedFin.bills, ["title", "amount"], "bills", "finance");
    }

    for (const listType of ["morning", "night", "skincareAM", "skincarePM", "habits"]) {
      const seedList = seed.routines[listType] || [];
      for (const item of parsed.routines?.[listType] || []) {
        if (!item || typeof item !== "object") continue;
        if (seedList.some((s) => s.id === item.id && s.label === item.label)) {
          result.seeded.push({ type: `routines.${listType}`, id: item.id });
        } else if (!seedList.some((s) => s.id === item.id) && hasValidLegacyUid(item.id)) {
          result.genuine.routines[listType].push(item);
        } else {
          result.ambiguous.routines[listType].push(item);
        }
      }
    }

    for (const [date, log] of Object.entries(parsed.routines?.logs || {})) {
      if (!log || typeof log !== "object") continue;
      if (seed.routines.logs[date] && JSON.stringify(log) === JSON.stringify(seed.routines.logs[date])) {
        result.seeded.push({ type: "routineLog", id: date });
      } else if (SEED_LOG_DATES.has(date)) {
        result.ambiguous.routines.logs[date] = log;
      } else {
        result.genuine.routines.logs[date] = log;
      }
    }

    for (const [date, w] of Object.entries(parsed.health?.wellnessLogs || {})) {
      if (!w || typeof w !== "object") continue;
      // Strip any menstrual fields if present
      const cleanW = { mood: w.mood || "", energy: w.energy ?? 3, stress: w.stress ?? 2, symptoms: Array.isArray(w.symptoms) ? w.symptoms : [], note: w.note || "" };
      if (seed.health.wellnessLogs[date] && cleanW.note === seed.health.wellnessLogs[date].note && cleanW.mood === seed.health.wellnessLogs[date].mood) {
        result.seeded.push({ type: "wellnessLog", id: date });
      } else if (SEED_LOG_DATES.has(date)) {
        result.ambiguous.wellnessLogs[date] = cleanW;
      } else {
        result.genuine.wellnessLogs[date] = cleanW;
      }
    }

    const countBucket = (b) =>
      b.tasks.length +
      b.savedNotes.length +
      b.brainDumps.length +
      b.goals.length +
      b.books.length +
      b.supplements.length +
      b.finance.transactions.length +
      b.finance.savingsGoals.length +
      b.finance.bills.length +
      b.routines.morning.length +
      b.routines.night.length +
      b.routines.skincareAM.length +
      b.routines.skincarePM.length +
      b.routines.habits.length +
      Object.keys(b.routines.logs).length +
      Object.keys(b.wellnessLogs).length;

    result.counts = {
      seeded: result.seeded.length,
      genuine: countBucket(result.genuine),
      ambiguous: countBucket(result.ambiguous)
    };

    return result;
  }

  function buildImportPayload(audit, { includeGenuine = true, includeAmbiguous = false } = {}) {
    const mergeArr = (g, a) => [...(includeGenuine ? g : []), ...(includeAmbiguous ? a : [])];
    const mergeObj = (g, a) => ({ ...(includeGenuine ? g : {}), ...(includeAmbiguous ? a : {}) });

    return {
      meta: audit.defaults,
      confirmAmbiguous: Boolean(includeAmbiguous),
      tasks: includeGenuine ? audit.genuine.tasks : [],
      savedNotes: includeGenuine ? audit.genuine.savedNotes : [],
      brainDumps: includeGenuine ? audit.genuine.brainDumps : [],
      goals: includeGenuine ? audit.genuine.goals : [],
      books: includeGenuine ? audit.genuine.books : [],
      supplements: includeGenuine ? audit.genuine.supplements : [],
      routines: {
        morning: includeGenuine ? audit.genuine.routines.morning : [],
        night: includeGenuine ? audit.genuine.routines.night : [],
        skincareAM: includeGenuine ? audit.genuine.routines.skincareAM : [],
        skincarePM: includeGenuine ? audit.genuine.routines.skincarePM : [],
        habits: includeGenuine ? audit.genuine.routines.habits : [],
        logs: includeGenuine ? audit.genuine.routines.logs : {}
      },
      wellnessLogs: includeGenuine ? audit.genuine.wellnessLogs : {},
      finance: {
        transactions: includeGenuine ? audit.genuine.finance.transactions : [],
        savingsGoals: includeGenuine ? audit.genuine.finance.savingsGoals : [],
        bills: includeGenuine ? audit.genuine.finance.bills : []
      },
      ambiguous: includeAmbiguous ? audit.ambiguous : null
    };
  }

  global.LifeSyncMigration = {
    saveCache,
    loadCache,
    clearCache,
    auditLocalStorage,
    buildImportPayload,
    hasValidLegacyUid
  };
})(window);
