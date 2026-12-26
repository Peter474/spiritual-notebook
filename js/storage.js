/* ==========================================================================
   إدارة البيانات المحلية (Local-First Storage)
   كل بيانات النوتة محفوظة بأمان على جهازك بدون سيرفر
   ========================================================================== */

(function () {
  const STORAGE_KEY = "coptic_spiritual_notebook_v1";

  const CATEGORIES = {
    prayers: { id: "prayers", label: "الصلوات", order: 1 },
    readings: { id: "readings", label: "القراءات والكتب", order: 2 },
    study: { id: "study", label: "المذاكرة والأهداف", order: 3 },
    custom: { id: "custom", label: "بنود إضافية", order: 4 }
  };

  const PRESET_HABITS = [
    { name: "صلاة الثالثة", subtitle: "الأجبية", category: "prayers" },
    { name: "صلاة السادسة", subtitle: "الأجبية", category: "prayers" },
    { name: "صلاة التاسعة", subtitle: "الأجبية", category: "prayers" },
    { name: "نصف الليل", subtitle: "الأجبية", category: "prayers" },
    { name: "القداس الإلهي", subtitle: "حضور وتناول", category: "prayers" },
    { name: "تسبحة أو ترانيم", subtitle: "تسبيح", category: "prayers" },
    { name: "كتاب روحي تاني", subtitle: "10 صفحات", category: "readings" },
    { name: "مزمور / حفظ آية", subtitle: "تأمل يومي", category: "readings" },
    { name: "مذاكرة", subtitle: "جلسة تركيز", category: "study" },
    { name: "مراجعة محاضرة", subtitle: "دراسة", category: "study" }
  ];

  function toDateKey(date) {
    const d = new Date(date.getFullYear(), date.getMonth(), date.getDate());
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, "0");
    const day = String(d.getDate()).padStart(2, "0");
    return `${y}-${m}-${day}`;
  }

  function parseDateKey(key) {
    const [y, m, d] = key.split("-").map(Number);
    return new Date(y, m - 1, d);
  }

  function addDays(date, days) {
    const d = new Date(date.getFullYear(), date.getMonth(), date.getDate());
    d.setDate(d.getDate() + days);
    return d;
  }

  function getWeekStart(date, weekStartsOn = 0) {
    // weekStartsOn: 0 = Sunday (الأحد - الافتراضي القبطي), 6 = Saturday, 1 = Monday
    const d = new Date(date.getFullYear(), date.getMonth(), date.getDate());
    const diff = (d.getDay() - weekStartsOn + 7) % 7;
    d.setDate(d.getDate() - diff);
    return d;
  }

  function getWeekKey(date, weekStartsOn = 0) {
    return toDateKey(getWeekStart(date, weekStartsOn));
  }

  function daysBetween(dateKeyA, dateKeyB) {
    const a = parseDateKey(dateKeyA);
    const b = parseDateKey(dateKeyB);
    return Math.round((b - a) / 86400000);
  }

  function createDefaultState() {
    const todayKey = toDateKey(new Date());
    // Default last confession left empty initially so user can set their actual date
    return {
      version: 1,
      habits: [
        { id: "h_baker", name: "باكر", subtitle: "صلاة الأجبية", category: "prayers", core: true, order: 1 },
        { id: "h_ghoroub", name: "غروب", subtitle: "صلاة الأجبية", category: "prayers", core: true, order: 2 },
        { id: "h_nom", name: "نوم", subtitle: "صلاة الأجبية", category: "prayers", core: true, order: 3 },
        { id: "h_nt", name: "عهد جديد", subtitle: "إصحاح يومي", category: "readings", core: true, order: 4 },
        { id: "h_ot", name: "عهد قديم", subtitle: "إصحاح يومي", category: "readings", core: true, order: 5 },
        { id: "h_book", name: "كتاب روحي", subtitle: "قراءة يومية", category: "readings", core: true, order: 6 }
      ],
      // checks[dateKey][habitId] = true
      checks: {},
      // weeklySacraments[weekKey] = { confessed: bool, communion: bool, communionDay: string }
      weeklySacraments: {},
      // confession tracker
      confession: {
        lastDate: null,           // "YYYY-MM-DD"
        intervalDays: 30,         // Check every month (30 days)
        fatherName: "",
        history: [],              // [{ date: "YYYY-MM-DD", note: "" }]
        prepNotes: []             // [{ id, text, done }]
      },
      // notes[dateKey] = string
      notes: {},
      settings: {
        theme: "light",           // "light" | "dark"
        weekStartsOn: 0,          // 0 = Sunday (الأحد)
        showCopticDate: true,
        deadlineEnabled: true,
        deadlineTime: "22:00",
        verseNotifEnabled: true,
        verseNotifTime: "07:30",
        confessionNotifEnabled: true,
        confessionWarnDaysBefore: 5,
        lastVerseNotifDate: null,
        lastDeadlineNotifDate: null,
        lastConfessionNotifDate: null
      },
      meta: {
        createdAt: todayKey,
        activeView: "grid"        // "grid" | "today"
      }
    };
  }

  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return createDefaultState();
      const parsed = JSON.parse(raw);
      const def = createDefaultState();
      return {
        ...def,
        ...parsed,
        confession: { ...def.confession, ...(parsed.confession || {}) },
        settings: { ...def.settings, ...(parsed.settings || {}) },
        meta: { ...def.meta, ...(parsed.meta || {}) },
        habits: Array.isArray(parsed.habits) && parsed.habits.length > 0 ? parsed.habits : def.habits,
        checks: parsed.checks || {},
        weeklySacraments: parsed.weeklySacraments || {},
        notes: parsed.notes || {}
      };
    } catch (e) {
      console.warn("Could not read state, falling back to default:", e);
      return createDefaultState();
    }
  }

  function saveState(state) {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch (e) {
      console.error("Failed to save state:", e);
    }
  }

  function exportBackup(state) {
    const payload = JSON.stringify(state, null, 2);
    const blob = new Blob([payload], { type: "application/json;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `spiritual-notebook-backup-${toDateKey(new Date())}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }

  function generateId(prefix = "id") {
    return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
  }

  window.NotebookStore = {
    STORAGE_KEY,
    CATEGORIES,
    PRESET_HABITS,
    toDateKey,
    parseDateKey,
    addDays,
    getWeekStart,
    getWeekKey,
    daysBetween,
    createDefaultState,
    loadState,
    saveState,
    exportBackup,
    generateId
  };
})();
