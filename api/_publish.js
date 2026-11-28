// Auto-publish for "app" tier members (the $19.99 app-only plan).
// Coaching clients still get drafts that Zane reviews. App members get their plan right away,
// EXCEPT when something needs a human: medications, medical conditions, eating-disorder history,
// under 18, pregnant. Those stay as drafts and Zane gets a ping.
import { sb, telegram, esc } from './_shared.js';

const now = () => new Date().toISOString();
export const isNone = (v) => !v || /^\s*(none|no|n\/a|na|nope|nothing|-)\s*\.?\s*$/i.test(String(v));

export async function tierOf(userId) {
  const [p] = await sb(`/rest/v1/profiles?select=tier&id=eq.${userId}`);
  return p?.tier || null;
}

// Archive the old published row, publish this one.
async function swapPublished(table, rowId, userId, fields) {
  await sb(`/rest/v1/${table}?user_id=eq.${userId}&status=eq.published`, { method: 'PATCH', body: JSON.stringify({ status: 'archived' }) });
  await sb(`/rest/v1/${table}?id=eq.${rowId}`, { method: 'PATCH', body: JSON.stringify({ status: 'published', published_at: now(), updated_at: now(), ...fields }) });
}

export async function publishProgram(rowId, userId, data) {
  await swapPublished('programs', rowId, userId, { data, title: data?.title || null, ai_notes: null });
}

export async function publishMealPlan(rowId, userId, data) {
  await swapPublished('meal_plans', rowId, userId, { data, ai_notes: null });
}

// Same matching rules as the app, so protocol supplements never duplicate what they already log.
const normName = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]/g, '');
const sameSupp = (a, b) => { const x = normName(a), y = normName(b); if (!x || !y) return false; return x === y || (Math.min(x.length, y.length) >= 5 && (x.includes(y) || y.includes(x))); };
const safeLink = (u) => (/^https:\/\//i.test(String(u || '').trim()) ? String(u).trim() : '');

export async function publishProtocol(rowId, userId, data) {
  const existing = await sb(`/rest/v1/supplements?select=id,name&user_id=eq.${userId}&archived=eq.false`);
  for (const it of data.items || []) {
    const fields = { dose: it.dose || null, timing: it.timing || null, note: it.purpose || null, link: safeLink(it.link) || null, source: 'protocol' };
    const match = existing.find((e) => sameSupp(e.name, it.name));
    if (match) await sb(`/rest/v1/supplements?id=eq.${match.id}`, { method: 'PATCH', body: JSON.stringify(fields) });
    else {
      const [row] = await sb('/rest/v1/supplements', { method: 'POST', headers: { Prefer: 'return=representation' }, body: JSON.stringify({ user_id: userId, name: it.name, ...fields }) });
      if (row) existing.push(row);
    }
  }
  await swapPublished('protocols', rowId, userId, { data, ai_notes: null, acknowledged_at: null });
}

export async function holdForReview(name, what, reason) {
  await telegram(`🔎 <b>App member needs a look</b>\n${esc(name)}'s ${what} was held for your review: ${esc(reason)}.\nCheck it in the Coach tab → App members.`);
}
