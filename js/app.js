/* ==========================================================================
   LifeSync 2027 — Application Controller, Event Wiring & Modals
   ========================================================================== */

(function () {
  const S = window.LifeSyncStore;
  const AI = window.LifeSyncAI;
  const V = window.LifeSyncViews;
  const esc = S.escapeHTML;

  let state = S.loadState();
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
    financeFilter: "all"
  };

  const mainEl = document.getElementById("main-content");
  const serenityEl = document.getElementById("sidebar-serenity");
  const modalBackdrop = document.getElementById("modal-backdrop");
  const modalCard = document.getElementById("modal-card");
  const moreBackdrop = document.getElementById("more-sheet-backdrop");
  const toastRegion = document.getElementById("toast-region");

  function persist() {
    S.saveState(state);
    serenityEl.innerHTML = V.renderSidebarSerenity(state);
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
        mainEl.innerHTML = V.renderFinance(state, ui);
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
        mainEl.innerHTML = V.renderDashboard(state);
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

  function triggerAIParse(rawText) {
    const clean = (rawText || "").trim();
    if (!clean) {
      toast("Write or speak a thought first so AI can organize it.");
      return;
    }
    ui.dumpDraft = clean;
    ui.dumpLoading = true;
    render();

    setTimeout(() => {
      ui.dumpParsed = AI.parseBrainDump(clean, state);
      ui.dumpLoading = false;
      render();
      if (ui.dumpParsed.length) {
        toast(`Organized ${ui.dumpParsed.length} item${ui.dumpParsed.length === 1 ? "" : "s"} for your review.`, "sage");
      }
    }, 520);
  }

  function commitParsedDump() {
    const selected = ui.dumpParsed.filter((p) => p.included && p.title.trim());
    if (!selected.length) {
      toast("Select at least one item to add.");
      return;
    }
    let counts = { task: 0, note: 0, book: 0, habit: 0, goal: 0, finance: 0 };

    selected.forEach((item) => {
      const title = item.title.trim();
      if (item.destination === "finance") {
        if (!state.finance) state.finance = S.createSeedFinance();
        state.finance.transactions.unshift({
          id: S.uid("tx"),
          title,
          type: item.financeType === "income" ? "income" : "expense",
          amount: Math.max(0, Number(item.amount) || 0),
          category: item.financeCategory || item.category || "Other",
          date: item.day || state.meta.activeDay,
          method: "Card",
          recurring: false,
          note: "Added via AI Brain Dump"
        });
        counts.finance += 1;
      } else if (item.destination === "task") {
        state.tasks.push({
          id: S.uid("t"),
          title,
          day: item.day || state.meta.activeDay,
          time: item.time || "",
          priority: item.priority || "medium",
          category: item.category || "Personal",
          deadline: item.deadline || "",
          reminder: item.time || "",
          notes: "Added from AI Brain Dump",
          completed: false
        });
        counts.task += 1;
      } else if (item.destination === "reminder" || item.destination === "idea") {
        state.savedNotes.unshift({
          id: S.uid("n"),
          text: title,
          category: item.destination === "reminder" ? "Reminder" : "Idea",
          date: state.meta.activeDay
        });
        counts.note += 1;
      } else if (item.destination === "book") {
        state.books.unshift({
          id: S.uid("b"),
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
        });
        counts.book += 1;
      } else if (item.destination === "habit") {
        state.routines.habits.push({
          id: S.uid("h"),
          label: title,
          color: "#b87880"
        });
        counts.habit += 1;
      } else if (item.destination === "goal") {
        state.goals.unshift({
          id: S.uid("g"),
          title,
          timeframe: "weekly",
          area: "Personal",
          targetDate: S.addDaysISO(state.meta.weekStart, 6),
          why: "Captured during an AI brain dump session.",
          subtasks: [{ id: S.uid("gs"), title: `Take first gentle step on "${title.slice(0, 42)}"`, done: false }]
        });
        counts.goal += 1;
      }
    });

    state.brainDumps.unshift({
      id: S.uid("bd"),
      raw: ui.dumpDraft,
      date: state.meta.activeDay,
      itemCount: selected.length
    });
    ui.dumpDraft = "";
    ui.dumpParsed = [];
    persist();
    render();
    const parts = [];
    if (counts.task) parts.push(`${counts.task} task${counts.task > 1 ? "s" : ""}`);
    if (counts.finance) parts.push(`${counts.finance} finance entr${counts.finance > 1 ? "ies" : "y"}`);
    if (counts.note) parts.push(`${counts.note} note${counts.note > 1 ? "s" : ""}`);
    if (counts.book) parts.push(`${counts.book} book${counts.book > 1 ? "s" : ""}`);
    if (counts.habit) parts.push(`${counts.habit} habit${counts.habit > 1 ? "s" : ""}`);
    if (counts.goal) parts.push(`${counts.goal} goal${counts.goal > 1 ? "s" : ""}`);
    toast(`Added ${parts.join(", ")} into your sanctuary.`, "sage");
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
      });
    }
    const bed = document.getElementById("sleep-bedtime");
    if (bed) bed.addEventListener("change", () => { log.bedtime = bed.value; persist(); });
    const wake = document.getElementById("sleep-waketime");
    if (wake) wake.addEventListener("change", () => { log.wakeTime = wake.value; persist(); });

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
      });
    }
    const sSlider = document.getElementById("wellness-stress");
    if (sSlider) {
      sSlider.addEventListener("change", () => {
        const w = S.getDayWellness(state, sSlider.dataset.day);
        w.stress = Number(sSlider.value);
        persist();
        render();
      });
    }
    const note = document.getElementById("wellness-note");
    if (note) {
      note.addEventListener("blur", () => {
        const w = S.getDayWellness(state, note.dataset.day);
        w.note = note.value;
        persist();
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
        toast(`2027 reading goal updated to ${state.meta.readingGoal2027} books.`);
      });
    }
  }

  function bindFinanceInputs() {
    const currencySel = document.getElementById("finance-currency-select");
    if (currencySel) {
      currencySel.addEventListener("change", () => {
        state.meta.currency = currencySel.value;
        persist();
        render();
        toast(`Currency set to ${S.CURRENCIES[currencySel.value]?.label || currencySel.value}.`, "sage");
      });
    }
    const budgetInput = document.getElementById("monthly-budget-input");
    if (budgetInput) {
      budgetInput.addEventListener("change", () => {
        if (!state.finance) state.finance = S.createSeedFinance();
        state.finance.monthlyBudget = Math.max(0, Number(budgetInput.value) || 0);
        persist();
        render();
        toast("Monthly budget updated.", "sage");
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
              <option value="yearly" ${goal?.timeframe === "yearly" ? "selected" : ""}>Yearly 2027</option>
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
          <input class="input" type="date" name="targetDate" value="${isEdit ? esc(goal.targetDate || "") : "2027-01-31"}" />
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
            <input class="input" type="number" min="1" step="1" name="target" required value="${isEdit ? Number(sg.target || 0) : ""}" />
          </label>
          <label class="field">
            <span class="field-label">Saved so far</span>
            <input class="input" type="number" min="0" step="1" name="saved" value="${isEdit ? Number(sg.saved || 0) : 0}" />
          </label>
        </div>
        <label class="field">
          <span class="field-label">Target date</span>
          <input class="input" type="date" name="targetDate" value="${isEdit ? esc(sg.targetDate || "") : "2027-12-31"}" />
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
            <span class="field-label">2027 reading goal (books)</span>
            <input class="input" type="number" min="1" max="200" name="readingGoal2027" value="${state.meta.readingGoal2027 || 24}" />
          </label>
        </div>
        <div class="form-grid">
          <label class="field">
            <span class="field-label">Avg cycle length (days)</span>
            <input class="input" type="number" min="20" max="42" name="cycleLength" value="${state.meta.cycleLength || 28}" />
          </label>
          <label class="field">
            <span class="field-label">Avg period length (days)</span>
            <input class="input" type="number" min="2" max="10" name="periodLength" value="${state.meta.periodLength || 5}" />
          </label>
        </div>
        <label class="field">
          <span class="field-label">Planner "Today" anchor date</span>
          <input class="input" type="date" name="activeDay" value="${esc(state.meta.activeDay)}" />
        </label>
        <div class="card-soft" style="padding:14px 16px">
          <div class="text-sm" style="font-weight:500;margin-bottom:8px">Data & Backup</div>
          <p class="text-xs text-muted mb-2">All planner entries stay privately in your browser's local storage.</p>
          <div class="flex-wrap-gap">
            <button class="btn btn-outline btn-sm" id="export-json-btn" type="button">Export JSON Backup</button>
            <button class="btn btn-danger btn-sm" id="reset-demo-btn" type="button">Reset Sample Data</button>
          </div>
        </div>
        <div class="modal-footer">
          <button class="btn btn-outline" data-action="close-modal" type="button">Cancel</button>
          <button class="btn btn-primary" type="submit">Save Preferences</button>
        </div>
      </form>
    `);
  }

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
      return;
    }
    if (e.target.closest("#next-week-btn")) {
      state.meta.weekStart = S.addDaysISO(state.meta.weekStart, 7);
      ui.mobileWeekDay = state.meta.weekStart;
      persist();
      render();
      return;
    }
    if (e.target.closest("#auto-organize-week-btn")) {
      const res = AI.autoOrganizeWeek(state);
      persist();
      render();
      toast(res.summary, "sage");
      return;
    }

    const wfBtn = e.target.closest("[data-week-filter]");
    if (wfBtn) { ui.weekFilter = wfBtn.dataset.weekFilter; render(); return; }

    const mdBtn = e.target.closest("[data-mobile-day]");
    if (mdBtn) { ui.mobileWeekDay = mdBtn.dataset.mobileDay; render(); return; }

    const rdBtn = e.target.closest("[data-routine-day]");
    if (rdBtn) { ui.routineDay = rdBtn.dataset.routineDay; render(); return; }

    const bfBtn = e.target.closest("[data-book-filter]");
    if (bfBtn) { ui.bookFilter = bfBtn.dataset.bookFilter; render(); return; }

    const gfBtn = e.target.closest("[data-goal-filter]");
    if (gfBtn) { ui.goalFilter = gfBtn.dataset.goalFilter; render(); return; }

    const ffBtn = e.target.closest("[data-fin-filter]");
    if (ffBtn) { ui.financeFilter = ffBtn.dataset.finFilter; render(); return; }

    if (e.target.closest("#fin-prev-mo, #fin-next-mo")) {
      if (!state.finance) state.finance = S.createSeedFinance();
      const dir = e.target.closest("#fin-prev-mo") ? -1 : 1;
      const [yr, mo] = (state.finance.viewMonth || "2027-01").split("-").map(Number);
      const d = new Date(yr, mo - 1 + dir, 1);
      state.finance.viewMonth = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
      persist();
      render();
      return;
    }

    if (e.target.closest("#cycle-prev-mo, #cycle-next-mo")) {
      const dir = e.target.closest("#cycle-prev-mo") ? -1 : 1;
      const [yr, mo] = (state.health.viewMonth || "2027-01").split("-").map(Number);
      const d = new Date(yr, mo - 1 + dir, 1);
      state.health.viewMonth = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
      persist();
      render();
      return;
    }

    if (e.target.closest("#export-json-btn")) {
      const blob = new Blob([JSON.stringify(state, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `solene-2027-backup-${state.meta.activeDay}.json`;
      a.click();
      URL.revokeObjectURL(url);
      toast("Backup exported gently as JSON.", "sage");
      return;
    }

    if (e.target.closest("#reset-demo-btn")) {
      state = S.createSeedState();
      ui.routineDay = state.meta.activeDay;
      ui.healthDay = state.meta.activeDay;
      ui.mobileWeekDay = state.meta.activeDay;
      persist();
      closeModal();
      render();
      toast("Sample 2027 planner data restored.");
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
      state.tasks = state.tasks.filter((t) => t.id !== actionEl.dataset.id);
      persist();
      closeModal();
      render();
      toast("Task removed.");
      return;
    }
    if (action === "toggle-task") {
      const task = state.tasks.find((t) => t.id === actionEl.dataset.id);
      if (task) {
        task.completed = !task.completed;
        persist();
        render();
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
      state.savedNotes = state.savedNotes.filter((n) => n.id !== actionEl.dataset.id);
      persist(); render(); return;
    }
    if (action === "delete-dump") {
      state.brainDumps = state.brainDumps.filter((d) => d.id !== actionEl.dataset.id);
      persist(); render(); return;
    }
    if (action === "toggle-routine") {
      const log = S.getDayRoutineLog(state, ui.routineDay || state.meta.activeDay);
      const list = log[actionEl.dataset.list] || (log[actionEl.dataset.list] = []);
      const idx = list.indexOf(actionEl.dataset.id);
      if (idx >= 0) list.splice(idx, 1);
      else list.push(actionEl.dataset.id);
      persist(); render(); return;
    }
    if (action === "delete-routine-item") {
      const listKey = actionEl.dataset.list;
      state.routines[listKey] = (state.routines[listKey] || []).filter((x) => x.id !== actionEl.dataset.id);
      persist(); render(); return;
    }
    if (action === "set-water") {
      const log = S.getDayRoutineLog(state, ui.routineDay || state.meta.activeDay);
      log.water = Number(actionEl.dataset.count);
      persist(); render();
      if (log.water === state.meta.waterGoal) toast("Daily hydration goal reached!", "sage");
      return;
    }
    if (action === "toggle-habit-day") {
      const log = S.getDayRoutineLog(state, actionEl.dataset.day);
      const idx = log.habits.indexOf(actionEl.dataset.id);
      if (idx >= 0) log.habits.splice(idx, 1);
      else log.habits.push(actionEl.dataset.id);
      persist(); render(); return;
    }
    if (action === "delete-habit") {
      state.routines.habits = state.routines.habits.filter((h) => h.id !== actionEl.dataset.id);
      persist(); render(); return;
    }
    if (action === "select-health-day") {
      ui.healthDay = actionEl.dataset.day; render(); return;
    }
    if (action === "set-flow") {
      const day = actionEl.dataset.day;
      const flow = actionEl.dataset.flow;
      if (flow === "none") delete state.health.periodDates[day];
      else state.health.periodDates[day] = flow;
      persist(); render(); return;
    }
    if (action === "set-period-start") {
      const day = actionEl.dataset.day;
      state.health.lastPeriodStart = day;
      if (!state.health.periodDates[day]) state.health.periodDates[day] = "medium";
      persist(); render();
      toast(`Cycle Day 1 updated to ${S.formatShortDate(day)}.`, "sage");
      return;
    }
    if (action === "toggle-supplement") {
      const day = actionEl.dataset.day;
      if (!state.health.supplementLogs[day]) state.health.supplementLogs[day] = [];
      const arr = state.health.supplementLogs[day];
      const idx = arr.indexOf(actionEl.dataset.id);
      if (idx >= 0) arr.splice(idx, 1);
      else arr.push(actionEl.dataset.id);
      persist(); render(); return;
    }
    if (action === "delete-supplement") {
      state.health.supplements = state.health.supplements.filter((s) => s.id !== actionEl.dataset.id);
      persist(); render(); return;
    }
    if (action === "set-mood") {
      const w = S.getDayWellness(state, actionEl.dataset.day);
      w.mood = w.mood === actionEl.dataset.mood ? "" : actionEl.dataset.mood;
      persist(); render(); return;
    }
    if (action === "toggle-symptom") {
      const w = S.getDayWellness(state, actionEl.dataset.day);
      const idx = w.symptoms.indexOf(actionEl.dataset.symptom);
      if (idx >= 0) w.symptoms.splice(idx, 1);
      else w.symptoms.push(actionEl.dataset.symptom);
      persist(); render(); return;
    }
    if (action === "open-book-modal") { openBookModal(null); return; }
    if (action === "edit-book") {
      const book = state.books.find((b) => b.id === actionEl.dataset.id);
      if (book) openBookModal(book);
      return;
    }
    if (action === "delete-book") {
      state.books = state.books.filter((b) => b.id !== actionEl.dataset.id);
      persist(); render(); toast("Book removed from shelf."); return;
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
      }
      return;
    }
    if (action === "start-book") {
      const b = state.books.find((x) => x.id === actionEl.dataset.id);
      if (b) { b.status = "reading"; persist(); render(); toast(`Started "${b.title}".`); }
      return;
    }
    if (action === "rate-book") {
      const b = state.books.find((x) => x.id === actionEl.dataset.id);
      if (b) { b.rating = Number(actionEl.dataset.rating); persist(); render(); }
      return;
    }
    if (action === "open-goal-modal") { openGoalModal(null); return; }
    if (action === "edit-goal") {
      const g = state.goals.find((x) => x.id === actionEl.dataset.id);
      if (g) openGoalModal(g);
      return;
    }
    if (action === "delete-goal") {
      state.goals = state.goals.filter((g) => g.id !== actionEl.dataset.id);
      persist(); render(); toast("Goal removed."); return;
    }
    if (action === "toggle-goal-subtask") {
      const g = state.goals.find((x) => x.id === actionEl.dataset.goal);
      const st = g?.subtasks.find((s) => s.id === actionEl.dataset.sub);
      if (st) { st.done = !st.done; persist(); render(); }
      return;
    }
    if (action === "delete-goal-subtask") {
      const g = state.goals.find((x) => x.id === actionEl.dataset.goal);
      if (g) { g.subtasks = g.subtasks.filter((s) => s.id !== actionEl.dataset.sub); persist(); render(); }
      return;
    }
    if (action === "send-subtask-to-week") {
      const g = state.goals.find((x) => x.id === actionEl.dataset.goal);
      const st = g?.subtasks.find((s) => s.id === actionEl.dataset.sub);
      if (st) {
        state.tasks.push({
          id: S.uid("t"),
          title: st.title,
          day: state.meta.activeDay,
          time: "",
          priority: "medium",
          category: g.area || "Goals",
          deadline: g.targetDate || "",
          reminder: "",
          notes: `From goal: ${g.title}`,
          completed: false
        });
        persist();
        toast("Scheduled into your weekly planner.", "sage");
      }
      return;
    }
    if (action === "open-tx-modal") { openTxModal(null); return; }
    if (action === "edit-tx") {
      const tx = state.finance?.transactions?.find((t) => t.id === actionEl.dataset.id);
      if (tx) openTxModal(tx);
      return;
    }
    if (action === "delete-tx") {
      if (state.finance?.transactions) {
        state.finance.transactions = state.finance.transactions.filter((t) => t.id !== actionEl.dataset.id);
        persist();
        closeModal();
        render();
        toast("Entry removed.");
      }
      return;
    }
    if (action === "open-savings-modal") { openSavingsModal(null); return; }
    if (action === "edit-savings") {
      const sg = state.finance?.savingsGoals?.find((s) => s.id === actionEl.dataset.id);
      if (sg) openSavingsModal(sg);
      return;
    }
    if (action === "delete-savings") {
      if (state.finance?.savingsGoals) {
        state.finance.savingsGoals = state.finance.savingsGoals.filter((s) => s.id !== actionEl.dataset.id);
        persist();
        render();
        toast("Savings goal removed.");
      }
      return;
    }
    if (action === "contribute-savings") {
      const sg = state.finance?.savingsGoals?.find((s) => s.id === actionEl.dataset.id);
      if (sg) openContributeSavingsModal(sg);
      return;
    }
    if (action === "toggle-bill") {
      const bl = state.finance?.bills?.find((b) => b.id === actionEl.dataset.id);
      const mo = actionEl.dataset.month;
      if (bl && mo) {
        if (!Array.isArray(bl.paidMonths)) bl.paidMonths = [];
        const idx = bl.paidMonths.indexOf(mo);
        if (idx >= 0) bl.paidMonths.splice(idx, 1);
        else {
          bl.paidMonths.push(mo);
          toast(`Marked "${bl.title}" paid.`, "sage");
        }
        persist();
        render();
      }
      return;
    }
    if (action === "delete-bill") {
      if (state.finance?.bills) {
        state.finance.bills = state.finance.bills.filter((b) => b.id !== actionEl.dataset.id);
        persist();
        render();
        toast("Bill removed.");
      }
    }
  });

  /* ---------- Global Form Submissions ---------- */
  document.addEventListener("submit", (e) => {
    const form = e.target;

    if (form.id === "quick-dump-form") {
      e.preventDefault();
      const input = document.getElementById("quick-dump-input");
      const val = input?.value.trim();
      if (!val) return;
      ui.dumpDraft = val;
      navigate("brain-dump");
      triggerAIParse(val);
      return;
    }

    if (form.id === "task-modal-form") {
      e.preventDefault();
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
      if (id) {
        const existing = state.tasks.find((t) => t.id === id);
        if (existing) Object.assign(existing, payload);
        toast("Task updated.");
      } else {
        state.tasks.push({ id: S.uid("t"), ...payload, completed: false });
        toast("Added to your planner.", "sage");
      }
      persist(); closeModal(); render(); return;
    }

    if (form.id === "book-modal-form") {
      e.preventDefault();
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
      if (id) {
        const existing = state.books.find((b) => b.id === id);
        if (existing) Object.assign(existing, payload);
        toast("Book notes saved.");
      } else {
        state.books.unshift({
          id: S.uid("b"),
          ...payload,
          rating: 0,
          cover: S.BOOK_COVERS[state.books.length % S.BOOK_COVERS.length],
          completedDate: status === "completed" ? state.meta.activeDay : ""
        });
        toast("Book added to your 2027 shelf.", "sage");
      }
      persist(); closeModal(); render(); return;
    }

    if (form.id === "goal-modal-form") {
      e.preventDefault();
      const fd = new FormData(form);
      const id = fd.get("id");
      const payload = {
        title: String(fd.get("title") || "").trim(),
        timeframe: String(fd.get("timeframe") || "monthly"),
        area: String(fd.get("area") || "Personal"),
        targetDate: String(fd.get("targetDate") || ""),
        why: String(fd.get("why") || "").trim()
      };
      if (id) {
        const existing = state.goals.find((g) => g.id === id);
        if (existing) Object.assign(existing, payload);
        toast("Goal updated.");
      } else {
        state.goals.unshift({ id: S.uid("g"), ...payload, subtasks: [] });
        toast("Goal created — break it into gentle steps.", "sage");
      }
      persist(); closeModal(); render(); return;
    }

    if (form.id === "settings-form") {
      e.preventDefault();
      const fd = new FormData(form);
      state.meta.userName = String(fd.get("userName") || "Maya").trim();
      state.meta.waterGoal = Math.max(4, Math.min(16, Number(fd.get("waterGoal")) || 8));
      state.meta.readingGoal2027 = Math.max(1, Math.min(200, Number(fd.get("readingGoal2027")) || 24));
      state.meta.cycleLength = Math.max(20, Math.min(42, Number(fd.get("cycleLength")) || 28));
      state.meta.periodLength = Math.max(2, Math.min(10, Number(fd.get("periodLength")) || 5));
      const newDay = String(fd.get("activeDay") || state.meta.activeDay);
      state.meta.activeDay = newDay;
      state.meta.weekStart = S.getMondayISO(newDay);
      ui.routineDay = newDay;
      ui.healthDay = newDay;
      ui.mobileWeekDay = newDay;
      persist(); closeModal(); render();
      toast("Preferences saved.", "sage");
      return;
    }

    if (form.id === "tx-modal-form") {
      e.preventDefault();
      if (!state.finance) state.finance = S.createSeedFinance();
      const fd = new FormData(form);
      const id = fd.get("id");
      const payload = {
        title: String(fd.get("title") || "").trim(),
        type: String(fd.get("type") || "expense"),
        amount: Math.max(0, Number(fd.get("amount")) || 0),
        category: String(fd.get("category") || "Other"),
        date: String(fd.get("date") || state.meta.activeDay),
        method: String(fd.get("method") || "Card"),
        recurring: Boolean(fd.get("recurring")),
        note: String(fd.get("note") || "").trim()
      };
      if (id) {
        const existing = state.finance.transactions.find((t) => t.id === id);
        if (existing) Object.assign(existing, payload);
        toast("Entry updated.");
      } else {
        state.finance.transactions.unshift({ id: S.uid("tx"), ...payload });
        toast("Entry added to Financial Tracker.", "sage");
      }
      persist(); closeModal(); render(); return;
    }

    if (form.id === "savings-modal-form") {
      e.preventDefault();
      if (!state.finance) state.finance = S.createSeedFinance();
      const fd = new FormData(form);
      const id = fd.get("id");
      const payload = {
        title: String(fd.get("title") || "").trim(),
        target: Math.max(1, Number(fd.get("target")) || 1),
        saved: Math.max(0, Number(fd.get("saved")) || 0),
        targetDate: String(fd.get("targetDate") || ""),
        note: String(fd.get("note") || "").trim()
      };
      if (id) {
        const existing = state.finance.savingsGoals.find((s) => s.id === id);
        if (existing) Object.assign(existing, payload);
        toast("Savings goal updated.");
      } else {
        state.finance.savingsGoals.unshift({ id: S.uid("sg"), ...payload });
        toast("Savings goal created.", "sage");
      }
      persist(); closeModal(); render(); return;
    }

    if (form.id === "contribute-savings-form") {
      e.preventDefault();
      const fd = new FormData(form);
      const id = fd.get("id");
      const addAmt = Math.max(0, Number(fd.get("amount")) || 0);
      const sg = state.finance?.savingsGoals?.find((s) => s.id === id);
      if (sg && addAmt > 0) {
        sg.saved = Number(sg.saved || 0) + addAmt;
        persist(); closeModal(); render();
        toast(`Added ${S.formatMoney(addAmt, state.meta.currency || "INR")} to ${sg.title}.`, "sage");
      }
      return;
    }

    const formType = form.dataset.form;
    if (formType === "add-routine-item") {
      e.preventDefault();
      const fd = new FormData(form);
      const label = String(fd.get("label") || "").trim();
      if (!label) return;
      state.routines[form.dataset.list].push({ id: S.uid("r"), label });
      persist(); render(); return;
    }
    if (formType === "add-habit") {
      e.preventDefault();
      const fd = new FormData(form);
      const label = String(fd.get("label") || "").trim();
      if (!label) return;
      state.routines.habits.push({ id: S.uid("h"), label, color: "#b87880" });
      persist(); render(); return;
    }
    if (formType === "add-supplement") {
      e.preventDefault();
      const fd = new FormData(form);
      const name = String(fd.get("name") || "").trim();
      if (!name) return;
      state.health.supplements.push({
        id: S.uid("sup"),
        name,
        dosage: String(fd.get("dosage") || "Daily").trim(),
        timing: String(fd.get("timing") || "Morning"),
        time: String(fd.get("time") || "08:00")
      });
      persist(); render(); toast("Supplement reminder added.", "sage"); return;
    }
    if (formType === "add-bill") {
      e.preventDefault();
      if (!state.finance) state.finance = S.createSeedFinance();
      const fd = new FormData(form);
      const title = String(fd.get("title") || "").trim();
      const amount = Math.max(0, Number(fd.get("amount")) || 0);
      const dueDay = Math.max(1, Math.min(31, Number(fd.get("dueDay")) || 15));
      if (!title) return;
      state.finance.bills.push({ id: S.uid("bl"), title, amount, dueDay, paidMonths: [] });
      persist(); render(); toast("Bill added.", "sage"); return;
    }
    if (formType === "add-goal-subtask") {
      e.preventDefault();
      const fd = new FormData(form);
      const title = String(fd.get("title") || "").trim();
      const g = state.goals.find((x) => x.id === form.dataset.goal);
      if (g && title) {
        g.subtasks.push({ id: S.uid("gs"), title, done: false });
        persist(); render();
      }
    }
  });

  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      if (!modalBackdrop.hidden) closeModal();
      if (!moreBackdrop.hidden) moreBackdrop.hidden = true;
    }
  });

  // Boot with URL hash support
  const initialHash = location.hash.replace("#", "");
  if (["dashboard", "brain-dump", "weekly", "routines", "health", "finance", "books", "goals"].includes(initialHash)) {
    ui.view = initialHash;
  }
  render();
})();
