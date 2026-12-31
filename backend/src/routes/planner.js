const express = require("express");
const prisma = require("../db");
const { requireAuth, requireCsrf } = require("../middleware/auth");

const router = express.Router();

const ROUTINE_LIST_TYPES = ["morning", "night", "skincareAM", "skincarePM", "habits"];
const PRIORITIES = ["high", "medium", "low"];
const GOAL_TIMEFRAMES = ["yearly", "monthly", "weekly"];
const BOOK_STATUSES = ["to-read", "reading", "completed"];

function isValidDateISO(str) {
  if (typeof str !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(str)) return false;
  const [y, m, d] = str.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

router.use(requireAuth);

/* ==========================================================================
   FULL PLANNER BOOTSTRAP STATE
   ========================================================================== */

router.get("/state", async (req, res, next) => {
  try {
    const userId = req.user.id;
    const [
      preferences,
      tasks,
      plannerEntries,
      routineItems,
      routineLogs,
      goals,
      books,
      supplements,
      supplementLogs,
      wellnessLogs,
      brainDumps,
      savedNotes
    ] = await prisma.withReadRetry(
      () =>
        Promise.all([
          prisma.userPreference.findUnique({ where: { userId } }),
          prisma.task.findMany({ where: { userId }, orderBy: { createdAt: "asc" } }),
          prisma.plannerEntry.findMany({ where: { userId }, orderBy: { date: "desc" } }),
          prisma.routineItem.findMany({ where: { userId }, orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }] }),
          prisma.routineLog.findMany({ where: { userId } }),
          prisma.goal.findMany({
            where: { userId },
            include: { subtasks: { orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }] } },
            orderBy: { createdAt: "desc" }
          }),
          prisma.book.findMany({ where: { userId }, orderBy: { createdAt: "desc" } }),
          prisma.supplement.findMany({ where: { userId }, orderBy: { createdAt: "asc" } }),
          prisma.supplementLog.findMany({ where: { userId } }),
          prisma.wellnessLog.findMany({ where: { userId } }),
          prisma.brainDump.findMany({ where: { userId }, orderBy: { createdAt: "desc" } }),
          prisma.savedNote.findMany({ where: { userId }, orderBy: { createdAt: "desc" } })
        ]),
      { label: "planner.state" }
    );

    const routines = { morning: [], night: [], skincareAM: [], skincarePM: [], habits: [], logs: {} };
    for (const item of routineItems) {
      if (routines[item.listType]) {
        routines[item.listType].push({ id: item.id, label: item.label, color: item.color });
      }
    }
    for (const rl of routineLogs) {
      routines.logs[rl.date] = {
        morning: rl.morningIds,
        night: rl.nightIds,
        skincareAM: rl.skincareAmIds,
        skincarePM: rl.skincarePmIds,
        habits: rl.habitIds,
        water: rl.water,
        sleepHours: rl.sleepHours,
        bedtime: rl.bedtime,
        wakeTime: rl.wakeTime,
        sleepQuality: rl.sleepQuality,
        exercise: {
          type: rl.exerciseType,
          minutes: rl.exerciseMinutes,
          note: rl.exerciseNote
        }
      };
    }

    const supLogsMap = {};
    for (const sl of supplementLogs) {
      supLogsMap[sl.date] = sl.supplementIds;
    }

    const wellnessMap = {};
    for (const wl of wellnessLogs) {
      wellnessMap[wl.date] = {
        mood: wl.mood,
        energy: wl.energy,
        stress: wl.stress,
        symptoms: wl.symptoms,
        note: wl.note
      };
    }

    return res.json({
      meta: preferences
        ? {
            userName: preferences.userName,
            activeDay: preferences.activeDay,
            weekStart: preferences.weekStart,
            waterGoal: preferences.waterGoal,
            readingGoal2027: preferences.readingGoal2027,
            currency: preferences.currency
          }
        : {
            userName: req.user.name,
            activeDay: new Date().toISOString().slice(0, 10),
            weekStart: new Date().toISOString().slice(0, 10),
            waterGoal: 8,
            readingGoal2027: 24,
            currency: "INR"
          },
      tasks,
      plannerEntries,
      routines,
      goals,
      books,
      health: {
        supplements,
        supplementLogs: supLogsMap,
        wellnessLogs: wellnessMap
      },
      brainDumps,
      savedNotes
    });
  } catch (err) {
    return next(err);
  }
});

/* ==========================================================================
   TASKS
   ========================================================================== */

router.get("/tasks", async (req, res, next) => {
  try {
    const where = { userId: req.user.id };
    if (req.query.day !== undefined) {
      where.day = req.query.day === "null" || req.query.day === "" ? null : String(req.query.day);
    }
    if (req.query.completed !== undefined) {
      where.completed = req.query.completed === "true";
    }
    const tasks = await prisma.task.findMany({ where, orderBy: { createdAt: "asc" } });
    return res.json({ tasks });
  } catch (err) {
    return next(err);
  }
});

