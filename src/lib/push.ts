import { fetchPushKey, removePushSubscription, savePushSubscription } from './api';

export type PushPermission = 'unsupported' | 'default' | 'granted' | 'denied';

export interface PushSetupResult {
  status: PushPermission;
  subscribed: boolean;
}

export function pushSupported(): boolean {
  return (
    typeof window !== 'undefined' &&
    'serviceWorker' in navigator &&
    'PushManager' in window &&
    'Notification' in window
  );
}

export function currentPushPermission(): PushPermission {
  if (!pushSupported()) return 'unsupported';
  return Notification.permission as PushPermission;
}

export function registerServiceWorker(): void {
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return;
  navigator.serviceWorker.register('/sw.js').catch((error) => {
    console.error('sw register failed', error);
  });
}

function urlBase64ToUint8Array(base64: string): Uint8Array {
  const padded = base64
    .replace(/-/g, '+')
    .replace(/_/g, '/')
    .padEnd(Math.ceil(base64.length / 4) * 4, '=');
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
  return bytes;
}

export function requestNotificationPermission(): Promise<PushPermission> {
  if (!pushSupported()) return Promise.resolve('unsupported');
  if (Notification.permission !== 'default') {
    return Promise.resolve(Notification.permission as PushPermission);
  }
  return Notification.requestPermission().then((result) => result as PushPermission);
}

export async function enablePushNotifications(
  permissionPromise?: Promise<PushPermission>,
): Promise<PushSetupResult> {
  if (!pushSupported()) return { status: 'unsupported', subscribed: false };
  let status = Notification.permission as PushPermission;
  if (status === 'default') {
    status = permissionPromise ? await permissionPromise : await requestNotificationPermission();
  }
  if (status !== 'granted') return { status, subscribed: false };
  try {
    await navigator.serviceWorker.register('/sw.js');
    const registration = await navigator.serviceWorker.ready;
    const { publicKey } = await fetchPushKey();
    let subscription = await registration.pushManager.getSubscription();
    if (!subscription) {
      subscription = await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(publicKey) as BufferSource,
      });
    }
    const json = subscription.toJSON();
    if (!json.endpoint || !json.keys?.p256dh || !json.keys?.auth) {
      return { status, subscribed: false };
    }
    await savePushSubscription({
      endpoint: json.endpoint,
      keys: { p256dh: json.keys.p256dh, auth: json.keys.auth },
    });
    return { status, subscribed: true };
  } catch (error) {
    console.error('push subscribe failed', error);
    return { status, subscribed: false };
  }
}

export async function disablePushNotifications(): Promise<void> {
  if (!pushSupported()) return;
  try {
    const registration = await navigator.serviceWorker.getRegistration();
    if (!registration) return;
    const subscription = await registration.pushManager.getSubscription();
    if (!subscription) return;
    try {
      await removePushSubscription(subscription.endpoint);
    } catch {
      // সার্ভারে না থাকলেও ব্রাউজারের সাবস্ক্রিপশন বন্ধ হবে
    }
    await subscription.unsubscribe();
  } catch (error) {
    console.error('push unsubscribe failed', error);
  }
}

export async function hasPushSubscription(): Promise<boolean> {
  if (!pushSupported() || Notification.permission !== 'granted') return false;
  try {
    const registration = await navigator.serviceWorker.getRegistration();
    if (!registration) return false;
    const subscription = await registration.pushManager.getSubscription();
    return subscription !== null;
  } catch {
    return false;
  }
}
