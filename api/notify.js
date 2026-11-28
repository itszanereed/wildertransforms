// Small notifications the app triggers:
//  { type: 'message', id }         → client wrote Zane: Telegram ping. Zane wrote a client: phone notification.
//  { type: 'checkin_reply', id }   → Zane replied to a weekly check-in: phone notification to the client.
//  { type: 'test' }                → send yourself a test notification.
import { sb, caller, telegram, json, esc } from './_shared.js';
import { sendPush, pushReady } from './_push.js';

const cleanId = (v) => String(v || '').replace(/[^0-9a-f-]/gi, '');
export async function POST(request) {
  const who = await caller(request).catch((e) => ({ err: String(e.message || e) }));
  if (!who.profile) return json({ error: who.err || 'Not logged in' }, 401);
  const me = who.profile;
  let body = {};
  try { body = await request.json(); } catch { /* none */ }

  if (body.type === 'test') {
    if (!pushReady()) return json({ error: 'Push keys are not set in Vercel yet.' }, 503);
    const n = await sendPush(me.id, { title: 'Wilder Transforms', body: "Notifications are on. Let's lock in. 🔒", tag: 'test' });
    return n ? json({ ok: true, sent: n }) : json({ error: 'No phone is subscribed yet. Turn on reminders first.' }, 400);
  }

  if (body.type === 'message') {
    const [m] = await sb(`/rest/v1/messages?select=id,client_id,sender_id,body,created_at&id=eq.${cleanId(body.id)}`);
    if (!m || m.sender_id !== me.id) return json({ error: 'Message not found' }, 404);
    if (Date.now() - new Date(m.created_at).getTime() > 10 * 60 * 1000) return json({ ok: true, skipped: 'old' });
    if (m.sender_id === m.client_id) {
      await telegram(`💬 <b>${esc(me.full_name || me.email)}</b>\n${esc(m.body.slice(0, 500))}\n\nReply in the Coach tab.`);
    } else if (me.is_coach) {
      await sendPush(m.client_id, { title: 'Zane', body: m.body.slice(0, 160), tag: 'msg', url: '/app/?chat=1' });
    }
    return json({ ok: true });
  }

  if (body.type === 'checkin_reply') {
    if (!me.is_coach) return json({ error: 'Coach only' }, 403);
    const [c] = await sb(`/rest/v1/checkins?select=id,user_id,coach_reply&id=eq.${cleanId(body.id)}`);
    if (!c?.coach_reply) return json({ error: 'No reply found' }, 404);
    await sendPush(c.user_id, { title: 'Zane replied to your check-in', body: c.coach_reply.slice(0, 160), tag: 'reply' });
    return json({ ok: true });
  }
  return json({ error: 'Unknown notification' }, 400);
}