router.post("/tasks", requireCsrf, async (req, res, next) => {
  try {
    const title = String(req.body?.title || "").trim();
    const day = req.body?.day ? String(req.body.day) : null;
    const time = String(req.body?.time || "").slice(0, 10);
    const priority = String(req.body?.priority || "medium");
    const category = String(req.body?.category || "Personal").slice(0, 40);
    const deadline = String(req.body?.deadline || "");
    const reminder = String(req.body?.reminder || "").slice(0, 10);
    const notes = String(req.body?.notes || "").slice(0, 1000);
    const completed = Boolean(req.body?.completed);
    const rawGoalSubtaskId = req.body?.goalSubtaskId;
    let goalSubtaskId = null;

    if (rawGoalSubtaskId !== undefined && rawGoalSubtaskId !== null && rawGoalSubtaskId !== "") {
      if (typeof rawGoalSubtaskId !== "string" || !rawGoalSubtaskId.trim()) {
        return res.status(400).json({ error: "Invalid goal subgoal reference." });
      }
      const trimmedSubId = rawGoalSubtaskId.trim();
      const linkedSubtask = await prisma.goalSubtask.findFirst({
        where: { id: trimmedSubId, goal: { userId: req.user.id } },
        select: { id: true }
      });
      if (!linkedSubtask) {
        return res.status(400).json({ error: "Invalid or inaccessible goal subgoal reference." });
      }
      goalSubtaskId = linkedSubtask.id;

      const openTask = await prisma.task.findFirst({
        where: { userId: req.user.id, goalSubtaskId, completed: false }
      });
      if (openTask) return res.json({ task: openTask, duplicate: true });
    }

    if (!title || title.length > 200) {
      return res.status(400).json({ error: "Task title is required (1–200 characters)." });
    }
    if (day !== null && !isValidDateISO(day)) {
      return res.status(400).json({ error: "Invalid scheduled day (YYYY-MM-DD)." });
    }
    if (deadline && !isValidDateISO(deadline)) {
      return res.status(400).json({ error: "Invalid deadline date (YYYY-MM-DD)." });
    }
    if (!PRIORITIES.includes(priority)) {
      return res.status(400).json({ error: "Invalid priority." });
    }

    const task = await prisma.task.create({
      data: {
        userId: req.user.id,
        goalSubtaskId,
        title,
        day,
        time,
        priority,
        category,
        deadline,
        reminder,
        notes,
        completed
      }
    });
    return res.status(201).json({ task });
  } catch (err) {
    return next(err);
  }
});

router.patch("/tasks/:id", requireCsrf, async (req, res, next) => {
  try {
    const existing = await prisma.task.findFirst({
      where: { id: req.params.id, userId: req.user.id }
    });
    if (!existing) return res.status(404).json({ error: "Task not found." });

    const data = {};
    if (req.body?.title !== undefined) {
      const title = String(req.body.title).trim();
      if (!title || title.length > 200) {
        return res.status(400).json({ error: "Task title is required (1–200 characters)." });
      }
      data.title = title;
    }
    if (req.body?.day !== undefined) {
      const day = req.body.day ? String(req.body.day) : null;
      if (day !== null && !isValidDateISO(day)) {
        return res.status(400).json({ error: "Invalid scheduled day (YYYY-MM-DD)." });
      }
      data.day = day;
    }
    if (req.body?.time !== undefined) data.time = String(req.body.time).slice(0, 10);
    if (req.body?.priority !== undefined) {
      if (!PRIORITIES.includes(String(req.body.priority))) {
        return res.status(400).json({ error: "Invalid priority." });
      }
      data.priority = String(req.body.priority);
    }
    if (req.body?.category !== undefined) data.category = String(req.body.category).slice(0, 40);
    if (req.body?.deadline !== undefined) {
      const dl = String(req.body.deadline || "");
      if (dl && !isValidDateISO(dl)) {
        return res.status(400).json({ error: "Invalid deadline date." });
      }
      data.deadline = dl;
    }
    if (req.body?.reminder !== undefined) data.reminder = String(req.body.reminder).slice(0, 10);
    if (req.body?.notes !== undefined) data.notes = String(req.body.notes).slice(0, 1000);
    if (req.body?.completed !== undefined) data.completed = Boolean(req.body.completed);

    const task = await prisma.task.update({ where: { id: existing.id }, data });
    return res.json({ task });
  } catch (err) {
    return next(err);
  }
});

router.delete("/tasks/:id", requireCsrf, async (req, res, next) => {
  try {
    const existing = await prisma.task.findFirst({
      where: { id: req.params.id, userId: req.user.id }
    });
    if (!existing) return res.status(404).json({ error: "Task not found." });
    await prisma.task.delete({ where: { id: existing.id } });
    return res.json({ ok: true });
  } catch (err) {
    return next(err);
  }
});

router.post("/tasks/bulk-schedule", requireCsrf, async (req, res, next) => {
  try {
    const updates = Array.isArray(req.body?.updates) ? req.body.updates : [];
    for (const u of updates) {
      if (!u || typeof u.id !== "string") {
        return res.status(400).json({ error: "Invalid task update payload." });
      }
      if (u.day !== null && u.day !== undefined && !isValidDateISO(String(u.day))) {
        return res.status(400).json({ error: "Invalid day in bulk schedule." });
      }
    }

    await prisma.$transaction(async (tx) => {
      for (const u of updates) {
        const resUpd = await tx.task.updateMany({
          where: { id: u.id, userId: req.user.id },
          data: { day: u.day ? String(u.day) : null }
        });
        if (resUpd.count === 0) {
          const err = new Error("Task not found.");
          err.status = 404;
          throw err;
        }
      }
    });

    const tasks = await prisma.task.findMany({ where: { userId: req.user.id }, orderBy: { createdAt: "asc" } });
    return res.json({ tasks });
  } catch (err) {
    if (err.status === 404) return res.status(404).json({ error: err.message });
    return next(err);
  }
});

/* ==========================================================================
   PLANNER ENTRIES
   ========================================================================== */

router.get("/entries", async (req, res, next) => {
  try {
    const where = { userId: req.user.id };
    if (req.query.date) where.date = String(req.query.date);
    const entries = await prisma.plannerEntry.findMany({ where, orderBy: { date: "desc" } });
    return res.json({ entries });
  } catch (err) {
    return next(err);
  }
});

router.post("/entries", requireCsrf, async (req, res, next) => {
  try {
    const date = String(req.body?.date || "");
    const title = String(req.body?.title || "").trim();
    const entryType = String(req.body?.entryType || "note").slice(0, 40);
    const content = String(req.body?.content || "").slice(0, 2000);
    if (!isValidDateISO(date)) return res.status(400).json({ error: "Invalid date (YYYY-MM-DD)." });
    if (!title || title.length > 200) return res.status(400).json({ error: "Title is required." });

    const entry = await prisma.plannerEntry.create({
      data: { userId: req.user.id, date, title, entryType, content }
    });
    return res.status(201).json({ entry });
  } catch (err) {
    return next(err);
  }
});

