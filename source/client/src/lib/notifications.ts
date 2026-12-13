import "../../public/nrd-notification-policy.js";
import {
  recordNotification,
  type NrdNotification,
} from "./notificationHistory";
export type NotificationPreferences = {
  enabled: boolean;
  productAdded: boolean;
  codeChanged: boolean;
  suggestionFixed: boolean;
  appUpdate: boolean;
  promotionUpdated: boolean;
  trainingEnabled: boolean;
  encarteMode: "OFF" | "SIMPLE" | "DETAILED";
};
const contract = (globalThis as any).NrdNotificationPolicy as {
  defaults: NotificationPreferences;
  normalize: (raw: unknown) => NotificationPreferences;
  content: (
    payload: any,
    prefs: unknown,
    now?: number
  ) => NrdNotification | null;
};
export const defaultNotifications = contract.defaults;
export const notificationContent = contract.content;
const DEVICE_TOKEN = "nrd-web-push-token";
const REGISTERED_AT = "nrd-web-push-registered-at";
const CHECK_INTERVAL = 12 * 60 * 60 * 1000;
let queue: Promise<unknown> = Promise.resolve();

function serial<T>(operation: () => Promise<T>): Promise<T> {
  const next = queue.then(operation, operation);
  queue = next.catch(() => undefined);
  return next;
}

function timeout<T>(operation: Promise<T>, message: string, ms = 12000): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = window.setTimeout(() => reject(Error(message)), ms);
    operation.then(resolve, reject).finally(() => clearTimeout(timer)).catch(() => undefined);
  });
}
const env =
  (import.meta as ImportMeta & { env?: Record<string, string> }).env ?? {};
const VAPID =
  "BDKViD6OLPS4O8Av4-aTg7_NTRxFXpEIO5s3E8knkhqqe21nCAwm0HPg8K1jsHYQPMMAwg7IAnmn7t58e_RyikQ";
