/* ==========================================================================
   GitHub Actions Web Push Sender — نوتتي الروحية
   Sends encrypted Web Push notifications even when the mobile app is closed.
   Secrets required in GitHub Actions:
     - VAPID_PUBLIC_KEY
     - VAPID_PRIVATE_KEY
     - VAPID_SUBJECT (mailto: or https:// URL)
     - PUSH_SUBSCRIPTION (JSON from phone's Settings -> Copy Subscription)
   Optional secrets:
     - LAST_CONFESSION_DATE (YYYY-MM-DD)
     - CONFESSION_INTERVAL_DAYS (default: 30)
   ========================================================================== */

const webpush = require("web-push");
const path = require("path");

// Reuse the exact same verified Arabic Bible verses from js/verses.js
global.window = {};
require(path.join(__dirname, "..", "js", "verses.js"));

const {
  VAPID_PUBLIC_KEY,
  VAPID_PRIVATE_KEY,
  VAPID_SUBJECT,
  PUSH_SUBSCRIPTION,
  LAST_CONFESSION_DATE,
  CONFESSION_INTERVAL_DAYS,
  PUSH_MODE
} = process.env;

function failGracefully(msg) {
  console.error(msg);
  process.exit(1);
}

if (!VAPID_PUBLIC_KEY || !VAPID_PRIVATE_KEY || !VAPID_SUBJECT) {
  failGracefully("Missing VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, or VAPID_SUBJECT secret.");
}

if (!PUSH_SUBSCRIPTION) {
  console.log(
    "PUSH_SUBSCRIPTION secret is not set yet. Open the app on your phone -> Settings -> Enable Background Push -> copy subscription JSON -> add GitHub Secret named PUSH_SUBSCRIPTION."
  );
  process.exit(0);
}

let subscription;
try {
  subscription = JSON.parse(PUSH_SUBSCRIPTION);
  if (!subscription || !subscription.endpoint || !subscription.keys) {
    throw new Error("Invalid subscription object");
  }
} catch (err) {
  failGracefully("PUSH_SUBSCRIPTION is not valid JSON from pushManager.subscribe().");
}

webpush.setVapidDetails(VAPID_SUBJECT, VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY);

// Current date in Egypt (Africa/Cairo)
function getCairoDateKey(date = new Date()) {
  const fmt = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Africa/Cairo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit"
  });
  return fmt.format(date); // YYYY-MM-DD
}

function parseKey(key) {
  const [y, m, d] = key.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}

function daysBetweenKeys(keyA, keyB) {
  return Math.round((parseKey(keyB) - parseKey(keyA)) / 86400000);
}

async function sendPayload(payload) {
  await webpush.sendNotification(subscription, JSON.stringify(payload), {
    TTL: 60 * 60 * 6, // keep undelivered notification for up to 6 hours if phone is offline
    urgency: "normal"
  });
  console.log("Push sent:", payload.tag, "-", payload.title);
}

async function main() {
  const mode = (PUSH_MODE || "verse").trim().toLowerCase();
  const todayKey = getCairoDateKey();
  const cairoDate = parseKey(todayKey);
  const verse = global.window.getDailyVerse(cairoDate, 0);
  const appUrl = "https://peter474.github.io/spiritual-notebook/";

  if (mode === "test") {
    await sendPayload({
      title: "إشعار تجريبي ناجح — نوتتي الروحية ✦",
      body: `إشعارات الخلفية شغّالة على موبايلك! «${verse.text}» (${verse.ref})`,
      tag: "push-test",
      url: `${appUrl}#today`,
      renotify: true
    });
    return;
  }

  if (mode === "verse") {
    await sendPayload({
      title: "آية اليوم — صباح مبارك ✦",
      body: `«${verse.text}» (${verse.ref}) — ابدأ يومك بصلاة باكر وسجّل نوتتك الروحية.`,
      tag: "daily-verse-push",
      url: `${appUrl}#today`
    });
    return;
  }

  if (mode === "deadline") {
    await sendPayload({
      title: "تذكير النوتة الروحية قبل النوم",
      body: "خد دقيقتين وراجع صلواتك وقراءاتك (ومذاكرتك) وسجّل يومك وانهي بصلاة شكر.",
      tag: "daily-deadline-push",
      url: `${appUrl}#today`
    });

    // Optional monthly confession check if user saved LAST_CONFESSION_DATE secret
    if (LAST_CONFESSION_DATE && /^\d{4}-\d{2}-\d{2}$/.test(LAST_CONFESSION_DATE.trim())) {
      const interval = Math.max(7, Number(CONFESSION_INTERVAL_DAYS) || 30);
      const elapsed = daysBetweenKeys(LAST_CONFESSION_DATE.trim(), todayKey);
      if (elapsed >= interval) {
        await sendPayload({
          title: "تذكير بموعد الاعتراف الشهري",
          body: `عدّى ${elapsed} يوم على آخر اعتراف ليك. تقدر ترتب ميعاد مع أب اعترافك قريبًا.`,
          tag: "monthly-confession-push",
          url: `${appUrl}#confession`
        });
      }
    }
    return;
  }

  failGracefully(`Unknown PUSH_MODE: ${mode}`);
}

main().catch((err) => {
  console.error("Failed to send push notification:", err.statusCode || "", err.body || err.message);
  process.exit(1);
});