router.patch("/entries/:id", requireCsrf, async (req, res, next) => {
  try {
    const existing = await prisma.plannerEntry.findFirst({
      where: { id: req.params.id, userId: req.user.id }
    });
    if (!existing) return res.status(404).json({ error: "Planner entry not found." });

    const data = {};
    if (req.body?.date !== undefined) {
      if (!isValidDateISO(String(req.body.date))) return res.status(400).json({ error: "Invalid date." });
      data.date = String(req.body.date);
    }
    if (req.body?.title !== undefined) {
      const title = String(req.body.title).trim();
      if (!title || title.length > 200) return res.status(400).json({ error: "Title is required." });
      data.title = title;
    }
    if (req.body?.content !== undefined) data.content = String(req.body.content).slice(0, 2000);

    const entry = await prisma.plannerEntry.update({ where: { id: existing.id }, data });
    return res.json({ entry });
  } catch (err) {
    return next(err);
  }
});

router.delete("/entries/:id", requireCsrf, async (req, res, next) => {
  try {
    const existing = await prisma.plannerEntry.findFirst({
      where: { id: req.params.id, userId: req.user.id }
    });
    if (!existing) return res.status(404).json({ error: "Planner entry not found." });
    await prisma.plannerEntry.delete({ where: { id: existing.id } });
    return res.json({ ok: true });
  } catch (err) {
    return next(err);
  }
});

/* ==========================================================================
   ROUTINES & ROUTINE LOGS
   ========================================================================== */

router.get("/routines", async (req, res, next) => {
  try {
    const [items, logs] = await Promise.all([
      prisma.routineItem.findMany({ where: { userId: req.user.id }, orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }] }),
      prisma.routineLog.findMany({ where: { userId: req.user.id } })
    ]);
    return res.json({ items, logs });
  } catch (err) {
    return next(err);
  }
});

router.post("/routines/items", requireCsrf, async (req, res, next) => {
  try {
    const listType = String(req.body?.listType || "");
    const label = String(req.body?.label || "").trim();
    const rawColor = String(req.body?.color || "#b87880").trim();
    const color = /^#[0-9a-fA-F]{3,8}$/.test(rawColor) ? rawColor : "#b87880";
    if (!ROUTINE_LIST_TYPES.includes(listType)) {
      return res.status(400).json({ error: "Invalid routine list type." });
    }
    if (!label || label.length > 160) {
      return res.status(400).json({ error: "Routine label is required (1–160 characters)." });
    }
    const item = await prisma.routineItem.create({
      data: { userId: req.user.id, listType, label, color }
    });
    return res.status(201).json({ item });
  } catch (err) {
    return next(err);
  }
});

router.delete("/routines/items/:id", requireCsrf, async (req, res, next) => {
  try {
    const existing = await prisma.routineItem.findFirst({
      where: { id: req.params.id, userId: req.user.id }
    });
    if (!existing) return res.status(404).json({ error: "Routine item not found." });
    await prisma.routineItem.delete({ where: { id: existing.id } });
    return res.json({ ok: true });
  } catch (err) {
    return next(err);
  }
});

router.put("/routines/logs/:date", requireCsrf, async (req, res, next) => {
  try {
    const date = req.params.date;
    if (!isValidDateISO(date)) {
      return res.status(400).json({ error: "Invalid date (YYYY-MM-DD)." });
    }

    const toStrArr = (v) => (Array.isArray(v) ? v.map(String).slice(0, 100) : []);
    const water = Math.max(0, Math.min(30, Math.round(Number(req.body?.water ?? 0))));
    const sleepHours = Math.max(0, Math.min(24, Number(req.body?.sleepHours ?? 7.5)));
    const bedtime = String(req.body?.bedtime || "23:00").slice(0, 10);
    const wakeTime = String(req.body?.wakeTime || "06:30").slice(0, 10);
    const sleepQuality = Math.max(0, Math.min(5, Math.round(Number(req.body?.sleepQuality ?? 0))));
    const exerciseType = String(req.body?.exercise?.type || "").slice(0, 40);
    const exerciseMinutes = Math.max(0, Math.min(600, Math.round(Number(req.body?.exercise?.minutes ?? 0))));
    const exerciseNote = String(req.body?.exercise?.note || "").slice(0, 300);

    const payload = {
      morningIds: toStrArr(req.body?.morning),
      nightIds: toStrArr(req.body?.night),
      skincareAmIds: toStrArr(req.body?.skincareAM),
      skincarePmIds: toStrArr(req.body?.skincarePM),
      habitIds: toStrArr(req.body?.habits),
      water,
      sleepHours,
      bedtime,
      wakeTime,
      sleepQuality,
      exerciseType,
      exerciseMinutes,
      exerciseNote
    };

    const log = await prisma.routineLog.upsert({
      where: { userId_date: { userId: req.user.id, date } },
      update: payload,
      create: { userId: req.user.id, date, ...payload }
    });

    return res.json({ log });
  } catch (err) {
    return next(err);
  }
});

/* ==========================================================================
   GOALS & SUBTASKS
   ========================================================================== */

router.get("/goals", async (req, res, next) => {
  try {
    const goals = await prisma.goal.findMany({
      where: { userId: req.user.id },
      include: { subtasks: { orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }] } },
      orderBy: { createdAt: "desc" }
    });
    return res.json({ goals });
  } catch (err) {
    return next(err);
  }
});

