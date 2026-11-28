// The app asks for the public push key here (it's safe to share; the private one stays in Vercel).
import { env, json } from './_shared.js';
export function GET() {
  const key = env('VAPID_PUBLIC_KEY');
  return key ? json({ key }) : json({ error: 'Push notifications are not set up yet (VAPID_PUBLIC_KEY missing in Vercel).' }, 503);
}
