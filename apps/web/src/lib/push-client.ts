const OWNER_KEY = "twelfthman:push-owner";

export function supportsPush(): boolean {
  return (
    typeof window !== "undefined" &&
    window.isSecureContext &&
    "serviceWorker" in navigator &&
    "PushManager" in window &&
    "Notification" in window
  );
}

function rememberOwner(userId: string | null): void {
  try {
    if (userId === null) window.localStorage.removeItem(OWNER_KEY);
    else window.localStorage.setItem(OWNER_KEY, userId);
  } catch {
    // The native subscription works even if private mode prevents storage.
  }
}

function decodePublicKey(value: string): ArrayBuffer {
  const padding = "=".repeat((4 - (value.length % 4)) % 4);
  const binary = atob((value + padding).replace(/-/g, "+").replace(/_/g, "/"));
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  if (bytes.length !== 65 || bytes[0] !== 4)
    throw new Error("Invalid push key.");
  return bytes.buffer;
}

async function getSubscription(): Promise<PushSubscription | null> {
  if (!supportsPush()) return null;
  const registration = await navigator.serviceWorker.getRegistration("/");
  return registration ? registration.pushManager.getSubscription() : null;
}

export async function hasWicketSubscription(userId: string): Promise<boolean> {
  try {
    return (
      window.localStorage.getItem(OWNER_KEY) === userId &&
      Boolean(await getSubscription())
    );
  } catch {
    return false;
  }
}

export async function subscribeWicketAlerts(
  token: string,
  userId: string,
): Promise<void> {
  if (!supportsPush())
    throw new Error("Background notifications are unavailable on this device.");
  if ((await Notification.requestPermission()) !== "granted") {
    throw new Error(
      "Notification permission is required to enable wicket alerts.",
    );
  }
  const response = await fetch("/api/push/public-key", {
    cache: "no-store",
    signal: AbortSignal.timeout(8000),
  });
  if (!response.ok)
    throw new Error("Wicket alerts are temporarily unavailable.");
  const payload: unknown = await response.json();
  if (
    !payload ||
    typeof payload !== "object" ||
    !("publicKey" in payload) ||
    typeof payload.publicKey !== "string"
  ) {
    throw new Error("Wicket alerts are temporarily unavailable.");
  }
  const key = decodePublicKey(payload.publicKey);
  await navigator.serviceWorker.register("/sw.js", {
    scope: "/",
    updateViaCache: "none",
  });
  const registration = await navigator.serviceWorker.ready;
  const previous = await registration.pushManager.getSubscription();
  const subscription =
    previous ??
    (await registration.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: key,
    }));
  try {
    const { endpoint, keys } = subscription.toJSON();
    if (!endpoint || !keys?.p256dh || !keys.auth)
      throw new Error("Invalid device subscription.");
    const result = await fetch("/api/push/subscriptions", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        endpoint,
        keys: { p256dh: keys.p256dh, auth: keys.auth },
      }),
      signal: AbortSignal.timeout(8000),
    });
    if (!result.ok)
      throw new Error("Could not register your device for wicket alerts.");
    rememberOwner(userId);
  } catch (error) {
    // A failed registration must not leave a newly created device subscribed.
    if (!previous) await subscription.unsubscribe().catch(() => false);
    throw error;
  }
}

export async function unsubscribeWicketAlerts(
  token: string | null,
): Promise<void> {
  const subscription = await getSubscription();
  if (!subscription) {
    rememberOwner(null);
    return;
  }
  // Revoke the browser endpoint even if the API cannot be reached (for example,
  // when a device logs out offline). The push provider invalidates the endpoint.
  const revoke = token
    ? fetch("/api/push/subscriptions", {
        method: "DELETE",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ endpoint: subscription.endpoint }),
        signal: AbortSignal.timeout(8000),
      }).catch(() => null)
    : Promise.resolve(null);
  const removed = await subscription.unsubscribe();
  await revoke;
  if (!removed && (await getSubscription()))
    throw new Error("Could not disable wicket alerts. Try again.");
  rememberOwner(null);
}