router.post("/goals", requireCsrf, async (req, res, next) => {
  try {
    const title = String(req.body?.title || "").trim();
    const timeframe = String(req.body?.timeframe || "monthly");
    const area = String(req.body?.area || "Personal").slice(0, 40);
    const targetDate = String(req.body?.targetDate || "");
    const why = String(req.body?.why || "").slice(0, 500);
    const subtasks = Array.isArray(req.body?.subtasks) ? req.body.subtasks : [];

    if (!title || title.length > 200) return res.status(400).json({ error: "Goal title is required." });
    if (!GOAL_TIMEFRAMES.includes(timeframe)) return res.status(400).json({ error: "Invalid goal timeframe." });
    if (targetDate && !isValidDateISO(targetDate)) return res.status(400).json({ error: "Invalid target date." });

    const goal = await prisma.goal.create({
      data: {
        userId: req.user.id,
        title,
        timeframe,
        area,
        targetDate,
        why,
        subtasks: {
          create: subtasks
            .filter((s) => s && String(s.title || "").trim())
            .map((s, idx) => ({
              title: String(s.title).trim().slice(0, 200),
              done: Boolean(s.done),
              sortOrder: idx
            }))
        }
      },
      include: { subtasks: { orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }] } }
    });

    return res.status(201).json({ goal });
  } catch (err) {
    return next(err);
  }
});

router.patch("/goals/:id", requireCsrf, async (req, res, next) => {
  try {
    const existing = await prisma.goal.findFirst({
      where: { id: req.params.id, userId: req.user.id }
    });
    if (!existing) return res.status(404).json({ error: "Goal not found." });

    const data = {};
    if (req.body?.title !== undefined) {
      const title = String(req.body.title).trim();
      if (!title || title.length > 200) return res.status(400).json({ error: "Goal title is required." });
      data.title = title;
    }
    if (req.body?.timeframe !== undefined) {
      if (!GOAL_TIMEFRAMES.includes(String(req.body.timeframe))) return res.status(400).json({ error: "Invalid timeframe." });
      data.timeframe = String(req.body.timeframe);
    }
    if (req.body?.area !== undefined) data.area = String(req.body.area).slice(0, 40);
    if (req.body?.targetDate !== undefined) {
      const td = String(req.body.targetDate || "");
      if (td && !isValidDateISO(td)) return res.status(400).json({ error: "Invalid target date." });
      data.targetDate = td;
    }
    if (req.body?.why !== undefined) data.why = String(req.body.why).slice(0, 500);

    const goal = await prisma.goal.update({
      where: { id: existing.id },
      data,
      include: { subtasks: { orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }] } }
    });
    return res.json({ goal });
  } catch (err) {
    return next(err);
  }
});

router.delete("/goals/:id", requireCsrf, async (req, res, next) => {
  try {
    const existing = await prisma.goal.findFirst({
      where: { id: req.params.id, userId: req.user.id }
    });
    if (!existing) return res.status(404).json({ error: "Goal not found." });
    await prisma.goal.delete({ where: { id: existing.id } });
    return res.json({ ok: true });
  } catch (err) {
    return next(err);
  }
});

router.post("/goals/:id/subtasks", requireCsrf, async (req, res, next) => {
  try {
    const goal = await prisma.goal.findFirst({
      where: { id: req.params.id, userId: req.user.id }
    });
    if (!goal) return res.status(404).json({ error: "Goal not found." });

    const title = String(req.body?.title || "").trim();
    if (!title || title.length > 200) return res.status(400).json({ error: "Subtask title is required." });

    const subtask = await prisma.goalSubtask.create({
      data: { goalId: goal.id, title, done: Boolean(req.body?.done) }
    });
    return res.status(201).json({ subtask });
  } catch (err) {
    return next(err);
  }
});

router.patch("/goals/:id/subtasks/:subId", requireCsrf, async (req, res, next) => {
  try {
    const goal = await prisma.goal.findFirst({
      where: { id: req.params.id, userId: req.user.id }
    });
    if (!goal) return res.status(404).json({ error: "Goal not found." });

    const existing = await prisma.goalSubtask.findFirst({
      where: { id: req.params.subId, goalId: goal.id }
    });
    if (!existing) return res.status(404).json({ error: "Subtask not found." });

    const data = {};
    if (req.body?.title !== undefined) {
      const title = String(req.body.title).trim();
      if (!title || title.length > 200) return res.status(400).json({ error: "Subtask title is required." });
      data.title = title;
    }
    if (req.body?.done !== undefined) data.done = Boolean(req.body.done);

    const subtask = await prisma.goalSubtask.update({ where: { id: existing.id }, data });
    return res.json({ subtask });
  } catch (err) {
    return next(err);
  }
});

router.delete("/goals/:id/subtasks/:subId", requireCsrf, async (req, res, next) => {
  try {
    const goal = await prisma.goal.findFirst({
      where: { id: req.params.id, userId: req.user.id }
    });
    if (!goal) return res.status(404).json({ error: "Goal not found." });

    const existing = await prisma.goalSubtask.findFirst({
      where: { id: req.params.subId, goalId: goal.id }
    });
    if (!existing) return res.status(404).json({ error: "Subtask not found." });

    await prisma.goalSubtask.delete({ where: { id: existing.id } });
    return res.json({ ok: true });
  } catch (err) {
    return next(err);
  }
});

/* ==========================================================================
   BOOKS
   ========================================================================== */

router.get("/books", async (req, res, next) => {
  try {
    const books = await prisma.book.findMany({ where: { userId: req.user.id }, orderBy: { createdAt: "desc" } });
    return res.json({ books });
  } catch (err) {
    return next(err);
  }
});