function db() {
  return new Promise<IDBDatabase>((resolve, reject) => {
    const req = indexedDB.open("nrd-pwa-preferences", 1);
    req.onupgradeneeded = () => {
      if (!req.result.objectStoreNames.contains("settings"))
        req.result.createObjectStore("settings");
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}
export async function readNotificationPreferences() {
  const database = await db();
  return new Promise<NotificationPreferences>((resolve, reject) => {
    const req = database
      .transaction("settings", "readonly")
      .objectStore("settings")
      .get("notifications");
    req.onsuccess = () => {
      database.close();
      resolve(contract.normalize(req.result));
    };
    req.onerror = () => { database.close(); reject(req.error); };
  });
}
async function registration(
  action: string,
  token: string,
  preferences: NotificationPreferences
) {
  const { nrdAuth } = await import("./firebase");
  // Public notices are available to guests too. A stale Firebase login must
  // not stop this installation from registering for public notices.
  const identity = await nrdAuth.currentUser?.getIdToken(false).catch(() => undefined);
  if (!env.VITE_SUPABASE_URL || !env.VITE_SUPABASE_ANON_KEY)
    throw Error("O servidor de notificações não está configurado nesta versão.");
  const response = await fetch(
    `${env.VITE_SUPABASE_URL}/functions/v1/send-fcm`,
    {
      method: "POST",
      headers: {
        apikey: env.VITE_SUPABASE_ANON_KEY,
        Authorization: `Bearer ${env.VITE_SUPABASE_ANON_KEY}`,
        "Content-Type": "application/json",
        ...(identity ? { "x-firebase-token": identity } : {}),
      },
      body: JSON.stringify({ action, webToken: token, preferences }),
      signal: AbortSignal.timeout(30000),
    }
  );
  const result = await response.json().catch(() => null);
  const confirmed = action === "REGISTER_WEB_TOKEN" ? result?.registered : result?.unregistered;
  if (!response.ok || result?.ok !== true || confirmed !== true)
    throw Error("O servidor não confirmou a inscrição. Confira a conexão e tente novamente.");
}
function hasPushSupport() {
  return "Notification" in window && "serviceWorker" in navigator && "PushManager" in window;
}

async function pushWorker(): Promise<ServiceWorkerRegistration> {
  const script = new URL("/firebase-messaging-sw.js", location.origin).href;
  const r = await timeout(navigator.serviceWorker.register(script, {
    scope: "/", updateViaCache: "none",
  }), "Não foi possível iniciar as notificações neste navegador.");
  if (r.active?.scriptURL === script && r.active.state === "activated") return r;
  const waiting = r.installing ?? r.waiting;
  if (!waiting) throw Error("O navegador não ativou o serviço de notificações. Reabra o NRD e tente novamente.");
  await timeout(new Promise<void>((resolve, reject) => {
    function changed() {
      if (waiting?.state === "activated") { waiting.removeEventListener("statechange", changed); resolve(); }
      else if (waiting?.state === "redundant") { waiting.removeEventListener("statechange", changed); reject(Error("O navegador não ativou o serviço de notificações.")); }
    }
    waiting.addEventListener("statechange", changed);
    changed();
  }), "O serviço de notificações demorou a iniciar. Reabra o NRD e tente novamente.");
  if (r.active?.scriptURL !== script) throw Error("O serviço de notificações ainda está atualizando.");
  return r;
}

async function registerDevice(prefs: NotificationPreferences) {
  const { nrdAuth } = await import("./firebase");
  const { isSupported, getMessaging, getToken } = await import("firebase/messaging");
  if (!(await isSupported()))
    throw Error("Notificações indisponíveis neste navegador. No iPhone, abra o PWA pela Tela de Início.");
  const worker = await pushWorker();
  const token = await timeout(getToken(getMessaging(nrdAuth.app), {
    vapidKey: VAPID, serviceWorkerRegistration: worker,
  }), "O navegador não confirmou a inscrição. Tente novamente.");
  if (!token) throw Error("Não foi possível identificar este navegador.");
  const old = localStorage.getItem(DEVICE_TOKEN);
  await registration("REGISTER_WEB_TOKEN", token, prefs);
  localStorage.setItem(DEVICE_TOKEN, token);
  localStorage.setItem(REGISTERED_AT, String(Date.now()));
  window.dispatchEvent(new Event("nrd-notification-registration"));
  if (old && old !== token) void registration("UNREGISTER_WEB_TOKEN", old, prefs).catch(() => undefined);
}

async function writePreferences(next: NotificationPreferences) {
  const database = await db();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = database.transaction("settings", "readwrite");
      tx.objectStore("settings").put(next, "notifications");
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
  } finally { database.close(); }
  window.dispatchEvent(new Event("nrd-notification-preferences"));
}

export async function saveNotificationPreferences(raw: NotificationPreferences) {
  const next = contract.normalize(raw);
  if (next.enabled) {
    if (!hasPushSupport())
      throw Error("Este navegador não oferece notificações. No iPhone, instale o PWA na Tela de Início.");
    if (Notification.permission !== "granted" && (await Notification.requestPermission()) !== "granted")
      throw Error("Permita as notificações nas configurações do navegador para receber os avisos.");
  }
  return serial(async () => {
    if (next.enabled) {
      await registerDevice(next);
      await writePreferences(next);
    } else {
      // Applies immediately on this device even if the network is down.
      await writePreferences(next);
      await removeOldRegistration(next).catch(() => undefined);
    }
    return next;
  });
}

async function removeOldRegistration(prefs: NotificationPreferences) {
  const token = localStorage.getItem(DEVICE_TOKEN);
  if (!token) return;
  await registration("UNREGISTER_WEB_TOKEN", token, prefs);
  localStorage.removeItem(DEVICE_TOKEN);
  localStorage.removeItem(REGISTERED_AT);
}

export function notificationRegistrationNeedsRefresh(
  token: string | null, lastConfirmed: number, now = Date.now()
) {
  return !token || !Number.isFinite(lastConfirmed) ||
    lastConfirmed <= 0 || lastConfirmed > now || now - lastConfirmed >= CHECK_INTERVAL;
}

export async function notificationDeliveryStatus() {
  const prefs = await readNotificationPreferences();
  if (!prefs.enabled) return "Desativadas neste dispositivo.";
  if (!hasPushSupport()) return "Este navegador não oferece notificações.";
  if (Notification.permission === "denied") return "Permissão bloqueada nas configurações do navegador.";
  if (Notification.permission !== "granted") return "Toque em Salvar notificações para permitir os avisos.";
  if (!localStorage.getItem(DEVICE_TOKEN) || !Number(localStorage.getItem(REGISTERED_AT)))
    return "Inscrição ainda não confirmada. Toque em Salvar notificações para tentar novamente.";
  return "Inscrição confirmada neste dispositivo.";
}
export async function receiveNotification(payload: any) {
  const prefs = await readNotificationPreferences();
  const content = contract.content(payload, prefs);
  if (!content) return;
  const fresh = await recordNotification(content).catch(() => true);
  if (
    fresh &&
    "Notification" in window &&
    Notification.permission === "granted"
  ) {
    const worker = await navigator.serviceWorker.ready;
    await worker.showNotification(content.title, {
      body: content.body,
      tag: content.id,
      icon: "/manus-storage/nrd-icon-original-user_0cf71537.png",
      data: { url: content.url, notificationId: content.id },
    });
  }
}
export function listenForegroundNotifications() {
  let stop: (() => void) | undefined, disposed = false, connecting = false, lastAttempt = 0;
  async function connect() {
    if (disposed || connecting || !hasPushSupport()) return;
    connecting = true;
    try {
      const prefs = await readNotificationPreferences();
      if (!prefs.enabled || Notification.permission !== "granted") {
        stop?.();
        stop = undefined;
        if (!prefs.enabled && navigator.onLine) {
          await serial(async () => {
            const saved = await readNotificationPreferences();
            if (!saved.enabled) await removeOldRegistration(saved);
          }).catch(() => undefined);
        }
        return;
      }
      // Consent was granted in the browser. Restore missing/expired
      // subscriptions without asking again or switching any category on.
      if (navigator.onLine && Date.now() - lastAttempt > 60000 &&
          notificationRegistrationNeedsRefresh(localStorage.getItem(DEVICE_TOKEN), Number(localStorage.getItem(REGISTERED_AT)))) {
        lastAttempt = Date.now();
        await serial(async () => {
          const saved = await readNotificationPreferences();
          if (!disposed && saved.enabled && Notification.permission === "granted" &&
              notificationRegistrationNeedsRefresh(localStorage.getItem(DEVICE_TOKEN), Number(localStorage.getItem(REGISTERED_AT)))) {
            await registerDevice(saved);
          }
        }).catch(() => undefined);
      }
      if (disposed || stop || !localStorage.getItem(DEVICE_TOKEN)) return;
      const { nrdAuth } = await import("./firebase");
      const { isSupported, getMessaging, onMessage } = await import("firebase/messaging");
      if (disposed || !(await isSupported())) return;
      stop = onMessage(getMessaging(nrdAuth.app), payload => {
        void receiveNotification(payload).catch(() => undefined);
      });
    } finally { connecting = false; }
  }
  const update = () => { void connect().catch(() => undefined); };
  const visible = () => { if (document.visibilityState === "visible") update(); };
  update();
  window.addEventListener("nrd-notification-preferences", update);
  window.addEventListener("online", update);
  window.addEventListener("focus", update);
  document.addEventListener("visibilitychange", visible);
  return () => {
    disposed = true;
    stop?.();
    window.removeEventListener("nrd-notification-preferences", update);
    window.removeEventListener("online", update);
    window.removeEventListener("focus", update);
    document.removeEventListener("visibilitychange", visible);
  };
}
