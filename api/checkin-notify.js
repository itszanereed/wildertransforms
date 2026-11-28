// Pings Zane on Telegram when a client sends their weekly check-in.
// The app calls this right after saving the check-in. Only the client who owns the check-in can trigger it.
import { sb, caller, telegram, json, esc } from './_shared.js';

export async function POST(request) {
  const who = await caller(request).catch((e) => ({ err: String(e.message || e) }));
  if (!who.profile) return json({ error: who.err || 'Not logged in' }, 401);
  let body = {};
  try { body = await request.json(); } catch { /* none */ }
  const id = String(body.id || '').replace(/[^0-9a-f-]/gi, '');
  if (!id) return json({ error: 'Missing check-in id' }, 400);

  const [c] = await sb(`/rest/v1/checkins?select=id,user_id,kind,answers,photos,created_at&id=eq.${id}&user_id=eq.${who.profile.id}`);
  if (!c || c.kind !== 'weekly') return json({ error: 'Check-in not found' }, 404);
  if (Date.now() - new Date(c.created_at).getTime() > 30 * 60 * 1000) return json({ ok: true, skipped: 'old' });

  const a = c.answers || {}, name = who.profile.full_name || who.profile.email;
  const lines = [
    `📸 <b>Weekly check-in</b> from ${esc(name)}`,
    a.week != null ? `Week: <b>${esc(a.week)}/10</b>` : null,
    a.workouts != null ? `Workouts: ${esc(a.workouts)}` : null,
    a.nutrition != null ? `On plan: ${esc(a.nutrition)}/10` : null,
    a.win ? `🏆 ${esc(String(a.win).slice(0, 200))}` : null,
    a.hard ? `🧱 ${esc(String(a.hard).slice(0, 200))}` : null,
    a.need ? `🙋 ${esc(String(a.need).slice(0, 200))}` : null,
    (c.photos || []).length ? `🖼 ${c.photos.length} progress photo${c.photos.length > 1 ? 's' : ''}` : null,
    'Reply in the Coach tab.',
  ].filter(Boolean);
  await telegram(lines.join('\n'));
  return json({ ok: true });
}
