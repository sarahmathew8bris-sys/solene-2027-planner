/* ==========================================================================
   LifeSync — Client-Side AI Brain Dump Parser, Auto-Scheduler & Voice Input
   ========================================================================== */

(function (global) {
  const { uid, getWeekDates, formatDayName, addDaysISO, toDateISO } = global.LifeSyncStore;

  const DAY_MAP = {
    monday: 0, mon: 0,
    tuesday: 1, tue: 1, tues: 1,
    wednesday: 2, wed: 2,
    thursday: 3, thu: 3, thur: 3, thurs: 3,
    friday: 4, fri: 4,
    saturday: 5, sat: 5,
    sunday: 6, sun: 6
  };

  function cleanTitle(raw) {
    return raw
      .replace(/^[-•*–—\d.)\s]+/, "")
      .replace(/^(i need to|need to|have to|gotta|should|must|remember to|don't forget to|dont forget to|please|maybe|note to self:?|idea:?|goal:?|remind me to)\s+/i, "")
      .trim()
      .replace(/^\w/, (c) => c.toUpperCase());
  }

  function detectPriority(text) {
    if (/\b(urgent|asap|critical|immediately|must|deadline|important|high priority|!+)\b/i.test(text)) {
      return "high";
    }
    if (/\b(eventually|whenever|maybe|low priority|someday|if i have time|optional)\b/i.test(text)) {
      return "low";
    }
    return "medium";
  }

  function detectTime(text) {
    const m = text.match(/\b(\d{1,2})(?::(\d{2}))?\s*(am|pm)\b/i);
    if (m) {
      let hr = parseInt(m[1], 10);
      const min = m[2] || "00";
      const ap = m[3].toLowerCase();
      if (ap === "pm" && hr < 12) hr += 12;
      if (ap === "am" && hr === 12) hr = 0;
      return `${String(hr).padStart(2, "0")}:${min}`;
    }
    if (/\bmorning\b/i.test(text)) return "09:00";
    if (/\b(noon|lunch|midday)\b/i.test(text)) return "12:30";
    if (/\bafternoon\b/i.test(text)) return "15:00";
    if (/\bevening\b/i.test(text)) return "18:30";
    if (/\b(night|bedtime|before bed)\b/i.test(text)) return "21:30";
    return "";
  }

  const MONTH = "(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)";
  const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
  const DATE_PATTERNS = [
    new RegExp(`\\b${MONTH}\\.?\\s+(\\d{1,2})(?:st|nd|rd|th)?\\b(?:,?\\s+(\\d{4}))?`, "i"),
    new RegExp(`\\b(\\d{1,2})(?:st|nd|rd|th)?\\s+(?:of\\s+)?${MONTH}\\b(?:,?\\s+(\\d{4}))?`, "i"),
    /\b(?:on|by)\s+(?:the\s+)?(\d{1,2})(?:st|nd|rd|th)\b/i
  ];

  // past = true for money already spent or received: pick the latest match up to today.
  function detectCalendarDate(text, todayISO, past) {
    const [y, m] = todayISO.split("-").map(Number);
    const build = (yr, mo, d) => {
      const dt = new Date(yr, mo, d);
      return dt.getDate() === d ? toDateISO(dt) : "";
    };
    const pick = (list) => {
      const ok = list.filter((iso) => iso && (past ? iso <= todayISO : iso >= todayISO));
      return (past ? ok[ok.length - 1] : ok[0]) || "";
    };
    for (let i = 0; i < DATE_PATTERNS.length; i++) {
      const match = text.match(DATE_PATTERNS[i]);
      if (!match) continue;
      let iso = "";
      if (i === 2) {
        iso = pick([-2, -1, 0, 1, 2].map((o) => build(y, m - 1 + o, Number(match[1]))));
      } else {
        const mo = MONTHS.indexOf(match[i === 0 ? 1 : 2].slice(0, 3).toLowerCase());
        const d = Number(match[i === 0 ? 2 : 1]);
        iso = match[3] ? build(Number(match[3]), mo, d) : pick([y - 1, y, y + 1].map((yr) => build(yr, mo, d)));
      }
      if (iso) return { iso, matched: match[0] };
    }
    return null;
  }

  function detectDay(text, activeDayISO, past = false) {
    if (/\btoday\b/i.test(text)) return activeDayISO;
    if (/\btomorrow\b/i.test(text)) return addDaysISO(activeDayISO, 1);
    if (/\byesterday\b/i.test(text)) return addDaysISO(activeDayISO, -1);
    const dated = detectCalendarDate(text, activeDayISO, past);
    if (dated) return dated.iso;

    const [y, m, d] = activeDayISO.split("-").map(Number);
    const todayIdx = (new Date(y, m - 1, d).getDay() + 6) % 7; // Monday = 0
    const offset = (idx) => (past ? -((todayIdx - idx + 7) % 7) : (idx - todayIdx + 7) % 7);
    for (const [token, idx] of Object.entries(DAY_MAP)) {
      if (new RegExp(`\\b${token}\\b`, "i").test(text)) {
        const next = !past && offset(idx) === 0 && new RegExp(`\\bnext\\s+${token}\\b`, "i").test(text);
        return addDaysISO(activeDayISO, next ? 7 : offset(idx));
      }
    }
    if (/\bweekend\b/i.test(text)) return addDaysISO(activeDayISO, !past && todayIdx === 6 ? 0 : offset(5));
    return "";
  }

  function detectFinanceDetails(text) {
    const hasFinanceCue = /\b(spent|paid|received|earned|salary|income|expense|credited|bought.*for|₹|\$|€|£|rs\.?|inr)\b/i.test(text);
    // Ignore the day number in a date ("Jan 15") when looking for the amount.
    const dated = detectCalendarDate(text, toDateISO(new Date()), true);
    const amountMatch = (dated ? text.replace(dated.matched, " ") : text).match(/(?:₹|\$|€|£|rs\.?\s*|inr\s*)?\b(\d{1,3}(?:,\d{2,3})+(?:\.\d{1,2})?|\d+(?:\.\d{1,2})?)\b/i);
    if (!hasFinanceCue || !amountMatch) return null;

    const amount = Number(amountMatch[1].replace(/,/g, ""));
    if (!amount || Number.isNaN(amount)) return null;

    const isIncome = /\b(received|earned|salary|income|credited|got paid|refund|bonus)\b/i.test(text);
    let financeCategory = "Other";
    if (isIncome) financeCategory = "Income";
    else if (/\b(coffee|matcha|cafe|café|brunch|lunch|dinner|restaurant|tea|food|takeout|zomato|swiggy)\b/i.test(text)) financeCategory = "Food & Dining";
    else if (/\b(grocer|milk|fruit|veggie|vegetable|berries|blinkit|instamart|supermarket|oat)\b/i.test(text)) financeCategory = "Groceries";
    else if (/\b(rent|electricity|wifi|internet|water bill|maintenance|home|furniture)\b/i.test(text)) financeCategory = "Home & Rent";
    else if (/\b(pilates|yoga|gym|skincare|serum|medicine|pharmacy|doctor|spa|wellness|supplement|vitamin)\b/i.test(text)) financeCategory = "Wellness & Care";
    else if (/\b(uber|ola|metro|cab|fuel|petrol|flight|train|transport|taxi)\b/i.test(text)) financeCategory = "Transport";
    else if (/\b(book|course|workshop|class|learning|hardcover|kindle)\b/i.test(text)) financeCategory = "Learning & Books";
    else if (/\b(subscription|netflix|spotify|icloud|storage|membership|plan)\b/i.test(text)) financeCategory = "Subscriptions";
    else if (/\b(clothes|dress|shoes|bag|shopping|amazon|myntra|gift|candle|makeup)\b/i.test(text)) financeCategory = "Shopping";

    return { financeType: isIncome ? "income" : "expense", amount, financeCategory };
  }

  function detectDestination(text, financeInfo) {
    if (financeInfo) return "finance";
    if (/^(read|book:?|finish reading|pick up book|start reading)\b|\b(book by|novel|biography|memoir)\b/i.test(text)) {
      return "book";
    }
    if (/^(goal:?|my goal|this year|this month|save for|learn to|run a)\b/i.test(text)) {
      return "goal";
    }
    if (/^(habit:?|daily:|every day|every morning|every night|drink more water|take vitamins|supplements)\b/i.test(text)) {
      return "habit";
    }
    if (/^(idea:?|maybe we should|thought:?|brainstorm|concept:|someday i want)\b/i.test(text)) {
      return "idea";
    }
    if (/^(remind me|reminder:?|don't forget|dont forget|remember that|renew|expires?)\b/i.test(text)) {
      return "reminder";
    }
    return "task";
  }

  function detectCategory(text, destination, financeInfo) {
    if (destination === "finance" && financeInfo) return financeInfo.financeCategory;
    if (destination === "book") return "Reading";
    if (destination === "goal") return "Goals";
    if (destination === "habit") return "Wellness";
    if (destination === "idea") return "Idea";
    if (destination === "reminder") return "Reminder";

    if (/\b(doctor|dentist|vitamin|supplement|pill|therapy|health|checkup|skin|skincare|sleep|pharmacy)\b/i.test(text)) return "Health";
    if (/\b(yoga|pilates|walk|run|gym|workout|stretch|hydrate|water|tea|rest)\b/i.test(text)) return "Wellness";
    if (/\b(buy|grocer|milk|shop|order|pick up|errand|post office|laundry|clean|tidy|dishes|linen)\b/i.test(text)) return "Errands";
    if (/\b(budget|bill|rent|tax|pay|bank|save|invoice|transfer|money)\b/i.test(text)) return "Finance";
    if (/\b(email|meeting|client|project|report|deck|portfolio|work|call|design|submit|presentation|review)\b/i.test(text)) return "Work";
    if (/\b(dinner|coffee|lunch|friend|mom|dad|sister|birthday|gift|brunch|date|party)\b/i.test(text)) return "Social";
    if (/\b(journal|write|paint|pottery|craft|music|photo|creative)\b/i.test(text)) return "Creative";
    return "Personal";
  }

  function splitDumpIntoChunks(text) {
    const rawLines = text
      .split(/\n+|;+|(?<=[.!?])\s+/)
      .map((s) => s.trim())
      .filter(Boolean);

    const chunks = [];
    for (const line of rawLines) {
      const subParts = line
        .split(/,\s+(?=(?:and\s+|also\s+|then\s+|remember\s+|buy\s+|call\s+|book\s+|read\s+|send\s+|email\s+|finish\s+|clean\s+|plan\s+|write\s+|pay\s+|start\s+|take\s+|drink\s+|schedule\s+|refill\s+|spent\s+|paid\s+|received\s+|earned\s+|goal:|idea:|remind))/i)
        .flatMap((part) => part.split(/\s+\band also\b\s+/i))
        .map((s) => s.trim().replace(/^and\s+/i, "").replace(/\.$/, ""))
        .filter((s) => s.length >= 3);
      chunks.push(...subParts);
    }
    return chunks.slice(0, 18);
  }

  function parseBrainDump(text, state) {
    const chunks = splitDumpIntoChunks(text);
    if (!chunks.length) return [];

    return chunks.map((chunk) => {
      const financeInfo = detectFinanceDetails(chunk);
      const destination = detectDestination(chunk, financeInfo);
      const priority = detectPriority(chunk);
      const time = detectTime(chunk);
      let day = detectDay(chunk, state.meta.activeDay, destination === "finance");
      const category = detectCategory(chunk, destination, financeInfo);
      let title = cleanTitle(chunk);

      let author = "";
      if (destination === "book") {
        const bm = title.match(/^(?:read|book:?|finish|start reading|pick up)?\s*["“]?(.+?)["”]?(?:\s+by\s+(.+))?$/i);
        if (bm && bm[1]) {
          title = bm[1].replace(/\s+before bed$/i, "").trim();
          if (bm[2]) author = bm[2].trim();
        }
      }

      if ((destination === "task" || destination === "reminder") && !day) {
        day = suggestBestDay(state);
      }

      return {
        id: uid("p"),
        included: true,
        destination, // task | reminder | idea | book | habit | goal | finance
        title: title.slice(0, 120),
        author,
        category,
        priority,
        day: day || state.meta.activeDay,
        time,
        deadline: /\bby\b/i.test(chunk) && day ? day : "",
        amount: financeInfo ? financeInfo.amount : 0,
        financeType: financeInfo ? financeInfo.financeType : "expense",
        financeCategory: financeInfo ? financeInfo.financeCategory : "Other"
      };
    });
  }

  function suggestBestDay(state) {
    const weekDates = getWeekDates(state.meta.weekStart);
    const activeIdx = Math.max(0, weekDates.indexOf(state.meta.activeDay));
    const candidates = weekDates.slice(activeIdx);

    let bestDay = candidates[0] || weekDates[0];
    let lowestLoad = Infinity;

    for (const day of candidates) {
      const load = state.tasks.filter((t) => t.day === day && !t.completed).length;
      if (load < lowestLoad) {
        lowestLoad = load;
        bestDay = day;
      }
    }
    return bestDay;
  }

  /**
   * Auto-organizes unscheduled inbox tasks (and optionally gently rebalances overloaded days)
   * across Monday–Sunday with a calm max-task balance so users never feel overwhelmed.
   */
  function autoOrganizeWeek(state) {
    // Never move tasks into days that have already passed.
    const days = getWeekDates(state.meta.weekStart);
    const upcoming = days.filter((d) => d >= state.meta.activeDay);
    const weekDates = upcoming.length ? upcoming : days;
    const unscheduled = state.tasks.filter((t) => !t.day && !t.completed);
    const counts = {};
    for (const d of weekDates) {
      counts[d] = state.tasks.filter((t) => t.day === d && !t.completed).length;
    }

    const priorityRank = { high: 0, medium: 1, low: 2 };
    let movedCount = 0;

    // 1. Place unscheduled tasks on lightest eligible day (respecting deadlines)
    unscheduled
      .sort((a, b) => (priorityRank[a.priority] ?? 1) - (priorityRank[b.priority] ?? 1))
      .forEach((task) => {
        let eligible = weekDates;
        if (task.deadline) {
          const beforeDeadline = weekDates.filter((d) => d <= task.deadline);
          if (beforeDeadline.length) eligible = beforeDeadline;
        }
        let target = eligible[0];
        let minLoad = Infinity;
        for (const d of eligible) {
          if (counts[d] < minLoad) {
            minLoad = counts[d];
            target = d;
          }
        }
        task.day = target;
        counts[target] += 1;
        movedCount += 1;
      });

    // 2. If any day has > 4 open tasks and another has <= 2, gently move one low/medium task
    for (const d of weekDates) {
      while (counts[d] > 4) {
        const lightest = weekDates.reduce((best, cur) => (counts[cur] < counts[best] ? cur : best), weekDates[0]);
        if (counts[lightest] >= counts[d] - 1) break;
        const candidate = state.tasks.find(
          (t) => t.day === d && !t.completed && t.priority !== "high" && (!t.deadline || lightest <= t.deadline)
        );
        if (!candidate) break;
        candidate.day = lightest;
        counts[d] -= 1;
        counts[lightest] += 1;
        movedCount += 1;
      }
    }

    const summary = movedCount > 0
      ? `Calmly balanced ${movedCount} task${movedCount === 1 ? "" : "s"} across your week.`
      : "Your week already looks softly balanced — nothing needed moving.";

    return { movedCount, summary };
  }

  /**
   * Gentle voice recognition helper using Web Speech API (with safe fallback).
   */
  function createVoiceController({ onText, onStart, onEnd, onError }) {
    const SpeechRec = global.SpeechRecognition || global.webkitSpeechRecognition;
    if (!SpeechRec) {
      return {
        supported: false,
        start() {
          onError?.("Voice dictation isn't supported in this browser. Try Chrome, Edge, or Safari — or type freely below.");
        },
        stop() {}
      };
    }

    let recognition = null;
    let listening = false;

    return {
      supported: true,
      isListening: () => listening,
      start() {
        if (listening) {
          this.stop();
          return;
        }
        recognition = new SpeechRec();
        recognition.lang = "en-US";
        recognition.continuous = true;
        recognition.interimResults = false;

        recognition.onstart = () => {
          listening = true;
          onStart?.();
        };
        recognition.onresult = (event) => {
          let finalChunk = "";
          for (let i = event.resultIndex; i < event.results.length; i += 1) {
            if (event.results[i].isFinal) {
              finalChunk += event.results[i][0].transcript + " ";
            }
          }
          if (finalChunk.trim()) onText?.(finalChunk.trim());
        };
        recognition.onerror = (ev) => {
          listening = false;
          onEnd?.();
          onError?.(ev.error === "not-allowed"
            ? "Microphone permission was declined. You can allow it in browser settings or type your thoughts."
            : "Voice capture paused. Feel free to try again or continue typing.");
        };
        recognition.onend = () => {
          listening = false;
          onEnd?.();
        };

        try {
          recognition.start();
        } catch {
          listening = false;
          onError?.("Could not start microphone just now.");
        }
      },
      stop() {
        if (recognition && listening) {
          recognition.stop();
        }
      }
    };
  }

  function describeDayChoice(iso, activeDayISO) {
    if (iso === activeDayISO) return `${formatDayName(iso)} (Today)`;
    return `${formatDayName(iso)}, ${global.LifeSyncStore.formatShortDate(iso)}`;
  }

  global.LifeSyncAI = {
    parseBrainDump,
    autoOrganizeWeek,
    createVoiceController,
    describeDayChoice
  };
})(window);
