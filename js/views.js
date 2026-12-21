/* ==========================================================================
   LifeSync 2027 — View Renderers (Dashboard + 7 Core Planner Modules)
   ========================================================================== */

(function (global) {
  const S = global.LifeSyncStore;
  const esc = S.escapeHTML;

  function checkIcon() {
    return `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6L9 17l-5-5"/></svg>`;
  }

  function trashIcon() {
    return `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6"/></svg>`;
  }

  function editIcon() {
    return `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"/></svg>`;
  }

  function plusIcon() {
    return `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>`;
  }

  function sparkIcon() {
    return `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9L12 3Z"/></svg>`;
  }

  function calendarPlusIcon() {
    return `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="17" rx="3"/><path d="M8 2v4M16 2v4M3 10h18M12 14v4M10 16h4"/></svg>`;
  }

  function ringSVG(pct, size = 62, stroke = 5, large = false, color = "var(--rose)") {
    const r = (size - stroke) / 2;
    const c = 2 * Math.PI * r;
    const offset = c - (Math.max(0, Math.min(100, pct)) / 100) * c;
    return `
      <div class="ring-wrap" style="width:${size}px;height:${size}px">
        <svg width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">
          <circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="var(--beige)" stroke-width="${stroke}" />
          <circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="${color}" stroke-width="${stroke}" stroke-linecap="round" stroke-dasharray="${c.toFixed(1)}" stroke-dashoffset="${offset.toFixed(1)}" />
        </svg>
        <span class="ring-text ${large ? "lg" : ""}">${pct}%</span>
      </div>`;
  }

  function formatCountdown(deadlineISO, activeDayISO) {
    const diff = S.diffDaysISO(deadlineISO, activeDayISO);
    if (diff < 0) return { label: `${Math.abs(diff)}d past`, cls: "pill-rose" };
    if (diff === 0) return { label: "Due today", cls: "pill-rose" };
    if (diff === 1) return { label: "Tomorrow", cls: "pill-amber" };
    return { label: `In ${diff} days`, cls: "" };
  }

  function renderSidebarSerenity(state) {
    const activeDay = state.meta.activeDay;
    const log = S.getDayRoutineLog(state, activeDay);
    const habit = S.getDailyHabitProgress(state, activeDay);
    const doneToday = state.tasks.filter((t) => t.day === activeDay && t.completed).length;
    const totalToday = state.tasks.filter((t) => t.day === activeDay).length;
    return `
      <div class="serenity-row">
        <div>
          <div class="serenity-label">${esc(S.formatShortDate(activeDay))}</div>
          <div class="serenity-value">${doneToday}/${totalToday || 0} tasks</div>
        </div>
        ${ringSVG(habit.pct, 48, 4, false, "var(--rose)")}
      </div>
      <div class="serenity-note">Hydration: ${log.water}/${state.meta.waterGoal} glasses · Keep today gentle.</div>
    `;
  }

  /* ------------------------------------------------------------------------
     1. DASHBOARD VIEW
     ------------------------------------------------------------------------ */
  function renderDashboard(state) {
    const activeDay = state.meta.activeDay;
    const weekDates = S.getWeekDates(state.meta.weekStart);
    const todayTasks = state.tasks
      .filter((t) => t.day === activeDay)
      .sort((a, b) => (a.time || "99:99").localeCompare(b.time || "99:99"));
    const pendingTasks = state.tasks.filter((t) => !t.completed);
    const topPriorities = state.tasks
      .filter((t) => !t.completed && (t.day === activeDay || t.priority === "high"))
      .sort((a, b) => {
        const pr = { high: 0, medium: 1, low: 2 };
        return (pr[a.priority] ?? 1) - (pr[b.priority] ?? 1);
      })
      .slice(0, 3);

    const weekTasks = state.tasks.filter((t) => weekDates.includes(t.day));
    const weekDone = weekTasks.filter((t) => t.completed).length;
    const weekPct = weekTasks.length ? Math.round((weekDone / weekTasks.length) * 100) : 0;

    const habit = S.getDailyHabitProgress(state, activeDay);
    const log = S.getDayRoutineLog(state, activeDay);
    const booksDone = state.books.filter((b) => b.status === "completed").length;
    const booksReading = state.books.filter((b) => b.status === "reading").length;
    const cycle = S.getCycleInfo(state, activeDay);

    const deadlines = state.tasks
      .filter((t) => t.deadline && !t.completed)
      .sort((a, b) => a.deadline.localeCompare(b.deadline))
      .slice(0, 4);

    const affIndex = Math.abs(S.diffDaysISO(activeDay, "2027-01-01")) % S.AFFIRMATIONS.length;
    const affirmation = S.AFFIRMATIONS[affIndex];

    const routineBars = [
      { label: "Morning ritual", done: log.morning.length, total: state.routines.morning.length },
      { label: "Night ritual", done: log.night.length, total: state.routines.night.length },
      { label: "Hydration", done: log.water, total: state.meta.waterGoal },
      { label: "Supplements", done: (state.health.supplementLogs[activeDay] || []).length, total: state.health.supplements.length },
      { label: "Daily habits", done: log.habits.length, total: state.routines.habits.length }
    ];

    // Weekly SVG mini bar chart
    const maxDayTasks = Math.max(2, ...weekDates.map((d) => state.tasks.filter((t) => t.day === d).length));
    const barsSVG = weekDates.map((d, idx) => {
      const total = state.tasks.filter((t) => t.day === d).length;
      const done = state.tasks.filter((t) => t.day === d && t.completed).length;
      const x = 18 + idx * 46;
      const hTotal = Math.round((total / maxDayTasks) * 76);
      const hDone = Math.round((done / maxDayTasks) * 76);
      const isToday = d === activeDay;
      return `
        <g>
          <rect x="${x}" y="${92 - Math.max(hTotal, 6)}" width="22" height="${Math.max(hTotal, 6)}" rx="7" fill="var(--beige)" />
          ${hDone > 0 ? `<rect x="${x}" y="${92 - hDone}" width="22" height="${hDone}" rx="7" fill="${isToday ? "var(--rose)" : "var(--rose-soft)"}" />` : ""}
          <text x="${x + 11}" y="110" text-anchor="middle" font-size="11" fill="${isToday ? "var(--rose-deep)" : "var(--ink-muted)"}" font-weight="${isToday ? "600" : "400"}">${S.formatDayName(d, "narrow")}</text>
        </g>`;
    }).join("");

    return `
      <div class="view-enter">
        <section class="hero-banner" aria-label="Welcome banner">
          <div class="hero-inner">
            <div class="hero-date">${esc(S.formatLongDate(activeDay))}</div>
            <h1 class="hero-title">Good morning, <em>${esc(state.meta.userName || "lovely")}</em></h1>
            <p class="hero-quote">${esc(affirmation)}</p>
            <form class="quick-dump-form" id="quick-dump-form">
              <input id="quick-dump-input" type="text" placeholder="Pour a thought… e.g. Buy flowers Friday, read Wintering" aria-label="Quick AI brain dump" />
              <button class="btn btn-primary btn-sm" type="submit">${sparkIcon()}<span>Organize</span></button>
            </form>
          </div>
        </section>

        <section class="stat-strip" aria-label="Overview metrics">
          <div class="stat-tile">
            <span class="stat-label">Weekly progress</span>
            <span class="stat-num">${weekPct}%</span>
            <span class="stat-sub">${weekDone} of ${weekTasks.length} completed</span>
          </div>
          <div class="stat-tile">
            <span class="stat-label">Daily habits</span>
            <span class="stat-num">${habit.pct}%</span>
            <span class="stat-sub">${habit.done}/${habit.total} checked today</span>
          </div>
          <div class="stat-tile">
            <span class="stat-label">2027 reading</span>
            <span class="stat-num">${booksDone}<span style="font-size:1.1rem;color:var(--ink-muted)">/${state.meta.readingGoal2027}</span></span>
            <span class="stat-sub">${booksReading} currently reading</span>
          </div>
          <div class="stat-tile">
            <span class="stat-label">Cycle phase</span>
            <span class="stat-num" style="font-size:1.6rem">${esc(cycle.phase)}</span>
            <span class="stat-sub">${cycle.cycleDay ? `Day ${cycle.cycleDay} · next in ${cycle.daysUntil}d` : "Set cycle start"}</span>
          </div>
        </section>

        <div class="grid-dashboard-main">
          <!-- Left column -->
          <div style="display:flex;flex-direction:column;gap:20px;min-width:0">
            <section class="card">
              <div class="card-head">
                <div>
                  <h2 class="card-title">Top 3 Priorities</h2>
                  <p class="card-kicker">Calm focus — just the essentials first</p>
                </div>
                <button class="btn btn-soft btn-sm" data-action="open-task-modal" type="button">${plusIcon()} Add</button>
              </div>
              <div class="task-list">
                ${topPriorities.length ? topPriorities.map((t, i) => `
                  <div class="priority-card">
                    <span class="priority-rank">${i + 1}</span>
                    <button class="check-btn ${t.completed ? "checked" : ""}" data-action="toggle-task" data-id="${t.id}" aria-label="Complete priority">${t.completed ? checkIcon() : ""}</button>
                    <div class="task-body">
                      <div class="task-title">${esc(t.title)}</div>
                      <div class="task-meta">
                        <span class="pill pill-rose">${esc(t.category || "Focus")}</span>
                        ${t.day ? `<span>${esc(S.formatShortDate(t.day))}</span>` : ""}
                        ${t.time ? `<span>· ${esc(t.time)}</span>` : ""}
                      </div>
                    </div>
                  </div>`).join("") : `<div class="empty-state"><strong>All clear</strong>Your top priorities are gently handled.</div>`}
              </div>
            </section>

            <section class="card">
              <div class="card-head">
                <div>
                  <h2 class="card-title">Today's Schedule</h2>
                  <p class="card-kicker">${esc(S.formatDayName(activeDay, "long"))}, ${esc(S.formatShortDate(activeDay))}</p>
                </div>
                <button class="btn btn-ghost btn-sm" data-nav="weekly" type="button">Full week →</button>
              </div>
              <div class="task-list">
                ${todayTasks.length ? todayTasks.map((t) => `
                  <div class="task-row ${t.completed ? "done" : ""}">
                    <button class="check-btn ${t.completed ? "checked" : ""}" data-action="toggle-task" data-id="${t.id}" aria-label="Toggle task">${t.completed ? checkIcon() : ""}</button>
                    <div class="task-body">
                      <div class="task-title">${esc(t.title)}</div>
                      <div class="task-meta">
                        <span class="dot dot-${t.priority}"></span>
                        ${t.time ? `<span>${esc(t.time)}</span>` : `<span>Anytime</span>`}
                        <span>· ${esc(t.category)}</span>
                        ${t.reminder ? `<span class="pill">Reminder ${esc(t.reminder)}</span>` : ""}
                      </div>
                    </div>
                    <button class="icon-btn" data-action="edit-task" data-id="${t.id}" aria-label="Edit task">${editIcon()}</button>
                  </div>`).join("") : `<div class="empty-state"><strong>Open spacious day</strong>Add a task or let AI organize your brain dump.</div>`}
              </div>
            </section>

            <section class="card">
              <div class="card-head">
                <div>
                  <h2 class="card-title">Pending Tasks</h2>
                  <p class="card-kicker">${pendingTasks.length} open across planner & inbox</p>
                </div>
                <button class="btn btn-ghost btn-sm" data-nav="weekly" type="button">Manage →</button>
              </div>
              <div class="task-list">
                ${pendingTasks.slice(0, 5).map((t) => `
                  <div class="task-row">
                    <button class="check-btn" data-action="toggle-task" data-id="${t.id}" aria-label="Complete task"></button>
                    <div class="task-body">
                      <div class="task-title">${esc(t.title)}</div>
                      <div class="task-meta">
                        <span class="dot dot-${t.priority}"></span>
                        <span>${t.day ? esc(S.formatShortDate(t.day)) : "Unscheduled inbox"}</span>
                        <span>· ${esc(t.category)}</span>
                      </div>
                    </div>
                  </div>`).join("") || `<div class="empty-state">Every pending task is checked off. Take a breath.</div>`}
              </div>
            </section>
          </div>

          <!-- Right column -->
          <div style="display:flex;flex-direction:column;gap:20px;min-width:0">
            <section class="card">
              <div class="card-head">
                <div>
                  <h2 class="card-title">Daily Habit Progress</h2>
                  <p class="card-kicker">Routines, water & supplements</p>
                </div>
                ${ringSVG(habit.pct, 58, 5, false, "var(--sage)")}
              </div>
              <div style="display:flex;flex-direction:column;gap:12px">
                ${routineBars.map((b) => {
                  const pct = b.total ? Math.min(100, Math.round((b.done / b.total) * 100)) : 0;
                  return `
                    <div>
                      <div class="flex-between text-xs mb-2" style="margin-bottom:5px">
                        <span class="text-secondary">${esc(b.label)}</span>
                        <span class="text-muted">${b.done}/${b.total}</span>
                      </div>
                      <div class="progress-track"><div class="progress-fill ${pct >= 100 ? "sage" : ""}" style="width:${pct}%"></div></div>
                    </div>`;
                }).join("")}
              </div>
              <button class="btn btn-soft btn-sm mt-3" style="width:100%" data-nav="routines" type="button">Open Routine Tracker</button>
            </section>

            <section class="card">
              <div class="card-head">
                <div>
                  <h2 class="card-title">Weekly Overview</h2>
                  <p class="card-kicker">${esc(S.formatShortDate(weekDates[0]))} – ${esc(S.formatShortDate(weekDates[6]))}</p>
                </div>
              </div>
              <svg viewBox="0 0 340 120" width="100%" role="img" aria-label="Weekly task completion chart">
                <line x1="12" y1="92" x2="328" y2="92" stroke="var(--border)" stroke-width="1" />
                ${barsSVG}
              </svg>
              <div class="flex-between text-xs text-muted mt-1">
                <span>Soft blush = planned</span>
                <span>Muted rose = completed</span>
              </div>
            </section>

            <section class="card">
              <div class="card-head">
                <div>
                  <h2 class="card-title">Upcoming Deadlines</h2>
                  <p class="card-kicker">Gentle reminders ahead</p>
                </div>
              </div>
              <div class="task-list">
                ${deadlines.length ? deadlines.map((t) => {
                  const cd = formatCountdown(t.deadline, activeDay);
                  return `
                    <div class="task-row" style="align-items:center">
                      <span class="dot dot-${t.priority}"></span>
                      <div class="task-body">
                        <div class="task-title">${esc(t.title)}</div>
                        <div class="task-meta">${esc(S.formatShortDate(t.deadline))}</div>
                      </div>
                      <span class="pill ${cd.cls}">${cd.label}</span>
                    </div>`;
                }).join("") : `<div class="empty-state">No urgent deadlines looming.</div>`}
              </div>
            </section>

            ${(() => {
              const finMonth = (state.finance?.viewMonth) || activeDay.slice(0, 7);
              const fin = S.getMonthFinanceSummary(state, finMonth);
              const cur = state.meta.currency || "INR";
              return `
                <section class="card">
                  <div class="card-head">
                    <div>
                      <h2 class="card-title">Monthly Finance</h2>
                      <p class="card-kicker">${esc(S.parseDateISO(finMonth + "-01").toLocaleDateString("en-US", { month: "long", year: "numeric" }))}</p>
                    </div>
                    <span class="pill ${fin.budgetLeft >= 0 ? "pill-sage" : "pill-rose"}">${fin.budgetPct}% budget</span>
                  </div>
                  <div class="flex-between text-sm" style="margin-bottom:6px">
                    <span class="text-secondary">Spent ${esc(S.formatMoney(fin.expenses, cur))}</span>
                    <strong style="color:var(--rose-deep)">${esc(S.formatMoney(Math.max(0, fin.budgetLeft), cur))} left</strong>
                  </div>
                  <div class="progress-track"><div class="progress-fill ${fin.budgetPct > 90 ? "" : "sage"}" style="width:${fin.budgetPct}%"></div></div>
                  <div class="flex-between text-xs text-muted mt-1">
                    <span>Income: ${esc(S.formatMoney(fin.income, cur))}</span>
                    <span>Net: ${esc(S.formatMoney(fin.net, cur))}</span>
                  </div>
                  <button class="btn btn-soft btn-sm mt-2" style="width:100%" data-nav="finance" type="button">Open Financial Tracker</button>
                </section>`;
            })()}
          </div>
        </div>
      </div>
    `;
  }

  /* ------------------------------------------------------------------------
     2. AI BRAIN DUMP VIEW
     ------------------------------------------------------------------------ */
  function renderBrainDump(state, ui) {
    const weekDates = S.getWeekDates(state.meta.weekStart);
    const samplePrompts = [
      "Finish portfolio moodboard by Thursday morning, buy eucalyptus and oats tomorrow, read Wintering by Katherine May, goal: walk 30 minutes daily, idea: brunch club with friends on Sunday",
      "Spent 450 on coffee and brunch, paid 1200 for groceries, received freelance payment 15000, clean vanity drawer this weekend",
      "Schedule annual wellness checkup Tuesday 10am, pick up birthday gift for Clara, start reading The Midnight Library, daily: stretch for 10 minutes before coffee"
    ];

    const parsed = ui.dumpParsed || [];
    const activeCount = parsed.filter((p) => p.included).length;

    return `
      <div class="view-enter">
        <header class="page-header">
          <div>
            <p class="page-eyebrow">Calm AI Assistant</p>
            <h1 class="page-title">AI <em>Brain Dump</em></h1>
            <p class="page-subtitle">Speak or type freely without formatting. LifeSync gently sorts everything into tasks, finances, reminders, ideas, habits, books, and goals.</p>
          </div>
        </header>

        <div class="dump-layout">
          <div style="display:flex;flex-direction:column;gap:20px;min-width:0">
            <section class="card">
              <div class="card-head">
                <div>
                  <h2 class="card-title">Empty your mind</h2>
                  <p class="card-kicker">Messy sentences, half-ideas, voice notes — all welcome</p>
                </div>
                <span class="pill pill-rose">Smart Auto-Sort</span>
              </div>

              <textarea id="dump-textarea" class="dump-textarea" placeholder="What is sitting on your mind for 2027?&#10;&#10;Try: &quot;Book dentist on Thursday morning, buy linen sheets, read The Comfort Book, goal: save for autumn trip to Kyoto, idea: cozy pasta night with friends&quot;">${esc(ui.dumpDraft || "")}</textarea>

              <div class="dump-toolbar">
                <div class="flex-wrap-gap">
                  <button type="button" class="mic-btn ${ui.isRecording ? "recording" : ""}" id="dump-mic-btn">
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="2" width="6" height="11" rx="3"/><path d="M5 10a7 7 0 0 0 14 0M12 17v4M8 21h8"/></svg>
                    <span>${ui.isRecording ? "Listening… click to stop" : "Speak thoughts"}</span>
                  </button>
                  <button type="button" class="btn btn-ghost btn-sm" id="dump-clear-btn">Clear</button>
                </div>
                <button type="button" class="btn btn-primary" id="dump-organize-btn">${sparkIcon()}<span>Organize with AI</span></button>
              </div>

              <div class="mt-2">
                <div class="text-xs text-muted">Try an example prompt:</div>
                <div class="chip-row">
                  <button type="button" class="sample-chip" data-sample="${esc(samplePrompts[0])}">Balanced week & reading</button>
                  <button type="button" class="sample-chip" data-sample="${esc(samplePrompts[1])}">Spending & income log</button>
                  <button type="button" class="sample-chip" data-sample="${esc(samplePrompts[2])}">Wellness & appointments</button>
                </div>
              </div>
            </section>

            <section class="card">
              <div class="card-head">
                <div>
                  <h2 class="card-title">Saved Ideas & Reminders</h2>
                  <p class="card-kicker">Captured notes that don't need a deadline yet</p>
                </div>
              </div>
              <div class="task-list">
                ${state.savedNotes.length ? state.savedNotes.map((n) => `
                  <div class="task-row" style="align-items:center">
                    <div class="task-body">
                      <div class="task-title" style="font-weight:400">${esc(n.text)}</div>
                      <div class="task-meta">
                        <span class="pill ${n.category === "Reminder" ? "pill-amber" : "pill-rose"}">${esc(n.category)}</span>
                        <span>${esc(S.formatShortDate(n.date))}</span>
                      </div>
                    </div>
                    <button class="icon-btn danger" data-action="delete-note" data-id="${n.id}" aria-label="Delete note">${trashIcon()}</button>
                  </div>`).join("") : `<div class="empty-state">Your organized ideas and soft reminders will appear here.</div>`}
              </div>
            </section>
          </div>

          <div style="display:flex;flex-direction:column;gap:20px;min-width:0">
            <section class="card">
              <div class="card-head">
                <div>
                  <h2 class="card-title">Organized Preview</h2>
                  <p class="card-kicker">Adjust anything before adding to your planner</p>
                </div>
                ${parsed.length ? `<span class="pill pill-sage">${activeCount} selected</span>` : ""}
              </div>

              ${ui.dumpLoading ? `
                <div class="shimmer-box">Gently sorting your thoughts into calm categories…</div>
              ` : parsed.length ? `
                <div class="parsed-list">
                  ${parsed.map((item, idx) => `
                    <div class="parsed-item ${item.included ? "" : "excluded"}">
                      <div class="parsed-top">
                        <button class="check-btn ${item.included ? "checked" : ""}" data-action="toggle-parsed" data-idx="${idx}" aria-label="Toggle item">${item.included ? checkIcon() : ""}</button>
                        <input class="input" style="padding:5px 9px;font-size:0.86rem;border-radius:10px" data-parsed-field="title" data-idx="${idx}" value="${esc(item.title)}" aria-label="Item title" />
                      </div>
                      <div class="parsed-controls">
                        <select class="mini-select" data-parsed-field="destination" data-idx="${idx}" aria-label="Destination">
                          <option value="task" ${item.destination === "task" ? "selected" : ""}>Weekly Task</option>
                          <option value="finance" ${item.destination === "finance" ? "selected" : ""}>Financial Tracker</option>
                          <option value="reminder" ${item.destination === "reminder" ? "selected" : ""}>Reminder Note</option>
                          <option value="idea" ${item.destination === "idea" ? "selected" : ""}>Idea Note</option>
                          <option value="book" ${item.destination === "book" ? "selected" : ""}>Books Tracker</option>
                          <option value="habit" ${item.destination === "habit" ? "selected" : ""}>Daily Habit</option>
                          <option value="goal" ${item.destination === "goal" ? "selected" : ""}>Weekly Goal</option>
                        </select>
                        ${item.destination === "task" ? `
                          <select class="mini-select" data-parsed-field="day" data-idx="${idx}" aria-label="Scheduled day">
                            ${weekDates.map((d) => `<option value="${d}" ${item.day === d ? "selected" : ""}>${esc(S.formatDayName(d))}, ${esc(S.formatShortDate(d))}</option>`).join("")}
                          </select>
                          <select class="mini-select" data-parsed-field="priority" data-idx="${idx}" aria-label="Priority">
                            <option value="high" ${item.priority === "high" ? "selected" : ""}>High</option>
                            <option value="medium" ${item.priority === "medium" ? "selected" : ""}>Medium</option>
                            <option value="low" ${item.priority === "low" ? "selected" : ""}>Low</option>
                          </select>
                        ` : item.destination === "finance" ? `
                          <select class="mini-select" data-parsed-field="financeType" data-idx="${idx}" aria-label="Entry type">
                            <option value="expense" ${item.financeType !== "income" ? "selected" : ""}>Expense</option>
                            <option value="income" ${item.financeType === "income" ? "selected" : ""}>Income</option>
                          </select>
                          <input class="mini-select" style="width:94px" type="number" min="0" step="0.01" data-parsed-field="amount" data-idx="${idx}" value="${item.amount || ""}" placeholder="Amount" aria-label="Amount" />
                          <span class="pill">${esc(item.financeCategory || item.category)}</span>
                        ` : `<span class="pill">${esc(item.category)}</span>`}
                      </div>
                    </div>`).join("")}
                </div>
                <div class="flex-between mt-3">
                  <button type="button" class="btn btn-ghost btn-sm" id="dump-discard-btn">Discard</button>
                  <button type="button" class="btn btn-primary" id="dump-commit-btn">Add ${activeCount} to Planner</button>
                </div>
              ` : `
                <div class="empty-state">
                  <strong>Ready when you are</strong>
                  Type or speak a few thoughts on the left, then click <em>Organize with AI</em> to review your gentle schedule.
                </div>
              `}
            </section>

            <section class="card-soft">
              <div class="card-head" style="margin-bottom:12px">
                <h2 class="card-title" style="font-size:1.25rem">Recent Dumps</h2>
              </div>
              ${state.brainDumps.length ? state.brainDumps.slice(0, 4).map((d) => `
                <div class="history-item">
                  <p class="history-text">${esc(d.raw)}</p>
                  <div class="history-foot">
                    <span>${esc(S.formatShortDate(d.date))} · ${d.itemCount} organized</span>
                    <button class="icon-btn danger" style="width:26px;height:26px" data-action="delete-dump" data-id="${d.id}" aria-label="Delete history">${trashIcon()}</button>
                  </div>
                </div>`).join("") : `<p class="text-sm text-muted">Past brain dumps will rest quietly here.</p>`}
            </section>
          </div>
        </div>
      </div>
    `;
  }

  /* ------------------------------------------------------------------------
     3. WEEKLY PLANNER VIEW
     ------------------------------------------------------------------------ */
  function renderWeekly(state, ui) {
    const weekDates = S.getWeekDates(state.meta.weekStart);
    const activeDay = state.meta.activeDay;
    const mobileDay = weekDates.includes(ui.mobileWeekDay) ? ui.mobileWeekDay : (weekDates.includes(activeDay) ? activeDay : weekDates[0]);
    const filter = ui.weekFilter || "all";

    const matchesFilter = (t) => {
      if (filter === "open") return !t.completed;
      if (filter === "high") return t.priority === "high";
      if (filter === "done") return t.completed;
      return true;
    };

    const unscheduled = state.tasks.filter((t) => !t.day && !t.completed);

    return `
      <div class="view-enter">
        <header class="page-header">
          <div>
            <p class="page-eyebrow">Monday – Sunday</p>
            <h1 class="page-title">Weekly <em>Planner</em></h1>
            <p class="page-subtitle">Drag tasks between days, or let AI gently balance your week so no single day feels heavy.</p>
          </div>
          <div class="header-actions">
            <button class="btn btn-soft" id="auto-organize-week-btn" type="button">${sparkIcon()}<span>Auto-Organize Week</span></button>
            <button class="btn btn-primary" data-action="open-task-modal" data-day="${mobileDay}" type="button">${plusIcon()}<span>Add Task</span></button>
          </div>
        </header>

        <div class="week-toolbar">
          <div class="week-switcher">
            <button class="icon-btn" id="prev-week-btn" type="button" aria-label="Previous week">‹</button>
            <span class="week-label">${esc(S.formatShortDate(weekDates[0]))} – ${esc(S.formatShortDate(weekDates[6]))}, ${weekDates[6].slice(0, 4)}</span>
            <button class="icon-btn" id="next-week-btn" type="button" aria-label="Next week">›</button>
          </div>

          <div class="tabs" role="tablist" aria-label="Task filter">
            <button class="tab-btn ${filter === "all" ? "active" : ""}" data-week-filter="all" type="button">All</button>
            <button class="tab-btn ${filter === "open" ? "active" : ""}" data-week-filter="open" type="button">Open</button>
            <button class="tab-btn ${filter === "high" ? "active" : ""}" data-week-filter="high" type="button">High Priority</button>
            <button class="tab-btn ${filter === "done" ? "active" : ""}" data-week-filter="done" type="button">Completed</button>
          </div>
        </div>

        ${unscheduled.length ? `
          <section class="inbox-strip" aria-label="Unscheduled tasks">
            <div class="flex-between">
              <span class="text-sm" style="font-weight:500;color:var(--rose-deep)">Unscheduled Inbox (${unscheduled.length})</span>
              <span class="text-xs text-muted">Drag onto a day or click Auto-Organize</span>
            </div>
            <div class="inbox-chips">
              ${unscheduled.map((t) => `
                <div class="inbox-chip" draggable="true" data-drag-task="${t.id}">
                  <span class="dot dot-${t.priority}"></span>
                  <span>${esc(t.title)}</span>
                  <button class="icon-btn" style="width:22px;height:22px" data-action="edit-task" data-id="${t.id}" aria-label="Edit task">${editIcon()}</button>
                </div>`).join("")}
            </div>
          </section>` : ""}

        <!-- Mobile Day Pills -->
        <div class="mobile-day-strip" aria-label="Select day">
          ${weekDates.map((d) => `
            <button class="mobile-day-pill ${d === mobileDay ? "active" : ""}" data-mobile-day="${d}" type="button">
              <span>${S.formatDayName(d, "short").slice(0, 3)}</span>
              <strong>${Number(d.slice(8))}</strong>
            </button>`).join("")}
        </div>

        <div class="week-scroll-wrap">
          <div class="week-grid">
            ${weekDates.map((d) => {
              const dayTasks = state.tasks
                .filter((t) => t.day === d && matchesFilter(t))
                .sort((a, b) => {
                  if (a.completed !== b.completed) return a.completed ? 1 : -1;
                  return (a.time || "99:99").localeCompare(b.time || "99:99");
                });
              const isToday = d === activeDay;
              return `
                <section class="day-column ${isToday ? "today" : ""} ${d === mobileDay ? "mobile-active" : ""}" data-drop-day="${d}" aria-label="${esc(S.formatLongDate(d))}">
                  <div class="day-col-head">
                    <div>
                      <div class="day-name">${S.formatDayName(d, "short")}${isToday ? " · Today" : ""}</div>
                    </div>
                    <div class="day-num">${Number(d.slice(8))}</div>
                  </div>
                  <div class="day-tasks">
                    ${dayTasks.map((t) => `
                      <article class="w-task-card ${t.completed ? "done" : ""}" draggable="true" data-drag-task="${t.id}">
                        <div class="w-task-top">
                          <button class="check-btn ${t.completed ? "checked" : ""}" style="width:18px;height:18px;border-radius:6px" data-action="toggle-task" data-id="${t.id}" aria-label="Complete task">${t.completed ? checkIcon() : ""}</button>
                          <div class="w-task-title">${esc(t.title)}</div>
                        </div>
                        <div class="w-task-meta">
                          <span class="dot dot-${t.priority}" title="${t.priority} priority"></span>
                          ${t.time ? `<span>${esc(t.time)}</span>` : ""}
                          ${t.deadline ? `<span class="pill" style="padding:2px 7px;font-size:0.68rem">Due ${esc(S.formatShortDate(t.deadline))}</span>` : ""}
                          <button class="icon-btn" style="width:22px;height:22px;margin-left:auto" data-action="edit-task" data-id="${t.id}" aria-label="Edit task">${editIcon()}</button>
                        </div>
                      </article>`).join("") || `<p class="text-xs text-muted" style="padding:12px 4px;text-align:center">Clear & calm</p>`}
                  </div>
                  <button class="day-add-btn" data-action="open-task-modal" data-day="${d}" type="button">+ Add to ${S.formatDayName(d, "short")}</button>
                </section>`;
            }).join("")}
          </div>
        </div>
      </div>
    `;
  }

  /* ------------------------------------------------------------------------
     4. ROUTINE TRACKER VIEW
     ------------------------------------------------------------------------ */
  function renderRoutines(state, ui) {
    const weekDates = S.getWeekDates(state.meta.weekStart);
    const selectedDay = ui.routineDay || state.meta.activeDay;
    const log = S.getDayRoutineLog(state, selectedDay);
    const r = state.routines;
    const waterGoal = state.meta.waterGoal || 8;
    const waterLitres = (log.water * 0.25).toFixed(2).replace(/\.00$/, "");

    // 7-day sleep chart SVG
    const sleepDays = Array.from({ length: 7 }, (_, i) => S.addDaysISO(selectedDay, i - 6));
    const sleepSVG = sleepDays.map((d, idx) => {
      const h = Number(state.routines.logs[d]?.sleepHours || 0);
      const barH = Math.round((Math.min(h, 10) / 10) * 68);
      const x = 16 + idx * 46;
      const isCur = d === selectedDay;
      return `
        <g>
          <rect x="${x}" y="12" width="24" height="68" rx="8" fill="var(--beige)" opacity="0.55" />
          ${h > 0 ? `<rect x="${x}" y="${80 - barH}" width="24" height="${barH}" rx="8" fill="${isCur ? "var(--rose)" : "var(--rose-soft)"}" />` : ""}
          <text x="${x + 12}" y="97" text-anchor="middle" font-size="10.5" fill="var(--ink-muted)">${S.formatDayName(d, "narrow")}</text>
          ${h > 0 ? `<text x="${x + 12}" y="${76 - barH}" text-anchor="middle" font-size="9.5" fill="var(--ink-secondary)">${h.toFixed(1)}</text>` : ""}
        </g>`;
    }).join("");

    // Weekly exercise total
    const weeklyActiveMins = weekDates.reduce((sum, d) => sum + Number(state.routines.logs[d]?.exercise?.minutes || 0), 0);

    function renderStepCard(listKey, title, subtitle) {
      const items = r[listKey] || [];
      const doneList = log[listKey] || [];
      const pct = items.length ? Math.round((doneList.filter((id) => items.some((x) => x.id === id)).length / items.length) * 100) : 0;
      return `
        <section class="card">
          <div class="card-head">
            <div>
              <h2 class="card-title">${title}</h2>
              <p class="card-kicker">${subtitle}</p>
            </div>
            <span class="pill ${pct === 100 && items.length ? "pill-sage" : "pill-rose"}">${pct}%</span>
          </div>
          <div class="task-list">
            ${items.map((item) => {
              const checked = doneList.includes(item.id);
              return `
                <div class="task-row ${checked ? "done" : ""}" style="align-items:center;padding:10px 12px">
                  <button class="check-btn ${checked ? "checked sage" : ""}" data-action="toggle-routine" data-list="${listKey}" data-id="${item.id}" aria-label="Toggle step">${checked ? checkIcon() : ""}</button>
                  <div class="task-body"><div class="task-title" style="font-size:0.88rem">${esc(item.label)}</div></div>
                  <button class="icon-btn danger" style="width:28px;height:28px" data-action="delete-routine-item" data-list="${listKey}" data-id="${item.id}" aria-label="Remove step">${trashIcon()}</button>
                </div>`;
            }).join("")}
          </div>
          <form class="inline-add-row mt-2" data-form="add-routine-item" data-list="${listKey}">
            <input class="input" style="padding:8px 12px;font-size:0.84rem" name="label" placeholder="Add step…" required />
            <button class="btn btn-soft btn-sm" type="submit">Add</button>
          </form>
        </section>`;
    }

    function calcStreak(habitId) {
      let streak = 0;
      for (let i = 0; i < 30; i++) {
        const iso = S.addDaysISO(selectedDay, -i);
        if ((state.routines.logs[iso]?.habits || []).includes(habitId)) streak += 1;
        else break;
      }
      return streak;
    }

    return `
      <div class="view-enter">
        <header class="page-header">
          <div>
            <p class="page-eyebrow">Daily Rituals</p>
            <h1 class="page-title">Routine <em>Tracker</em></h1>
            <p class="page-subtitle">Anchor your morning and evening with soft, repeatable habits, hydration, rest, movement, and skincare.</p>
          </div>
          <div class="tabs" aria-label="Select routine day">
            ${weekDates.map((d) => `
              <button class="tab-btn ${d === selectedDay ? "active" : ""}" data-routine-day="${d}" type="button">${S.formatDayName(d, "short").slice(0, 3)} ${Number(d.slice(8))}</button>`).join("")}
          </div>
        </header>

        <div class="grid-2">
          ${renderStepCard("morning", "Morning Routine", "Ease into the day calmly")}
          ${renderStepCard("night", "Night Routine", "Wind down for deep rest")}
        </div>

        <div class="grid-3 mt-3">
          <!-- Hydration -->
          <section class="card">
            <div class="card-head">
              <div>
                <h2 class="card-title">Hydration</h2>
                <p class="card-kicker">${waterLitres}L of ${(waterGoal * 0.25).toFixed(1)}L daily goal</p>
              </div>
              <span class="pill pill-sage">${log.water}/${waterGoal}</span>
            </div>
            <div class="water-glasses">
              ${Array.from({ length: waterGoal }, (_, i) => `
                <button class="water-cup ${i < log.water ? "filled" : ""}" data-action="set-water" data-count="${i + 1 === log.water ? i : i + 1}" aria-label="Set water to ${i + 1} glasses" type="button"></button>`).join("")}
            </div>
            <div class="flex-between">
              <button class="btn btn-outline btn-sm" data-action="set-water" data-count="${Math.max(0, log.water - 1)}" type="button">− 250ml</button>
              <button class="btn btn-soft btn-sm" data-action="set-water" data-count="${Math.min(waterGoal + 4, log.water + 1)}" type="button">+ 250ml</button>
            </div>
          </section>

          <!-- Sleep -->
          <section class="card">
            <div class="card-head">
              <div>
                <h2 class="card-title">Sleep Log</h2>
                <p class="card-kicker">${log.sleepHours} hrs · ${esc(log.bedtime)} – ${esc(log.wakeTime)}</p>
              </div>
              <span class="pill pill-rose">${log.sleepQuality ? `${log.sleepQuality}/5` : "Rate"}</span>
            </div>
            <label class="field">
              <span class="field-label flex-between"><span>Hours slept</span><strong>${log.sleepHours} h</strong></span>
              <input type="range" min="3" max="12" step="0.5" value="${log.sleepHours}" id="sleep-hours-slider" />
            </label>
            <div class="form-grid mt-2">
              <label class="field"><span class="field-label">Bedtime</span><input class="input" style="padding:6px 9px;font-size:0.82rem" type="time" id="sleep-bedtime" value="${esc(log.bedtime)}" /></label>
              <label class="field"><span class="field-label">Wake up</span><input class="input" style="padding:6px 9px;font-size:0.82rem" type="time" id="sleep-waketime" value="${esc(log.wakeTime)}" /></label>
            </div>
            <svg viewBox="0 0 340 105" width="100%" class="mt-2" role="img" aria-label="7-day sleep chart">${sleepSVG}</svg>
          </section>

          <!-- Exercise -->
          <section class="card">
            <div class="card-head">
              <div>
                <h2 class="card-title">Movement</h2>
                <p class="card-kicker">${weeklyActiveMins} active mins this week</p>
              </div>
              <span class="pill pill-amber">${log.exercise?.minutes || 0} min</span>
            </div>
            <div class="form-stack">
              <label class="field">
                <span class="field-label">Activity</span>
                <select class="select" style="padding:8px 12px;font-size:0.86rem" id="exercise-type">
                  ${["", "Pilates", "Walking", "Yoga", "Strength", "Stretching", "Run", "Dance", "Rest Day"].map((opt) => `
                    <option value="${opt}" ${log.exercise?.type === opt ? "selected" : ""}>${opt || "Choose movement…"}</option>`).join("")}
                </select>
              </label>
              <label class="field">
                <span class="field-label">Minutes</span>
                <input class="input" style="padding:8px 12px;font-size:0.86rem" type="number" min="0" max="240" id="exercise-mins" value="${log.exercise?.minutes || 0}" />
              </label>
              <label class="field">
                <span class="field-label">How did it feel?</span>
                <input class="input" style="padding:8px 12px;font-size:0.86rem" type="text" id="exercise-note" placeholder="Light, energizing, restorative…" value="${esc(log.exercise?.note || "")}" />
              </label>
            </div>
          </section>
        </div>

        <div class="grid-2 mt-3">
          ${renderStepCard("skincareAM", "Skincare · AM", "Glow & protect")}
          ${renderStepCard("skincarePM", "Skincare · PM", "Repair & soften")}
        </div>

        <!-- Custom Daily Habits Matrix -->
        <section class="card mt-3">
          <div class="card-head">
            <div>
              <h2 class="card-title">Custom Daily Habits</h2>
              <p class="card-kicker">Weekly rhythm across ${esc(S.formatShortDate(weekDates[0]))} – ${esc(S.formatShortDate(weekDates[6]))}</p>
            </div>
          </div>
          <div style="overflow-x:auto">
            <table class="habit-matrix">
              <thead>
                <tr>
                  <th>Habit</th>
                  ${weekDates.map((d) => `<th>${S.formatDayName(d, "short").slice(0, 3)}<br><span style="font-weight:400">${Number(d.slice(8))}</span></th>`).join("")}
                  <th>Streak</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                ${r.habits.map((h) => `
                  <tr>
                    <td style="font-weight:500;font-size:0.9rem;white-space:nowrap">${esc(h.label)}</td>
                    ${weekDates.map((d) => {
                      const done = (state.routines.logs[d]?.habits || []).includes(h.id);
                      return `<td><button class="habit-dot-btn ${done ? "done" : ""}" data-action="toggle-habit-day" data-id="${h.id}" data-day="${d}" aria-label="Toggle ${esc(h.label)} on ${d}">${done ? checkIcon() : ""}</button></td>`;
                    }).join("")}
                    <td><span class="pill pill-rose">${calcStreak(h.id)}d</span></td>
                    <td><button class="icon-btn danger" style="width:28px;height:28px" data-action="delete-habit" data-id="${h.id}" aria-label="Delete habit">${trashIcon()}</button></td>
                  </tr>`).join("")}
              </tbody>
            </table>
          </div>
          <form class="inline-add-row mt-2" style="max-width:420px" data-form="add-habit">
            <input class="input" style="padding:8px 12px;font-size:0.86rem" name="label" placeholder="New custom habit (e.g. Meditate 10 min)…" required />
            <button class="btn btn-soft btn-sm" type="submit">Add Habit</button>
          </form>
        </section>
      </div>
    `;
  }

  /* ------------------------------------------------------------------------
     5. HEALTH TRACKER VIEW
     ------------------------------------------------------------------------ */
  function renderHealth(state, ui) {
    const activeDay = state.meta.activeDay;
    const selDay = ui.healthDay || activeDay;
    const viewMonth = state.health.viewMonth || "2027-01";
    const [yr, mo] = viewMonth.split("-").map(Number);
    const firstDate = new Date(yr, mo - 1, 1);
    const daysInMonth = new Date(yr, mo, 0).getDate();
    const startOffset = (firstDate.getDay() + 6) % 7; // Mon=0
    const monthLabel = firstDate.toLocaleDateString("en-US", { month: "long", year: "numeric" });

    const cycle = S.getCycleInfo(state, activeDay);
    const cycleLen = cycle.cycleLen || Number(state.meta.cycleLength) || 28;
    const periodLen = cycle.periodLen || Number(state.meta.periodLength) || 5;
    const ovDay = Math.round(cycleLen / 2);

    const cells = [];
    for (let i = 0; i < startOffset; i++) cells.push(`<div class="cal-cell empty"></div>`);
    for (let day = 1; day <= daysInMonth; day++) {
      const iso = `${yr}-${String(mo).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
      const logged = state.health.periodDates[iso];
      let cls = "";
      if (logged) {
        cls = "period";
      } else if (state.health.lastPeriodStart) {
        const diff = S.diffDaysISO(iso, state.health.lastPeriodStart);
        const mod = ((diff % cycleLen) + cycleLen) % cycleLen + 1;
        if (diff >= 0 && mod <= periodLen) cls = "predicted";
        else if (mod >= ovDay - 1 && mod <= ovDay + 1) cls = "ovulation";
        else if (mod > periodLen && mod < ovDay - 1) cls = "follicular";
      }
      if (iso === selDay) cls += " selected";
      cells.push(`<button class="cal-cell ${cls}" data-action="select-health-day" data-day="${iso}" type="button">${day}</button>`);
    }

    const selFlow = state.health.periodDates[selDay] || "none";
    const supDoneList = state.health.supplementLogs[selDay] || [];
    const wellness = S.getDayWellness(state, selDay);
    const moods = ["Calm", "Joyful", "Energized", "Grateful", "Tired", "Sensitive", "Stressed"];
    const symptomsList = ["Rested", "Clear skin", "Headache", "Cramps", "Bloating", "Brain fog", "Sweet cravings"];

    // 7-day energy sparkline
    const wDays = Array.from({ length: 7 }, (_, i) => S.addDaysISO(selDay, i - 6));
    const energyPts = wDays.map((d, i) => {
      const e = state.health.wellnessLogs[d]?.energy ?? 3;
      const x = 18 + i * 48;
      const y = 74 - e * 12;
      return `${x},${y}`;
    }).join(" ");

    return `
      <div class="view-enter">
        <header class="page-header">
          <div>
            <p class="page-eyebrow">Body & Balance</p>
            <h1 class="page-title">Health <em>Tracker</em></h1>
            <p class="page-subtitle">Gentle menstrual cycle awareness, daily supplements, and emotional wellness reflections in one calm place.</p>
          </div>
        </header>

        <div class="grid-2">
          <!-- Menstrual Cycle Tracker -->
          <section class="card">
            <div class="card-head">
              <div>
                <h2 class="card-title">Menstrual Cycle</h2>
                <p class="card-kicker">${cycle.cycleDay ? `Cycle day ${cycle.cycleDay} · ${cycle.phase} phase` : "Set last period start"}</p>
              </div>
              <div class="week-switcher" style="padding:2px">
                <button class="icon-btn" style="width:28px;height:28px" id="cycle-prev-mo" type="button" aria-label="Previous month">‹</button>
                <span class="text-sm" style="padding:0 8px;font-weight:500">${esc(monthLabel)}</span>
                <button class="icon-btn" style="width:28px;height:28px" id="cycle-next-mo" type="button" aria-label="Next month">›</button>
              </div>
            </div>

            <div class="cycle-calendar-grid">
              ${["M", "T", "W", "T", "F", "S", "S"].map((d) => `<div class="cal-dow">${d}</div>`).join("")}
              ${cells.join("")}
            </div>

            <div class="legend-row">
              <span class="legend-item"><span class="legend-swatch" style="background:#e9b9be"></span>Period</span>
              <span class="legend-item"><span class="legend-swatch" style="background:var(--blush);border:1px dashed var(--rose-soft)"></span>Predicted</span>
              <span class="legend-item"><span class="legend-swatch" style="background:var(--sage-soft)"></span>Follicular</span>
              <span class="legend-item"><span class="legend-swatch" style="background:#f5ebe0;border:1px solid var(--terracotta)"></span>Ovulation</span>
            </div>

            <div class="card-soft mt-2" style="padding:14px 16px">
              <div class="flex-between mb-2" style="margin-bottom:8px">
                <strong class="text-sm">Log for ${esc(S.formatShortDate(selDay))}</strong>
                <button class="btn btn-soft btn-sm" data-action="set-period-start" data-day="${selDay}" type="button">Mark cycle day 1</button>
              </div>
              <div class="mood-grid">
                ${["none", "spotting", "light", "medium", "heavy"].map((fl) => `
                  <button class="mood-pill ${selFlow === fl ? "active" : ""}" style="padding:5px 12px;font-size:0.78rem;text-transform:capitalize" data-action="set-flow" data-day="${selDay}" data-flow="${fl}" type="button">${fl === "none" ? "No flow" : fl}</button>`).join("")}
              </div>
              <p class="text-xs text-secondary mt-2">${esc(cycle.tip)} <em class="text-muted">(Wellness estimate, not medical advice.)</em></p>
            </div>
          </section>

          <!-- Supplements & Reminders -->
          <div style="display:flex;flex-direction:column;gap:20px;min-width:0">
            <section class="card">
              <div class="card-head">
                <div>
                  <h2 class="card-title">Supplement Reminders</h2>
                  <p class="card-kicker">${supDoneList.length} of ${state.health.supplements.length} taken on ${esc(S.formatShortDate(selDay))}</p>
                </div>
                <span class="pill pill-sage">${state.health.supplements.length ? Math.round((supDoneList.length / state.health.supplements.length) * 100) : 0}%</span>
              </div>
              <div class="task-list">
                ${state.health.supplements.map((sup) => {
                  const checked = supDoneList.includes(sup.id);
                  return `
                    <div class="task-row ${checked ? "done" : ""}" style="align-items:center">
                      <button class="check-btn ${checked ? "checked sage" : ""}" data-action="toggle-supplement" data-id="${sup.id}" data-day="${selDay}" aria-label="Toggle supplement">${checked ? checkIcon() : ""}</button>
                      <div class="task-body">
                        <div class="task-title">${esc(sup.name)} <span class="text-muted text-xs">· ${esc(sup.dosage)}</span></div>
                        <div class="task-meta">
                          <span class="pill pill-rose">${esc(sup.timing)}</span>
                          ${sup.time ? `<span>Remind at ${esc(sup.time)}</span>` : ""}
                        </div>
                      </div>
                      <button class="icon-btn danger" data-action="delete-supplement" data-id="${sup.id}" aria-label="Delete supplement">${trashIcon()}</button>
                    </div>`;
                }).join("")}
              </div>
              <form class="form-grid mt-2" data-form="add-supplement">
                <input class="input" style="padding:8px 12px;font-size:0.84rem" name="name" placeholder="Supplement name…" required />
                <input class="input" style="padding:8px 12px;font-size:0.84rem" name="dosage" placeholder="Dosage (e.g. 500 mg)" />
                <select class="select" style="padding:8px 12px;font-size:0.84rem" name="timing">
                  <option>Morning</option>
                  <option>With Lunch</option>
                  <option>Afternoon</option>
                  <option>Evening</option>
                  <option>Bedtime</option>
                </select>
                <div class="inline-add-row">
                  <input class="input" style="padding:8px 10px;font-size:0.84rem" type="time" name="time" value="08:00" />
                  <button class="btn btn-primary btn-sm" type="submit">Add</button>
                </div>
              </form>
            </section>

            <section class="card">
              <div class="card-head">
                <div>
                  <h2 class="card-title">Next Cycle Window</h2>
                  <p class="card-kicker">Based on ${cycleLen}-day average</p>
                </div>
                <span class="pill pill-rose">${cycle.nextPeriodISO ? esc(S.formatShortDate(cycle.nextPeriodISO)) : "—"}</span>
              </div>
              <div class="progress-track">
                <div class="progress-fill" style="width:${cycle.cycleDay ? Math.min(100, Math.round((cycle.cycleDay / cycleLen) * 100)) : 0}%"></div>
              </div>
              <div class="flex-between text-xs text-muted mt-1">
                <span>Day 1</span>
                <span>Ovulation ~Day ${ovDay}</span>
                <span>Day ${cycleLen}</span>
              </div>
            </section>
          </div>
        </div>

        <!-- General Wellness Tracking -->
        <section class="card mt-3">
          <div class="card-head">
            <div>
              <h2 class="card-title">General Wellness · ${esc(S.formatShortDate(selDay))}</h2>
              <p class="card-kicker">Check in softly with how your body and mind feel</p>
            </div>
          </div>
          <div class="grid-2">
            <div class="form-stack">
              <div>
                <div class="field-label mb-2" style="margin-bottom:8px">Mood</div>
                <div class="mood-grid">
                  ${moods.map((m) => `<button class="mood-pill ${wellness.mood === m ? "active" : ""}" data-action="set-mood" data-day="${selDay}" data-mood="${m}" type="button">${m}</button>`).join("")}
                </div>
              </div>
              <label class="field">
                <span class="field-label flex-between"><span>Energy level</span><strong>${wellness.energy}/5</strong></span>
                <input type="range" min="1" max="5" step="1" value="${wellness.energy}" id="wellness-energy" data-day="${selDay}" />
              </label>
              <label class="field">
                <span class="field-label flex-between"><span>Stress level</span><strong>${wellness.stress}/5</strong></span>
                <input type="range" min="1" max="5" step="1" value="${wellness.stress}" id="wellness-stress" data-day="${selDay}" />
              </label>
            </div>

            <div class="form-stack">
              <div>
                <div class="field-label" style="margin-bottom:8px">Body notes & symptoms</div>
                <div class="mood-grid">
                  ${symptomsList.map((sym) => {
                    const active = (wellness.symptoms || []).includes(sym);
                    return `<button class="mood-pill ${active ? "active" : ""}" style="padding:5px 12px;font-size:0.78rem" data-action="toggle-symptom" data-day="${selDay}" data-symptom="${sym}" type="button">${sym}</button>`;
                  }).join("")}
                </div>
              </div>
              <label class="field">
                <span class="field-label">Daily wellness reflection</span>
                <textarea class="textarea" style="min-height:74px" id="wellness-note" data-day="${selDay}" placeholder="How are you feeling today? What did your body appreciate?">${esc(wellness.note || "")}</textarea>
              </label>
              <div>
                <div class="text-xs text-muted">7-day energy trend</div>
                <svg viewBox="0 0 330 84" width="100%" role="img" aria-label="Energy trend sparkline">
                  <polyline fill="none" stroke="var(--rose)" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" points="${energyPts}" />
                  ${wDays.map((d, i) => {
                    const e = state.health.wellnessLogs[d]?.energy ?? 3;
                    const x = 18 + i * 48;
                    const y = 74 - e * 12;
                    return `<circle cx="${x}" cy="${y}" r="3.6" fill="var(--ivory)" stroke="var(--rose)" stroke-width="2" />
                            <text x="${x}" y="82" text-anchor="middle" font-size="9.5" fill="var(--ink-muted)">${S.formatDayName(d, "narrow")}</text>`;
                  }).join("")}
                </svg>
              </div>
            </div>
          </div>
        </section>
      </div>
    `;
  }

  /* ------------------------------------------------------------------------
     6. BOOKS TRACKER VIEW
     ------------------------------------------------------------------------ */
  function renderBooks(state, ui) {
    const filter = ui.bookFilter || "all";
    const totalCompleted = state.books.filter((b) => b.status === "completed").length;
    const goal = Math.max(1, Number(state.meta.readingGoal2027) || 24);
    const goalPct = Math.min(100, Math.round((totalCompleted / goal) * 100));
    const books = state.books.filter((b) => (filter === "all" ? true : b.status === filter));

    return `
      <div class="view-enter">
        <header class="page-header">
          <div>
            <p class="page-eyebrow">2027 Reading Sanctuary</p>
            <h1 class="page-title">Books <em>Tracker</em></h1>
            <p class="page-subtitle">Curate your to-read shelf, linger in your current reads, and preserve favorite quotes and reflections.</p>
          </div>
          <div class="header-actions">
            <button class="btn btn-primary" data-action="open-book-modal" type="button">${plusIcon()}<span>Add Book</span></button>
          </div>
        </header>

        <section class="card mb-2" style="margin-bottom:20px">
          <div class="flex-between" style="flex-wrap:wrap;gap:16px">
            <div style="display:flex;align-items:center;gap:18px">
              ${ringSVG(goalPct, 78, 6, true, "var(--rose)")}
              <div>
                <h2 class="card-title">2027 Reading Goal</h2>
                <p class="text-secondary text-sm mt-1"><strong>${totalCompleted}</strong> of <strong>${goal}</strong> books completed · ${state.books.filter((b) => b.status === "reading").length} reading · ${state.books.filter((b) => b.status === "to-read").length} on TBR shelf</p>
              </div>
            </div>
            <label class="inline-add-row" style="align-items:center">
              <span class="text-xs text-muted" style="white-space:nowrap">Yearly goal:</span>
              <input class="input" style="width:78px;padding:7px 10px;text-align:center" type="number" min="1" max="200" id="reading-goal-input" value="${goal}" />
            </label>
          </div>
        </section>

        <div class="tabs mb-2" style="margin-bottom:20px" role="tablist" aria-label="Book shelves">
          <button class="tab-btn ${filter === "all" ? "active" : ""}" data-book-filter="all" type="button">All (${state.books.length})</button>
          <button class="tab-btn ${filter === "reading" ? "active" : ""}" data-book-filter="reading" type="button">Reading (${state.books.filter((b) => b.status === "reading").length})</button>
          <button class="tab-btn ${filter === "to-read" ? "active" : ""}" data-book-filter="to-read" type="button">To Read (${state.books.filter((b) => b.status === "to-read").length})</button>
          <button class="tab-btn ${filter === "completed" ? "active" : ""}" data-book-filter="completed" type="button">Completed (${totalCompleted})</button>
        </div>

        <div class="books-grid">
          ${books.length ? books.map((b) => {
            const pct = b.totalPages > 0 ? Math.min(100, Math.round((b.currentPage / b.totalPages) * 100)) : (b.status === "completed" ? 100 : 0);
            const statusLabel = b.status === "reading" ? "Reading" : b.status === "completed" ? "Completed" : "To Read";
            const statusCls = b.status === "completed" ? "pill-sage" : b.status === "reading" ? "pill-rose" : "";
            return `
              <article class="book-card">
                <div class="book-top">
                  <div class="book-cover" style="background:${b.cover || S.BOOK_COVERS[0]}">
                    <div class="book-cover-dot"></div>
                    <div class="book-cover-title">${esc(b.title)}</div>
                    <div class="book-cover-dot"></div>
                  </div>
                  <div class="book-info">
                    <span class="pill ${statusCls}" style="margin-bottom:6px">${statusLabel}</span>
                    <h3 class="book-title">${esc(b.title)}</h3>
                    <div class="book-author">${esc(b.author || "Unknown author")}</div>
                    <div class="mt-1">
                      ${[1, 2, 3, 4, 5].map((n) => `<button class="star-btn ${n <= (b.rating || 0) ? "filled" : ""}" data-action="rate-book" data-id="${b.id}" data-rating="${n}" aria-label="Rate ${n} stars" type="button">★</button>`).join("")}
                    </div>
                  </div>
                </div>

                <div>
                  <div class="flex-between text-xs text-muted" style="margin-bottom:5px">
                    <span>${b.currentPage} / ${b.totalPages || 250} pages</span>
                    <span>${pct}%</span>
                  </div>
                  <div class="progress-track"><div class="progress-fill ${b.status === "completed" ? "sage" : ""}" style="width:${pct}%"></div></div>
                </div>

                ${b.notes ? `<p class="text-xs text-secondary" style="font-style:italic;line-height:1.45">"${esc(b.notes.slice(0, 120))}${b.notes.length > 120 ? "…" : ""}"</p>` : ""}

                <div class="flex-between" style="margin-top:auto">
                  <div class="flex-wrap-gap">
                    ${b.status === "reading" ? `<button class="btn btn-soft btn-sm" data-action="bump-pages" data-id="${b.id}" type="button">+20 pg</button>` : ""}
                    ${b.status === "to-read" ? `<button class="btn btn-soft btn-sm" data-action="start-book" data-id="${b.id}" type="button">Start</button>` : ""}
                  </div>
                  <div class="flex-wrap-gap" style="gap:4px">
                    <button class="icon-btn" data-action="edit-book" data-id="${b.id}" aria-label="Edit book & notes">${editIcon()}</button>
                    <button class="icon-btn danger" data-action="delete-book" data-id="${b.id}" aria-label="Delete book">${trashIcon()}</button>
                  </div>
                </div>
              </article>`;
          }).join("") : `<div class="empty-state" style="grid-column:1/-1"><strong>Quiet shelf</strong>Add a book you're dreaming of reading in 2027.</div>`}
        </div>
      </div>
    `;
  }

  /* ------------------------------------------------------------------------
     7. GOALS VIEW
     ------------------------------------------------------------------------ */
  function renderGoals(state, ui) {
    const filter = ui.goalFilter || "all";
    const goals = state.goals.filter((g) => (filter === "all" ? true : g.timeframe === filter));

    return `
      <div class="view-enter">
        <header class="page-header">
          <div>
            <p class="page-eyebrow">Intentional Growth</p>
            <h1 class="page-title">2027 <em>Goals</em></h1>
            <p class="page-subtitle">Break meaningful visions into small, kind steps and send any milestone straight into your weekly planner.</p>
          </div>
          <div class="header-actions">
            <button class="btn btn-primary" data-action="open-goal-modal" type="button">${plusIcon()}<span>New Goal</span></button>
          </div>
        </header>

        <div class="tabs mb-2" style="margin-bottom:20px" role="tablist" aria-label="Goal timeframe">
          <button class="tab-btn ${filter === "all" ? "active" : ""}" data-goal-filter="all" type="button">All (${state.goals.length})</button>
          <button class="tab-btn ${filter === "yearly" ? "active" : ""}" data-goal-filter="yearly" type="button">Yearly 2027</button>
          <button class="tab-btn ${filter === "monthly" ? "active" : ""}" data-goal-filter="monthly" type="button">Monthly</button>
          <button class="tab-btn ${filter === "weekly" ? "active" : ""}" data-goal-filter="weekly" type="button">Weekly</button>
        </div>

        <div class="goals-grid">
          ${goals.length ? goals.map((g) => {
            const total = g.subtasks.length;
            const done = g.subtasks.filter((s) => s.done).length;
            const pct = total ? Math.round((done / total) * 100) : 0;
            const tfLabel = g.timeframe === "yearly" ? "2027 Yearly" : g.timeframe === "monthly" ? "Monthly" : "Weekly";
            return `
              <article class="goal-card">
                <div class="flex-between" style="align-items:flex-start;gap:10px">
                  <div style="flex:1;min-width:0">
                    <div class="flex-wrap-gap" style="margin-bottom:6px">
                      <span class="pill pill-rose">${tfLabel}</span>
                      <span class="pill">${esc(g.area || "Personal")}</span>
                    </div>
                    <h2 class="goal-title">${esc(g.title)}</h2>
                  </div>
                  <div style="display:flex;align-items:center;gap:2px;flex-shrink:0">
                    <button class="icon-btn" data-action="edit-goal" data-id="${g.id}" aria-label="Edit goal">${editIcon()}</button>
                    <button class="icon-btn danger" data-action="delete-goal" data-id="${g.id}" aria-label="Delete goal">${trashIcon()}</button>
                  </div>
                </div>

                ${g.why ? `<p class="text-sm text-secondary">${esc(g.why)}</p>` : ""}

                <div>
                  <div class="flex-between text-xs text-muted" style="margin-bottom:6px">
                    <span>${done}/${total} steps completed</span>
                    <strong style="color:var(--rose-deep)">${pct}%</strong>
                  </div>
                  <div class="progress-track"><div class="progress-fill ${pct === 100 && total ? "sage" : ""}" style="width:${pct}%"></div></div>
                </div>

                <div class="goal-subtasks">
                  ${g.subtasks.map((st) => `
                    <div class="goal-subtask ${st.done ? "done" : ""}">
                      <button class="check-btn ${st.done ? "checked sage" : ""}" style="width:18px;height:18px;border-radius:6px" data-action="toggle-goal-subtask" data-goal="${g.id}" data-sub="${st.id}" aria-label="Toggle step">${st.done ? checkIcon() : ""}</button>
                      <span style="flex:1;min-width:0">${esc(st.title)}</span>
                      <button class="icon-btn" style="width:26px;height:26px" data-action="send-subtask-to-week" data-goal="${g.id}" data-sub="${st.id}" title="Send to Weekly Planner" aria-label="Send to weekly planner">${calendarPlusIcon()}</button>
                      <button class="icon-btn danger" style="width:24px;height:24px" data-action="delete-goal-subtask" data-goal="${g.id}" data-sub="${st.id}" aria-label="Remove step">${trashIcon()}</button>
                    </div>`).join("")}
                </div>

                <form class="inline-add-row" data-form="add-goal-subtask" data-goal="${g.id}">
                  <input class="input" style="padding:8px 12px;font-size:0.84rem" name="title" placeholder="Break into a smaller step…" required />
                  <button class="btn btn-soft btn-sm" type="submit">Add</button>
                </form>
                ${g.targetDate ? `<div class="text-xs text-muted">Target: ${esc(S.formatShortDate(g.targetDate))}, ${g.targetDate.slice(0, 4)}</div>` : ""}
              </article>`;
          }).join("") : `<div class="empty-state" style="grid-column:1/-1"><strong>Room for intention</strong>Create a gentle yearly, monthly, or weekly goal to begin.</div>`}
        </div>
      </div>
    `;
  }

  /* ------------------------------------------------------------------------
     8. FINANCIAL TRACKER VIEW
     ------------------------------------------------------------------------ */
  function renderFinance(state, ui) {
    const fin = state.finance || S.createSeedFinance();
    const viewMonth = fin.viewMonth || (state.meta.activeDay || "2027-01-05").slice(0, 7);
    const [yr, mo] = viewMonth.split("-").map(Number);
    const monthLabel = new Date(yr, mo - 1, 1).toLocaleDateString("en-US", { month: "long", year: "numeric" });
    const cur = state.meta.currency || "INR";
    const fmt = (n) => S.formatMoney(n, cur);
    const sum = S.getMonthFinanceSummary(state, viewMonth);
    const filter = ui.financeFilter || "all";

    const filteredTx = sum.transactions
      .filter((t) => {
        if (filter === "expense") return t.type === "expense";
        if (filter === "income") return t.type === "income";
        if (filter === "recurring") return Boolean(t.recurring);
        return true;
      })
      .sort((a, b) => (b.date || "").localeCompare(a.date || ""));

    // Build SVG Donut chart for spending breakdown
    const radius = 58;
    const circumference = 2 * Math.PI * radius;
    let dashOffset = 0;
    const donutSegments = sum.breakdown.length
      ? sum.breakdown.map((b) => {
          const segLen = sum.expenses > 0 ? (b.amount / sum.expenses) * circumference : 0;
          const seg = `<circle cx="76" cy="76" r="${radius}" fill="none" stroke="${b.color}" stroke-width="18" stroke-dasharray="${segLen.toFixed(1)} ${circumference.toFixed(1)}" stroke-dashoffset="${(-dashOffset).toFixed(1)}" />`;
          dashOffset += segLen;
          return seg;
        }).join("")
      : `<circle cx="76" cy="76" r="${radius}" fill="none" stroke="var(--beige)" stroke-width="18" />`;

    const paidBillsCount = fin.bills.filter((b) => (b.paidMonths || []).includes(viewMonth)).length;

    return `
      <div class="view-enter">
        <header class="page-header">
          <div>
            <p class="page-eyebrow">Mindful Money</p>
            <h1 class="page-title">Financial <em>Tracker</em></h1>
            <p class="page-subtitle">Stay aware of your income, spending, monthly bills, and 2027 savings dreams without spreadsheet stress.</p>
          </div>
          <div class="header-actions">
            <select class="select" id="finance-currency-select" style="width:auto;padding:8px 14px;border-radius:var(--radius-pill);font-size:0.84rem" aria-label="Currency">
              ${Object.entries(S.CURRENCIES).map(([code, cfg]) => `<option value="${code}" ${cur === code ? "selected" : ""}>${cfg.label}</option>`).join("")}
            </select>
            <div class="week-switcher" style="padding:3px">
              <button class="icon-btn" style="width:30px;height:30px" id="fin-prev-mo" type="button" aria-label="Previous month">‹</button>
              <span class="text-sm" style="padding:0 10px;font-weight:500;white-space:nowrap">${esc(monthLabel)}</span>
              <button class="icon-btn" style="width:30px;height:30px" id="fin-next-mo" type="button" aria-label="Next month">›</button>
            </div>
            <button class="btn btn-primary" data-action="open-tx-modal" type="button">${plusIcon()}<span>Add Entry</span></button>
          </div>
        </header>

        <section class="stat-strip" aria-label="Monthly finance summary">
          <div class="stat-tile">
            <span class="stat-label">Income</span>
            <span class="stat-num" style="font-size:1.68rem">${esc(fmt(sum.income))}</span>
            <span class="stat-sub" style="color:var(--sage)">${sum.transactions.filter((t) => t.type === "income").length} inflow entries</span>
          </div>
          <div class="stat-tile">
            <span class="stat-label">Spent</span>
            <span class="stat-num" style="font-size:1.68rem">${esc(fmt(sum.expenses))}</span>
            <span class="stat-sub">${sum.transactions.filter((t) => t.type === "expense").length} expense entries</span>
          </div>
          <div class="stat-tile">
            <span class="stat-label">Net saved</span>
            <span class="stat-num" style="font-size:1.68rem">${esc(fmt(sum.net))}</span>
            <span class="stat-sub" style="color:${sum.net >= 0 ? "var(--sage)" : "var(--rose-deep)"}">${sum.income > 0 ? `${Math.round((sum.net / sum.income) * 100)}% of income` : "Log income to track"}</span>
          </div>
          <div class="stat-tile">
            <span class="stat-label">Budget left</span>
            <span class="stat-num" style="font-size:1.68rem">${esc(fmt(sum.budgetLeft))}</span>
            <span class="stat-sub">${sum.budgetPct}% of ${esc(fmt(sum.budget))} used</span>
          </div>
        </section>

        <div class="grid-dashboard-main" style="margin-top:0">
          <!-- Left: Spending Breakdown + Transactions -->
          <div style="display:flex;flex-direction:column;gap:20px;min-width:0">
            <section class="card">
              <div class="card-head" style="flex-wrap:wrap">
                <div>
                  <h2 class="card-title">Transactions</h2>
                  <p class="card-kicker">${esc(monthLabel)} cashflow</p>
                </div>
                <div class="tabs" role="tablist" aria-label="Filter transactions">
                  <button class="tab-btn ${filter === "all" ? "active" : ""}" data-fin-filter="all" type="button">All</button>
                  <button class="tab-btn ${filter === "expense" ? "active" : ""}" data-fin-filter="expense" type="button">Expenses</button>
                  <button class="tab-btn ${filter === "income" ? "active" : ""}" data-fin-filter="income" type="button">Income</button>
                  <button class="tab-btn ${filter === "recurring" ? "active" : ""}" data-fin-filter="recurring" type="button">Recurring</button>
                </div>
              </div>

              <div class="task-list">
                ${filteredTx.length ? filteredTx.map((t) => `
                  <div class="task-row" style="align-items:center">
                    <span class="fin-cat-dot" style="background:${S.FINANCE_COLORS[t.category] || S.FINANCE_COLORS.Other}"></span>
                    <div class="task-body">
                      <div class="task-title">${esc(t.title)}</div>
                      <div class="task-meta">
                        <span class="pill" style="padding:2px 8px;font-size:0.71rem">${esc(t.category)}</span>
                        <span>${esc(S.formatShortDate(t.date))}</span>
                        ${t.method ? `<span>· ${esc(t.method)}</span>` : ""}
                        ${t.recurring ? `<span class="pill pill-rose" style="padding:2px 7px;font-size:0.68rem">Recurring</span>` : ""}
                      </div>
                    </div>
                    <strong class="fin-amount ${t.type === "income" ? "income" : ""}">${t.type === "income" ? "+" : "−"}${esc(fmt(t.amount))}</strong>
                    <div style="display:flex;align-items:center;gap:2px;flex-shrink:0">
                      <button class="icon-btn" style="width:28px;height:28px" data-action="edit-tx" data-id="${t.id}" aria-label="Edit transaction">${editIcon()}</button>
                      <button class="icon-btn danger" style="width:28px;height:28px" data-action="delete-tx" data-id="${t.id}" aria-label="Delete transaction">${trashIcon()}</button>
                    </div>
                  </div>`).join("") : `<div class="empty-state"><strong>No entries yet</strong>Add an income or expense entry for ${esc(monthLabel)}.</div>`}
              </div>
            </section>

            <section class="card">
              <div class="card-head">
                <div>
                  <h2 class="card-title">2027 Savings Goals</h2>
                  <p class="card-kicker">Set aside little by little for what brings joy</p>
                </div>
                <button class="btn btn-soft btn-sm" data-action="open-savings-modal" type="button">${plusIcon()} Goal</button>
              </div>
              <div class="goals-grid" style="grid-template-columns:repeat(auto-fill, minmax(240px, 1fr))">
                ${fin.savingsGoals.length ? fin.savingsGoals.map((sg) => {
                  const pct = sg.target > 0 ? Math.min(100, Math.round((sg.saved / sg.target) * 100)) : 0;
                  return `
                    <article class="card-soft" style="padding:16px 18px;display:flex;flex-direction:column;gap:10px">
                      <div class="flex-between" style="align-items:flex-start;gap:8px">
                        <div style="flex:1;min-width:0">
                          <h3 class="serif" style="font-size:1.25rem;font-weight:600;line-height:1.15">${esc(sg.title)}</h3>
                          ${sg.note ? `<p class="text-xs text-muted mt-1">${esc(sg.note)}</p>` : ""}
                        </div>
                        <div style="display:flex;gap:2px;flex-shrink:0">
                          <button class="icon-btn" style="width:26px;height:26px" data-action="edit-savings" data-id="${sg.id}" aria-label="Edit savings goal">${editIcon()}</button>
                          <button class="icon-btn danger" style="width:26px;height:26px" data-action="delete-savings" data-id="${sg.id}" aria-label="Delete savings goal">${trashIcon()}</button>
                        </div>
                      </div>
                      <div class="flex-between text-xs">
                        <span class="text-secondary"><strong>${esc(fmt(sg.saved))}</strong> of ${esc(fmt(sg.target))}</span>
                        <span style="color:var(--rose-deep);font-weight:600">${pct}%</span>
                      </div>
                      <div class="progress-track"><div class="progress-fill ${pct >= 100 ? "sage" : ""}" style="width:${pct}%"></div></div>
                      <div class="flex-between mt-1">
                        <span class="text-xs text-muted">${sg.targetDate ? esc(S.formatShortDate(sg.targetDate)) + ", " + sg.targetDate.slice(0, 4) : "Ongoing"}</span>
                        <button class="btn btn-outline btn-sm" style="padding:5px 11px;font-size:0.76rem" data-action="contribute-savings" data-id="${sg.id}" type="button">+ Add funds</button>
                      </div>
                    </article>`;
                }).join("") : `<div class="empty-state" style="grid-column:1/-1">Create a gentle savings target to watch it grow.</div>`}
              </div>
            </section>
          </div>

          <!-- Right: Breakdown Donut & Monthly Bills -->
          <div style="display:flex;flex-direction:column;gap:20px;min-width:0">
            <section class="card">
              <div class="card-head">
                <div>
                  <h2 class="card-title">Spending Breakdown</h2>
                  <p class="card-kicker">Where your money rested this month</p>
                </div>
              </div>
              <div class="fin-donut-layout">
                <div class="ring-wrap" style="width:152px;height:152px;margin:0 auto">
                  <svg width="152" height="152" viewBox="0 0 152 152" style="transform:rotate(-90deg)" role="img" aria-label="Spending breakdown chart">
                    ${donutSegments}
                  </svg>
                  <span class="ring-text" style="text-align:center;line-height:1.15">
                    <span class="text-xs text-muted" style="display:block;font-weight:400">Spent</span>
                    <strong class="serif" style="font-size:1.15rem">${esc(fmt(sum.expenses))}</strong>
                  </span>
                </div>
                <div style="display:flex;flex-direction:column;gap:10px;margin-top:16px">
                  ${sum.breakdown.length ? sum.breakdown.map((b) => `
                    <div>
                      <div class="flex-between text-xs" style="margin-bottom:4px">
                        <span style="display:inline-flex;align-items:center;gap:6px;color:var(--ink-secondary)"><span class="dot" style="background:${b.color}"></span>${esc(b.category)}</span>
                        <span class="text-muted">${esc(fmt(b.amount))} · ${b.pct}%</span>
                      </div>
                      <div class="progress-track"><div class="progress-fill" style="width:${b.pct}%;background:${b.color}"></div></div>
                    </div>`).join("") : `<p class="text-xs text-muted" style="text-align:center">Log an expense to see your gentle breakdown.</p>`}
                </div>
              </div>

              <div class="card-soft mt-3" style="padding:12px 14px">
                <label class="flex-between text-xs" style="gap:10px">
                  <span class="text-secondary" style="font-weight:500">Monthly budget</span>
                  <input class="input" id="monthly-budget-input" style="width:130px;padding:6px 10px;text-align:right;font-size:0.84rem" type="number" min="0" step="100" value="${fin.monthlyBudget || 0}" />
                </label>
              </div>
            </section>

            <section class="card">
              <div class="card-head">
                <div>
                  <h2 class="card-title">Bills & Subscriptions</h2>
                  <p class="card-kicker">${paidBillsCount} of ${fin.bills.length} paid for ${esc(monthLabel)}</p>
                </div>
                <span class="pill ${paidBillsCount === fin.bills.length && fin.bills.length ? "pill-sage" : "pill-amber"}">${paidBillsCount}/${fin.bills.length}</span>
              </div>
              <div class="task-list">
                ${fin.bills.map((bl) => {
                  const paid = (bl.paidMonths || []).includes(viewMonth);
                  return `
                    <div class="task-row ${paid ? "done" : ""}" style="align-items:center;padding:10px 12px">
                      <button class="check-btn ${paid ? "checked sage" : ""}" data-action="toggle-bill" data-id="${bl.id}" data-month="${viewMonth}" aria-label="Mark bill paid">${paid ? checkIcon() : ""}</button>
                      <div class="task-body">
                        <div class="task-title" style="font-size:0.88rem">${esc(bl.title)}</div>
                        <div class="task-meta">Due day ${bl.dueDay} · ${esc(fmt(bl.amount))}</div>
                      </div>
                      <button class="icon-btn danger" style="width:26px;height:26px" data-action="delete-bill" data-id="${bl.id}" aria-label="Delete bill">${trashIcon()}</button>
                    </div>`;
                }).join("")}
              </div>
              <form class="form-stack mt-2" data-form="add-bill" style="gap:8px">
                <input class="input" style="padding:8px 12px;font-size:0.84rem" name="title" placeholder="Bill name (e.g. Electricity)" required />
                <div class="inline-add-row">
                  <input class="input" style="padding:8px 10px;font-size:0.84rem" type="number" min="0" name="amount" placeholder="Amount" required />
                  <input class="input" style="width:74px;padding:8px 8px;font-size:0.84rem" type="number" min="1" max="31" name="dueDay" placeholder="Day" value="15" />
                  <button class="btn btn-soft btn-sm" type="submit">Add</button>
                </div>
              </form>
            </section>
          </div>
        </div>
      </div>
    `;
  }

  global.LifeSyncViews = {
    renderSidebarSerenity,
    renderDashboard,
    renderBrainDump,
    renderWeekly,
    renderRoutines,
    renderHealth,
    renderBooks,
    renderGoals,
    renderFinance
  };
})(window);
