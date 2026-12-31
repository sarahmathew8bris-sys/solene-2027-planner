/* ==========================================================================
   LifeSync — Application Controller, Event Wiring & Modals
   ========================================================================== */

(function () {
  const S = window.LifeSyncStore;
  const AI = window.LifeSyncAI;
  const V = window.LifeSyncViews;
  const esc = S.escapeHTML;

  const DEVICE_THEME_KEY = "lifesync.theme";
  const USER_THEME_PREFIX = "lifesync.theme.";

  let state = S.createEmptyState();
  let currentUserId = null;
  let currentTheme = "light";

  function normalizeTheme(theme) {
    return theme === "dark" ? "dark" : "light";
  }

  function readStoredTheme(key) {
    try {
      const raw = localStorage.getItem(key);
      return raw === "dark" || raw === "light" ? raw : null;
    } catch {
      return null;
    }
  }

  function writeStoredTheme(key, theme) {
    try {
      localStorage.setItem(key, normalizeTheme(theme));
    } catch {
      // Ignore storage quota or privacy-mode errors
    }
  }

  function getDeviceTheme() {
    return readStoredTheme(DEVICE_THEME_KEY) || "light";
  }

  function getUserTheme(userId) {
    if (userId) {
      const userSaved = readStoredTheme(`${USER_THEME_PREFIX}${userId}`);
      if (userSaved) return userSaved;
    }
    return getDeviceTheme();
  }

  function applyTheme(theme, { persistChoice = false } = {}) {
    currentTheme = normalizeTheme(theme);
    if (document.documentElement) {
      document.documentElement.setAttribute("data-theme", currentTheme);
    }
    const themeSel = document.getElementById("settings-theme-select");
    if (themeSel) themeSel.value = currentTheme;
    if (persistChoice) {
      const targetKey = currentUserId ? `${USER_THEME_PREFIX}${currentUserId}` : DEVICE_THEME_KEY;
      writeStoredTheme(targetKey, currentTheme);
    }
    return currentTheme;
  }

  applyTheme(getDeviceTheme());
  let pgFinance = {
    viewMonth: (state.meta.activeDay || "2027-01-05").slice(0, 7),
    monthlyBudget: 0,
    budgetsByMonth: {},
    transactions: [],
    savingsGoals: [],
    bills: [],
    loading: false,
    loaded: false,
    error: ""
  };
  let financeBusy = false;

  const ui = {
    view: "dashboard",
    dumpDraft: "",
    dumpParsed: [],
    dumpLoading: false,
    isRecording: false,
    weekFilter: "all",
    mobileWeekDay: state.meta.activeDay,
    routineDay: state.meta.activeDay,
    healthDay: state.meta.activeDay,
    bookFilter: "all",
    goalFilter: "all",
    financeFilter: "all",
    plannerStale: false,
    plannerError: ""
  };

  const mainEl = document.getElementById("main-content");
  const serenityEl = document.getElementById("sidebar-serenity");
  const modalBackdrop = document.getElementById("modal-backdrop");
  const modalCard = document.getElementById("modal-card");
  const moreBackdrop = document.getElementById("more-sheet-backdrop");
  const toastRegion = document.getElementById("toast-region");

  function persist() {
    serenityEl.innerHTML = V.renderSidebarSerenity(state);
    const uid = window.LifeSyncAuth?.getUser()?.id;
    if (uid && window.LifeSyncMigration) {
      window.LifeSyncMigration.saveCache(uid, state, pgFinance);
    }
  }

  async function api(url, options = {}) {
    return window.LifeSyncAuth.apiRequest(url, options);
  }

  function syncRoutineLog(dateISO) {
    const log = S.getDayRoutineLog(state, dateISO);
    api(`/api/planner/routines/logs/${encodeURIComponent(dateISO)}`, {
      method: "PUT",
      body: JSON.stringify(log)
    }).catch((err) => handleApiError(err, "Could not save routine log."));
  }

  function syncWellnessLog(dateISO) {
    const w = S.getDayWellness(state, dateISO);
    api(`/api/planner/wellness/${encodeURIComponent(dateISO)}`, {
      method: "PUT",
      body: JSON.stringify(w)
    }).catch((err) => handleApiError(err, "Could not save wellness log."));
  }

  function isSameActiveUser(requestUserId) {
    if (!requestUserId || currentUserId !== requestUserId) return false;
    const authUid = window.LifeSyncAuth?.getUser ? window.LifeSyncAuth.getUser()?.id : currentUserId;
    return authUid === requestUserId;
  }

  // "Today" always follows the device clock, never a saved value.
  function useRealToday() {
    const today = S.toDateISO(new Date());
    state.meta.activeDay = today;
    state.meta.weekStart = S.getMondayISO(today);
  }

  function rollOverDay() {
    const today = S.toDateISO(new Date());
    const old = state.meta.activeDay;
    if (!currentUserId || old === today) return;
    // Do not re-render over something being typed; the next tick retries.
    if (document.activeElement?.matches?.("input, textarea, select")) return;
    if (state.meta.weekStart === S.getMondayISO(old)) state.meta.weekStart = S.getMondayISO(today);
    ["routineDay", "healthDay", "mobileWeekDay"].forEach((k) => { if (ui[k] === old) ui[k] = today; });
    if (pgFinance.viewMonth === old.slice(0, 7)) {
      pgFinance.viewMonth = today.slice(0, 7);
      pgFinance.monthlyBudget = pgFinance.budgetsByMonth?.[pgFinance.viewMonth]?.amount || 0;
    }
    state.meta.activeDay = today;
    persist();
    render();
  }
  setInterval(rollOverDay, 60000);
  document.addEventListener("visibilitychange", () => { if (!document.hidden) rollOverDay(); });

  const schedulingSteps = new Set();

  async function loadPlannerFromServer() {
    const requestUserId = currentUserId || window.LifeSyncAuth?.getUser?.()?.id || null;
    if (!window.LifeSyncAuth || !requestUserId) return;
    try {
      const data = await api("/api/planner/state");
      if (!isSameActiveUser(requestUserId)) return;
      state = {
        meta: data.meta || S.createEmptyState().meta,
        tasks: data.tasks || [],
        plannerEntries: data.plannerEntries || [],
        routines: data.routines || S.createEmptyState().routines,
        goals: data.goals || [],
        books: data.books || [],
        health: data.health || { supplements: [], supplementLogs: {}, wellnessLogs: {} },
        brainDumps: data.brainDumps || [],
        savedNotes: data.savedNotes || []
      };
      useRealToday();
      ui.routineDay = state.meta.activeDay;
      ui.healthDay = state.meta.activeDay;
      ui.mobileWeekDay = state.meta.activeDay;
      ui.plannerStale = false;
      ui.plannerError = "";
      pgFinance.viewMonth = (state.meta.activeDay || new Date().toISOString().slice(0, 10)).slice(0, 7);
      const uid = window.LifeSyncAuth?.getUser()?.id;
      if (uid && window.LifeSyncMigration) {
        window.LifeSyncMigration.saveCache(uid, state, pgFinance);
      }
      render();
    } catch (err) {
      if (!isSameActiveUser(requestUserId)) return;
      if (err && err.status === 401 && window.LifeSyncAuth) {
        resetClientSessionState();
        window.LifeSyncAuth.showAuth("Your session expired. Please sign in again.");
        return;
      }
      ui.plannerError = ui.plannerStale
        ? "Showing cached planner data — could not refresh from server."
        : (err?.message || "Could not load planner data.");
      toast(ui.plannerError);
      render();
    }
  }

  function toast(message, tone = "rose") {
    const el = document.createElement("div");
    el.className = `toast ${tone}`;
    el.innerHTML = `<span class="toast-dot"></span><span>${esc(message)}</span>`;
    toastRegion.appendChild(el);
    setTimeout(() => {
      el.style.opacity = "0";
      el.style.transform = "translateY(8px)";
      el.style.transition = "all 0.24s ease";
      setTimeout(() => el.remove(), 260);
    }, 3200);
  }

  function handleApiError(err, fallbackMsg = "Could not sync with server.") {
    if (err && err.status === 401 && window.LifeSyncAuth) {
      resetClientSessionState();
      window.LifeSyncAuth.showAuth("Your session expired. Please sign in again.");
      return;
    }
    toast(err?.message || fallbackMsg);
  }

  async function loadFinanceFromServer() {
    const requestUserId = currentUserId || window.LifeSyncAuth?.getUser?.()?.id || null;
    if (!window.LifeSyncAuth || !requestUserId) return;
    pgFinance.loading = true;
    pgFinance.error = "";
    if (ui.view === "finance") render();

    try {
      const [txRes, budRes, savRes, billRes] = await Promise.all([
        window.LifeSyncAuth.apiRequest("/api/finance/transactions"),
        window.LifeSyncAuth.apiRequest("/api/finance/budgets"),
        window.LifeSyncAuth.apiRequest("/api/finance/savings"),
        window.LifeSyncAuth.apiRequest("/api/finance/bills")
      ]);
      if (!isSameActiveUser(requestUserId)) return;

      const budgetsByMonth = {};
      (budRes.budgets || []).forEach((b) => {
        budgetsByMonth[b.month] = { id: b.id, amount: Number(b.amount) || 0 };
      });

      pgFinance.transactions = txRes.transactions || [];
      pgFinance.budgetsByMonth = budgetsByMonth;
      pgFinance.monthlyBudget = budgetsByMonth[pgFinance.viewMonth]?.amount || 0;
      pgFinance.savingsGoals = savRes.savingsGoals || [];
      pgFinance.bills = billRes.bills || [];
      pgFinance.loaded = true;
      pgFinance.loading = false;
      pgFinance.fromCache = false;
      pgFinance.error = "";
      const uid = window.LifeSyncAuth?.getUser()?.id;
      if (uid && window.LifeSyncMigration) {
        window.LifeSyncMigration.saveCache(uid, state, pgFinance);
      }
      render();
    } catch (err) {
      if (!isSameActiveUser(requestUserId)) return;
      pgFinance.loading = false;
      if (err && err.status === 401 && window.LifeSyncAuth) {
        resetClientSessionState();
        window.LifeSyncAuth.showAuth("Your session expired. Please sign in again.");
        return;
      }
      pgFinance.error = err?.message || "Could not load financial data.";
      if (ui.view === "finance") render();
    }
  }

  function updateNavHighlight() {
    document.querySelectorAll("[data-nav]").forEach((el) => {
      const target = el.getAttribute("data-nav");
      if (el.classList.contains("nav-item") || el.classList.contains("mobile-nav-item")) {
        el.classList.toggle("active", target === ui.view);
      }
    });
    const moreBtn = document.getElementById("mnav-more");
    if (moreBtn) {
      moreBtn.classList.toggle("active", ["health", "finance", "books", "goals"].includes(ui.view));
    }
  }

  function render() {
    serenityEl.innerHTML = V.renderSidebarSerenity(state);
    updateNavHighlight();

    switch (ui.view) {
      case "brain-dump":
        mainEl.innerHTML = V.renderBrainDump(state, ui);
        bindBrainDumpInputs();
        break;
      case "weekly":
        mainEl.innerHTML = V.renderWeekly(state, ui);
        bindDragAndDrop();
        break;
      case "routines":
        mainEl.innerHTML = V.renderRoutines(state, ui);
        bindRoutineInputs();
        break;
      case "health":
        mainEl.innerHTML = V.renderHealth(state, ui);
        bindHealthInputs();
        break;
      case "finance":
        pgFinance.monthlyBudget = pgFinance.budgetsByMonth[pgFinance.viewMonth]?.amount || 0;
        mainEl.innerHTML = V.renderFinance({ ...state, finance: pgFinance }, ui);
        bindFinanceInputs();
        break;
      case "books":
        mainEl.innerHTML = V.renderBooks(state, ui);
        bindBooksInputs();
        break;
      case "goals":
        mainEl.innerHTML = V.renderGoals(state, ui);
        break;
      case "dashboard":
      default:
        pgFinance.monthlyBudget = pgFinance.budgetsByMonth[pgFinance.viewMonth]?.amount || 0;
        mainEl.innerHTML = V.renderDashboard({ ...state, finance: pgFinance });
        break;
    }
  }

  function navigate(view) {
    if (!view) return;
    if (voice && voice.isListening?.()) voice.stop();
    ui.view = view;
    if (location.hash !== `#${view}`) {
      history.replaceState(null, "", `#${view}`);
    }
    moreBackdrop.hidden = true;
    render();
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  /* ---------- Voice Controller ---------- */
  const voice = AI.createVoiceController({
    onStart: () => {
      ui.isRecording = true;
      render();
    },
    onEnd: () => {
      ui.isRecording = false;
      if (ui.view === "brain-dump") render();
    },
    onText: (chunk) => {
      ui.dumpDraft = ui.dumpDraft ? `${ui.dumpDraft.trim()} ${chunk}` : chunk;
      const ta = document.getElementById("dump-textarea");
      if (ta) ta.value = ui.dumpDraft;
    },
    onError: (msg) => toast(msg)
  });

  let dumpParseToken = 0;
  let dumpParseTimer = null;

  function triggerAIParse(rawText) {
    const clean = (rawText || "").trim();
    if (!clean) {
      toast("Write or speak a thought first so AI can organize it.");
      return;
    }
    if (dumpParseTimer) {
      clearTimeout(dumpParseTimer);
      dumpParseTimer = null;
    }
    const parseToken = ++dumpParseToken;
    const parseUserId = currentUserId;
    ui.dumpDraft = clean;
    ui.dumpLoading = true;
    render();

    dumpParseTimer = setTimeout(() => {
      dumpParseTimer = null;
      if (parseToken !== dumpParseToken || !currentUserId || currentUserId !== parseUserId) {
        return;
      }
      ui.dumpParsed = AI.parseBrainDump(clean, state);
      ui.dumpLoading = false;
      render();
      if (ui.dumpParsed.length) {
        toast(`Organized ${ui.dumpParsed.length} item${ui.dumpParsed.length === 1 ? "" : "s"} for your review.`, "sage");
      }
    }, 520);
  }

  async function commitParsedDump() {
    const selected = ui.dumpParsed.filter((p) => p.included && p.title.trim());
    if (!selected.length) {
      toast("Select at least one item to add.");
      return;
    }
    const commitBtn = document.getElementById("dump-commit-btn");
    if (commitBtn) commitBtn.disabled = true;

    let counts = { task: 0, note: 0, book: 0, habit: 0, goal: 0, finance: 0 };
    const ops = [];
    const rawDraft = ui.dumpDraft;

    selected.forEach((item) => {
      const title = item.title.trim();
      if (item.destination === "finance") {
        ops.push(
          api("/api/finance/transactions", {
            method: "POST",
            body: JSON.stringify({
              title,
              type: item.financeType === "income" ? "income" : "expense",
              amount: Math.max(0.01, Number(item.amount) || 0),
              category: item.financeCategory || item.category || "Other",
              date: item.day || state.meta.activeDay,
              method: "Card",
              recurring: false,
              note: "Added via AI Brain Dump"
            })
          })
        );
        counts.finance += 1;
      } else if (item.destination === "task") {
        ops.push(
          api("/api/planner/tasks", {
            method: "POST",
            body: JSON.stringify({
              title,
              day: item.day || state.meta.activeDay,
              time: item.time || "",
              priority: item.priority || "medium",
              category: item.category || "Personal",
              deadline: item.deadline || "",
              reminder: item.time || "",
              notes: "Added from AI Brain Dump",
              completed: false
            })
          })
        );
        counts.task += 1;
      } else if (item.destination === "reminder" || item.destination === "idea") {
        ops.push(
          api("/api/planner/notes", {
            method: "POST",
            body: JSON.stringify({
              text: title,
              category: item.destination === "reminder" ? "Reminder" : "Idea",
              date: state.meta.activeDay
            })
          })
        );
        counts.note += 1;
      } else if (item.destination === "book") {
        ops.push(
          api("/api/planner/books", {
            method: "POST",
            body: JSON.stringify({
              title,
              author: item.author || "",
              genre: "Reading List",
              status: "to-read",
              totalPages: 280,
              currentPage: 0,
              rating: 0,
              cover: S.BOOK_COVERS[state.books.length % S.BOOK_COVERS.length],
              notes: "Added via AI Brain Dump",
              completedDate: ""
            })
          })
        );
        counts.book += 1;
      } else if (item.destination === "habit") {
        ops.push(
          api("/api/planner/routines/items", {
            method: "POST",
            body: JSON.stringify({ listType: "habits", label: title, color: "#b87880" })
          })
        );
        counts.habit += 1;
      } else if (item.destination === "goal") {
        ops.push(
          api("/api/planner/goals", {
            method: "POST",
            body: JSON.stringify({
              title,
              timeframe: "weekly",
              area: "Personal",
              targetDate: S.addDaysISO(state.meta.weekStart, 6),
              why: "Captured during an AI brain dump session.",
              subtasks: [{ title: `Take first gentle step on "${title.slice(0, 42)}"`, done: false }]
            })
          })
        );
        counts.goal += 1;
      }
    });

    ops.push(
      api("/api/planner/brain-dumps", {
        method: "POST",
        body: JSON.stringify({
          raw: rawDraft,
          date: state.meta.activeDay,
          itemCount: selected.length
        })
      })
    );

    try {
      await Promise.all(ops);
      ui.dumpDraft = "";
      ui.dumpParsed = [];
      await Promise.all([loadPlannerFromServer(), counts.finance ? loadFinanceFromServer() : Promise.resolve()]);
      const parts = [];
      if (counts.task) parts.push(`${counts.task} task${counts.task > 1 ? "s" : ""}`);
      if (counts.finance) parts.push(`${counts.finance} finance entr${counts.finance > 1 ? "ies" : "y"}`);
      if (counts.note) parts.push(`${counts.note} note${counts.note > 1 ? "s" : ""}`);
      if (counts.book) parts.push(`${counts.book} book${counts.book > 1 ? "s" : ""}`);
      if (counts.habit) parts.push(`${counts.habit} habit${counts.habit > 1 ? "s" : ""}`);
      if (counts.goal) parts.push(`${counts.goal} goal${counts.goal > 1 ? "s" : ""}`);
      toast(`Added ${parts.join(", ")} into your sanctuary.`, "sage");
    } catch (err) {
      handleApiError(err, "Could not save organized items.");
    } finally {
      if (commitBtn) commitBtn.disabled = false;
    }
  }

  /* ---------- View-Specific Input Binders ---------- */
  function bindBrainDumpInputs() {
    const ta = document.getElementById("dump-textarea");
    if (ta) {
      ta.addEventListener("input", (e) => {
        ui.dumpDraft = e.target.value;
      });
    }
    document.querySelectorAll("[data-parsed-field]").forEach((el) => {
      const handler = () => {
        const idx = Number(el.dataset.idx);
        const field = el.dataset.parsedField;
        if (!ui.dumpParsed[idx]) return;
        ui.dumpParsed[idx][field] = el.value;
        if (field === "destination") render();
      };
      el.addEventListener(el.tagName === "SELECT" ? "change" : "input", handler);
    });
  }

  function bindDragAndDrop() {
    let draggedId = null;
    document.querySelectorAll("[data-drag-task]").forEach((card) => {
      card.addEventListener("dragstart", (e) => {
        draggedId = card.dataset.dragTask;
        e.dataTransfer.setData("text/plain", draggedId);
        card.style.opacity = "0.55";
      });
      card.addEventListener("dragend", () => {
        card.style.opacity = "";
        document.querySelectorAll(".day-column.drag-over").forEach((c) => c.classList.remove("drag-over"));
      });
    });

    document.querySelectorAll("[data-drop-day]").forEach((col) => {
      col.addEventListener("dragover", (e) => {
        e.preventDefault();
        col.classList.add("drag-over");
      });
      col.addEventListener("dragleave", () => col.classList.remove("drag-over"));
      col.addEventListener("drop", (e) => {
        e.preventDefault();
        col.classList.remove("drag-over");
        const id = e.dataTransfer.getData("text/plain") || draggedId;
        const targetDay = col.dataset.dropDay;
        const task = state.tasks.find((t) => t.id === id);
        if (task && targetDay) {
          task.day = targetDay;
          persist();
          render();
          api(`/api/planner/tasks/${encodeURIComponent(task.id)}`, {
            method: "PATCH",
            body: JSON.stringify({ day: targetDay })
          }).catch((err) => handleApiError(err, "Could not move task."));
          toast(`Moved to ${S.formatDayName(targetDay)}, ${S.formatShortDate(targetDay)}.`);
        }
      });
    });
  }

  function bindRoutineInputs() {
    const day = ui.routineDay || state.meta.activeDay;
    const log = S.getDayRoutineLog(state, day);

    const sleepSlider = document.getElementById("sleep-hours-slider");
    if (sleepSlider) {
      sleepSlider.addEventListener("change", () => {
        log.sleepHours = Number(sleepSlider.value);
        persist();
        render();
        syncRoutineLog(day);
      });
    }
    const bed = document.getElementById("sleep-bedtime");
    const wake = document.getElementById("sleep-waketime");
    const saveTimes = () => {
      if (!bed.value || !wake.value) return;
      const toMin = (v) => Number(v.slice(0, 2)) * 60 + Number(v.slice(3, 5));
      const mins = (toMin(wake.value) - toMin(bed.value) + 1440) % 1440; // handles past midnight
      log.bedtime = bed.value;
      log.wakeTime = wake.value;
      log.sleepHours = Math.round((mins / 60) * 100) / 100;
      persist();
      syncRoutineLog(day);
      // Update the card in place: a full re-render would drop focus mid-typing.
      const fresh = document.createElement("div");
      fresh.innerHTML = V.renderRoutines(state, ui);
      const chart = '[aria-label="7-day sleep chart"]';
      const oldChart = document.querySelector(chart);
      const card = oldChart.parentElement;
      const newChart = fresh.querySelector(chart);
      card.querySelector(".card-kicker").textContent = newChart.parentElement.querySelector(".card-kicker").textContent;
      oldChart.innerHTML = newChart.innerHTML;
      sleepSlider.value = log.sleepHours;
      sleepSlider.parentElement.querySelector("strong").textContent = `${log.sleepHours} h`;
    };
    if (bed && wake) {
      bed.addEventListener("change", saveTimes);
      wake.addEventListener("change", saveTimes);
    }

    const exType = document.getElementById("exercise-type");
    const exMins = document.getElementById("exercise-mins");
    const exNote = document.getElementById("exercise-note");
    const saveEx = (rerender) => {
      log.exercise = {
        type: exType?.value || "",
        minutes: Number(exMins?.value || 0),
        note: exNote?.value || ""
      };
      persist();
      syncRoutineLog(day);
      if (rerender) render();
    };
    if (exType) exType.addEventListener("change", () => saveEx(true));
    if (exMins) exMins.addEventListener("change", () => saveEx(true));
    if (exNote) exNote.addEventListener("blur", () => saveEx(false));
  }

  function bindHealthInputs() {
    const eSlider = document.getElementById("wellness-energy");
    if (eSlider) {
      eSlider.addEventListener("change", () => {
        const w = S.getDayWellness(state, eSlider.dataset.day);
        w.energy = Number(eSlider.value);
        persist();
        render();
        syncWellnessLog(eSlider.dataset.day);
      });
    }
    const sSlider = document.getElementById("wellness-stress");
    if (sSlider) {
      sSlider.addEventListener("change", () => {
        const w = S.getDayWellness(state, sSlider.dataset.day);
        w.stress = Number(sSlider.value);
        persist();
        render();
        syncWellnessLog(sSlider.dataset.day);
      });
    }
    const note = document.getElementById("wellness-note");
    if (note) {
      note.addEventListener("blur", () => {
        const w = S.getDayWellness(state, note.dataset.day);
        w.note = note.value;
        persist();
        syncWellnessLog(note.dataset.day);
      });
    }
  }

  function bindBooksInputs() {
    const goalInput = document.getElementById("reading-goal-input");
    if (goalInput) {
      goalInput.addEventListener("change", () => {
        state.meta.readingGoal2027 = Math.max(1, Math.min(200, Number(goalInput.value) || 24));
        persist();
        render();
        api("/api/account/preferences", {
          method: "PATCH",
          body: JSON.stringify({ readingGoal2027: state.meta.readingGoal2027 })
        }).catch((err) => handleApiError(err, "Could not update reading goal."));
        toast(`2027 reading goal updated to ${state.meta.readingGoal2027} books.`);
      });
    }
  }

  function bindFinanceInputs() {
    const currencySel = document.getElementById("finance-currency-select");
    if (currencySel) {
      currencySel.addEventListener("change", async () => {
        const nextCur = currencySel.value;
        state.meta.currency = nextCur;
        render();
        try {
          if (window.LifeSyncAuth) {
            await window.LifeSyncAuth.apiRequest("/api/account/preferences", {
              method: "PATCH",
              body: JSON.stringify({ currency: nextCur })
            });
          }
          toast(`Currency set to ${S.CURRENCIES[nextCur]?.label || nextCur}.`, "sage");
        } catch (err) {
          handleApiError(err, "Could not save currency preference.");
        }
      });
    }
    const budgetInput = document.getElementById("monthly-budget-input");
    if (budgetInput) {
      budgetInput.addEventListener("change", async () => {
        const amount = Math.max(0, Number(budgetInput.value) || 0);
        const month = pgFinance.viewMonth;
        try {
          const res = await window.LifeSyncAuth.apiRequest("/api/finance/budgets", {
            method: "POST",
            body: JSON.stringify({ month, amount })
          });
          pgFinance.budgetsByMonth[month] = { id: res.budget.id, amount: Number(res.budget.amount) };
          pgFinance.monthlyBudget = Number(res.budget.amount);
          render();
          toast("Monthly budget saved.", "sage");
        } catch (err) {
          handleApiError(err, "Could not update monthly budget.");
        }
      });
    }
  }

  /* ---------- Modals ---------- */
  function openModal(html) {
    modalCard.innerHTML = html;
    modalBackdrop.hidden = false;
  }

  function closeModal() {
    modalBackdrop.hidden = true;
    modalCard.innerHTML = "";
  }

  function openTaskModal(task = null, defaultDay = "") {
    const weekDates = S.getWeekDates(state.meta.weekStart);
    const isEdit = Boolean(task);
    const dayVal = isEdit ? (task.day || "") : (defaultDay || state.meta.activeDay);

    openModal(`
      <div class="modal-head">
        <h2 class="modal-title" id="modal-title">${isEdit ? "Edit Task" : "New Task"}</h2>
        <button class="icon-btn" data-action="close-modal" type="button" aria-label="Close">✕</button>
      </div>
      <form id="task-modal-form" class="form-stack">
        <input type="hidden" name="id" value="${isEdit ? esc(task.id) : ""}" />
        <label class="field">
          <span class="field-label">Task title</span>
          <input class="input" name="title" required placeholder="e.g. Review January intentions" value="${isEdit ? esc(task.title) : ""}" />
        </label>
        <div class="form-grid">
          <label class="field">
            <span class="field-label">Scheduled day</span>
            <select class="select" name="day">
              <option value="" ${dayVal === "" ? "selected" : ""}>Unscheduled Inbox</option>
              ${weekDates.map((d) => `<option value="${d}" ${dayVal === d ? "selected" : ""}>${esc(S.formatDayName(d))}, ${esc(S.formatShortDate(d))}</option>`).join("")}
              ${dayVal && !weekDates.includes(dayVal) ? `<option value="${dayVal}" selected>${esc(S.formatShortDate(dayVal))}, ${dayVal.slice(0, 4)}</option>` : ""}
            </select>
          </label>
          <label class="field">
            <span class="field-label">Priority</span>
            <select class="select" name="priority">
              <option value="high" ${task?.priority === "high" ? "selected" : ""}>High</option>
              <option value="medium" ${!task || task.priority === "medium" ? "selected" : ""}>Medium</option>
              <option value="low" ${task?.priority === "low" ? "selected" : ""}>Low</option>
            </select>
          </label>
        </div>
        <div class="form-grid">
          <label class="field">
            <span class="field-label">Time</span>
            <input class="input" type="time" name="time" value="${isEdit ? esc(task.time || "") : ""}" />
          </label>
          <label class="field">
            <span class="field-label">Reminder</span>
            <input class="input" type="time" name="reminder" value="${isEdit ? esc(task.reminder || "") : ""}" />
          </label>
        </div>
        <div class="form-grid">
          <label class="field">
            <span class="field-label">Deadline</span>
            <input class="input" type="date" name="deadline" value="${isEdit ? esc(task.deadline || "") : ""}" />
          </label>
          <label class="field">
            <span class="field-label">Category</span>
            <select class="select" name="category">
              ${["Personal", "Work", "Wellness", "Health", "Errands", "Finance", "Home", "Social", "Creative", "Self-Care", "Goals"].map((c) => `
                <option ${task?.category === c ? "selected" : ""}>${c}</option>`).join("")}
            </select>
          </label>
        </div>
        <label class="field">
          <span class="field-label">Notes</span>
          <textarea class="textarea" name="notes" placeholder="Optional gentle context…">${isEdit ? esc(task.notes || "") : ""}</textarea>
        </label>
        <div class="modal-footer">
          ${isEdit ? `<button class="btn btn-danger" style="margin-right:auto" data-action="delete-task" data-id="${esc(task.id)}" type="button">Delete</button>` : ""}
          <button class="btn btn-outline" data-action="close-modal" type="button">Cancel</button>
          <button class="btn btn-primary" type="submit">${isEdit ? "Save Changes" : "Add Task"}</button>
        </div>
      </form>
    `);
  }

  function openBookModal(book = null) {
    const isEdit = Boolean(book);
    openModal(`
      <div class="modal-head">
        <h2 class="modal-title" id="modal-title">${isEdit ? "Edit Book & Notes" : "Add Book"}</h2>
        <button class="icon-btn" data-action="close-modal" type="button" aria-label="Close">✕</button>
      </div>
      <form id="book-modal-form" class="form-stack">
        <input type="hidden" name="id" value="${isEdit ? esc(book.id) : ""}" />
        <label class="field">
          <span class="field-label">Book title</span>
          <input class="input" name="title" required placeholder="e.g. Wintering" value="${isEdit ? esc(book.title) : ""}" />
        </label>
        <div class="form-grid">
          <label class="field">
            <span class="field-label">Author</span>
            <input class="input" name="author" placeholder="e.g. Katherine May" value="${isEdit ? esc(book.author || "") : ""}" />
          </label>
          <label class="field">
            <span class="field-label">Shelf</span>
            <select class="select" name="status">
              <option value="to-read" ${!book || book.status === "to-read" ? "selected" : ""}>To Read</option>
              <option value="reading" ${book?.status === "reading" ? "selected" : ""}>Currently Reading</option>
              <option value="completed" ${book?.status === "completed" ? "selected" : ""}>Completed</option>
            </select>
          </label>
        </div>
        <div class="form-grid">
          <label class="field">
            <span class="field-label">Total pages</span>
            <input class="input" type="number" min="1" name="totalPages" value="${isEdit ? book.totalPages || 250 : 280}" />
          </label>
          <label class="field">
            <span class="field-label">Current page</span>
            <input class="input" type="number" min="0" name="currentPage" value="${isEdit ? book.currentPage || 0 : 0}" />
          </label>
        </div>
        <label class="field">
          <span class="field-label">Notes & favorite quotes</span>
          <textarea class="textarea" name="notes" placeholder="Save memorable lines, reflections, or why you picked it up…">${isEdit ? esc(book.notes || "") : ""}</textarea>
        </label>
        <div class="modal-footer">
          <button class="btn btn-outline" data-action="close-modal" type="button">Cancel</button>
          <button class="btn btn-primary" type="submit">${isEdit ? "Save Book" : "Add to Shelf"}</button>
        </div>
      </form>
    `);
  }

  function openGoalModal(goal = null) {
    const isEdit = Boolean(goal);
    openModal(`
      <div class="modal-head">
        <h2 class="modal-title" id="modal-title">${isEdit ? "Edit Goal" : "New Goal"}</h2>
        <button class="icon-btn" data-action="close-modal" type="button" aria-label="Close">✕</button>
      </div>
      <form id="goal-modal-form" class="form-stack">
        <input type="hidden" name="id" value="${isEdit ? esc(goal.id) : ""}" />
        <label class="field">
          <span class="field-label">Goal title</span>
          <input class="input" name="title" required placeholder="e.g. Build a serene evening routine" value="${isEdit ? esc(goal.title) : ""}" />
        </label>
        <div class="form-grid">
          <label class="field">
            <span class="field-label">Timeframe</span>
            <select class="select" name="timeframe">
              <option value="yearly" ${goal?.timeframe === "yearly" ? "selected" : ""}>Yearly</option>
              <option value="monthly" ${!goal || goal.timeframe === "monthly" ? "selected" : ""}>Monthly</option>
              <option value="weekly" ${goal?.timeframe === "weekly" ? "selected" : ""}>Weekly</option>
            </select>
          </label>
          <label class="field">
            <span class="field-label">Life area</span>
            <select class="select" name="area">
              ${["Wellness", "Personal Growth", "Career", "Finance", "Relationships", "Creativity", "Home", "Personal"].map((a) => `
                <option ${goal?.area === a ? "selected" : ""}>${a}</option>`).join("")}
            </select>
          </label>
        </div>
        <label class="field">
          <span class="field-label">Target date</span>
          <input class="input" type="date" name="targetDate" value="${isEdit ? esc(goal.targetDate || "") : esc(state.meta.activeDay || new Date().toISOString().slice(0, 10))}" />
        </label>
        <label class="field">
          <span class="field-label">Why this matters</span>
          <textarea class="textarea" name="why" placeholder="A soft reminder for when motivation dips…">${isEdit ? esc(goal.why || "") : ""}</textarea>
        </label>
        <div class="modal-footer">
          <button class="btn btn-outline" data-action="close-modal" type="button">Cancel</button>
          <button class="btn btn-primary" type="submit">${isEdit ? "Save Goal" : "Create Goal"}</button>
        </div>
      </form>
    `);
  }

  function openTxModal(tx = null) {
    const isEdit = Boolean(tx);
    const defaultDate = state.meta.activeDay || "2027-01-05";
    openModal(`
      <div class="modal-head">
        <h2 class="modal-title" id="modal-title">${isEdit ? "Edit Entry" : "New Financial Entry"}</h2>
        <button class="icon-btn" data-action="close-modal" type="button" aria-label="Close">✕</button>
      </div>
      <form id="tx-modal-form" class="form-stack">
        <input type="hidden" name="id" value="${isEdit ? esc(tx.id) : ""}" />
        <label class="field">
          <span class="field-label">Description</span>
          <input class="input" name="title" required placeholder="e.g. Matcha & pastry" value="${isEdit ? esc(tx.title) : ""}" />
        </label>
        <div class="form-grid">
          <label class="field">
            <span class="field-label">Type</span>
            <select class="select" name="type">
              <option value="expense" ${!tx || tx.type === "expense" ? "selected" : ""}>Expense</option>
              <option value="income" ${tx?.type === "income" ? "selected" : ""}>Income</option>
            </select>
          </label>
          <label class="field">
            <span class="field-label">Amount</span>
            <input class="input" type="number" min="0" step="0.01" name="amount" required placeholder="0" value="${isEdit ? Number(tx.amount || 0) : ""}" />
          </label>
        </div>
        <div class="form-grid">
          <label class="field">
            <span class="field-label">Category</span>
            <select class="select" name="category">
              ${S.FINANCE_CATEGORIES.map((c) => `<option value="${esc(c)}" ${tx?.category === c ? "selected" : ""}>${esc(c)}</option>`).join("")}
            </select>
          </label>
          <label class="field">
            <span class="field-label">Date</span>
            <input class="input" type="date" name="date" required value="${isEdit ? esc(tx.date || defaultDate) : esc(defaultDate)}" />
          </label>
        </div>
        <div class="form-grid">
          <label class="field">
            <span class="field-label">Payment method</span>
            <select class="select" name="method">
              ${["UPI", "Card", "Bank", "Cash"].map((m) => `<option value="${m}" ${tx?.method === m ? "selected" : ""}>${m}</option>`).join("")}
            </select>
          </label>
          <label class="field" style="justify-content:flex-end">
            <span class="field-label">Frequency</span>
            <label style="display:flex;align-items:center;gap:8px;padding:10px 12px;border:1px solid var(--border-strong);border-radius:12px;background:var(--ivory);cursor:pointer">
              <input type="checkbox" name="recurring" ${tx?.recurring ? "checked" : ""} />
              <span class="text-sm">Recurring monthly</span>
            </label>
          </label>
        </div>
        <label class="field">
          <span class="field-label">Note</span>
          <textarea class="textarea" name="note" placeholder="Optional context…">${isEdit ? esc(tx.note || "") : ""}</textarea>
        </label>
        <div class="modal-footer">
          ${isEdit ? `<button class="btn btn-danger" style="margin-right:auto" data-action="delete-tx" data-id="${esc(tx.id)}" type="button">Delete</button>` : ""}
          <button class="btn btn-outline" data-action="close-modal" type="button">Cancel</button>
          <button class="btn btn-primary" type="submit">${isEdit ? "Save Entry" : "Add Entry"}</button>
        </div>
      </form>
    `);
  }

  function openSavingsModal(sg = null) {
    const isEdit = Boolean(sg);
    openModal(`
      <div class="modal-head">
        <h2 class="modal-title" id="modal-title">${isEdit ? "Edit Savings Goal" : "New Savings Goal"}</h2>
        <button class="icon-btn" data-action="close-modal" type="button" aria-label="Close">✕</button>
      </div>
      <form id="savings-modal-form" class="form-stack">
        <input type="hidden" name="id" value="${isEdit ? esc(sg.id) : ""}" />
        <label class="field">
          <span class="field-label">Goal name</span>
          <input class="input" name="title" required placeholder="e.g. Autumn Travel Fund" value="${isEdit ? esc(sg.title) : ""}" />
        </label>
        <div class="form-grid">
          <label class="field">
            <span class="field-label">Target amount</span>
            <input class="input" type="number" min="1" step="0.01" name="target" required value="${isEdit ? Number(sg.target || 0) : ""}" />
          </label>
          ${isEdit ? `
            <label class="field">
              <span class="field-label">Saved (from contributions)</span>
              <input class="input" type="text" readonly disabled value="${esc(S.formatMoney(sg.saved || 0, state.meta.currency || "INR"))}" />
            </label>
          ` : `
            <label class="field">
              <span class="field-label">Initial saved</span>
              <input class="input" type="number" min="0" step="0.01" name="initialSaved" value="0" />
            </label>
          `}
        </div>
        <label class="field">
          <span class="field-label">Target date</span>
          <input class="input" type="date" name="targetDate" value="${isEdit ? esc(sg.targetDate || "") : `${(state.meta.activeDay || new Date().toISOString().slice(0, 10)).slice(0, 4)}-12-31`}" />
        </label>
        <label class="field">
          <span class="field-label">Note</span>
          <textarea class="textarea" name="note" placeholder="What this savings cushion supports…">${isEdit ? esc(sg.note || "") : ""}</textarea>
        </label>
        <div class="modal-footer">
          <button class="btn btn-outline" data-action="close-modal" type="button">Cancel</button>
          <button class="btn btn-primary" type="submit">${isEdit ? "Save Goal" : "Create Goal"}</button>
        </div>
      </form>
    `);
  }

  function openContributeSavingsModal(sg) {
    openModal(`
      <div class="modal-head">
        <h2 class="modal-title" id="modal-title">Add Funds</h2>
        <button class="icon-btn" data-action="close-modal" type="button" aria-label="Close">✕</button>
      </div>
      <form id="contribute-savings-form" class="form-stack">
        <input type="hidden" name="id" value="${esc(sg.id)}" />
        <p class="text-sm text-secondary">Adding to <strong>${esc(sg.title)}</strong></p>
        <label class="field">
          <span class="field-label">Amount to add</span>
          <input class="input" type="number" min="1" step="1" name="amount" required placeholder="e.g. 2000" autofocus />
        </label>
        <div class="modal-footer">
          <button class="btn btn-outline" data-action="close-modal" type="button">Cancel</button>
          <button class="btn btn-primary" type="submit">Add Funds</button>
        </div>
      </form>
    `);
  }

  function openSettingsModal() {
    openModal(`
      <div class="modal-head">
        <h2 class="modal-title" id="modal-title">Preferences</h2>
        <button class="icon-btn" data-action="close-modal" type="button" aria-label="Close">✕</button>
      </div>
      <form id="settings-form" class="form-stack">
        <label class="field">
          <span class="field-label">Your name (greeting)</span>
          <input class="input" name="userName" value="${esc(state.meta.userName || "")}" placeholder="Maya" />
        </label>
        <div class="form-grid">
          <label class="field">
            <span class="field-label">Daily water goal (glasses)</span>
            <input class="input" type="number" min="4" max="16" name="waterGoal" value="${state.meta.waterGoal || 8}" />
          </label>
          <label class="field">
            <span class="field-label">Yearly reading goal (books)</span>
            <input class="input" type="number" min="1" max="200" name="readingGoal2027" value="${state.meta.readingGoal2027 || 24}" />
          </label>
        </div>
        <div class="form-grid">
          <label class="field">
            <span class="field-label">Theme</span>
            <select class="select" name="theme" id="settings-theme-select">
              <option value="light" ${currentTheme === "light" ? "selected" : ""}>Light (Warm Ivory)</option>
              <option value="dark" ${currentTheme === "dark" ? "selected" : ""}>Dark (Dusty Rose)</option>
            </select>
          </label>
        </div>
        <div class="card-soft" style="padding:14px 16px">
          <div class="text-sm" style="font-weight:500;margin-bottom:8px">Data & Backup</div>
          <p class="text-xs text-muted mb-2">Your planner entries are synced securely to your LifeSync account.</p>
          <div class="flex-wrap-gap">
            <button class="btn btn-outline btn-sm" id="export-json-btn" type="button">Export JSON Backup</button>
            ${(() => {
              const audit = window.LifeSyncMigration?.auditLocalStorage();
              if (audit && (audit.counts.genuine > 0 || audit.counts.ambiguous > 0)) {
                return `<button class="btn btn-soft btn-sm" id="open-migration-btn" type="button">Import Legacy Local Data</button>`;
              }
              return "";
            })()}
          </div>
        </div>
        <div class="modal-footer">
          <button class="btn btn-outline" data-action="close-modal" type="button">Cancel</button>
          <button class="btn btn-primary" type="submit">Save Preferences</button>
        </div>
      </form>
    `);
  }

  document.addEventListener("change", (e) => {
    if (e.target && e.target.id === "settings-theme-select") {
      applyTheme(e.target.value, { persistChoice: true });
      if (ui.view === "dashboard") render();
    }
  });

  /* ---------- Global Click Delegation ---------- */
  document.addEventListener("click", (e) => {
    const navEl = e.target.closest("[data-nav]");
    if (navEl) {
      e.preventDefault();
      navigate(navEl.dataset.nav);
      return;
    }

    if (e.target.closest("#mnav-more")) {
      moreBackdrop.hidden = false;
      return;
    }
    if (e.target === moreBackdrop) {
      moreBackdrop.hidden = true;
      return;
    }
    if (e.target === modalBackdrop) {
      closeModal();
      return;
    }

    if (e.target.closest("#open-settings-btn, #mobile-settings-btn")) {
      openSettingsModal();
      return;
    }

    if (e.target.closest("#dashboard-theme-toggle, [data-action='toggle-theme']")) {
      applyTheme(currentTheme === "dark" ? "light" : "dark", { persistChoice: true });
      render();
      return;
    }

    if (e.target.closest("#logout-btn, #mobile-logout-btn")) {
      if (window.LifeSyncAuth) {
        window.LifeSyncAuth.logout();
      }
      return;
    }

    if (e.target.closest("#dump-mic-btn")) {
      voice.start();
      return;
    }
    if (e.target.closest("#dump-clear-btn")) {
      ui.dumpDraft = "";
      ui.dumpParsed = [];
      render();
      return;
    }
    if (e.target.closest("#dump-organize-btn")) {
      const ta = document.getElementById("dump-textarea");
      triggerAIParse(ta ? ta.value : ui.dumpDraft);
      return;
    }
    if (e.target.closest("#dump-discard-btn")) {
      ui.dumpParsed = [];
      render();
      return;
    }
    if (e.target.closest("#dump-commit-btn")) {
      commitParsedDump();
      return;
    }

    const sampleBtn = e.target.closest("[data-sample]");
    if (sampleBtn) {
      ui.dumpDraft = sampleBtn.dataset.sample;
      triggerAIParse(ui.dumpDraft);
      return;
    }

    if (e.target.closest("#prev-week-btn")) {
      state.meta.weekStart = S.addDaysISO(state.meta.weekStart, -7);
      ui.mobileWeekDay = state.meta.weekStart;
      persist();
      render();
      api("/api/account/preferences", { method: "PATCH", body: JSON.stringify({ weekStart: state.meta.weekStart }) }).catch(() => {});
      return;
    }
    if (e.target.closest("#next-week-btn")) {
      state.meta.weekStart = S.addDaysISO(state.meta.weekStart, 7);
      ui.mobileWeekDay = state.meta.weekStart;
      persist();
      render();
      api("/api/account/preferences", { method: "PATCH", body: JSON.stringify({ weekStart: state.meta.weekStart }) }).catch(() => {});
      return;
    }
    if (e.target.closest("#auto-organize-week-btn")) {
      const before = new Map(state.tasks.map((t) => [t.id, t.day]));
      const res = AI.autoOrganizeWeek(state);
      const updates = state.tasks
        .filter((t) => before.get(t.id) !== t.day)
        .map((t) => ({ id: t.id, day: t.day }));
      persist();
      render();
      if (updates.length) {
        api("/api/planner/tasks/bulk-schedule", {
          method: "POST",
          body: JSON.stringify({ updates })
        }).catch((err) => handleApiError(err, "Could not save auto-organized schedule."));
      }
      toast(res.summary, "sage");
      return;
    }

    const wfBtn = e.target.closest("[data-week-filter]");
    if (wfBtn) { ui.weekFilter = wfBtn.dataset.weekFilter; render(); return; }

    const mdBtn = e.target.closest("[data-mobile-day]");
    if (mdBtn) { ui.mobileWeekDay = mdBtn.dataset.mobileDay; render(); return; }

    const rdBtn = e.target.closest("[data-routine-day]");
    if (rdBtn) { ui.routineDay = rdBtn.dataset.routineDay; render(); return; }

    const hdBtn = e.target.closest("[data-health-day]");
    if (hdBtn) { ui.healthDay = hdBtn.dataset.healthDay; render(); return; }

    const bfBtn = e.target.closest("[data-book-filter]");
    if (bfBtn) { ui.bookFilter = bfBtn.dataset.bookFilter; render(); return; }

    const gfBtn = e.target.closest("[data-goal-filter]");
    if (gfBtn) { ui.goalFilter = gfBtn.dataset.goalFilter; render(); return; }

    const ffBtn = e.target.closest("[data-fin-filter]");
    if (ffBtn) { ui.financeFilter = ffBtn.dataset.finFilter; render(); return; }

    if (e.target.closest("#fin-retry-btn")) {
      loadFinanceFromServer();
      return;
    }

    if (e.target.closest("#fin-prev-mo, #fin-next-mo")) {
      const dir = e.target.closest("#fin-prev-mo") ? -1 : 1;
      const [yr, mo] = (pgFinance.viewMonth || "2027-01").split("-").map(Number);
      const d = new Date(yr, mo - 1 + dir, 1);
      pgFinance.viewMonth = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
      pgFinance.monthlyBudget = pgFinance.budgetsByMonth[pgFinance.viewMonth]?.amount || 0;
      render();
      return;
    }

    if (e.target.closest("#open-migration-btn")) {
      const audit = window.LifeSyncMigration?.auditLocalStorage();
      if (!audit) return;
      openModal(`
        <div class="modal-head">
          <h2 class="modal-title" id="modal-title">Legacy Local Data</h2>
          <button class="icon-btn" data-action="close-modal" type="button" aria-label="Close">✕</button>
        </div>
        <form id="migration-modal-form" class="form-stack">
          <p class="text-sm text-secondary">We audited your browser's local storage (<code>${esc(audit.sourceKey)}</code>) and separated your personal entries from sample demo data.</p>
          <div class="card-soft" style="padding:12px 14px;display:flex;flex-direction:column;gap:6px">
            <div class="flex-between text-sm"><span>Genuine user records</span><strong>${audit.counts.genuine}</strong></div>
            <div class="flex-between text-sm"><span>Ambiguous records</span><strong>${audit.counts.ambiguous}</strong></div>
            <div class="flex-between text-xs text-muted"><span>Seeded demo records (auto-skipped)</span><span>${audit.counts.seeded}</span></div>
          </div>
          <label style="display:flex;align-items:center;gap:8px;cursor:pointer">
            <input type="checkbox" name="includeGenuine" checked />
            <span class="text-sm">Import genuine user records (${audit.counts.genuine})</span>
          </label>
          ${audit.counts.ambiguous > 0 ? `
            <label style="display:flex;align-items:center;gap:8px;cursor:pointer">
              <input type="checkbox" name="includeAmbiguous" />
              <span class="text-sm">Also import ambiguous records (${audit.counts.ambiguous})</span>
            </label>
          ` : ""}
          <p class="text-xs text-muted">Menstrual-cycle settings or logs are excluded and will never be imported. Your original localStorage backup remains untouched.</p>
          <div class="modal-footer">
            <button class="btn btn-outline" data-action="close-modal" type="button">Cancel</button>
            <button class="btn btn-primary" type="submit">Import Selected</button>
          </div>
        </form>
      `);
      return;
    }

    if (e.target.closest("#export-json-btn")) {
      const blob = new Blob([JSON.stringify({ ...state, finance: pgFinance }, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `lifesync-backup-${state.meta.activeDay}.json`;
      a.click();
      URL.revokeObjectURL(url);
      toast("Backup exported gently as JSON.", "sage");
      return;
    }

    const actionEl = e.target.closest("[data-action]");
    if (!actionEl) return;
    const action = actionEl.dataset.action;

    if (action === "close-modal") { closeModal(); return; }
    if (action === "open-task-modal") { openTaskModal(null, actionEl.dataset.day || ""); return; }
    if (action === "edit-task") {
      const task = state.tasks.find((t) => t.id === actionEl.dataset.id);
      if (task) openTaskModal(task);
      return;
    }
    if (action === "delete-task") {
      const id = actionEl.dataset.id;
      state.tasks = state.tasks.filter((t) => t.id !== id);
      persist();
      closeModal();
      render();
      api(`/api/planner/tasks/${encodeURIComponent(id)}`, { method: "DELETE" })
        .catch((err) => handleApiError(err, "Could not delete task."));
      toast("Task removed.");
      return;
    }
    if (action === "toggle-task") {
      const task = state.tasks.find((t) => t.id === actionEl.dataset.id);
      if (task) {
        task.completed = !task.completed;
        persist();
        render();
        api(`/api/planner/tasks/${encodeURIComponent(task.id)}`, {
          method: "PATCH",
          body: JSON.stringify({ completed: task.completed })
        }).catch((err) => handleApiError(err, "Could not update task."));
        if (task.completed) toast("Well done — one gentle step complete.", "sage");
      }
      return;
    }
    if (action === "toggle-parsed") {
      const idx = Number(actionEl.dataset.idx);
      if (ui.dumpParsed[idx]) {
        ui.dumpParsed[idx].included = !ui.dumpParsed[idx].included;
        render();
      }
      return;
    }
    if (action === "delete-note") {
      const id = actionEl.dataset.id;
      state.savedNotes = state.savedNotes.filter((n) => n.id !== id);
      persist(); render();
      api(`/api/planner/notes/${encodeURIComponent(id)}`, { method: "DELETE" })
        .catch((err) => handleApiError(err, "Could not delete note."));
      return;
    }
    if (action === "delete-dump") {
      const id = actionEl.dataset.id;
      state.brainDumps = state.brainDumps.filter((d) => d.id !== id);
      persist(); render();
      api(`/api/planner/brain-dumps/${encodeURIComponent(id)}`, { method: "DELETE" })
        .catch((err) => handleApiError(err, "Could not delete history."));
      return;
    }
    if (action === "toggle-routine") {
      const day = ui.routineDay || state.meta.activeDay;
      const log = S.getDayRoutineLog(state, day);
      const list = log[actionEl.dataset.list] || (log[actionEl.dataset.list] = []);
      const idx = list.indexOf(actionEl.dataset.id);
      if (idx >= 0) list.splice(idx, 1);
      else list.push(actionEl.dataset.id);
      persist(); render(); syncRoutineLog(day); return;
    }
    if (action === "delete-routine-item") {
      const listKey = actionEl.dataset.list;
      const id = actionEl.dataset.id;
      state.routines[listKey] = (state.routines[listKey] || []).filter((x) => x.id !== id);
      persist(); render();
      api(`/api/planner/routines/items/${encodeURIComponent(id)}`, { method: "DELETE" })
        .catch((err) => handleApiError(err, "Could not remove step."));
      return;
    }
    if (action === "set-water") {
      const day = ui.routineDay || state.meta.activeDay;
      const log = S.getDayRoutineLog(state, day);
      log.water = Number(actionEl.dataset.count);
      persist(); render(); syncRoutineLog(day);
      if (log.water === state.meta.waterGoal) toast("Daily hydration goal reached!", "sage");
      return;
    }
    if (action === "toggle-habit-day") {
      const day = actionEl.dataset.day;
      const log = S.getDayRoutineLog(state, day);
      const idx = log.habits.indexOf(actionEl.dataset.id);
      if (idx >= 0) log.habits.splice(idx, 1);
      else log.habits.push(actionEl.dataset.id);
      persist(); render(); syncRoutineLog(day); return;
    }
    if (action === "delete-habit") {
      const id = actionEl.dataset.id;
      state.routines.habits = state.routines.habits.filter((h) => h.id !== id);
      persist(); render();
      api(`/api/planner/routines/items/${encodeURIComponent(id)}`, { method: "DELETE" })
        .catch((err) => handleApiError(err, "Could not delete habit."));
      return;
    }
    if (action === "select-health-day") {
      ui.healthDay = actionEl.dataset.day; render(); return;
    }
    if (action === "toggle-supplement") {
      const day = actionEl.dataset.day;
      if (!state.health.supplementLogs[day]) state.health.supplementLogs[day] = [];
      const arr = state.health.supplementLogs[day];
      const idx = arr.indexOf(actionEl.dataset.id);
      if (idx >= 0) arr.splice(idx, 1);
      else arr.push(actionEl.dataset.id);
      persist(); render();
      api(`/api/planner/supplements/logs/${encodeURIComponent(day)}`, {
        method: "PUT",
        body: JSON.stringify({ supplementIds: arr })
      }).catch((err) => handleApiError(err, "Could not save supplement log."));
      return;
    }
    if (action === "delete-supplement") {
      const id = actionEl.dataset.id;
      state.health.supplements = state.health.supplements.filter((s) => s.id !== id);
      persist(); render();
      api(`/api/planner/supplements/${encodeURIComponent(id)}`, { method: "DELETE" })
        .catch((err) => handleApiError(err, "Could not delete supplement."));
      return;
    }
    if (action === "set-mood") {
      const day = actionEl.dataset.day;
      const w = S.getDayWellness(state, day);
      w.mood = w.mood === actionEl.dataset.mood ? "" : actionEl.dataset.mood;
      persist(); render(); syncWellnessLog(day); return;
    }
    if (action === "toggle-symptom") {
      const day = actionEl.dataset.day;
      const w = S.getDayWellness(state, day);
      const idx = w.symptoms.indexOf(actionEl.dataset.symptom);
      if (idx >= 0) w.symptoms.splice(idx, 1);
      else w.symptoms.push(actionEl.dataset.symptom);
      persist(); render(); syncWellnessLog(day); return;
    }
    if (action === "open-book-modal") { openBookModal(null); return; }
    if (action === "edit-book") {
      const book = state.books.find((b) => b.id === actionEl.dataset.id);
      if (book) openBookModal(book);
      return;
    }
    if (action === "delete-book") {
      const id = actionEl.dataset.id;
      state.books = state.books.filter((b) => b.id !== id);
      persist(); render();
      api(`/api/planner/books/${encodeURIComponent(id)}`, { method: "DELETE" })
        .catch((err) => handleApiError(err, "Could not delete book."));
      toast("Book removed from shelf."); return;
    }
    if (action === "bump-pages") {
      const b = state.books.find((x) => x.id === actionEl.dataset.id);
      if (b) {
        b.currentPage = Math.min(b.totalPages || 250, (b.currentPage || 0) + 20);
        if (b.currentPage >= (b.totalPages || 250)) {
          b.status = "completed";
          b.completedDate = state.meta.activeDay;
          toast(`Finished "${b.title}"! Celebrate your read.`, "sage");
        }
        persist(); render();
        api(`/api/planner/books/${encodeURIComponent(b.id)}`, {
          method: "PATCH",
          body: JSON.stringify({ currentPage: b.currentPage, status: b.status, completedDate: b.completedDate })
        }).catch((err) => handleApiError(err, "Could not update reading progress."));
      }
      return;
    }
    if (action === "start-book") {
      const b = state.books.find((x) => x.id === actionEl.dataset.id);
      if (b) {
        b.status = "reading"; persist(); render();
        api(`/api/planner/books/${encodeURIComponent(b.id)}`, {
          method: "PATCH",
          body: JSON.stringify({ status: "reading" })
        }).catch((err) => handleApiError(err, "Could not start book."));
        toast(`Started "${b.title}".`);
      }
      return;
    }
    if (action === "rate-book") {
      const b = state.books.find((x) => x.id === actionEl.dataset.id);
      if (b) {
        b.rating = Number(actionEl.dataset.rating); persist(); render();
        api(`/api/planner/books/${encodeURIComponent(b.id)}`, {
          method: "PATCH",
          body: JSON.stringify({ rating: b.rating })
        }).catch((err) => handleApiError(err, "Could not rate book."));
      }
      return;
    }
    if (action === "open-goal-modal") { openGoalModal(null); return; }
    if (action === "edit-goal") {
      const g = state.goals.find((x) => x.id === actionEl.dataset.id);
      if (g) openGoalModal(g);
      return;
    }
    if (action === "delete-goal") {
      const id = actionEl.dataset.id;
      const reqUserId = currentUserId;
      const goalIndex = state.goals.findIndex((g) => g.id === id);
      if (goalIndex === -1) return;
      const removedGoal = state.goals[goalIndex];
      const subIds = new Set((removedGoal.subtasks || []).map((s) => s.id));
      const removedTasks = subIds.size
        ? state.tasks.filter((t) => t.goalSubtaskId && subIds.has(t.goalSubtaskId))
        : [];
      state.goals = state.goals.filter((g) => g.id !== id);
      if (subIds.size) {
        state.tasks = state.tasks.filter((t) => !t.goalSubtaskId || !subIds.has(t.goalSubtaskId));
      }
      persist(); render();
      api(`/api/planner/goals/${encodeURIComponent(id)}`, { method: "DELETE" })
        .then(() => {
          toast("Goal removed.");
        })
        .catch((err) => {
          if ((!err || err.status !== 401) && currentUserId === reqUserId) {
            if (!state.goals.some((g) => g.id === removedGoal.id)) {
              state.goals.splice(Math.min(goalIndex, state.goals.length), 0, removedGoal);
            }
            if (removedTasks.length) {
              const existingTaskIds = new Set(state.tasks.map((t) => t.id));
              state.tasks.push(...removedTasks.filter((t) => !existingTaskIds.has(t.id)));
            }
            persist();
            render();
          }
          handleApiError(err, "Could not delete goal.");
        });
      return;
    }
    if (action === "toggle-goal-subtask") {
      const g = state.goals.find((x) => x.id === actionEl.dataset.goal);
      const st = g?.subtasks.find((s) => s.id === actionEl.dataset.sub);
      if (st) {
        st.done = !st.done; persist(); render();
        api(`/api/planner/goals/${encodeURIComponent(g.id)}/subtasks/${encodeURIComponent(st.id)}`, {
          method: "PATCH",
          body: JSON.stringify({ done: st.done })
        }).catch((err) => handleApiError(err, "Could not update step."));
      }
      return;
    }
    if (action === "delete-goal-subtask") {
      const goalId = actionEl.dataset.goal;
      const subId = actionEl.dataset.sub;
      const reqUserId = currentUserId;
      const g = state.goals.find((x) => x.id === goalId);
      if (g) {
        const subIndex = g.subtasks.findIndex((s) => s.id === subId);
        if (subIndex === -1) return;
        const removedSubtask = g.subtasks[subIndex];
        const removedTasks = state.tasks.filter((t) => t.goalSubtaskId === subId);
        g.subtasks = g.subtasks.filter((s) => s.id !== subId);
        state.tasks = state.tasks.filter((t) => t.goalSubtaskId !== subId);
        persist(); render();
        api(`/api/planner/goals/${encodeURIComponent(g.id)}/subtasks/${encodeURIComponent(subId)}`, { method: "DELETE" })
          .catch((err) => {
            if ((!err || err.status !== 401) && currentUserId === reqUserId) {
              const targetGoal = state.goals.find((x) => x.id === goalId);
              if (targetGoal && !targetGoal.subtasks.some((s) => s.id === removedSubtask.id)) {
                targetGoal.subtasks.splice(Math.min(subIndex, targetGoal.subtasks.length), 0, removedSubtask);
              }
              if (removedTasks.length) {
                const existingTaskIds = new Set(state.tasks.map((t) => t.id));
                state.tasks.push(...removedTasks.filter((t) => !existingTaskIds.has(t.id)));
              }
              persist();
              render();
            }
            handleApiError(err, "Could not delete step.");
          });
      }
      return;
    }
    if (action === "send-subtask-to-week") {
      const requestUserId = currentUserId || window.LifeSyncAuth?.getUser?.()?.id || null;
      if (!requestUserId) return;
      const g = state.goals.find((x) => x.id === actionEl.dataset.goal);
      const st = g?.subtasks.find((s) => s.id === actionEl.dataset.sub);
      if (st && !schedulingSteps.has(st.id)) {
        schedulingSteps.add(st.id);
        api("/api/planner/tasks", {
          method: "POST",
          body: JSON.stringify({
            goalSubtaskId: st.id,
            title: st.title,
            day: state.meta.activeDay,
            time: "",
            priority: "medium",
            category: g.area || "Goals",
            deadline: g.targetDate || "",
            reminder: "",
            notes: `From goal: ${g.title}`,
            completed: false
          })
        })
          .then((res) => {
            if (!isSameActiveUser(requestUserId)) return;
            if (res.task && !state.tasks.some((t) => t.id === res.task.id)) state.tasks.push(res.task);
            persist();
            toast(res.duplicate ? "This step is already in your planner." : "Scheduled into your weekly planner.", "sage");
          })
          .catch((err) => {
            if (!isSameActiveUser(requestUserId)) return;
            handleApiError(err, "Could not schedule step.");
          })
          .finally(() => schedulingSteps.delete(st.id));
      }
      return;
    }
    if (action === "open-tx-modal") { openTxModal(null); return; }
    if (action === "edit-tx") {
      const tx = pgFinance.transactions.find((t) => t.id === actionEl.dataset.id);
      if (tx) openTxModal(tx);
      return;
    }
    if (action === "delete-tx") {
      if (financeBusy) return;
      financeBusy = true;
      window.LifeSyncAuth.apiRequest(`/api/finance/transactions/${encodeURIComponent(actionEl.dataset.id)}`, {
        method: "DELETE"
      })
        .then(() => {
          closeModal();
          toast("Entry removed.");
          return loadFinanceFromServer();
        })
        .catch((err) => handleApiError(err, "Could not delete entry."))
        .finally(() => { financeBusy = false; });
      return;
    }
    if (action === "open-savings-modal") { openSavingsModal(null); return; }
    if (action === "edit-savings") {
      const sg = pgFinance.savingsGoals.find((s) => s.id === actionEl.dataset.id);
      if (sg) openSavingsModal(sg);
      return;
    }
    if (action === "delete-savings") {
      if (financeBusy) return;
      financeBusy = true;
      window.LifeSyncAuth.apiRequest(`/api/finance/savings/${encodeURIComponent(actionEl.dataset.id)}`, {
        method: "DELETE"
      })
        .then(() => {
          toast("Savings goal removed.");
          return loadFinanceFromServer();
        })
        .catch((err) => handleApiError(err, "Could not delete savings goal."))
        .finally(() => { financeBusy = false; });
      return;
    }
    if (action === "contribute-savings") {
      const sg = pgFinance.savingsGoals.find((s) => s.id === actionEl.dataset.id);
      if (sg) openContributeSavingsModal(sg);
      return;
    }
    if (action === "toggle-bill") {
      if (financeBusy) return;
      const mo = actionEl.dataset.month;
      if (!mo) return;
      financeBusy = true;
      window.LifeSyncAuth.apiRequest(`/api/finance/bills/${encodeURIComponent(actionEl.dataset.id)}`, {
        method: "PATCH",
        body: JSON.stringify({ toggleMonth: mo })
      })
        .then((res) => {
          if (res.bill?.paidMonths?.includes(mo)) {
            toast(`Marked "${res.bill.title}" paid.`, "sage");
          }
          return loadFinanceFromServer();
        })
        .catch((err) => handleApiError(err, "Could not update bill status."))
        .finally(() => { financeBusy = false; });
      return;
    }
    if (action === "delete-bill") {
      if (financeBusy) return;
      financeBusy = true;
      window.LifeSyncAuth.apiRequest(`/api/finance/bills/${encodeURIComponent(actionEl.dataset.id)}`, {
        method: "DELETE"
      })
        .then(() => {
          toast("Bill removed.");
          return loadFinanceFromServer();
        })
        .catch((err) => handleApiError(err, "Could not delete bill."))
        .finally(() => { financeBusy = false; });
    }
  });

  /* ---------- Global Form Submissions ---------- */
  function handleFormSubmit(e) {
    const form = e.target;
    if (!form || !form.tagName || form.tagName !== "FORM") return;
    const formId = form.getAttribute ? (form.getAttribute("id") || "") : (form.id || "");
    if (formId === "auth-form") return;
    e.preventDefault();

    if (formId === "quick-dump-form") {
      const input = document.getElementById("quick-dump-input");
      const val = input?.value.trim();
      if (!val) return;
      ui.dumpDraft = val;
      navigate("brain-dump");
      triggerAIParse(val);
      return;
    }

    if (formId === "task-modal-form") {
      e.preventDefault();
      const submitBtn = form.querySelector('[type="submit"]');
      const fd = new FormData(form);
      const id = fd.get("id");
      const payload = {
        title: String(fd.get("title") || "").trim(),
        day: fd.get("day") ? String(fd.get("day")) : null,
        priority: String(fd.get("priority") || "medium"),
        time: String(fd.get("time") || ""),
        reminder: String(fd.get("reminder") || ""),
        deadline: String(fd.get("deadline") || ""),
        category: String(fd.get("category") || "Personal"),
        notes: String(fd.get("notes") || "")
      };
      if (submitBtn) submitBtn.disabled = true;
      api(id ? `/api/planner/tasks/${encodeURIComponent(id)}` : "/api/planner/tasks", {
        method: id ? "PATCH" : "POST",
        body: JSON.stringify(payload)
      })
        .then((res) => {
          if (id) {
            const existing = state.tasks.find((t) => t.id === id);
            if (existing && res.task) Object.assign(existing, res.task);
            toast("Task updated.");
          } else if (res.task) {
            state.tasks.push(res.task);
            toast("Added to your planner.", "sage");
          }
          persist(); closeModal(); render();
        })
        .catch((err) => handleApiError(err, "Could not save task."))
        .finally(() => { if (submitBtn) submitBtn.disabled = false; });
      return;
    }

    if (formId === "book-modal-form") {
      e.preventDefault();
      const submitBtn = form.querySelector('[type="submit"]');
      const fd = new FormData(form);
      const id = fd.get("id");
      const totalPages = Math.max(1, Number(fd.get("totalPages")) || 250);
      const status = String(fd.get("status") || "to-read");
      let currentPage = Math.max(0, Math.min(totalPages, Number(fd.get("currentPage")) || 0));
      if (status === "completed") currentPage = totalPages;
      const payload = {
        title: String(fd.get("title") || "").trim(),
        author: String(fd.get("author") || "").trim(),
        status,
        totalPages,
        currentPage,
        notes: String(fd.get("notes") || "").trim()
      };
      if (!id) {
        payload.cover = S.BOOK_COVERS[state.books.length % S.BOOK_COVERS.length];
        payload.completedDate = status === "completed" ? state.meta.activeDay : "";
      }
      if (submitBtn) submitBtn.disabled = true;
      api(id ? `/api/planner/books/${encodeURIComponent(id)}` : "/api/planner/books", {
        method: id ? "PATCH" : "POST",
        body: JSON.stringify(payload)
      })
        .then((res) => {
          if (id) {
            const existing = state.books.find((b) => b.id === id);
            if (existing && res.book) Object.assign(existing, res.book);
            toast("Book notes saved.");
          } else if (res.book) {
            state.books.unshift(res.book);
            toast("Book added to your shelf.", "sage");
          }
          persist(); closeModal(); render();
        })
        .catch((err) => handleApiError(err, "Could not save book."))
        .finally(() => { if (submitBtn) submitBtn.disabled = false; });
      return;
    }

    if (formId === "goal-modal-form") {
      e.preventDefault();
      const submitBtn = form.querySelector('[type="submit"]');
      const fd = new FormData(form);
      const id = fd.get("id");
      const payload = {
        title: String(fd.get("title") || "").trim(),
        timeframe: String(fd.get("timeframe") || "monthly"),
        area: String(fd.get("area") || "Personal"),
        targetDate: String(fd.get("targetDate") || ""),
        why: String(fd.get("why") || "").trim()
      };
      if (submitBtn) submitBtn.disabled = true;
      api(id ? `/api/planner/goals/${encodeURIComponent(id)}` : "/api/planner/goals", {
        method: id ? "PATCH" : "POST",
        body: JSON.stringify(payload)
      })
        .then((res) => {
          if (id) {
            const existing = state.goals.find((g) => g.id === id);
            if (existing && res.goal) Object.assign(existing, res.goal);
            toast("Goal updated.");
          } else if (res.goal) {
            state.goals.unshift(res.goal);
            toast("Goal created — break it into gentle steps.", "sage");
          }
          persist(); closeModal(); render();
        })
        .catch((err) => handleApiError(err, "Could not save goal."))
        .finally(() => { if (submitBtn) submitBtn.disabled = false; });
      return;
    }

    if (formId === "migration-modal-form") {
      e.preventDefault();
      const submitBtn = form.querySelector('[type="submit"]');
      const fd = new FormData(form);
      const includeGenuine = Boolean(fd.get("includeGenuine"));
      const includeAmbiguous = Boolean(fd.get("includeAmbiguous"));
      const audit = window.LifeSyncMigration?.auditLocalStorage();
      if (!audit || (!includeGenuine && !includeAmbiguous)) {
        closeModal();
        return;
      }
      const payload = window.LifeSyncMigration.buildImportPayload(audit, { includeGenuine, includeAmbiguous });
      if (submitBtn) submitBtn.disabled = true;
      api("/api/planner/import-legacy", {
        method: "POST",
        body: JSON.stringify(payload)
      })
        .then(async () => {
          closeModal();
          await Promise.all([loadPlannerFromServer(), loadFinanceFromServer()]);
          toast("Legacy local records imported into your LifeSync account.", "sage");
        })
        .catch((err) => handleApiError(err, "Could not import legacy data."))
        .finally(() => { if (submitBtn) submitBtn.disabled = false; });
      return;
    }

    if (formId === "settings-form") {
      e.preventDefault();
      const submitBtn = form.querySelector('[type="submit"]');
      const fd = new FormData(form);
      const userName = String(fd.get("userName") || "Maya").trim();
      const waterGoal = Math.max(4, Math.min(16, Number(fd.get("waterGoal")) || 8));
      const readingGoal2027 = Math.max(1, Math.min(200, Number(fd.get("readingGoal2027")) || 24));
      const selectedTheme = fd.get("theme");
      if (selectedTheme !== null) applyTheme(selectedTheme, { persistChoice: true });

      if (submitBtn) submitBtn.disabled = true;
      api("/api/account/preferences", {
        method: "PATCH",
        body: JSON.stringify({ userName, waterGoal, readingGoal2027 })
      })
        .then(() => {
          state.meta.userName = userName;
          state.meta.waterGoal = waterGoal;
          state.meta.readingGoal2027 = readingGoal2027;
          persist(); closeModal(); render();
          toast("Preferences saved.", "sage");
        })
        .catch((err) => handleApiError(err, "Could not save preferences."))
        .finally(() => { if (submitBtn) submitBtn.disabled = false; });
      return;
    }

    if (formId === "tx-modal-form") {
      e.preventDefault();
      if (financeBusy) return;
      const submitBtn = form.querySelector('[type="submit"]');
      const fd = new FormData(form);
      const id = fd.get("id");
      const payload = {
        title: String(fd.get("title") || "").trim(),
        type: String(fd.get("type") || "expense"),
        amount: Number(fd.get("amount")),
        category: String(fd.get("category") || "Other"),
        date: String(fd.get("date") || state.meta.activeDay),
        method: String(fd.get("method") || "Card"),
        recurring: Boolean(fd.get("recurring")),
        note: String(fd.get("note") || "").trim()
      };
      financeBusy = true;
      if (submitBtn) submitBtn.disabled = true;
      const url = id ? `/api/finance/transactions/${encodeURIComponent(id)}` : "/api/finance/transactions";
      window.LifeSyncAuth.apiRequest(url, {
        method: id ? "PATCH" : "POST",
        body: JSON.stringify(payload)
      })
        .then(() => {
          closeModal();
          toast(id ? "Entry updated." : "Entry added to Financial Tracker.", "sage");
          return loadFinanceFromServer();
        })
        .catch((err) => handleApiError(err, "Could not save transaction."))
        .finally(() => {
          financeBusy = false;
          if (submitBtn) submitBtn.disabled = false;
        });
      return;
    }

    if (formId === "savings-modal-form") {
      e.preventDefault();
      if (financeBusy) return;
      const submitBtn = form.querySelector('[type="submit"]');
      const fd = new FormData(form);
      const id = fd.get("id");
      const payload = {
        title: String(fd.get("title") || "").trim(),
        target: Number(fd.get("target")),
        targetDate: String(fd.get("targetDate") || ""),
        note: String(fd.get("note") || "").trim()
      };
      if (!id) {
        payload.initialSaved = Number(fd.get("initialSaved") || 0);
      }
      financeBusy = true;
      if (submitBtn) submitBtn.disabled = true;
      const url = id ? `/api/finance/savings/${encodeURIComponent(id)}` : "/api/finance/savings";
      window.LifeSyncAuth.apiRequest(url, {
        method: id ? "PATCH" : "POST",
        body: JSON.stringify(payload)
      })
        .then(() => {
          closeModal();
          toast(id ? "Savings goal updated." : "Savings goal created.", "sage");
          return loadFinanceFromServer();
        })
        .catch((err) => handleApiError(err, "Could not save savings goal."))
        .finally(() => {
          financeBusy = false;
          if (submitBtn) submitBtn.disabled = false;
        });
      return;
    }

    if (formId === "contribute-savings-form") {
      e.preventDefault();
      if (financeBusy) return;
      const submitBtn = form.querySelector('[type="submit"]');
      const fd = new FormData(form);
      const id = fd.get("id");
      const amount = Number(fd.get("amount"));
      const sg = pgFinance.savingsGoals.find((s) => s.id === id);
      if (!sg || !amount || amount <= 0) return;
      financeBusy = true;
      if (submitBtn) submitBtn.disabled = true;
      window.LifeSyncAuth.apiRequest(`/api/finance/savings/${encodeURIComponent(id)}/contributions`, {
        method: "POST",
        body: JSON.stringify({ amount, date: state.meta.activeDay || new Date().toISOString().slice(0, 10) })
      })
        .then(() => {
          closeModal();
          toast(`Added ${S.formatMoney(amount, state.meta.currency || "INR")} to ${sg.title}.`, "sage");
          return loadFinanceFromServer();
        })
        .catch((err) => handleApiError(err, "Could not add contribution."))
        .finally(() => {
          financeBusy = false;
          if (submitBtn) submitBtn.disabled = false;
        });
      return;
    }

    const formType = form.dataset.form;
    if (formType === "add-routine-item") {
      e.preventDefault();
      const fd = new FormData(form);
      const label = String(fd.get("label") || "").trim();
      const listType = form.dataset.list;
      if (!label) return;
      api("/api/planner/routines/items", {
        method: "POST",
        body: JSON.stringify({ listType, label })
      })
        .then((res) => {
          if (res.item) state.routines[listType].push({ id: res.item.id, label: res.item.label, color: res.item.color });
          persist(); render();
        })
        .catch((err) => handleApiError(err, "Could not add routine step."));
      return;
    }
    if (formType === "add-habit") {
      e.preventDefault();
      const fd = new FormData(form);
      const label = String(fd.get("label") || "").trim();
      if (!label) return;
      api("/api/planner/routines/items", {
        method: "POST",
        body: JSON.stringify({ listType: "habits", label, color: "#b87880" })
      })
        .then((res) => {
          if (res.item) state.routines.habits.push({ id: res.item.id, label: res.item.label, color: res.item.color });
          persist(); render();
        })
        .catch((err) => handleApiError(err, "Could not add habit."));
      return;
    }
    if (formType === "add-supplement") {
      e.preventDefault();
      const fd = new FormData(form);
      const name = String(fd.get("name") || "").trim();
      if (!name) return;
      api("/api/planner/supplements", {
        method: "POST",
        body: JSON.stringify({
          name,
          dosage: String(fd.get("dosage") || "Daily").trim(),
          timing: String(fd.get("timing") || "Morning"),
          time: String(fd.get("time") || "08:00")
        })
      })
        .then((res) => {
          if (res.supplement) state.health.supplements.push(res.supplement);
          persist(); render(); toast("Supplement reminder added.", "sage");
        })
        .catch((err) => handleApiError(err, "Could not add supplement."));
      return;
    }
    if (formType === "add-bill") {
      e.preventDefault();
      if (financeBusy) return;
      const submitBtn = form.querySelector('[type="submit"]');
      const fd = new FormData(form);
      const title = String(fd.get("title") || "").trim();
      const amount = Number(fd.get("amount"));
      const dueDay = Number(fd.get("dueDay") || 15);
      if (!title) return;
      financeBusy = true;
      if (submitBtn) submitBtn.disabled = true;
      window.LifeSyncAuth.apiRequest("/api/finance/bills", {
        method: "POST",
        body: JSON.stringify({ title, amount, dueDay })
      })
        .then(() => {
          toast("Bill added.", "sage");
          return loadFinanceFromServer();
        })
        .catch((err) => handleApiError(err, "Could not add bill."))
        .finally(() => {
          financeBusy = false;
          if (submitBtn) submitBtn.disabled = false;
        });
      return;
    }
    if (formType === "add-goal-subtask") {
      e.preventDefault();
      const fd = new FormData(form);
      const title = String(fd.get("title") || "").trim();
      const g = state.goals.find((x) => x.id === form.dataset.goal);
      if (g && title) {
        api(`/api/planner/goals/${encodeURIComponent(g.id)}/subtasks`, {
          method: "POST",
          body: JSON.stringify({ title })
        })
          .then((res) => {
            if (res.subtask) g.subtasks.push(res.subtask);
            persist(); render();
          })
          .catch((err) => handleApiError(err, "Could not add step."));
      }
    }
  }
  document.addEventListener("submit", handleFormSubmit, true);

  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      if (!modalBackdrop.hidden) closeModal();
      if (!moreBackdrop.hidden) moreBackdrop.hidden = true;
    }
  });

  function resetClientSessionState({ clearUserCache = false } = {}) {
    dumpParseToken += 1;
    if (dumpParseTimer) {
      clearTimeout(dumpParseTimer);
      dumpParseTimer = null;
    }
    if (clearUserCache && currentUserId && window.LifeSyncMigration) {
      window.LifeSyncMigration.clearCache(currentUserId);
    }
    if (voice && voice.isListening?.()) {
      voice.stop();
    }
    currentUserId = null;
    state = S.createEmptyState();
    pgFinance = {
      viewMonth: (state.meta.activeDay || new Date().toISOString().slice(0, 10)).slice(0, 7),
      monthlyBudget: 0,
      budgetsByMonth: {},
      transactions: [],
      savingsGoals: [],
      bills: [],
      loading: false,
      loaded: false,
      fromCache: false,
      error: ""
    };
    financeBusy = false;

    ui.view = "dashboard";
    ui.dumpDraft = "";
    ui.dumpParsed = [];
    ui.dumpLoading = false;
    ui.isRecording = false;
    ui.weekFilter = "all";
    ui.mobileWeekDay = state.meta.activeDay;
    ui.routineDay = state.meta.activeDay;
    ui.healthDay = state.meta.activeDay;
    ui.bookFilter = "all";
    ui.goalFilter = "all";
    ui.financeFilter = "all";
    ui.plannerStale = false;
    ui.plannerError = "";

    closeModal();
    if (moreBackdrop) moreBackdrop.hidden = true;
    if (mainEl) mainEl.innerHTML = "";
    if (serenityEl) serenityEl.innerHTML = "";
    applyTheme(getDeviceTheme());
  }

  // Boot with authentication check and URL hash support
  const initialHash = location.hash.replace("#", "");
  if (["dashboard", "brain-dump", "weekly", "routines", "health", "finance", "books", "goals"].includes(initialHash)) {
    ui.view = initialHash;
  }

  if (window.LifeSyncAuth) {
    window.LifeSyncAuth.boot({
      onAuthenticated(session) {
        const nextUserId = session?.user?.id || null;
        if (currentUserId && currentUserId !== nextUserId) {
          resetClientSessionState();
        }
        const hashView = location.hash.replace("#", "");
        if (["dashboard", "brain-dump", "weekly", "routines", "health", "finance", "books", "goals"].includes(hashView)) {
          ui.view = hashView;
        }
        currentUserId = nextUserId;
        applyTheme(getUserTheme(currentUserId));
        const cached = currentUserId && window.LifeSyncMigration
          ? window.LifeSyncMigration.loadCache(currentUserId)
          : null;
        if (cached?.planner) {
          state = cached.planner;
          ui.plannerStale = true;
        }
        if (cached?.finance) {
          pgFinance = { ...pgFinance, ...cached.finance, loading: false, fromCache: true, error: "" };
        }
        useRealToday();
        ui.routineDay = ui.healthDay = ui.mobileWeekDay = state.meta.activeDay;
        pgFinance.viewMonth = state.meta.activeDay.slice(0, 7);
        if (session?.user?.name) {
          state.meta.userName = session.user.name;
        }
        if (session?.preferences?.currency) {
          state.meta.currency = session.preferences.currency;
        }
        render();
        loadPlannerFromServer();
        loadFinanceFromServer();
      },
      onLoggedOut() {
        resetClientSessionState({ clearUserCache: true });
        if (location.hash && location.hash !== "#dashboard") {
          history.replaceState(null, "", "#dashboard");
        }
      }
    });
  } else {
    render();
  }
})();
