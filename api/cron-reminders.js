// Runs every hour (Vercel Cron). Sends each person their daily reminder at the hour they picked,
// only if they haven't finished today's supplements / Lock In yet. Never more than once a day.
// Vercel env: CRON_SECRET (any long random text). Vercel sends it automatically with each cron run.
import { env, sb, json } from './_shared.js';
import { sendPush, pushReady } from './_push.js';

function localParts(tz) {
  try {
    const f = new Intl.DateTimeFormat('en-CA', { timeZone: tz || 'America/Chicago', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hour12: false });
    const p = Object.fromEntries(f.formatToParts(new Date()).map((x) => [x.type, x.value]));
    return { date: `${p.year}-${p.month}-${p.day}`, hour: Number(p.hour) % 24 };
  } catch { return null; }
}
const addDays = (d, n) => { const t = new Date(d + 'T12:00:00Z'); t.setUTCDate(t.getUTCDate() + n); return t.toISOString().slice(0, 10); };

export async function GET(request) {
  const secret = env('CRON_SECRET');
  if (!secret || request.headers.get('authorization') !== `Bearer ${secret}`) return json({ error: 'Unauthorized' }, 401);
  if (!pushReady()) return json({ ok: true, skipped: 'push keys not set' });

  const people = await sb('/rest/v1/user_settings?select=user_id,reminder_hour,reminder_tz,last_reminder_on&reminders_on=eq.true');
  let sent = 0, checked = 0;
  for (const p of people) {
    const lp = localParts(p.reminder_tz);
    if (!lp || p.reminder_hour == null || lp.hour !== Number(p.reminder_hour) || p.last_reminder_on === lp.date) continue;
    checked++;
    const [prof] = await sb(`/rest/v1/profiles?select=active,tier,full_name&id=eq.${p.user_id}`);
    if (!prof?.active) continue;
    const [sups, logs, daily, weekly] = await Promise.all([
      sb(`/rest/v1/supplements?select=id&user_id=eq.${p.user_id}&archived=eq.false`),
      sb(`/rest/v1/supplement_logs?select=supplement_id&user_id=eq.${p.user_id}&log_date=eq.${lp.date}`),
      sb(`/rest/v1/checkins?select=id&user_id=eq.${p.user_id}&kind=eq.daily&check_date=eq.${lp.date}`).catch(() => []),
      sb(`/rest/v1/checkins?select=check_date&user_id=eq.${p.user_id}&kind=eq.weekly&order=check_date.desc&limit=1`).catch(() => []),
    ]);
    const left = Math.max(0, sups.length - new Set(logs.map((l) => l.supplement_id)).size);
    const todo = [];
    if (left) todo.push(`${left} supplement${left > 1 ? 's' : ''} left`);
    if (!daily.length) todo.push('your daily Lock In');
    const coached = prof.tier === 'fitness' || prof.tier === 'transformation';
    if (coached && (!weekly.length || weekly[0].check_date <= addDays(lp.date, -7))) todo.push('your weekly check-in');
    if (!todo.length) continue;   // already locked in today, don't bug them
    const first = (prof.full_name || '').split(' ')[0];
    const n = await sendPush(p.user_id, { title: first ? `Lock in, ${first}` : 'Time to lock in', body: `Still to do: ${todo.join(', ')}.`, tag: 'daily' });
    if (n) { sent++; await sb(`/rest/v1/user_settings?user_id=eq.${p.user_id}`, { method: 'PATCH', body: JSON.stringify({ last_reminder_on: lp.date }) }).catch(() => {}); }
  }
  return json({ ok: true, checked, sent });
}
