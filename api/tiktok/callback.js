import { consumeState, exchangeCode, fetchProfile, saveConnection } from '../../lib/vercel/tiktok.js';
export async function GET(req) {
  const u = new URL(req.url); const code = u.searchParams.get('code'); const state = u.searchParams.get('state');
  const back = ok => Response.redirect(`https://neo-site-flax.vercel.app/admin.html?tiktok=${ok?'connected':'error'}`, 302);
  try {
    if (!code || !(await consumeState(state))) return back(false);
    const tok = await exchangeCode(code);
    const p = await fetchProfile(tok.access_token).catch(()=>({}));
    await saveConnection(tok, { display_name:p.display_name, avatar_url:p.avatar_url, profile_url:p.username?`https://www.tiktok.com/@${p.username}`:null });
    return back(true);
  } catch { return back(false); }
}
