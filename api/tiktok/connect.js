import { fail, json, requireAdmin } from '../../lib/vercel/shared.js';
import { tiktokConfig, makeState, REDIRECT_URI, SCOPES } from '../../lib/vercel/tiktok.js';
export async function GET(req) {
  const denied = await requireAdmin(req); if (denied) return denied;
  const { key, secret } = tiktokConfig();
  if (!key || !secret) return fail('TIKTOK_CLIENT_KEY / TIKTOK_CLIENT_SECRET are not set in Vercel.', 503);
  const state = await makeState();
  const url = 'https://www.tiktok.com/v2/auth/authorize/?' + new URLSearchParams({client_key:key, scope:SCOPES, response_type:'code', redirect_uri:REDIRECT_URI, state});
  return json({ url });
}
