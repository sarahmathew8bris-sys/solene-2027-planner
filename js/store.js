/* ==========================================================================
   LifeSync 2027 — Local State Store & Seed Data
   ========================================================================== */

(function (global) {
  const STORAGE_KEY = "lifesync_2027_planner_v1";
  const LEGACY_STORAGE_KEY = "solene_2027_planner_v1";

  const CURRENCIES = {
    INR: { symbol: "₹", locale: "en-IN", label: "INR (₹)" },
    USD: { symbol: "$", locale: "en-US", label: "USD ($)" },
    EUR: { symbol: "€", locale: "de-DE", label: "EUR (€)" },
    GBP: { symbol: "£", locale: "en-GB", label: "GBP (£)" }
  };

  const FINANCE_CATEGORIES = [
    "Food & Dining",
    "Groceries",
    "Home & Rent",
    "Wellness & Care",
    "Shopping",
    "Transport",
    "Learning & Books",
    "Subscriptions",
    "Income",
    "Other"
  ];

  const FINANCE_COLORS = {
    "Food & Dining": "#b87880",
    "Groceries": "#7e9680",
    "Home & Rent": "#c89d8b",
    "Wellness & Care": "#d4a3a8",
    "Shopping": "#a88d9c",
    "Transport": "#9eaeb0",
    "Learning & Books": "#c79a6b",
    "Subscriptions": "#b59a92",
    "Income": "#6f8d72",
    "Other": "#c5b6b0"
  };

  function formatMoney(amount, currencyCode = "INR") {
    const cfg = CURRENCIES[currencyCode] || CURRENCIES.INR;
    const num = Number(amount) || 0;
    const sign = num < 0 ? "−" : "";
    const abs = Math.abs(num);
    const formatted = abs.toLocaleString(cfg.locale, {
      minimumFractionDigits: abs % 1 !== 0 ? 2 : 0,
      maximumFractionDigits: 2
    });
    return `${sign}${cfg.symbol}${formatted}`;
  }

  const AFFIRMATIONS = [
    "Quiet consistency builds the life you imagine.",
    "You only need three meaningful steps to call today a win.",
    "Soft routines protect your peace and sharpen your focus.",
    "Slow down enough to notice how far you have already come.",
    "Clarity comes after writing things down, not before.",
    "Rest is a productive part of your 2027 rhythm.",
    "Small promises kept to yourself become unshakable confidence."
  ];

  const BOOK_COVERS = [
    "linear-gradient(155deg, #c79097, #9c626a)",
    "linear-gradient(155deg, #d1b2a0, #a5806c)",
    "linear-gradient(155deg, #a8baa8, #748c75)",
    "linear-gradient(155deg, #d6b6bb, #ae828a)",
    "linear-gradient(155deg, #cbb3a7, #8e7265)",
    "linear-gradient(155deg, #bfa9b3, #876d79)"
  ];

  function uid(prefix = "id") {
    return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
  }

  function parseDateISO(iso) {
    const [y, m, d] = iso.split("-").map(Number);
    return new Date(y, m - 1, d);
  }

  function toDateISO(date) {
    const y = date.getFullYear();
    const m = String(date.getMonth() + 1).padStart(2, "0");
    const d = String(date.getDate()).padStart(2, "0");
    return `${y}-${m}-${d}`;
  }

  function addDaysISO(iso, days) {
    const d = parseDateISO(iso);
    d.setDate(d.getDate() + days);
    return toDateISO(d);
  }

  function diffDaysISO(a, b) {
    const da = parseDateISO(a);
    const db = parseDateISO(b);
    return Math.round((da - db) / 86400000);
  }

  function getMondayISO(iso) {
    const d = parseDateISO(iso);
    const day = d.getDay(); // 0=Sun .. 6=Sat
    const diff = day === 0 ? -6 : 1 - day;
    d.setDate(d.getDate() + diff);
    return toDateISO(d);
  }

  function getWeekDates(weekStartISO) {
    return Array.from({ length: 7 }, (_, i) => addDaysISO(weekStartISO, i));
  }

  function formatShortDate(iso) {
    return parseDateISO(iso).toLocaleDateString("en-US", { month: "short", day: "numeric" });
  }

  function formatLongDate(iso) {
    return parseDateISO(iso).toLocaleDateString("en-US", {
      weekday: "long",
      month: "long",
      day: "numeric",
      year: "numeric"
    });
  }

  function formatDayName(iso, style = "short") {
    return parseDateISO(iso).toLocaleDateString("en-US", { weekday: style });
  }

  function escapeHTML(str) {
    return String(str ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function createSeedFinance() {
    return {
      viewMonth: "2027-01",
      monthlyBudget: 45000,
      transactions: [
        { id: "tx1", title: "Monthly Salary", type: "income", amount: 75000, category: "Income", date: "2027-01-01", method: "Bank", recurring: true, note: "January salary credit" },
        { id: "tx2", title: "Apartment Rent & Maintenance", type: "expense", amount: 18500, category: "Home & Rent", date: "2027-01-02", method: "Bank", recurring: true, note: "" },
        { id: "tx3", title: "Fresh Groceries & Berries", type: "expense", amount: 2450, category: "Groceries", date: "2027-01-03", method: "UPI", recurring: false, note: "Organic market haul" },
        { id: "tx4", title: "Pilates Studio Pass", type: "expense", amount: 3200, category: "Wellness & Care", date: "2027-01-04", method: "Card", recurring: true, note: "Monthly calm movement plan" },
        { id: "tx5", title: "Matcha & Croissant with Elena", type: "expense", amount: 680, category: "Food & Dining", date: "2027-01-05", method: "UPI", recurring: false, note: "Café Marlowe" },
        { id: "tx6", title: "Cloud Storage & Music Bundle", type: "expense", amount: 499, category: "Subscriptions", date: "2027-01-05", method: "Card", recurring: true, note: "" },
        { id: "tx7", title: "Wintering (Hardcover)", type: "expense", amount: 599, category: "Learning & Books", date: "2027-01-04", method: "Card", recurring: false, note: "2027 reading list" },
        { id: "tx8", title: "Freelance Design Mini-Project", type: "income", amount: 12000, category: "Income", date: "2027-01-05", method: "Bank", recurring: false, note: "Brand moodboard sprint" }
      ],
      savingsGoals: [
        { id: "sg1", title: "Autumn Travel Fund", target: 120000, saved: 54000, targetDate: "2027-10-15", note: "Kyoto or coastal Europe getaway" },
        { id: "sg2", title: "Peace-of-Mind Cushion", target: 250000, saved: 165000, targetDate: "2027-12-31", note: "6 months of gentle essentials" },
        { id: "sg3", title: "Studio Desk & Lighting Refresh", target: 35000, saved: 18500, targetDate: "2027-04-30", note: "Warm linen chair & lamp" }
      ],
      bills: [
        { id: "bl1", title: "Apartment Rent", amount: 18500, dueDay: 2, paidMonths: ["2027-01"] },
        { id: "bl2", title: "Internet & Wi-Fi", amount: 999, dueDay: 10, paidMonths: [] },
        { id: "bl3", title: "Phone Plan", amount: 599, dueDay: 14, paidMonths: [] },
        { id: "bl4", title: "Pilates Membership", amount: 3200, dueDay: 4, paidMonths: ["2027-01"] }
      ]
    };
  }

  function createSeedState() {
    // Anchor on the first full Monday–Sunday week of 2027 so it feels crafted for 2027.
    const activeDay = "2027-01-05"; // Tuesday, Jan 5, 2027
    const weekStart = "2027-01-04"; // Monday, Jan 4, 2027

    return {
      meta: {
        userName: "Maya",
        activeDay,
        weekStart,
        waterGoal: 8,
        readingGoal2027: 24,
        cycleLength: 28,
        periodLength: 5,
        currency: "INR"
      },
      tasks: [
        {
          id: "t1",
          title: "Review Q1 personal budget & savings transfer",
          day: "2027-01-04",
          time: "09:30",
          priority: "high",
          category: "Finance",
          deadline: "2027-01-06",
          reminder: "09:15",
          notes: "Move auto-transfer into high-yield travel fund.",
          completed: true
        },
        {
          id: "t2",
          title: "Gentle 30-minute morning Pilates flow",
          day: "2027-01-04",
          time: "07:30",
          priority: "medium",
          category: "Wellness",
          deadline: "",
          reminder: "",
          notes: "",
          completed: true
        },
        {
          id: "t3",
          title: "Map out January creative portfolio milestones",
          day: "2027-01-05",
          time: "10:00",
          priority: "high",
          category: "Work",
          deadline: "2027-01-07",
          reminder: "09:45",
          notes: "Pick 2 case studies to polish first.",
          completed: false
        },
        {
          id: "t4",
          title: "Book annual dental & wellness checkup",
          day: "2027-01-05",
          time: "14:00",
          priority: "high",
          category: "Health",
          deadline: "2027-01-08",
          reminder: "13:30",
          notes: "Ask for Friday morning slots.",
          completed: false
        },
        {
          id: "t5",
          title: "Buy chamomile tea, berries & oat milk",
          day: "2027-01-05",
          time: "17:30",
          priority: "low",
          category: "Errands",
          deadline: "",
          reminder: "",
          notes: "",
          completed: false
        },
        {
          id: "t6",
          title: "Write January intention letter to future self",
          day: "2027-01-06",
          time: "19:30",
          priority: "medium",
          category: "Personal",
          deadline: "2027-01-10",
          reminder: "",
          notes: "Brew herbal tea and keep it unhurried.",
          completed: false
        },
        {
          id: "t7",
          title: "Refresh skincare shelf & check expiry dates",
          day: "2027-01-07",
          time: "18:00",
          priority: "low",
          category: "Self-Care",
          deadline: "",
          reminder: "",
          notes: "",
          completed: false
        },
        {
          id: "t8",
          title: "Coffee catch-up with Elena at Café Marlowe",
          day: "2027-01-08",
          time: "11:00",
          priority: "medium",
          category: "Social",
          deadline: "",
          reminder: "10:15",
          notes: "Bring the book she lent me.",
          completed: false
        },
        {
          id: "t9",
          title: "Sunday linen reset & meal prep bowls",
          day: "2027-01-10",
          time: "16:00",
          priority: "medium",
          category: "Home",
          deadline: "",
          reminder: "",
          notes: "Roast sweet potatoes, herbs & lemon dressing.",
          completed: false
        },
        {
          id: "t10",
          title: "Organize desktop folders & back up 2026 photos",
          day: null,
          time: "",
          priority: "low",
          category: "Personal",
          deadline: "2027-01-12",
          reminder: "",
          notes: "Unscheduled inbox task — drag or auto-organize!",
          completed: false
        },
        {
          id: "t11",
          title: "Research spring pottery workshop near home",
          day: null,
          time: "",
          priority: "medium",
          category: "Creative",
          deadline: "2027-01-15",
          reminder: "",
          notes: "",
          completed: false
        }
      ],
      brainDumps: [
        {
          id: "bd1",
          raw: "Finish portfolio moodboard by Thursday morning, remember to refill magnesium glycinate, read The Comfort Book before bed, and maybe plan a slow Sunday walk.",
          date: "2027-01-04",
          itemCount: 4
        }
      ],
      savedNotes: [
        {
          id: "n1",
          text: "Idea: Host a cozy candlelit dinner with friends at the end of January with a homemade pasta menu.",
          category: "Idea",
          date: "2027-01-04"
        },
        {
          id: "n2",
          text: "Reminder: Renew passport at least 6 months before autumn travel.",
          category: "Reminder",
          date: "2027-01-05"
        }
      ],
      routines: {
        morning: [
          { id: "m1", label: "Warm lemon water & slow stretch" },
          { id: "m2", label: "5 minutes journaling in sunlight" },
          { id: "m3", label: "Tidy bed & open curtains" },
          { id: "m4", label: "Review top 3 priorities only" }
        ],
        night: [
          { id: "e1", label: "Screens away 45 mins before sleep" },
          { id: "e2", label: "Herbal tea & tidy kitchen counter" },
          { id: "e3", label: "Evening skincare & silk pillowcase" },
          { id: "e4", label: "Read 15 pages before lights out" }
        ],
        skincareAM: [
          { id: "sa1", label: "Gentle cream cleanser" },
          { id: "sa2", label: "Hydrating rose mist" },
          { id: "sa3", label: "Vitamin C serum" },
          { id: "sa4", label: "Ceramide moisturizer & SPF 50" }
        ],
        skincarePM: [
          { id: "sp1", label: "Oil balm & gentle second cleanse" },
          { id: "sp2", label: "Niacinamide or soothing peptide serum" },
          { id: "sp3", label: "Rich night cream" },
          { id: "sp4", label: "Lip sleeping mask" }
        ],
        habits: [
          { id: "h1", label: "10k calm steps", color: "#b87880" },
          { id: "h2", label: "Zero doomscrolling AM", color: "#7e9680" },
          { id: "h3", label: "Read 20+ mins", color: "#c89d8b" },
          { id: "h4", label: "Gratitude line", color: "#a88d9c" }
        ],
        // Per-day logs keyed by YYYY-MM-DD
        logs: {
          "2027-01-04": {
            morning: ["m1", "m2", "m3", "m4"],
            night: ["e1", "e2", "e3"],
            skincareAM: ["sa1", "sa2", "sa3", "sa4"],
            skincarePM: ["sp1", "sp2", "sp3", "sp4"],
            habits: ["h1", "h2", "h3", "h4"],
            water: 7,
            sleepHours: 7.8,
            bedtime: "22:45",
            wakeTime: "06:35",
            sleepQuality: 4,
            exercise: { type: "Pilates", minutes: 30, note: "Felt energized and steady." }
          },
          "2027-01-05": {
            morning: ["m1", "m2", "m3"],
            night: [],
            skincareAM: ["sa1", "sa2", "sa4"],
            skincarePM: [],
            habits: ["h2", "h3"],
            water: 5,
            sleepHours: 7.5,
            bedtime: "23:00",
            wakeTime: "06:30",
            sleepQuality: 4,
            exercise: { type: "Walking", minutes: 40, note: "Afternoon park stroll." }
          },
          "2027-01-03": {
            morning: ["m1", "m3"],
            night: ["e2", "e3", "e4"],
            skincareAM: ["sa1", "sa4"],
            skincarePM: ["sp1", "sp3", "sp4"],
            habits: ["h1", "h3"],
            water: 6,
            sleepHours: 8.2,
            bedtime: "22:30",
            wakeTime: "06:45",
            sleepQuality: 5,
            exercise: { type: "Yoga", minutes: 25, note: "" }
          },
          "2027-01-02": {
            morning: ["m1", "m2", "m3", "m4"],
            night: ["e1", "e3", "e4"],
            skincareAM: ["sa1", "sa2", "sa3", "sa4"],
            skincarePM: ["sp1", "sp2", "sp3"],
            habits: ["h1", "h2", "h4"],
            water: 8,
            sleepHours: 7.4,
            bedtime: "23:10",
            wakeTime: "06:35",
            sleepQuality: 4,
            exercise: { type: "Strength", minutes: 35, note: "" }
          },
          "2027-01-01": {
            morning: ["m1", "m2"],
            night: ["e2", "e4"],
            skincareAM: ["sa1", "sa4"],
            skincarePM: ["sp1", "sp3", "sp4"],
            habits: ["h3", "h4"],
            water: 6,
            sleepHours: 8.5,
            bedtime: "00:15",
            wakeTime: "08:45",
            sleepQuality: 4,
            exercise: { type: "Rest Day", minutes: 0, note: "Slow New Year's Day." }
          }
        }
      },
      health: {
        lastPeriodStart: "2026-12-26",
        periodDates: {
          "2026-12-26": "light",
          "2026-12-27": "medium",
          "2026-12-28": "heavy",
          "2026-12-29": "medium",
          "2026-12-30": "light"
        },
        viewMonth: "2027-01",
        supplements: [
          { id: "sup1", name: "Vitamin D3 + K2", dosage: "2000 IU", timing: "Morning", time: "08:00" },
          { id: "sup2", name: "Omega-3 Softgel", dosage: "1000 mg", timing: "With Lunch", time: "13:00" },
          { id: "sup3", name: "Iron + Vitamin C", dosage: "18 mg", timing: "Afternoon", time: "16:00" },
          { id: "sup4", name: "Magnesium Glycinate", dosage: "300 mg", timing: "Bedtime", time: "21:30" }
        ],
        supplementLogs: {
          "2027-01-04": ["sup1", "sup2", "sup4"],
          "2027-01-05": ["sup1", "sup2"]
        },
        wellnessLogs: {
          "2027-01-02": { mood: "Calm", energy: 4, stress: 2, symptoms: ["Rested"], note: "Peaceful start to the year." },
          "2027-01-03": { mood: "Grateful", energy: 4, stress: 2, symptoms: ["Clear skin"], note: "Long walk cleared my head." },
          "2027-01-04": { mood: "Energized", energy: 4, stress: 2, symptoms: ["Rested", "Clear skin"], note: "Felt focused after Pilates." },
          "2027-01-05": { mood: "Calm", energy: 3, stress: 2, symptoms: ["Rested"], note: "Gentle pace, staying hydrated." }
        }
      },
      books: [
        {
          id: "b1",
          title: "The Comfort Book",
          author: "Matt Haig",
          genre: "Reflection",
          status: "reading",
          totalPages: 272,
          currentPage: 164,
          rating: 0,
          cover: BOOK_COVERS[0],
          notes: "Short, tender chapters perfect for quiet evenings with chamomile tea.",
          completedDate: ""
        },
        {
          id: "b2",
          title: "Slow Living",
          author: "Brooke McAlary",
          genre: "Mindfulness",
          status: "reading",
          totalPages: 240,
          currentPage: 92,
          rating: 0,
          cover: BOOK_COVERS[1],
          notes: "Favorite quote: 'Slow is not doing less; it is doing what matters with presence.'",
          completedDate: ""
        },
        {
          id: "b3",
          title: "Atomic Habits",
          author: "James Clear",
          genre: "Self-Growth",
          status: "completed",
          totalPages: 320,
          currentPage: 320,
          rating: 5,
          cover: BOOK_COVERS[2],
          notes: "Habit stacking made my morning skincare + vitamin routine effortless.",
          completedDate: "2027-01-02"
        },
        {
          id: "b4",
          title: "Tomorrow, and Tomorrow, and Tomorrow",
          author: "Gabrielle Zevin",
          genre: "Fiction",
          status: "to-read",
          totalPages: 416,
          currentPage: 0,
          rating: 0,
          cover: BOOK_COVERS[3],
          notes: "Recommended by Elena for our January coffee chat.",
          completedDate: ""
        },
        {
          id: "b5",
          title: "Wintering",
          author: "Katherine May",
          genre: "Memoir",
          status: "to-read",
          totalPages: 256,
          currentPage: 0,
          rating: 0,
          cover: BOOK_COVERS[5],
          notes: "Save for a rainy weekend in January.",
          completedDate: ""
        }
      ],
      goals: [
        {
          id: "g1",
          title: "Build a serene morning & sleep rhythm",
          timeframe: "yearly",
          area: "Wellness",
          targetDate: "2027-12-31",
          why: "Protect my calm energy before checking messages each day.",
          subtasks: [
            { id: "gs1", title: "Keep screens out of bedroom 5 nights/week", done: true },
            { id: "gs2", title: "Establish consistent 22:45 wind-down alarm", done: true },
            { id: "gs3", title: "Track sleep quality through Q1", done: false },
            { id: "gs4", title: "Complete 100 morning walks in 2027", done: false }
          ]
        },
        {
          id: "g2",
          title: "Read 24 books that nourish curiosity",
          timeframe: "yearly",
          area: "Personal Growth",
          targetDate: "2027-12-31",
          why: "Replace evening scrolling with stories and calm learning.",
          subtasks: [
            { id: "gs5", title: "Curate a 10-book winter/spring reading list", done: true },
            { id: "gs6", title: "Read 2 books in January", done: false },
            { id: "gs7", title: "Write a 3-line reflection after each book", done: false }
          ]
        },
        {
          id: "g3",
          title: "Launch refreshed design portfolio",
          timeframe: "monthly",
          area: "Career",
          targetDate: "2027-01-31",
          why: "Feel proud sharing my latest work and attract mindful clients.",
          subtasks: [
            { id: "gs8", title: "Choose 3 signature projects", done: true },
            { id: "gs9", title: "Build moodboard & typography system", done: false },
            { id: "gs10", title: "Draft concise case study copy", done: false },
            { id: "gs11", title: "Publish live site & test on mobile", done: false }
          ]
        },
        {
          id: "g4",
          title: "Slow, balanced first full week of 2027",
          timeframe: "weekly",
          area: "Personal",
          targetDate: "2027-01-10",
          why: "Set the emotional tone for the year: steady, not rushed.",
          subtasks: [
            { id: "gs12", title: "Finish Q1 budget review", done: true },
            { id: "gs13", title: "Move body 4 times this week", done: false },
            { id: "gs14", title: "Write January intention letter", done: false }
          ]
        }
      ],
      finance: createSeedFinance()
    };
  }

  function ensureFinanceDefaults(state) {
    if (!state.meta.currency) state.meta.currency = "INR";
    if (!state.finance || !Array.isArray(state.finance.transactions)) {
      state.finance = createSeedFinance();
    } else {
      if (!state.finance.viewMonth) state.finance.viewMonth = (state.meta.activeDay || "2027-01-05").slice(0, 7);
      if (typeof state.finance.monthlyBudget !== "number") state.finance.monthlyBudget = 45000;
      if (!Array.isArray(state.finance.savingsGoals)) state.finance.savingsGoals = [];
      if (!Array.isArray(state.finance.bills)) state.finance.bills = [];
    }
    return state;
  }

  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY) || localStorage.getItem(LEGACY_STORAGE_KEY);
      if (!raw) return createSeedState();
      const parsed = JSON.parse(raw);
      if (!parsed || !parsed.meta || !Array.isArray(parsed.tasks)) {
        return createSeedState();
      }
      return ensureFinanceDefaults(parsed);
    } catch {
      return createSeedState();
    }
  }

  function saveState(state) {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch (err) {
      console.warn("Could not save planner state:", err);
    }
  }

  function getDayRoutineLog(state, dateISO) {
    if (!state.routines.logs[dateISO]) {
      state.routines.logs[dateISO] = {
        morning: [],
        night: [],
        skincareAM: [],
        skincarePM: [],
        habits: [],
        water: 0,
        sleepHours: 7.5,
        bedtime: "23:00",
        wakeTime: "06:30",
        sleepQuality: 0,
        exercise: { type: "", minutes: 0, note: "" }
      };
    }
    return state.routines.logs[dateISO];
  }

  function getDayWellness(state, dateISO) {
    if (!state.health.wellnessLogs[dateISO]) {
      state.health.wellnessLogs[dateISO] = {
        mood: "",
        energy: 3,
        stress: 2,
        symptoms: [],
        note: ""
      };
    }
    return state.health.wellnessLogs[dateISO];
  }

  function getCycleInfo(state, targetISO) {
    const cycleLen = Number(state.meta.cycleLength) || 28;
    const periodLen = Number(state.meta.periodLength) || 5;
    const lastStart = state.health.lastPeriodStart;
    if (!lastStart) {
      return { cycleDay: null, phase: "Not set", nextPeriodISO: null, daysUntil: null, tip: "Log your most recent period start to unlock gentle cycle tracking." };
    }
    const diff = diffDaysISO(targetISO, lastStart);
    const modDay = ((diff % cycleLen) + cycleLen) % cycleLen + 1;
    const ovDay = Math.round(cycleLen / 2);
    let phase = "Luteal";
    let tip = "Lean into cozy dinners, lighter movement, and winding down early.";
    if (modDay <= periodLen) {
      phase = "Menstrual";
      tip = "Prioritize warmth, iron-rich foods, extra water, and softer to-do lists.";
    } else if (modDay < ovDay - 2) {
      phase = "Follicular";
      tip = "Fresh energy is rising—a lovely window for brainstorming and new routines.";
    } else if (modDay <= ovDay + 1) {
      phase = "Ovulation";
      tip = "Social energy and clarity often peak now. Ideal for catch-ups or presentations.";
    }

    let nextPeriodISO = addDaysISO(lastStart, cycleLen);
    while (diffDaysISO(nextPeriodISO, targetISO) < 0) {
      nextPeriodISO = addDaysISO(nextPeriodISO, cycleLen);
    }
    const daysUntil = diffDaysISO(nextPeriodISO, targetISO);

    return { cycleDay: modDay, phase, nextPeriodISO, daysUntil, tip, ovDay, cycleLen, periodLen };
  }

  function getDailyHabitProgress(state, dateISO) {
    const log = getDayRoutineLog(state, dateISO);
    const r = state.routines;
    const supDone = (state.health.supplementLogs[dateISO] || []).length;
    const supTotal = state.health.supplements.length;
    const total = r.morning.length + r.night.length + r.habits.length + supTotal + 1; // +1 for hydration goal
    const done =
      log.morning.filter((id) => r.morning.some((x) => x.id === id)).length +
      log.night.filter((id) => r.night.some((x) => x.id === id)).length +
      log.habits.filter((id) => r.habits.some((x) => x.id === id)).length +
      supDone +
      (log.water >= state.meta.waterGoal ? 1 : 0);
    const pct = total === 0 ? 0 : Math.round((done / total) * 100);
    return { done, total, pct };
  }

  function getMonthFinanceSummary(state, monthYYYYMM) {
    const fin = state.finance || createSeedFinance();
    const tx = fin.transactions.filter((t) => (t.date || "").startsWith(monthYYYYMM));
    const income = tx.filter((t) => t.type === "income").reduce((s, t) => s + Number(t.amount || 0), 0);
    const expenses = tx.filter((t) => t.type === "expense").reduce((s, t) => s + Number(t.amount || 0), 0);
    const net = income - expenses;
    const budget = Number(fin.monthlyBudget || 0);
    const budgetLeft = budget - expenses;
    const budgetPct = budget > 0 ? Math.min(100, Math.round((expenses / budget) * 100)) : 0;

    const byCategory = {};
    tx.filter((t) => t.type === "expense").forEach((t) => {
      const cat = t.category || "Other";
      byCategory[cat] = (byCategory[cat] || 0) + Number(t.amount || 0);
    });
    const breakdown = Object.entries(byCategory)
      .map(([category, amount]) => ({
        category,
        amount,
        pct: expenses > 0 ? Math.round((amount / expenses) * 100) : 0,
        color: FINANCE_COLORS[category] || FINANCE_COLORS.Other
      }))
      .sort((a, b) => b.amount - a.amount);

    return { transactions: tx, income, expenses, net, budget, budgetLeft, budgetPct, breakdown };
  }

  global.LifeSyncStore = {
    STORAGE_KEY,
    CURRENCIES,
    FINANCE_CATEGORIES,
    FINANCE_COLORS,
    AFFIRMATIONS,
    BOOK_COVERS,
    formatMoney,
    uid,
    parseDateISO,
    toDateISO,
    addDaysISO,
    diffDaysISO,
    getMondayISO,
    getWeekDates,
    formatShortDate,
    formatLongDate,
    formatDayName,
    escapeHTML,
    createSeedState,
    createSeedFinance,
    loadState,
    saveState,
    getDayRoutineLog,
    getDayWellness,
    getCycleInfo,
    getDailyHabitProgress,
    getMonthFinanceSummary
  };
})(window);
