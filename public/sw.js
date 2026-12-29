const DEFAULT_NOTICE = {
  title: 'খামার খাতায় নতুন পরিবর্তন',
  body: 'কেউ একটি হিসাব যোগ বা বদল করেছেন। খুলে দেখুন।',
};

self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

async function readLatestNotice() {
  try {
    const response = await fetch('/api/notifications/latest', { cache: 'no-store' });
    if (!response.ok) return null;
    const data = await response.json();
    return data && data.notification ? data.notification : null;
  } catch {
    return null;
  }
}

self.addEventListener('push', (event) => {
  event.waitUntil(
    (async () => {
      const notice = await readLatestNotice();
      const title = notice && notice.title ? notice.title : DEFAULT_NOTICE.title;
      const body = notice && notice.body ? notice.body : DEFAULT_NOTICE.body;
      await self.registration.showNotification(title, {
        body,
        icon: '/icon-192.png',
        badge: '/icon-192.png',
        lang: 'bn',
        tag: notice ? `khamar-notice-${notice.id}` : 'khamar-notice',
        renotify: true,
        vibrate: [120, 60, 120],
        data: { url: '/', noticeId: notice ? notice.id : null },
      });
    })(),
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const targetUrl = (event.notification.data && event.notification.data.url) || '/';
  event.waitUntil(
    (async () => {
      const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      for (const client of windows) {
        if ('focus' in client) {
          try {
            await client.focus();
            if ('navigate' in client) await client.navigate(targetUrl);
            return;
          } catch {
            // try next window
          }
        }
      }
      if (self.clients.openWindow) await self.clients.openWindow(targetUrl);
    })(),
  );
});