router.post("/books", requireCsrf, async (req, res, next) => {
  try {
    const title = String(req.body?.title || "").trim();
    const author = String(req.body?.author || "").trim().slice(0, 120);
    const genre = String(req.body?.genre || "").trim().slice(0, 60);
    const status = String(req.body?.status || "to-read");
    const totalPages = Math.max(1, Math.min(10000, Math.round(Number(req.body?.totalPages) || 280)));
    let currentPage = Math.max(0, Math.min(totalPages, Math.round(Number(req.body?.currentPage) || 0)));
    if (status === "completed") currentPage = totalPages;
    const rating = Math.max(0, Math.min(5, Math.round(Number(req.body?.rating) || 0)));
    const rawCover = String(req.body?.cover || "").trim().slice(0, 200);
    const cover = /^linear-gradient\(155deg,\s*#[0-9a-fA-F]{6},\s*#[0-9a-fA-F]{6}\)$/.test(rawCover) ? rawCover : "";
    const notes = String(req.body?.notes || "").slice(0, 2000);
    const completedDate = String(req.body?.completedDate || "");

    if (!title || title.length > 200) return res.status(400).json({ error: "Book title is required." });
    if (!BOOK_STATUSES.includes(status)) return res.status(400).json({ error: "Invalid book status." });
    if (completedDate && !isValidDateISO(completedDate)) return res.status(400).json({ error: "Invalid completed date." });

    const book = await prisma.book.create({
      data: {
        userId: req.user.id,
        title,
        author,
        genre,
        status,
        totalPages,
        currentPage,
        rating,
        cover,
        notes,
        completedDate
      }
    });
    return res.status(201).json({ book });
  } catch (err) {
    return next(err);
  }
});

router.patch("/books/:id", requireCsrf, async (req, res, next) => {
  try {
    const existing = await prisma.book.findFirst({
      where: { id: req.params.id, userId: req.user.id }
    });
    if (!existing) return res.status(404).json({ error: "Book not found." });

    const data = {};
    if (req.body?.title !== undefined) {
      const title = String(req.body.title).trim();
      if (!title || title.length > 200) return res.status(400).json({ error: "Book title is required." });
      data.title = title;
    }
    if (req.body?.author !== undefined) data.author = String(req.body.author).trim().slice(0, 120);
    if (req.body?.genre !== undefined) data.genre = String(req.body.genre).trim().slice(0, 60);
    if (req.body?.status !== undefined) {
      if (!BOOK_STATUSES.includes(String(req.body.status))) return res.status(400).json({ error: "Invalid book status." });
      data.status = String(req.body.status);
    }
    const totalPages = req.body?.totalPages !== undefined
      ? Math.max(1, Math.min(10000, Math.round(Number(req.body.totalPages) || 250)))
      : existing.totalPages;
    if (req.body?.totalPages !== undefined) data.totalPages = totalPages;
    if (req.body?.currentPage !== undefined) {
      data.currentPage = Math.max(0, Math.min(totalPages, Math.round(Number(req.body.currentPage) || 0)));
    }
    if (data.status === "completed") data.currentPage = totalPages;
    if (req.body?.rating !== undefined) data.rating = Math.max(0, Math.min(5, Math.round(Number(req.body.rating) || 0)));
    if (req.body?.notes !== undefined) data.notes = String(req.body.notes).slice(0, 2000);
    if (req.body?.completedDate !== undefined) {
      const cd = String(req.body.completedDate || "");
      if (cd && !isValidDateISO(cd)) return res.status(400).json({ error: "Invalid completed date." });
      data.completedDate = cd;
    }

    const book = await prisma.book.update({ where: { id: existing.id }, data });
    return res.json({ book });
  } catch (err) {
    return next(err);
  }
});

router.delete("/books/:id", requireCsrf, async (req, res, next) => {
  try {
    const existing = await prisma.book.findFirst({
      where: { id: req.params.id, userId: req.user.id }
    });
    if (!existing) return res.status(404).json({ error: "Book not found." });
    await prisma.book.delete({ where: { id: existing.id } });
    return res.json({ ok: true });
  } catch (err) {
    return next(err);
  }
});

/* ==========================================================================
   SUPPLEMENTS & WELLNESS LOGS (NO MENSTRUAL CYCLE DATA)
   ========================================================================== */

router.get("/supplements", async (req, res, next) => {
  try {
    const [supplements, logs] = await Promise.all([
      prisma.supplement.findMany({ where: { userId: req.user.id }, orderBy: { createdAt: "asc" } }),
      prisma.supplementLog.findMany({ where: { userId: req.user.id } })
    ]);
    return res.json({ supplements, logs });
  } catch (err) {
    return next(err);
  }
});

router.post("/supplements", requireCsrf, async (req, res, next) => {
  try {
    const name = String(req.body?.name || "").trim();
    const dosage = String(req.body?.dosage || "Daily").trim().slice(0, 60);
    const timing = String(req.body?.timing || "Morning").slice(0, 40);
    const time = String(req.body?.time || "08:00").slice(0, 10);
    if (!name || name.length > 120) return res.status(400).json({ error: "Supplement name is required." });

    const supplement = await prisma.supplement.create({
      data: { userId: req.user.id, name, dosage, timing, time }
    });
    return res.status(201).json({ supplement });
  } catch (err) {
    return next(err);
  }
});

router.delete("/supplements/:id", requireCsrf, async (req, res, next) => {
  try {
    const existing = await prisma.supplement.findFirst({
      where: { id: req.params.id, userId: req.user.id }
    });
    if (!existing) return res.status(404).json({ error: "Supplement not found." });
    await prisma.supplement.delete({ where: { id: existing.id } });
    return res.json({ ok: true });
  } catch (err) {
    return next(err);
  }
});

router.put("/supplements/logs/:date", requireCsrf, async (req, res, next) => {
  try {
    const date = req.params.date;
    if (!isValidDateISO(date)) return res.status(400).json({ error: "Invalid date (YYYY-MM-DD)." });
    const supplementIds = Array.isArray(req.body?.supplementIds) ? req.body.supplementIds.map(String).slice(0, 100) : [];

    const log = await prisma.supplementLog.upsert({
      where: { userId_date: { userId: req.user.id, date } },
      update: { supplementIds },
      create: { userId: req.user.id, date, supplementIds }
    });
    return res.json({ log });
  } catch (err) {
    return next(err);
  }
});

router.put("/wellness/:date", requireCsrf, async (req, res, next) => {
  try {
    const date = req.params.date;
    if (!isValidDateISO(date)) return res.status(400).json({ error: "Invalid date (YYYY-MM-DD)." });

    const mood = String(req.body?.mood || "").slice(0, 40);
    const energy = Math.max(1, Math.min(5, Math.round(Number(req.body?.energy ?? 3))));
    const stress = Math.max(1, Math.min(5, Math.round(Number(req.body?.stress ?? 2))));
    const symptoms = Array.isArray(req.body?.symptoms) ? req.body.symptoms.map(String).slice(0, 30) : [];
    const note = String(req.body?.note || "").slice(0, 1000);

    const log = await prisma.wellnessLog.upsert({
      where: { userId_date: { userId: req.user.id, date } },
      update: { mood, energy, stress, symptoms, note },
      create: { userId: req.user.id, date, mood, energy, stress, symptoms, note }
    });
    return res.json({ log });
  } catch (err) {
    return next(err);
  }
});

/* ==========================================================================
   BRAIN DUMPS & SAVED NOTES
   ========================================================================== */

router.get("/brain-dumps", async (req, res, next) => {
  try {
    const brainDumps = await prisma.brainDump.findMany({
      where: { userId: req.user.id },
      orderBy: { createdAt: "desc" }
    });
    return res.json({ brainDumps });
  } catch (err) {
    return next(err);
  }
});

router.post("/brain-dumps", requireCsrf, async (req, res, next) => {
  try {
    const raw = String(req.body?.raw || "").trim();
    const date = String(req.body?.date || new Date().toISOString().slice(0, 10));
    const itemCount = Math.max(0, Math.round(Number(req.body?.itemCount || 0)));

    if (!raw || raw.length > 5000) return res.status(400).json({ error: "Brain dump text is required." });
    if (!isValidDateISO(date)) return res.status(400).json({ error: "Invalid date (YYYY-MM-DD)." });

    const brainDump = await prisma.brainDump.create({
      data: { userId: req.user.id, raw, date, itemCount }
    });
    return res.status(201).json({ brainDump });
  } catch (err) {
    return next(err);
  }
});

router.delete("/brain-dumps/:id", requireCsrf, async (req, res, next) => {
  try {
    const existing = await prisma.brainDump.findFirst({
      where: { id: req.params.id, userId: req.user.id }
    });
    if (!existing) return res.status(404).json({ error: "Brain dump not found." });
    await prisma.brainDump.delete({ where: { id: existing.id } });
    return res.json({ ok: true });
  } catch (err) {
    return next(err);
  }
});

router.get("/notes", async (req, res, next) => {
  try {
    const savedNotes = await prisma.savedNote.findMany({
      where: { userId: req.user.id },
      orderBy: { createdAt: "desc" }
    });
    return res.json({ savedNotes });
  } catch (err) {
    return next(err);
  }
});

router.post("/notes", requireCsrf, async (req, res, next) => {
  try {
    const text = String(req.body?.text || "").trim();
    const category = String(req.body?.category || "Idea").slice(0, 40);
    const date = String(req.body?.date || new Date().toISOString().slice(0, 10));

    if (!text || text.length > 1000) return res.status(400).json({ error: "Note text is required." });
    if (!isValidDateISO(date)) return res.status(400).json({ error: "Invalid date (YYYY-MM-DD)." });

    const savedNote = await prisma.savedNote.create({
      data: { userId: req.user.id, text, category, date }
    });
    return res.status(201).json({ savedNote });
  } catch (err) {
    return next(err);
  }
});

router.delete("/notes/:id", requireCsrf, async (req, res, next) => {
  try {
    const existing = await prisma.savedNote.findFirst({
      where: { id: req.params.id, userId: req.user.id }
    });
    if (!existing) return res.status(404).json({ error: "Note not found." });
    await prisma.savedNote.delete({ where: { id: existing.id } });
    return res.json({ ok: true });
  } catch (err) {
    return next(err);
  }
});

/* ==========================================================================
   SAFE LEGACY LOCALSTORAGE MIGRATION (NO MENSTRUAL DATA)
   ========================================================================== */

router.post("/import-legacy", requireCsrf, async (req, res, next) => {
  try {
    const userId = req.user.id;
    const body = req.body || {};

    if (body.ambiguous && !body.confirmAmbiguous) {
      return res.status(400).json({ error: "Explicit confirmation is required to import ambiguous records." });
    }

    const amb = body.confirmAmbiguous && body.ambiguous && typeof body.ambiguous === "object"
      ? body.ambiguous
      : null;

    const combine = (a, b) => [...(Array.isArray(a) ? a : []), ...(Array.isArray(b) ? b : [])];
    const combineObj = (a, b) => ({ ...(a && typeof a === "object" ? a : {}), ...(b && typeof b === "object" ? b : {}) });

    const tasksIn = combine(body.tasks, amb?.tasks);
    const notesIn = combine(body.savedNotes, amb?.savedNotes);
    const dumpsIn = combine(body.brainDumps, amb?.brainDumps);
    const goalsIn = combine(body.goals, amb?.goals);
    const booksIn = combine(body.books, amb?.books);
    const supsIn = combine(body.supplements, amb?.supplements);
    const finTxIn = combine(body.finance?.transactions, amb?.finance?.transactions);
    const finSavIn = combine(body.finance?.savingsGoals, amb?.finance?.savingsGoals);
    const finBillIn = combine(body.finance?.bills, amb?.finance?.bills);
    const routineLogsIn = combineObj(body.routines?.logs, amb?.routines?.logs);
    const wellnessLogsIn = combineObj(body.wellnessLogs, amb?.wellnessLogs);

    const counts = {
      tasks: 0,
      savedNotes: 0,
      brainDumps: 0,
      routineItems: 0,
      routineLogs: 0,
      goals: 0,
      books: 0,
      supplements: 0,
      wellnessLogs: 0,
      transactions: 0,
      savingsGoals: 0,
      bills: 0,
      skipped: 0
    };

    await prisma.$transaction(async (tx) => {
      for (const t of tasksIn) {
        const title = String(t?.title || "").trim().slice(0, 200);
        if (!title) continue;
        const day = t?.day && isValidDateISO(String(t.day)) ? String(t.day) : null;
        const category = String(t?.category || "Personal").slice(0, 40);
        const dup = await tx.task.findFirst({ where: { userId, title, day, category } });
        if (dup) { counts.skipped += 1; continue; }
        const deadline = t?.deadline && isValidDateISO(String(t.deadline)) ? String(t.deadline) : "";
        await tx.task.create({
          data: {
            userId,
            title,
            day,
            time: String(t?.time || "").slice(0, 10),
            priority: PRIORITIES.includes(String(t?.priority)) ? String(t.priority) : "medium",
            category,
            deadline,
            reminder: String(t?.reminder || "").slice(0, 10),
            notes: String(t?.notes || "").slice(0, 1000),
            completed: Boolean(t?.completed)
          }
        });
        counts.tasks += 1;
      }

      for (const n of notesIn) {
        const text = String(n?.text || "").trim().slice(0, 1000);
        if (!text) continue;
        const date = isValidDateISO(String(n?.date)) ? String(n.date) : new Date().toISOString().slice(0, 10);
        const category = String(n?.category || "Idea").slice(0, 40);
        const dup = await tx.savedNote.findFirst({ where: { userId, text, date } });
        if (dup) { counts.skipped += 1; continue; }
        await tx.savedNote.create({ data: { userId, text, category, date } });
        counts.savedNotes += 1;
      }

      for (const d of dumpsIn) {
        const raw = String(d?.raw || "").trim().slice(0, 5000);
        if (!raw) continue;
        const date = isValidDateISO(String(d?.date)) ? String(d.date) : new Date().toISOString().slice(0, 10);
        const dup = await tx.brainDump.findFirst({ where: { userId, raw, date } });
        if (dup) { counts.skipped += 1; continue; }
        await tx.brainDump.create({
          data: { userId, raw, date, itemCount: Math.max(0, Math.round(Number(d?.itemCount) || 0)) }
        });
        counts.brainDumps += 1;
      }

      const routineIdMap = new Map();
      for (const listType of ROUTINE_LIST_TYPES) {
        const arr = combine(body.routines?.[listType], amb?.routines?.[listType]);
        for (const item of arr) {
          const label = String(item?.label || "").trim().slice(0, 160);
          if (!label) continue;
          const dup = await tx.routineItem.findFirst({ where: { userId, listType, label } });
          if (dup) {
            if (item?.id) routineIdMap.set(String(item.id), dup.id);
            counts.skipped += 1;
            continue;
          }
          const created = await tx.routineItem.create({
            data: { userId, listType, label, color: String(item?.color || "#b87880").slice(0, 20) }
          });
          if (item?.id) routineIdMap.set(String(item.id), created.id);
          counts.routineItems += 1;
        }
      }

      const mapIds = (arr) => (Array.isArray(arr) ? arr.map((id) => routineIdMap.get(String(id)) || String(id)) : []);
      for (const [date, log] of Object.entries(routineLogsIn)) {
        if (!isValidDateISO(date) || !log || typeof log !== "object") continue;
        const existingLog = await tx.routineLog.findUnique({ where: { userId_date: { userId, date } } });
        if (existingLog) { counts.skipped += 1; continue; }
        await tx.routineLog.create({
          data: {
            userId,
            date,
            morningIds: mapIds(log.morning),
            nightIds: mapIds(log.night),
            skincareAmIds: mapIds(log.skincareAM),
            skincarePmIds: mapIds(log.skincarePM),
            habitIds: mapIds(log.habits),
            water: Math.max(0, Math.min(30, Math.round(Number(log.water || 0)))),
            sleepHours: Math.max(0, Math.min(24, Number(log.sleepHours || 7.5))),
            bedtime: String(log.bedtime || "23:00").slice(0, 10),
            wakeTime: String(log.wakeTime || "06:30").slice(0, 10),
            sleepQuality: Math.max(0, Math.min(5, Math.round(Number(log.sleepQuality || 0)))),
            exerciseType: String(log.exercise?.type || "").slice(0, 40),
            exerciseMinutes: Math.max(0, Math.min(600, Math.round(Number(log.exercise?.minutes || 0)))),
            exerciseNote: String(log.exercise?.note || "").slice(0, 300)
          }
        });
        counts.routineLogs += 1;
      }

      for (const g of goalsIn) {
        const title = String(g?.title || "").trim().slice(0, 200);
        if (!title) continue;
        const timeframe = GOAL_TIMEFRAMES.includes(String(g?.timeframe)) ? String(g.timeframe) : "monthly";
        const dup = await tx.goal.findFirst({ where: { userId, title, timeframe } });
        if (dup) { counts.skipped += 1; continue; }
        const subtasks = Array.isArray(g.subtasks)
          ? g.subtasks.filter((s) => s && String(s.title || "").trim()).map((s, idx) => ({
              title: String(s.title).trim().slice(0, 200),
              done: Boolean(s.done),
              sortOrder: idx
            }))
          : [];
        await tx.goal.create({
          data: {
            userId,
            title,
            timeframe,
            area: String(g?.area || "Personal").slice(0, 40),
            targetDate: g?.targetDate && isValidDateISO(String(g.targetDate)) ? String(g.targetDate) : "",
            why: String(g?.why || "").slice(0, 500),
            subtasks: { create: subtasks }
          }
        });
        counts.goals += 1;
      }

      for (const b of booksIn) {
        const title = String(b?.title || "").trim().slice(0, 200);
        if (!title) continue;
        const author = String(b?.author || "").trim().slice(0, 120);
        const dup = await tx.book.findFirst({ where: { userId, title, author } });
        if (dup) { counts.skipped += 1; continue; }
        const totalPages = Math.max(1, Math.min(10000, Math.round(Number(b?.totalPages) || 280)));
        await tx.book.create({
          data: {
            userId,
            title,
            author,
            genre: String(b?.genre || "").trim().slice(0, 60),
            status: BOOK_STATUSES.includes(String(b?.status)) ? String(b.status) : "to-read",
            totalPages,
            currentPage: Math.max(0, Math.min(totalPages, Math.round(Number(b?.currentPage) || 0))),
            rating: Math.max(0, Math.min(5, Math.round(Number(b?.rating) || 0))),
            cover: String(b?.cover || "").slice(0, 200),
            notes: String(b?.notes || "").slice(0, 2000),
            completedDate: b?.completedDate && isValidDateISO(String(b.completedDate)) ? String(b.completedDate) : ""
          }
        });
        counts.books += 1;
      }

      const supIdMap = new Map();
      for (const s of supsIn) {
        const name = String(s?.name || "").trim().slice(0, 120);
        if (!name) continue;
        const timing = String(s?.timing || "Morning").slice(0, 40);
        const dup = await tx.supplement.findFirst({ where: { userId, name, timing } });
        if (dup) {
          if (s?.id) supIdMap.set(String(s.id), dup.id);
          counts.skipped += 1;
          continue;
        }
        const created = await tx.supplement.create({
          data: {
            userId,
            name,
            dosage: String(s?.dosage || "Daily").trim().slice(0, 60),
            timing,
            time: String(s?.time || "08:00").slice(0, 10)
          }
        });
        if (s?.id) supIdMap.set(String(s.id), created.id);
        counts.supplements += 1;
      }

      for (const [date, w] of Object.entries(wellnessLogsIn)) {
        if (!isValidDateISO(date) || !w || typeof w !== "object") continue;
        const existingW = await tx.wellnessLog.findUnique({ where: { userId_date: { userId, date } } });
        if (existingW) { counts.skipped += 1; continue; }
        await tx.wellnessLog.create({
          data: {
            userId,
            date,
            mood: String(w.mood || "").slice(0, 40),
            energy: Math.max(1, Math.min(5, Math.round(Number(w.energy || 3)))),
            stress: Math.max(1, Math.min(5, Math.round(Number(w.stress || 2)))),
            symptoms: Array.isArray(w.symptoms) ? w.symptoms.map(String).slice(0, 30) : [],
            note: String(w.note || "").slice(0, 1000)
          }
        });
        counts.wellnessLogs += 1;
      }

      for (const ftx of finTxIn) {
        const title = String(ftx?.title || "").trim().slice(0, 160);
        const amt = Number(ftx?.amount);
        const date = String(ftx?.date || "");
        if (!title || !Number.isFinite(amt) || amt <= 0 || !isValidDateISO(date)) continue;
        const type = ftx?.type === "income" ? "income" : "expense";
        const amount = Math.round(amt * 100) / 100;
        const dup = await tx.financialTransaction.findFirst({ where: { userId, title, type, amount, date } });
        if (dup) { counts.skipped += 1; continue; }
        await tx.financialTransaction.create({
          data: {
            userId,
            title,
            type,
            amount,
            category: String(ftx?.category || "Other").slice(0, 60),
            date,
            method: String(ftx?.method || "Card").slice(0, 20),
            recurring: Boolean(ftx?.recurring),
            note: String(ftx?.note || "").slice(0, 500)
          }
        });
        counts.transactions += 1;
      }

      for (const sg of finSavIn) {
        const title = String(sg?.title || "").trim().slice(0, 140);
        const target = Number(sg?.target);
        const saved = Math.max(0, Number(sg?.saved || 0));
        if (!title || !Number.isFinite(target) || target <= 0) continue;
        const targetAmt = Math.round(target * 100) / 100;
        const dup = await tx.savingsGoal.findFirst({ where: { userId, title, target: targetAmt } });
        if (dup) { counts.skipped += 1; continue; }
        const createdGoal = await tx.savingsGoal.create({
          data: {
            userId,
            title,
            target: targetAmt,
            targetDate: sg?.targetDate && isValidDateISO(String(sg.targetDate)) ? String(sg.targetDate) : "",
            note: String(sg?.note || "").slice(0, 500)
          }
        });
        if (saved > 0) {
          await tx.savingsContribution.create({
            data: {
              goalId: createdGoal.id,
              userId,
              amount: Math.round(saved * 100) / 100,
              date: new Date().toISOString().slice(0, 10),
              note: "Imported from local storage"
            }
          });
        }
        counts.savingsGoals += 1;
      }

      for (const bl of finBillIn) {
        const title = String(bl?.title || "").trim().slice(0, 140);
        const amount = Number(bl?.amount);
        if (!title || !Number.isFinite(amount) || amount < 0) continue;
        const dueDay = Math.max(1, Math.min(31, Math.round(Number(bl?.dueDay) || 15)));
        const dup = await tx.bill.findFirst({ where: { userId, title, dueDay } });
        if (dup) { counts.skipped += 1; continue; }
        await tx.bill.create({
          data: {
            userId,
            title,
            amount: Math.round(amount * 100) / 100,
            dueDay,
            paidMonths: Array.isArray(bl?.paidMonths) ? bl.paidMonths.filter((m) => /^\d{4}-\d{2}$/.test(String(m))) : []
          }
        });
        counts.bills += 1;
      }
    });

    return res.json({ ok: true, counts });
  } catch (err) {
    return next(err);
  }
});

module.exports = router;
