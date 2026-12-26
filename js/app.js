/* ==========================================================================
   نوتتي الروحية — Main Application Controller
   ========================================================================== */

(function () {
  const Store = window.NotebookStore;
  const Notif = window.NotebookNotifications;

  const DAY_SHORT = ["ح", "ن", "ث", "ر", "خ", "ج", "س"];
  const DAY_FULL = ["الأحد", "الإثنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة", "السبت"];

  const CHECK_SVG = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"></polyline></svg>`;

  let state = Store.loadState();
  let weekOffset = 0;            // 0 = current week, -1 = previous, +1 = next
  let selectedDayKey = Store.toDateKey(new Date());
  let verseOffset = 0;
  let deferredInstallPrompt = null;
  let noteSaveTimer = null;

  // Helpers
  const $ = (id) => document.getElementById(id);

  function save() {
    Store.saveState(state);
  }

  let toastTimer = null;
  function showToast(msg) {
    const el = $("toast");
    if (!el) return;
    el.textContent = msg;
    el.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove("show"), 2600);
  }

  function escapeHtml(str) {
    return String(str || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function formatGregorianShort(date) {
    return date.toLocaleDateString("ar-EG", { day: "numeric", month: "short" });
  }

  function formatGregorianLong(date) {
    return date.toLocaleDateString("ar-EG", {
      weekday: "long",
      day: "numeric",
      month: "long"
    });
  }

  function formatDateKeyReadable(key) {
    if (!key) return "غير محدد";
    const d = Store.parseDateKey(key);
    return d.toLocaleDateString("ar-EG", {
      weekday: "short",
      day: "numeric",
      month: "long",
      year: "numeric"
    });
  }

  function getDisplayedWeekDates() {
    const today = new Date();
    const start = Store.getWeekStart(today, state.settings.weekStartsOn);
    const shifted = Store.addDays(start, weekOffset * 7);
    const days = [];
    for (let i = 0; i < 7; i++) {
      days.push(Store.addDays(shifted, i));
    }
    return days;
  }

  function getCurrentWeekKey() {
    const days = getDisplayedWeekDates();
    return Store.toDateKey(days[0]);
  }

  // Theme
  function applyTheme() {
    const isDark = state.settings.theme === "dark";
    document.documentElement.setAttribute("data-theme", isDark ? "dark" : "light");
    const meta = $("metaThemeColor");
    if (meta) meta.setAttribute("content", isDark ? "#161311" : "#6E2634");
    const toggle = $("darkModeToggle");
    if (toggle) toggle.checked = isDark;
    const icon = $("themeIconSun");
    if (icon) {
      icon.innerHTML = isDark
        ? `<circle cx="12" cy="12" r="5"></circle><line x1="12" y1="1" x2="12" y2="3"></line><line x1="12" y1="21" x2="12" y2="23"></line><line x1="4.22" y1="4.22" x2="5.64" y2="5.64"></line><line x1="18.36" y1="18.36" x2="19.78" y2="19.78"></line><line x1="1" y1="12" x2="3" y2="12"></line><line x1="21" y1="12" x2="23" y2="12"></line><line x1="4.22" y1="19.78" x2="5.64" y2="18.36"></line><line x1="18.36" y1="5.64" x2="19.78" y2="4.22"></line>`
        : `<path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"></path>`;
    }
  }

  // Header
  function renderHeader() {
    const now = new Date();
    const greg = formatGregorianLong(now);
    let sub = greg;
    if (state.settings.showCopticDate && typeof window.toCopticDate === "function") {
      sub += `  •  ${window.toCopticDate(now)}`;
    }
    $("headerDateSubtitle").textContent = sub;
  }

  // Daily Verse
  function renderVerse() {
    const verse = window.getDailyVerse(new Date(), verseOffset);
    $("dailyVerseText").textContent = `«${verse.text}»`;
    const match = String(verse.ref || "").match(/^(.+?)\s+(\d+:\s*[\d-]+)$/);
    if (match) {
      $("dailyVerseRef").innerHTML = `${escapeHtml(match[1])} <bdi dir="ltr">${escapeHtml(match[2].replace(/\s+/g, ""))}</bdi>`;
    } else {
      $("dailyVerseRef").textContent = verse.ref;
    }
  }

  // Confession Status Helper
  function getConfessionStatus() {
    const todayKey = Store.toDateKey(new Date());
    const lastDate = state.confession.lastDate;
    const interval = Number(state.confession.intervalDays) || 30;
    const warnBefore = Number(state.settings.confessionWarnDaysBefore) || 5;

    if (!lastDate) {
      return {
        state: "unset",
        elapsed: null,
        interval,
        remaining: interval,
        title: "لسه مسجلتش تاريخ آخر اعتراف",
        desc: "اضغط على متابعة وحدد آخر مرة اعترفت فيها عشان أفكّرك لما يعدّي شهر."
      };
    }

    const elapsed = Math.max(0, Store.daysBetween(lastDate, todayKey));
    const remaining = interval - elapsed;

    if (elapsed >= interval) {
      const over = elapsed - interval;
      return {
        state: "overdue",
        elapsed,
        interval,
        remaining,
        title: `عدّى ${elapsed} يوم على آخر اعتراف!`,
        desc: over > 0
          ? `تجاوزت موعد الشهر بـ ${over} يوم — حاول ترتب ميعاد مع أب اعترافك قريبًا.`
          : `كملت شهر على آخر اعتراف — تذكير لطيف تحجز ميعاد اعترافك.`
      };
    }

    if (remaining <= warnBefore) {
      return {
        state: "warning",
        elapsed,
        interval,
        remaining,
        title: `فاضل ${remaining} ${remaining === 1 ? "يوم" : "أيام"} على موعد الاعتراف الشهري`,
        desc: `مر ${elapsed} يوم على آخر اعتراف (${formatDateKeyReadable(lastDate)}).`
      };
    }

    return {
      state: "ok",
      elapsed,
      interval,
      remaining,
      title: `تمام! آخر اعتراف كان من ${elapsed === 0 ? "النهارده" : elapsed + " يوم"}`,
      desc: `فاضل ${remaining} يوم على الموعد الشهري الجاي (${formatDateKeyReadable(lastDate)}).`
    };
  }

  function renderConfessionBanner() {
    const info = getConfessionStatus();
    const banner = $("confessionBanner");
    const badge = $("navConfessionBadge");
    const dot = $("headerNotifDot");

    banner.classList.remove("hidden", "warning", "overdue");
    badge.classList.remove("visible");
    dot.classList.remove("visible");

    if (info.state === "overdue") {
      banner.classList.add("overdue");
      $("confessionBannerTitle").textContent = info.title;
      $("confessionBannerDesc").textContent = info.desc;
      $("confessionBannerBtn").textContent = "سجّل الآن";
      badge.classList.add("visible");
      dot.classList.add("visible");
    } else if (info.state === "warning") {
      banner.classList.add("warning");
      $("confessionBannerTitle").textContent = info.title;
      $("confessionBannerDesc").textContent = info.desc;
      $("confessionBannerBtn").textContent = "التفاصيل";
    } else if (info.state === "unset") {
      banner.classList.add("warning");
      $("confessionBannerTitle").textContent = info.title;
      $("confessionBannerDesc").textContent = info.desc;
      $("confessionBannerBtn").textContent = "تحديد";
    } else {
      banner.classList.add("hidden");
    }
  }

  // Streak calculation (days in a row with at least 1 checked item, ending today or yesterday)
  function computeStreak() {
    const today = new Date();
    let streak = 0;
    const todayKey = Store.toDateKey(today);
    const hasToday = hasAnyCheck(todayKey);
    let cursor = hasToday ? today : Store.addDays(today, -1);

    for (let i = 0; i < 365; i++) {
      const k = Store.toDateKey(cursor);
      if (hasAnyCheck(k)) {
        streak++;
        cursor = Store.addDays(cursor, -1);
      } else {
        break;
      }
    }
    return streak;
  }

  function hasAnyCheck(dateKey) {
    const dayChecks = state.checks[dateKey];
    if (!dayChecks) return false;
    return state.habits.some((h) => Boolean(dayChecks[h.id]));
  }

  function getEncouragement(pct) {
    if (pct === 0) return "بداية مباركة! خطوة صغيرة النهارده بتصنع فرق كبير.";
    if (pct < 30) return "حلو إنك بدأت! الاستمرار أهم من الكمال.";
    if (pct < 60) return "ماشي حلو جدًا! كمّل بروح هادية وفرح.";
    if (pct < 85) return "عاش أوي! التزامك الأسبوع ده يفرّح القلب.";
    if (pct < 100) return "ممتاز! فاضل خطوات بسيطة وتقفّل الأسبوع كله.";
    return "ربنا يبارك جهادك! أسبوع كامل مكتمل بنجاح ✦";
  }

  function renderProgressAndToolbar() {
    const days = getDisplayedWeekDates();
    const first = days[0];
    const last = days[6];

    $("weekRangeText").textContent = `${formatGregorianShort(first)} — ${formatGregorianShort(last)}`;
    if (weekOffset === 0) {
      $("weekCurrentTag").textContent = "الأسبوع الحالي";
      $("goTodayBtn").style.display = "none";
    } else if (weekOffset === -1) {
      $("weekCurrentTag").textContent = "الأسبوع الماضي";
      $("goTodayBtn").style.display = "inline-flex";
    } else if (weekOffset === 1) {
      $("weekCurrentTag").textContent = "الأسبوع القادم";
      $("goTodayBtn").style.display = "inline-flex";
    } else {
      $("weekCurrentTag").textContent = weekOffset < 0 ? `قبل ${Math.abs(weekOffset)} أسابيع` : `بعد ${weekOffset} أسابيع`;
      $("goTodayBtn").style.display = "inline-flex";
    }

    // Calculate weekly completion across active habits * 7 days
    let totalChecks = 0;
    const totalPossible = state.habits.length * 7;
    days.forEach((d) => {
      const k = Store.toDateKey(d);
      const dayMap = state.checks[k] || {};
      state.habits.forEach((h) => {
        if (dayMap[h.id]) totalChecks++;
      });
    });

    const pct = totalPossible > 0 ? Math.round((totalChecks / totalPossible) * 100) : 0;
    $("weekPctText").textContent = `${pct}%`;
    $("weekProgressFill").style.width = `${pct}%`;
    $("weekRatioText").textContent = `${totalChecks} / ${totalPossible}`;
    $("encouragementText").textContent = getEncouragement(pct);
    $("streakCountText").textContent = computeStreak();

    // Deadline status
    const deadlineChip = $("deadlineChip");
    if (state.settings.deadlineEnabled) {
      const cd = Notif.getCountdownToDeadline(state.settings.deadlineTime);
      const timeLabel = Notif.formatTimeArabic(state.settings.deadlineTime);
      $("deadlineStatusText").innerHTML = `${escapeHtml(cd.text)} <span style="white-space:nowrap;">(${escapeHtml(timeLabel)})</span>`;
      const todayKey = Store.toDateKey(new Date());
      const todayChecks = state.checks[todayKey] || {};
      const todayDone = state.habits.filter((h) => Boolean(todayChecks[h.id])).length;
      const isUrgent = cd.passed && todayDone < state.habits.length;
      deadlineChip.classList.toggle("urgent", isUrgent);
    } else {
      $("deadlineStatusText").textContent = "موعد التذكير اليومي متوقف";
      deadlineChip.classList.remove("urgent");
    }
  }

  function getSortedHabits() {
    return [...state.habits].sort((a, b) => (a.order || 0) - (b.order || 0));
  }

  function groupHabitsByCategory() {
    const sorted = getSortedHabits();
    const groups = [];
    Object.values(Store.CATEGORIES)
      .sort((a, b) => a.order - b.order)
      .forEach((cat) => {
        const items = sorted.filter((h) => h.category === cat.id);
        if (items.length > 0) {
          groups.push({ category: cat, items });
        }
      });
    return groups;
  }

  function renderWeeklyMatrix() {
    const days = getDisplayedWeekDates();
    const todayKey = Store.toDateKey(new Date());

    // Header
    let headHtml = `<tr><th class="habit-col">البند</th>`;
    days.forEach((d) => {
      const k = Store.toDateKey(d);
      const isToday = k === todayKey;
      const dow = d.getDay();
      headHtml += `<th class="${isToday ? "is-today" : ""}" title="${DAY_FULL[dow]} ${formatGregorianShort(d)}">
        <span class="day-short">${DAY_SHORT[dow]}</span>
        <span class="day-num">${d.getDate()}</span>
      </th>`;
    });
    headHtml += `</tr>`;
    $("matrixHead").innerHTML = headHtml;

    // Body grouped by category
    const groups = groupHabitsByCategory();
    let bodyHtml = "";
    if (groups.length === 0) {
      bodyHtml = `<tr><td colspan="8" class="empty-state">مفيش بنود لسه — اضغط "+ بند جديد" لإضافة أول بند.</td></tr>`;
    } else {
      groups.forEach(({ category, items }) => {
        bodyHtml += `<tr class="category-row"><td colspan="8"><div class="category-row-inner">
          <span class="cat-badge"><span class="cat-dot ${category.id}"></span>${escapeHtml(category.label)}</span>
          <span style="font-weight:600;color:var(--text-muted);">${items.length} ${items.length === 1 ? "بند" : "بنود"}</span>
        </div></td></tr>`;

        items.forEach((habit) => {
          let rowChecked = 0;
          days.forEach((d) => {
            const k = Store.toDateKey(d);
            if (state.checks[k] && state.checks[k][habit.id]) rowChecked++;
          });

          bodyHtml += `<tr class="habit-row">`;
          bodyHtml += `<td class="habit-cell">
            <div class="habit-name-wrap">
              <div class="habit-info">
                <span class="habit-name">${escapeHtml(habit.name)}</span>
                ${habit.subtitle ? `<span class="habit-meta">${escapeHtml(habit.subtitle)}</span>` : ""}
              </div>
              <span class="habit-count-pill ${rowChecked === 7 ? "full" : ""}" dir="ltr">${rowChecked}/7</span>
            </div>
          </td>`;

          days.forEach((d) => {
            const k = Store.toDateKey(d);
            const isToday = k === todayKey;
            const isFuture = k > todayKey;
            const checked = Boolean(state.checks[k] && state.checks[k][habit.id]);
            const dayName = DAY_FULL[d.getDay()];
            bodyHtml += `<td class="check-cell ${isToday ? "is-today" : ""}">
              <button
                type="button"
                class="check-btn cat-${habit.category} ${checked ? "checked" : ""} ${isFuture && !checked ? "is-future" : ""}"
                data-toggle-check="1"
                data-date="${k}"
                data-habit="${habit.id}"
                aria-pressed="${checked}"
                aria-label="${escapeHtml(habit.name)} — ${dayName}"
                title="${escapeHtml(habit.name)} (${dayName})"
              >${CHECK_SVG}</button>
            </td>`;
          });

          bodyHtml += `</tr>`;
        });
      });
    }
    $("matrixBody").innerHTML = bodyHtml;
  }

  function renderTodayView() {
    const days = getDisplayedWeekDates();
    const todayKey = Store.toDateKey(new Date());

    // Keep selectedDayKey inside displayed week
    const validKeys = days.map((d) => Store.toDateKey(d));
    if (!validKeys.includes(selectedDayKey)) {
      selectedDayKey = validKeys.includes(todayKey) ? todayKey : validKeys[0];
    }

    // Day pills
    let pillsHtml = "";
    days.forEach((d) => {
      const k = Store.toDateKey(d);
      const isActive = k === selectedDayKey;
      const isToday = k === todayKey;
      pillsHtml += `<button type="button" class="day-pill ${isActive ? "active" : ""} ${isToday ? "is-today" : ""}" data-select-day="${k}" aria-label="${DAY_FULL[d.getDay()]} ${d.getDate()}">
        <span class="day-pill-name">${DAY_SHORT[d.getDay()]}</span>
        <span class="day-pill-num">${d.getDate()}</span>
      </button>`;
    });
    $("todayDayPills").innerHTML = pillsHtml;

    // Checklist grouped
    const groups = groupHabitsByCategory();
    const dayChecks = state.checks[selectedDayKey] || {};
    let html = "";
    groups.forEach(({ category, items }) => {
      html += `<div class="today-list-group">
        <p class="today-group-title"><span class="cat-dot ${category.id}"></span>${escapeHtml(category.label)}</p>`;
      items.forEach((habit) => {
        const checked = Boolean(dayChecks[habit.id]);
        html += `<button type="button" class="today-item ${checked ? "checked" : ""}" data-toggle-check="1" data-date="${selectedDayKey}" data-habit="${habit.id}" aria-pressed="${checked}" aria-label="${escapeHtml(habit.name)}">
          <span class="check-btn cat-${habit.category} ${checked ? "checked" : ""}" aria-hidden="true">${CHECK_SVG}</span>
          <span class="today-item-info">
            <span class="today-item-title">${escapeHtml(habit.name)}</span>
            ${habit.subtitle ? `<span class="today-item-sub">${escapeHtml(habit.subtitle)}</span>` : ""}
          </span>
        </button>`;
      });
      html += `</div>`;
    });
    $("todayChecklistWrap").innerHTML = html || `<div class="empty-state">مفيش بنود مضافة لسه.</div>`;
  }

  function renderSacraments() {
    const weekKey = getCurrentWeekKey();
    const sac = state.weeklySacraments[weekKey] || { confessed: false, communion: false };

    const confCard = $("sacramentConfessionCard");
    confCard.classList.toggle("done", Boolean(sac.confessed));
    $("sacramentConfessionSub").textContent = sac.confessed
      ? "تم تسجيل الاعتراف في الأسبوع ده ✦"
      : (state.confession.lastDate ? `آخر اعتراف: ${formatDateKeyReadable(state.confession.lastDate)}` : "اضغط لتسجيل الاعتراف والتاريخ");

    const commCard = $("sacramentCommunionCard");
    commCard.classList.toggle("done", Boolean(sac.communion));
    $("sacramentCommunionSub").textContent = sac.communion
      ? "تم التناول من الأسرار المقدسة ✦"
      : "اضغط للتسجيل لو تناولت الأسبوع ده";
  }

  function renderDailyNote() {
    const todayKey = Store.toDateKey(new Date());
    const targetKey = state.meta.activeView === "today" ? selectedDayKey : todayKey;
    const isToday = targetKey === todayKey;
    $("dailyNoteLabel").textContent = isToday
      ? "ملاحظة وتأمل اليوم"
      : `ملاحظة يوم ${formatGregorianLong(Store.parseDateKey(targetKey))}`;
    const input = $("dailyNoteInput");
    input.dataset.noteKey = targetKey;
    if (document.activeElement !== input) {
      input.value = state.notes[targetKey] || "";
    }
  }

  function applyViewMode() {
    const isGrid = state.meta.activeView !== "today";
    $("viewGridBtn").classList.toggle("active", isGrid);
    $("viewGridBtn").setAttribute("aria-selected", String(isGrid));
    $("viewTodayBtn").classList.toggle("active", !isGrid);
    $("viewTodayBtn").setAttribute("aria-selected", String(!isGrid));
    $("matrixContainer").style.display = isGrid ? "block" : "none";
    $("todayViewContainer").style.display = isGrid ? "none" : "block";
  }

  // Habits Management Tab
  function renderHabitsManager() {
    // Presets
    const existingNames = new Set(state.habits.map((h) => h.name.trim()));
    $("presetChipsWrap").innerHTML = Store.PRESET_HABITS.map((p, idx) => {
      const exists = existingNames.has(p.name.trim());
      return `<button type="button" class="preset-chip" data-preset-idx="${idx}" ${exists ? "style=\"opacity:0.5\"" : ""}>
        ${exists ? "✓ " : "+ "}${escapeHtml(p.name)}
      </button>`;
    }).join("");

    // Current habits list
    const sorted = getSortedHabits();
    $("manageHabitsList").innerHTML = sorted.map((h, idx) => {
      const catLabel = Store.CATEGORIES[h.category]?.label || "إضافي";
      return `<div class="manage-item">
        <div class="manage-item-left">
          <span class="cat-dot ${h.category}"></span>
          <div>
            <span class="manage-item-title">${escapeHtml(h.name)}${h.core ? `<span class="tag-core">أساسي</span>` : ""}</span>
            <span class="manage-item-sub">${escapeHtml(catLabel)}${h.subtitle ? " • " + escapeHtml(h.subtitle) : ""}</span>
          </div>
        </div>
        <div class="manage-item-actions">
          <button class="mini-icon-btn" type="button" data-move-habit="${h.id}" data-dir="-1" title="لأعلى" ${idx === 0 ? "disabled style=\"opacity:0.3\"" : ""}>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><polyline points="18 15 12 9 6 15"></polyline></svg>
          </button>
          <button class="mini-icon-btn" type="button" data-move-habit="${h.id}" data-dir="1" title="لأسفل" ${idx === sorted.length - 1 ? "disabled style=\"opacity:0.3\"" : ""}>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><polyline points="6 9 12 15 18 9"></polyline></svg>
          </button>
          <button class="mini-icon-btn" type="button" data-edit-habit="${h.id}" title="تعديل">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"></path><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"></path></svg>
          </button>
          <button class="mini-icon-btn" type="button" data-delete-habit="${h.id}" title="حذف" style="color:var(--terracotta);">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="3 6 5 6 21 6"></polyline><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"></path><path d="M10 11v6"></path><path d="M14 11v6"></path></svg>
          </button>
        </div>
      </div>`;
    }).join("");
  }

  // Confession & Stats Tab
  function renderConfessionTab() {
    const info = getConfessionStatus();
    const ring = $("confessionRingFg");
    const circumference = 2 * Math.PI * 50; // 314.16

    ring.classList.remove("warning", "overdue");
    if (info.elapsed === null) {
      $("confessionDaysNum").textContent = "—";
      $("confessionDaysLabel").textContent = "غير مسجل";
      ring.style.strokeDashoffset = String(circumference);
    } else {
      $("confessionDaysNum").textContent = String(info.elapsed);
      $("confessionDaysLabel").textContent = `من ${info.interval} يوم`;
      const ratio = Math.min(1, info.elapsed / info.interval);
      ring.style.strokeDashoffset = String(circumference * (1 - ratio));
      if (info.state === "overdue") ring.classList.add("overdue");
      else if (info.state === "warning") ring.classList.add("warning");
    }

    $("confessionStatusTitle").textContent = info.title;
    $("confessionStatusDesc").textContent = info.desc;
    $("confessionIntervalSelect").value = String(info.interval);
    if (document.activeElement !== $("fatherNameInput")) {
      $("fatherNameInput").value = state.confession.fatherName || "";
    }

    // Prep notes
    const prep = state.confession.prepNotes || [];
    const hasDone = prep.some((p) => p.done);
    $("clearDonePrepBtn").style.display = hasDone ? "inline-flex" : "none";
    $("prepNotesList").innerHTML = prep.length === 0
      ? `<div class="empty-state" style="padding:12px;">مفيش نقاط تحضير مكتوبة دلوقتي.</div>`
      : prep.map((item) => `<div class="manage-item" style="padding:8px 11px;">
          <button type="button" data-toggle-prep="${item.id}" style="display:flex;align-items:center;gap:10px;text-align:right;flex:1;min-width:0;">
            <span class="check-btn cat-sacraments ${item.done ? "checked" : ""}" style="width:26px;height:26px;border-radius:8px;flex-shrink:0;">${CHECK_SVG}</span>
            <span style="font-size:0.86rem;${item.done ? "text-decoration:line-through;color:var(--text-muted);" : ""}">${escapeHtml(item.text)}</span>
          </button>
          <button type="button" class="mini-icon-btn" data-delete-prep="${item.id}" aria-label="حذف" style="color:var(--text-muted);">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg>
          </button>
        </div>`).join("");

    // History
    const history = [...(state.confession.history || [])].sort((a, b) => b.date.localeCompare(a.date));
    $("confessionHistoryList").innerHTML = history.length === 0
      ? `<div class="empty-state" style="padding:10px;">أول ما تسجّل اعتراف، هيظهر هنا في السجل.</div>`
      : history.slice(0, 12).map((h) => `<div class="history-row">
          <div>
            <strong>${formatDateKeyReadable(h.date)}</strong>
            ${h.note ? `<span style="display:block;font-size:0.74rem;color:var(--text-muted);">${escapeHtml(h.note)}</span>` : ""}
          </div>
          <span style="font-size:0.72rem;color:var(--sage);font-weight:700;">مُسجّل</span>
        </div>`).join("");

    // Stats by category for displayed week
    const days = getDisplayedWeekDates();
    const groups = groupHabitsByCategory();
    $("statsCategoryList").innerHTML = groups.map(({ category, items }) => {
      let done = 0;
      const possible = items.length * 7;
      days.forEach((d) => {
        const map = state.checks[Store.toDateKey(d)] || {};
        items.forEach((h) => { if (map[h.id]) done++; });
      });
      const pct = possible > 0 ? Math.round((done / possible) * 100) : 0;
      return `<div>
        <div class="stat-row-top">
          <span>${escapeHtml(category.label)}</span>
          <span style="color:var(--text-muted);">${done}/${possible} (${pct}%)</span>
        </div>
        <div class="stat-bar-track">
          <div class="stat-bar-fill ${category.id}" style="width:${pct}%;"></div>
        </div>
      </div>`;
    }).join("");

    // Last 4 weeks bar chart
    const today = new Date();
    const baseStart = Store.getWeekStart(today, state.settings.weekStartsOn);
    let barsHtml = "";
    for (let i = 3; i >= 0; i--) {
      const ws = Store.addDays(baseStart, -i * 7);
      let done = 0;
      const possible = state.habits.length * 7;
      for (let j = 0; j < 7; j++) {
        const k = Store.toDateKey(Store.addDays(ws, j));
        const map = state.checks[k] || {};
        state.habits.forEach((h) => { if (map[h.id]) done++; });
      }
      const pct = possible > 0 ? Math.round((done / possible) * 100) : 0;
      const lbl = i === 0 ? "ده" : (i === 1 ? "اللي فات" : formatGregorianShort(ws));
      barsHtml += `<div class="week-bar-col">
        <span class="week-bar-pct">${pct}%</span>
        <div class="week-bar-shell">
          <div class="week-bar-inner" style="height:${Math.max(4, pct)}%;"></div>
        </div>
        <span class="week-bar-lbl">${lbl}</span>
      </div>`;
    }
    $("fourWeeksChart").innerHTML = barsHtml;
  }

  // Settings Tab
  function renderSettingsTab() {
    const s = state.settings;
    $("verseNotifToggle").checked = Boolean(s.verseNotifEnabled);
    $("verseNotifTimeInput").value = s.verseNotifTime || "07:30";
    $("deadlineToggle").checked = Boolean(s.deadlineEnabled);
    $("deadlineTimeInput").value = s.deadlineTime || "22:00";
    $("confessionNotifToggle").checked = Boolean(s.confessionNotifEnabled);
    $("showCopticToggle").checked = Boolean(s.showCopticDate);
    $("weekStartSelect").value = String(s.weekStartsOn);
    $("darkModeToggle").checked = s.theme === "dark";

    // Notification permission badge
    const perm = Notif.getPermission();
    const badge = $("notifPermissionBadge");
    const enableBtn = $("enableNotifBtn");
    badge.classList.remove("ok", "warn", "off");
    if (perm === "granted") {
      badge.classList.add("ok");
      badge.textContent = "مفعّل";
      enableBtn.textContent = "الإشعارات مفعّلة ✓";
      enableBtn.disabled = true;
      enableBtn.style.opacity = "0.75";
    } else if (perm === "denied") {
      badge.classList.add("off");
      badge.textContent = "مرفوض من المتصفح";
      enableBtn.textContent = "اسمح من إعدادات المتصفح";
      enableBtn.disabled = false;
      enableBtn.style.opacity = "1";
    } else if (perm === "unsupported") {
      badge.classList.add("off");
      badge.textContent = "غير مدعوم هنا";
      enableBtn.style.display = "none";
    } else {
      badge.classList.add("warn");
      badge.textContent = "غير مفعّل";
      enableBtn.textContent = "تفعيل الإشعارات";
      enableBtn.disabled = false;
      enableBtn.style.opacity = "1";
    }

    // Standalone installed check
    const isStandalone = window.matchMedia("(display-mode: standalone)").matches || window.navigator.standalone === true;
    $("installedBadge").style.display = isStandalone ? "inline-flex" : "none";
    $("pwaInstallBtn").style.display = (!isStandalone && deferredInstallPrompt) ? "inline-flex" : "none";
  }

  function renderAll() {
    applyTheme();
    renderHeader();
    renderVerse();
    renderConfessionBanner();
    renderProgressAndToolbar();
    applyViewMode();
    renderWeeklyMatrix();
    renderTodayView();
    renderSacraments();
    renderDailyNote();
    renderHabitsManager();
    renderConfessionTab();
    renderSettingsTab();
  }

  // Navigation
  function switchTab(tabName) {
    const valid = ["week", "habits", "confession", "settings"];
    if (!valid.includes(tabName)) tabName = "week";
    document.querySelectorAll(".tab-panel").forEach((el) => {
      el.classList.toggle("active", el.id === `tab-${tabName}`);
    });
    document.querySelectorAll(".nav-item").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.tab === tabName);
    });
    window.scrollTo({ top: 0, behavior: "instant" });
    if (tabName === "confession") renderConfessionTab();
    if (tabName === "settings") renderSettingsTab();
  }

  function recordConfession(dateKey, note = "") {
    if (!dateKey) return;
    if (!state.confession.lastDate || dateKey >= state.confession.lastDate) {
      state.confession.lastDate = dateKey;
    }
    const existing = state.confession.history.find((h) => h.date === dateKey);
    if (!existing) {
      state.confession.history.push({ date: dateKey, note: note.trim() });
    } else if (note.trim()) {
      existing.note = note.trim();
    }
    // Also mark that week's confession toggle as done
    const wk = Store.getWeekKey(Store.parseDateKey(dateKey), state.settings.weekStartsOn);
    if (!state.weeklySacraments[wk]) state.weeklySacraments[wk] = { confessed: false, communion: false };
    state.weeklySacraments[wk].confessed = true;
    save();
    renderAll();
    showToast("تم تسجيل الاعتراف — ربنا يديك سلام وبركة ✦");
  }

  function toggleHabitCheck(dateKey, habitId, btnEl) {
    if (!state.checks[dateKey]) state.checks[dateKey] = {};
    const next = !state.checks[dateKey][habitId];
    if (next) state.checks[dateKey][habitId] = true;
    else delete state.checks[dateKey][habitId];
    save();

    if (btnEl) {
      btnEl.classList.add("pop");
      setTimeout(() => btnEl.classList.remove("pop"), 300);
    }

    renderProgressAndToolbar();
    renderWeeklyMatrix();
    renderTodayView();
    renderConfessionTab();
  }

  function bindEvents() {
    // Bottom nav
    document.querySelectorAll(".nav-item").forEach((btn) => {
      btn.addEventListener("click", () => switchTab(btn.dataset.tab));
    });

    // Header actions
    $("quickAddHabitBtn").addEventListener("click", () => {
      switchTab("habits");
      setTimeout(() => $("habitNameInput").focus(), 120);
    });
    $("inlineAddBtn").addEventListener("click", () => {
      switchTab("habits");
      setTimeout(() => $("habitNameInput").focus(), 120);
    });
    $("headerNotifBtn").addEventListener("click", () => {
      const info = getConfessionStatus();
      if (info.state === "overdue") switchTab("confession");
      else switchTab("settings");
    });
    $("themeToggleBtn").addEventListener("click", () => {
      state.settings.theme = state.settings.theme === "dark" ? "light" : "dark";
      save();
      applyTheme();
    });

    // Verse actions
    $("nextVerseBtn").addEventListener("click", () => {
      verseOffset++;
      renderVerse();
    });
    $("copyVerseBtn").addEventListener("click", async () => {
      const v = window.getDailyVerse(new Date(), verseOffset);
      const txt = `«${v.text}» (${v.ref})`;
      try {
        await navigator.clipboard.writeText(txt);
        showToast("اتنسخت الآية ✓");
      } catch (e) {
        showToast("تقدر تحدد الآية وتنسخها يدويًا");
      }
    });

    // Confession banner
    $("confessionBannerBtn").addEventListener("click", () => switchTab("confession"));

    // Week navigation
    $("prevWeekBtn").addEventListener("click", () => {
      weekOffset--;
      renderAll();
    });
    $("nextWeekBtn").addEventListener("click", () => {
      weekOffset++;
      renderAll();
    });
    $("goTodayBtn").addEventListener("click", () => {
      weekOffset = 0;
      selectedDayKey = Store.toDateKey(new Date());
      renderAll();
    });

    // View mode switch
    $("viewGridBtn").addEventListener("click", () => {
      state.meta.activeView = "grid";
      save();
      applyViewMode();
      renderDailyNote();
    });
    $("viewTodayBtn").addEventListener("click", () => {
      state.meta.activeView = "today";
      save();
      applyViewMode();
      renderTodayView();
      renderDailyNote();
    });

    // Delegated check toggles & day pill selection
    document.body.addEventListener("click", (e) => {
      const checkEl = e.target.closest("[data-toggle-check]");
      if (checkEl) {
        toggleHabitCheck(checkEl.dataset.date, checkEl.dataset.habit, checkEl);
        return;
      }

      const dayPill = e.target.closest("[data-select-day]");
      if (dayPill) {
        selectedDayKey = dayPill.dataset.selectDay;
        renderTodayView();
        renderDailyNote();
        return;
      }

      const presetBtn = e.target.closest("[data-preset-idx]");
      if (presetBtn) {
        const p = Store.PRESET_HABITS[Number(presetBtn.dataset.presetIdx)];
        if (!p) return;
        const already = state.habits.some((h) => h.name.trim() === p.name.trim());
        if (already) {
          showToast(`«${p.name}» موجود بالفعل في نوتتك`);
          return;
        }
        const maxOrder = state.habits.reduce((m, h) => Math.max(m, h.order || 0), 0);
        state.habits.push({
          id: Store.generateId("h"),
          name: p.name,
          subtitle: p.subtitle,
          category: p.category,
          core: false,
          order: maxOrder + 1
        });
        save();
        renderAll();
        showToast(`تمت إضافة «${p.name}» ✓`);
        return;
      }

      const moveBtn = e.target.closest("[data-move-habit]");
      if (moveBtn) {
        const id = moveBtn.dataset.moveHabit;
        const dir = Number(moveBtn.dataset.dir);
        const sorted = getSortedHabits();
        const idx = sorted.findIndex((h) => h.id === id);
        const swapIdx = idx + dir;
        if (idx >= 0 && swapIdx >= 0 && swapIdx < sorted.length) {
          const temp = sorted[idx];
          sorted[idx] = sorted[swapIdx];
          sorted[swapIdx] = temp;
          sorted.forEach((h, i) => { h.order = i + 1; });
          state.habits = sorted;
          save();
          renderAll();
        }
        return;
      }

      const editBtn = e.target.closest("[data-edit-habit]");
      if (editBtn) {
        const h = state.habits.find((x) => x.id === editBtn.dataset.editHabit);
        if (!h) return;
        $("editHabitId").value = h.id;
        $("editHabitName").value = h.name;
        $("editHabitSubtitle").value = h.subtitle || "";
        $("editHabitCategory").value = h.category;
        $("editHabitModal").classList.add("open");
        return;
      }

      const delBtn = e.target.closest("[data-delete-habit]");
      if (delBtn) {
        const h = state.habits.find((x) => x.id === delBtn.dataset.deleteHabit);
        if (!h) return;
        if (!confirm(`متأكد إنك عايز تحذف «${h.name}» من النوتة؟`)) return;
        state.habits = state.habits.filter((x) => x.id !== h.id);
        save();
        renderAll();
        showToast("تم حذف البند");
        return;
      }

      const togglePrep = e.target.closest("[data-toggle-prep]");
      if (togglePrep) {
        const item = (state.confession.prepNotes || []).find((p) => p.id === togglePrep.dataset.togglePrep);
        if (item) {
          item.done = !item.done;
          save();
          renderConfessionTab();
        }
        return;
      }

      const delPrep = e.target.closest("[data-delete-prep]");
      if (delPrep) {
        state.confession.prepNotes = (state.confession.prepNotes || []).filter((p) => p.id !== delPrep.dataset.deletePrep);
        save();
        renderConfessionTab();
        return;
      }
    });

    // Weekly Sacraments toggles
    $("toggleWeekConfessionBtn").addEventListener("click", () => {
      const wk = getCurrentWeekKey();
      if (!state.weeklySacraments[wk]) state.weeklySacraments[wk] = { confessed: false, communion: false };
      const nowDone = !state.weeklySacraments[wk].confessed;
      if (nowDone) {
        // Open modal prefilled with today (or current week) so date tracker stays exact!
        const todayKey = Store.toDateKey(new Date());
        $("confessionDateInput").value = weekOffset === 0 ? todayKey : wk;
        $("confessionNoteInput").value = "";
        $("confessionDateModal").classList.add("open");
      } else {
        state.weeklySacraments[wk].confessed = false;
        save();
        renderSacraments();
      }
    });

    $("toggleWeekCommunionBtn").addEventListener("click", () => {
      const wk = getCurrentWeekKey();
      if (!state.weeklySacraments[wk]) state.weeklySacraments[wk] = { confessed: false, communion: false };
      state.weeklySacraments[wk].communion = !state.weeklySacraments[wk].communion;
      save();
      renderSacraments();
      if (state.weeklySacraments[wk].communion) {
        showToast("تقبّل الله منك — بركة التناول معاك ✦");
      }
    });

    // Daily note autosave
    $("dailyNoteInput").addEventListener("input", (e) => {
      const key = e.target.dataset.noteKey || Store.toDateKey(new Date());
      $("noteSavedStatus").textContent = "جارٍ الحفظ...";
      clearTimeout(noteSaveTimer);
      noteSaveTimer = setTimeout(() => {
        const val = e.target.value;
        if (val.trim()) state.notes[key] = val;
        else delete state.notes[key];
        save();
        $("noteSavedStatus").textContent = "اتحفظ ✓";
      }, 350);
    });

    // Add Habit Form
    $("addHabitForm").addEventListener("submit", (e) => {
      e.preventDefault();
      const name = $("habitNameInput").value.trim();
      const subtitle = $("habitSubtitleInput").value.trim();
      const category = $("habitCategorySelect").value;
      if (!name) return;
      const maxOrder = state.habits.reduce((m, h) => Math.max(m, h.order || 0), 0);
      state.habits.push({
        id: Store.generateId("h"),
        name,
        subtitle,
        category,
        core: false,
        order: maxOrder + 1
      });
      save();
      $("addHabitForm").reset();
      renderAll();
      showToast(`تمت إضافة «${name}» للنوتة ✓`);
    });

    // Edit Habit Modal
    $("closeEditHabitBtn").addEventListener("click", () => $("editHabitModal").classList.remove("open"));
    $("editHabitModal").addEventListener("click", (e) => {
      if (e.target.id === "editHabitModal") $("editHabitModal").classList.remove("open");
    });
    $("editHabitForm").addEventListener("submit", (e) => {
      e.preventDefault();
      const id = $("editHabitId").value;
      const h = state.habits.find((x) => x.id === id);
      if (h) {
        h.name = $("editHabitName").value.trim() || h.name;
        h.subtitle = $("editHabitSubtitle").value.trim();
        h.category = $("editHabitCategory").value;
        save();
        renderAll();
        showToast("تم حفظ التعديل ✓");
      }
      $("editHabitModal").classList.remove("open");
    });

    // Confession actions
    $("logConfessionTodayBtn").addEventListener("click", () => {
      recordConfession(Store.toDateKey(new Date()));
    });
    $("openConfessionDateModalBtn").addEventListener("click", () => {
      $("confessionDateInput").value = state.confession.lastDate || Store.toDateKey(new Date());
      $("confessionNoteInput").value = "";
      $("confessionDateModal").classList.add("open");
    });
    $("closeConfessionDateBtn").addEventListener("click", () => $("confessionDateModal").classList.remove("open"));
    $("confessionDateModal").addEventListener("click", (e) => {
      if (e.target.id === "confessionDateModal") $("confessionDateModal").classList.remove("open");
    });
    $("confessionDateForm").addEventListener("submit", (e) => {
      e.preventDefault();
      const dateVal = $("confessionDateInput").value;
      const noteVal = $("confessionNoteInput").value;
      if (dateVal) recordConfession(dateVal, noteVal);
      $("confessionDateModal").classList.remove("open");
    });

    $("confessionIntervalSelect").addEventListener("change", (e) => {
      state.confession.intervalDays = Number(e.target.value) || 30;
      save();
      renderConfessionBanner();
      renderConfessionTab();
      showToast("تم تحديث فترة التذكير بالاعتراف");
    });

    $("fatherNameInput").addEventListener("change", (e) => {
      state.confession.fatherName = e.target.value.trim();
      save();
    });

    // Prep notes form
    $("prepNoteForm").addEventListener("submit", (e) => {
      e.preventDefault();
      const text = $("prepNoteInput").value.trim();
      if (!text) return;
      if (!Array.isArray(state.confession.prepNotes)) state.confession.prepNotes = [];
      state.confession.prepNotes.push({ id: Store.generateId("p"), text, done: false });
      save();
      $("prepNoteInput").value = "";
      renderConfessionTab();
    });

    $("clearDonePrepBtn").addEventListener("click", () => {
      state.confession.prepNotes = (state.confession.prepNotes || []).filter((p) => !p.done);
      save();
      renderConfessionTab();
      showToast("تم مسح النقاط المنتهية");
    });

    // Notifications & Settings
    $("enableNotifBtn").addEventListener("click", async () => {
      const res = await Notif.requestPermission();
      renderSettingsTab();
      if (res === "granted") {
        showToast("تم تفعيل الإشعارات بنجاح ✓");
        Notif.runScheduledChecks(state, save);
      } else if (res === "denied") {
        showToast("الإشعارات مقفولة من إعدادات المتصفح");
      }
    });

    $("testNotifBtn").addEventListener("click", async () => {
      if (Notif.getPermission() !== "granted") {
        const res = await Notif.requestPermission();
        renderSettingsTab();
        if (res !== "granted") {
          showToast("اسمح بالإشعارات الأول عشان التجربة تشتغل");
          return;
        }
      }
      const v = window.getDailyVerse(new Date(), 0);
      const sent = await Notif.show(
        "تجربة إشعار — نوتتي الروحية ✦",
        `«${v.text}» (${v.ref})`,
        { tag: "test-notif", renotify: true }
      );
      showToast(sent ? "تم إرسال الإشعار التجريبي!" : "تعذر عرض الإشعار على الجهاز ده");
    });

    // Background Web Push (GitHub Actions)
    $("subscribePushBtn").addEventListener("click", async () => {
      const btn = $("subscribePushBtn");
      btn.disabled = true;
      try {
        const sub = await Notif.subscribePush();
        await refreshPushUI();
        renderSettingsTab();
        try {
          await navigator.clipboard.writeText(JSON.stringify(sub.toJSON()));
          showToast("اتفعّل الاشتراك واتنسخ الكود للحافظة ✓");
        } catch (e) {
          showToast("اتفعّل الاشتراك — اضغط «نسخ كود الاشتراك» ✓");
        }
      } catch (err) {
        showToast(err.message || "تعذر تفعيل اشتراك الخلفية");
      } finally {
        btn.disabled = false;
      }
    });

    $("copyPushSubBtn").addEventListener("click", async () => {
      const val = $("pushSubJsonOutput").value;
      if (!val) return;
      try {
        await navigator.clipboard.writeText(val);
        showToast("اتنسخ كود الاشتراك — الصقه في PUSH_SUBSCRIPTION ✓");
      } catch (e) {
        $("pushSubJsonOutput").select();
        showToast("حدد الكود اللي ظاهر وانسخه يدويًا");
      }
    });

    $("unsubscribePushBtn").addEventListener("click", async () => {
      if (!confirm("متأكد إنك عايز توقف إشعارات الخلفية على الجهاز ده؟")) return;
      await Notif.unsubscribePush();
      await refreshPushUI();
      showToast("تم إيقاف اشتراك الخلفية");
    });

    $("verseNotifToggle").addEventListener("change", (e) => {
      state.settings.verseNotifEnabled = e.target.checked;
      save();
    });
    $("verseNotifTimeInput").addEventListener("change", (e) => {
      state.settings.verseNotifTime = e.target.value || "07:30";
      save();
    });
    $("deadlineToggle").addEventListener("change", (e) => {
      state.settings.deadlineEnabled = e.target.checked;
      save();
      renderProgressAndToolbar();
    });
    $("deadlineTimeInput").addEventListener("change", (e) => {
      state.settings.deadlineTime = e.target.value || "22:00";
      save();
      renderProgressAndToolbar();
    });
    $("confessionNotifToggle").addEventListener("change", (e) => {
      state.settings.confessionNotifEnabled = e.target.checked;
      save();
    });
    $("showCopticToggle").addEventListener("change", (e) => {
      state.settings.showCopticDate = e.target.checked;
      save();
      renderHeader();
    });
    $("weekStartSelect").addEventListener("change", (e) => {
      state.settings.weekStartsOn = Number(e.target.value);
      weekOffset = 0;
      save();
      renderAll();
    });
    $("darkModeToggle").addEventListener("change", (e) => {
      state.settings.theme = e.target.checked ? "dark" : "light";
      save();
      applyTheme();
    });

    // Backup & Restore
    $("exportBackupBtn").addEventListener("click", () => {
      Store.exportBackup(state);
      showToast("تم تنزيل النسخة الاحتياطية ✓");
    });
    $("importBackupBtn").addEventListener("click", () => $("importBackupFile").click());
    $("importBackupFile").addEventListener("change", (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        try {
          const parsed = JSON.parse(String(reader.result));
          if (!parsed || !Array.isArray(parsed.habits)) {
            throw new Error("Invalid backup format");
          }
          state = {
            ...Store.createDefaultState(),
            ...parsed,
            confession: { ...Store.createDefaultState().confession, ...(parsed.confession || {}) },
            settings: { ...Store.createDefaultState().settings, ...(parsed.settings || {}) },
            meta: { ...Store.createDefaultState().meta, ...(parsed.meta || {}) }
          };
          save();
          renderAll();
          showToast("تم استيراد النسخة الاحتياطية بنجاح ✓");
        } catch (err) {
          showToast("ملف النسخة الاحتياطية غير صالح");
        }
        e.target.value = "";
      };
      reader.readAsText(file, "utf-8");
    });

    $("resetDataBtn").addEventListener("click", () => {
      if (!confirm("متأكد؟ ده هيمسح كل السجلات والبنود الإضافية ويرجع النوتة للوضع الأساسي.")) return;
      state = Store.createDefaultState();
      weekOffset = 0;
      save();
      renderAll();
      showToast("تمت إعادة ضبط النوتة");
    });

    // PWA Install Prompt
    window.addEventListener("beforeinstallprompt", (e) => {
      e.preventDefault();
      deferredInstallPrompt = e;
      renderSettingsTab();
    });
    $("pwaInstallBtn").addEventListener("click", async () => {
      if (!deferredInstallPrompt) return;
      deferredInstallPrompt.prompt();
      const choice = await deferredInstallPrompt.userChoice;
      if (choice && choice.outcome === "accepted") {
        showToast("ألف مبروك! النوتة اتثبتت على موبايلك ✦");
      }
      deferredInstallPrompt = null;
      renderSettingsTab();
    });
    window.addEventListener("appinstalled", () => {
      deferredInstallPrompt = null;
      renderSettingsTab();
    });
  }

  function handleHashRoute() {
    const hash = (window.location.hash || "").replace("#", "");
    if (hash === "today") {
      state.meta.activeView = "today";
      switchTab("week");
      applyViewMode();
      renderTodayView();
    } else if (hash === "confession") {
      switchTab("confession");
    } else if (hash === "habits") {
      switchTab("habits");
    } else if (hash === "settings") {
      switchTab("settings");
    }
  }

  function registerServiceWorker() {
    if ("serviceWorker" in navigator) {
      window.addEventListener("load", () => {
        navigator.serviceWorker.register("./sw.js").catch((err) => {
          console.warn("SW registration skipped:", err);
        });
      });
    }
  }

  function init() {
    renderAll();
    bindEvents();
    handleHashRoute();
    registerServiceWorker();

    // Check reminders on load, on focus, and every minute
    Notif.runScheduledChecks(state, save);
    document.addEventListener("visibilitychange", () => {
      if (!document.hidden) {
        renderHeader();
        renderProgressAndToolbar();
        renderConfessionBanner();
        Notif.runScheduledChecks(state, save);
      }
    });
    setInterval(() => {
      renderProgressAndToolbar();
      Notif.runScheduledChecks(state, save);
    }, 60000);
  }

  init();
})();
