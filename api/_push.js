// Sends phone notifications (Web Push) using the free "web-push" package.
// Vercel env: VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY (make them at /app/push-setup.html), optional VAPID_SUBJECT.
import { env, sb } from './_shared.js';

let wp = null;
async function lib() {
  if (wp) return wp;
  if (!env('VAPID_PUBLIC_KEY') || !env('VAPID_PRIVATE_KEY')) return null;
  try {
    const mod = await import('web-push');
    wp = mod.default || mod;
    wp.setVapidDetails(env('VAPID_SUBJECT') || 'mailto:reedzane983@gmail.com', env('VAPID_PUBLIC_KEY'), env('VAPID_PRIVATE_KEY'));
    return wp;
  } catch (e) { console.error('web-push not available', e); return null; }
}
export const pushReady = () => !!(env('VAPID_PUBLIC_KEY') && env('VAPID_PRIVATE_KEY'));

// payload: { title, body, url, tag }
export async function sendPush(userId, payload) {
  const w = await lib(); if (!w) return 0;
  const subs = await sb(`/rest/v1/push_subscriptions?select=id,endpoint,p256dh,auth&user_id=eq.${userId}`).catch(() => []);
  let sent = 0;
  for (const s of subs) {
    try {
      await w.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, JSON.stringify({ url: '/app/', ...payload }), { TTL: 6 * 3600 });
      sent++;
    } catch (e) {
      // 404/410 = that phone unsubscribed or reinstalled; clean it up
      if (e.statusCode === 404 || e.statusCode === 410) await sb(`/rest/v1/push_subscriptions?id=eq.${s.id}`, { method: 'DELETE' }).catch(() => {});
      else console.error('push failed', e.statusCode, e.body);
    }
  }
  return sent;
}
