import { sendNotification, setVapidDetails } from "web-push";
import { db } from "@/lib/db";

export type PushPayload = {
  title: string;
  body: string;
  url?: string;
  tag?: string;
};

export function getVapidKeys() {
  return {
    publicKey: process.env.VAPID_PUBLIC_KEY?.trim() ?? "",
    privateKey: process.env.VAPID_PRIVATE_KEY?.trim() ?? "",
    subject: process.env.VAPID_SUBJECT?.trim() || "https://wareflow-inventory.vercel.app",
  };
}

export function isPushConfigured() {
  const keys = getVapidKeys();
  return Boolean(keys.publicKey && keys.privateKey);
}

let configured = false;

function configure() {
  const keys = getVapidKeys();
  if (!keys.publicKey || !keys.privateKey) return false;
  if (!configured) {
    setVapidDetails(keys.subject, keys.publicKey, keys.privateKey);
    configured = true;
  }
  return true;
}

type StoredSubscription = {
  endpoint: string;
  p256dh: string;
  auth: string;
};

async function deliver(subscriptions: StoredSubscription[], payload: PushPayload) {
  if (!configure() || subscriptions.length === 0) return { sent: 0, failed: 0 };

  let sent = 0;
  let failed = 0;
  const stale: string[] = [];

  await Promise.all(
    subscriptions.map(async (subscription) => {
      try {
        await sendNotification(
          {
            endpoint: subscription.endpoint,
            keys: { p256dh: subscription.p256dh, auth: subscription.auth },
          },
          JSON.stringify(payload),
          { TTL: 60 * 60 * 12 },
        );
        sent += 1;
      } catch (error) {
        failed += 1;
        const status = (error as { statusCode?: number }).statusCode;
        if (status === 404 || status === 410) stale.push(subscription.endpoint);
      }
    }),
  );

  if (stale.length) {
    await db.pushSubscription.deleteMany({ where: { endpoint: { in: stale } } }).catch(() => undefined);
  }

  return { sent, failed };
}

export async function sendPushToUser(userId: string, payload: PushPayload) {
  const subscriptions = await db.pushSubscription.findMany({
    where: { userId },
    select: { endpoint: true, p256dh: true, auth: true },
  });
  return deliver(subscriptions, payload);
}

export async function sendPushToWorkspace(workspaceId: string, payload: PushPayload) {
  const subscriptions = await db.pushSubscription.findMany({
    where: { workspaceId },
    select: { endpoint: true, p256dh: true, auth: true },
  });
  return deliver(subscriptions, payload);
}
