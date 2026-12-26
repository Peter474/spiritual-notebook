/* ==========================================================================
   نظام الإشعارات والتذكيرات (Web Notifications + Service Worker)
   - آية يومية
   - ديدلاين ملء النوتة الروحية اليومي
   - تنبيه مرور شهر على آخر اعتراف
   ========================================================================== */

(function () {
  function isSupported() {
    return typeof window !== "undefined" && "Notification" in window;
  }

  function getPermission() {
    if (!isSupported()) return "unsupported";
    return Notification.permission;
  }

  async function requestPermission() {
    if (!isSupported()) return "unsupported";
    try {
      const result = await Notification.requestPermission();
      return result;
    } catch (e) {
      return "denied";
    }
  }

  async function show(title, body, options = {}) {
    if (!isSupported() || Notification.permission !== "granted") {
      return false;
    }
    const notifOptions = {
      body,
      icon: "./assets/icon-192.png",
      badge: "./assets/favicon-64.png",
      dir: "rtl",
      lang: "ar",
      tag: options.tag || "spiritual-notebook",
      renotify: Boolean(options.renotify),
      data: { url: options.url || "./index.html" }
    };

    try {
      if ("serviceWorker" in navigator) {
        const reg = await navigator.serviceWorker.getRegistration();
        if (reg && reg.showNotification) {
          await reg.showNotification(title, notifOptions);
          return true;
        }
      }
      new Notification(title, notifOptions);
      return true;
    } catch (e) {
      console.warn("Notification failed:", e);
      return false;
    }
  }

  function parseTimeToMinutes(hhmm) {
    if (!hhmm || !hhmm.includes(":")) return 0;
    const [h, m] = hhmm.split(":").map(Number);
    return (h || 0) * 60 + (m || 0);
  }

  function getCountdownToDeadline(deadlineTime) {
    const now = new Date();
    const nowMins = now.getHours() * 60 + now.getMinutes();
    const targetMins = parseTimeToMinutes(deadlineTime || "22:00");
    const diff = targetMins - nowMins;
    if (diff > 0) {
      const hrs = Math.floor(diff / 60);
      const mins = diff % 60;
      if (hrs > 0 && mins > 0) return { passed: false, text: `فاضل ${hrs} ساعة و${mins} دقيقة على موعد النوتة` };
      if (hrs > 0) return { passed: false, text: `فاضل ${hrs} ساعة على موعد النوتة` };
      return { passed: false, text: `فاضل ${mins} دقيقة على موعد النوتة` };
    }
    if (diff === 0) return { passed: true, text: "ده موعد مراجعة النوتة الروحية دلوقتي!" };
    return { passed: true, text: "عدّى موعد النوتة اليومي — لسه تقدر تكملها قبل ما تنام" };
  }

  function formatTimeArabic(hhmm) {
    if (!hhmm || !hhmm.includes(":")) return "";
    const [hRaw, mRaw] = hhmm.split(":").map(Number);
    const period = hRaw >= 12 ? "م" : "ص";
    const h12 = hRaw % 12 === 0 ? 12 : hRaw % 12;
    return `${h12}:${String(mRaw).padStart(2, "0")} ${period}`;
  }

  /**
   * Checks daily verse, deadline reminder, and monthly confession alert.
   * Called when app opens/focuses and periodically every minute.
   */
  async function runScheduledChecks(state, saveFn) {
    if (!state || !isSupported() || Notification.permission !== "granted") return;

    const store = window.NotebookStore;
    const now = new Date();
    const todayKey = store.toDateKey(now);
    const nowMins = now.getHours() * 60 + now.getMinutes();
    const s = state.settings;
    let changed = false;

    // 1. Daily Bible Verse Notification
    if (s.verseNotifEnabled && s.lastVerseNotifDate !== todayKey) {
      const verseMins = parseTimeToMinutes(s.verseNotifTime || "07:30");
      if (nowMins >= verseMins) {
        const verse = window.getDailyVerse(now, 0);
        const sent = await show(
          "آية اليوم من نوتتك الروحية ✦",
          `«${verse.text}» (${verse.ref}) — متنساش تسجل صلواتك وقراءاتك النهارده.`,
          { tag: "daily-verse", url: "./index.html#today" }
        );
        if (sent) {
          s.lastVerseNotifDate = todayKey;
          changed = true;
        }
      }
    }

    // 2. Notebook Deadline Reminder
    if (s.deadlineEnabled && s.lastDeadlineNotifDate !== todayKey) {
      const deadlineMins = parseTimeToMinutes(s.deadlineTime || "22:00");
      if (nowMins >= deadlineMins) {
        const todayChecks = state.checks[todayKey] || {};
        const doneCount = state.habits.filter(h => Boolean(todayChecks[h.id])).length;
        const total = state.habits.length;
        if (doneCount < total) {
          const remaining = total - doneCount;
          const sent = await show(
            "تذكير النوتة الروحية",
            doneCount === 0
              ? "لسه مملتش نوتتك الروحية النهارده — خد دقيقتين وسجّل يومك وانهي بصلاة شكر."
              : `عاش! فاضلك ${remaining} من ${total} بند عشان تقفّل نوتة النهارده.`,
            { tag: "deadline-reminder", url: "./index.html#today" }
          );
          if (sent) {
            s.lastDeadlineNotifDate = todayKey;
            changed = true;
          }
        }
      }
    }

    // 3. Monthly Confession Check
    if (s.confessionNotifEnabled && state.confession.lastDate && s.lastConfessionNotifDate !== todayKey) {
      const elapsed = store.daysBetween(state.confession.lastDate, todayKey);
      const interval = Number(state.confession.intervalDays) || 30;
      if (elapsed >= interval) {
        const sent = await show(
          "تذكير بموعد الاعتراف",
          `عدّى ${elapsed} يوم على آخر اعتراف ليك. تقدر تحجز ميعاد مع أب اعترافك قريبًا.`,
          { tag: "confession-reminder", url: "./index.html#confession" }
        );
        if (sent) {
          s.lastConfessionNotifDate = todayKey;
          changed = true;
        }
      }
    }

    if (changed && typeof saveFn === "function") {
      saveFn(state);
    }
  }

  // Public VAPID key (safe to expose client-side; private key lives ONLY in GitHub Secrets)
  const VAPID_PUBLIC_KEY = "BAfhZDn4fZ34YUAoySgHzn2It8s8ZJBtBImFJvXAnjHciT3TxTj10Lc-Vrh-1rM7SWWDNpVqWmSjcFaNKGOUP4o";

  function urlBase64ToUint8Array(base64String) {
    const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
    const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
    const rawData = window.atob(base64);
    const outputArray = new Uint8Array(rawData.length);
    for (let i = 0; i < rawData.length; ++i) {
      outputArray[i] = rawData.charCodeAt(i);
    }
    return outputArray;
  }

  function isPushSupported() {
    return (
      typeof window !== "undefined" &&
      "serviceWorker" in navigator &&
      "PushManager" in window &&
      isSupported()
    );
  }

  async function getPushSubscription() {
    if (!isPushSupported()) return null;
    try {
      const reg = await navigator.serviceWorker.ready;
      return await reg.pushManager.getSubscription();
    } catch (e) {
      return null;
    }
  }

  async function subscribePush() {
    if (!isPushSupported()) {
      throw new Error("المتصفح الحالي لا يدعم إشعارات الخلفية (على الآيفون يجب تثبيت التطبيق على الشاشة الرئيسية أولًا).");
    }
    const perm = await requestPermission();
    if (perm !== "granted") {
      throw new Error("يجب السماح بالإشعارات أولًا من المتصفح.");
    }
    const reg = await navigator.serviceWorker.ready;
    const existing = await reg.pushManager.getSubscription();
    if (existing) return existing;
    return await reg.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: urlBase64ToUint8Array(VAPID_PUBLIC_KEY)
    });
  }

  async function unsubscribePush() {
    const sub = await getPushSubscription();
    if (!sub) return false;
    return await sub.unsubscribe();
  }

  window.NotebookNotifications = {
    VAPID_PUBLIC_KEY,
    isSupported,
    isPushSupported,
    getPermission,
    requestPermission,
    getPushSubscription,
    subscribePush,
    unsubscribePush,
    show,
    getCountdownToDeadline,
    formatTimeArabic,
    runScheduledChecks
  };
})();
