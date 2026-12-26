import { createHash, randomBytes } from 'node:crypto';
import { query } from './db.js';
export const REDIRECT_URI = 'https://neo-site-flax.vercel.app/api/tiktok/callback';
export const SCOPES = 'user.info.basic,video.list';
export const tiktokConfig = () => ({ key: process.env.TIKTOK_CLIENT_KEY || '', secret: process.env.TIKTOK_CLIENT_SECRET || '' });
export async function ensureTables() {
  await query(`CREATE TABLE IF NOT EXISTS tiktok_connection (id INTEGER PRIMARY KEY CHECK (id=1), token_payload TEXT NOT NULL, access_expires_at BIGINT NOT NULL, refresh_expires_at BIGINT NOT NULL, open_id TEXT NOT NULL, scope TEXT NOT NULL, display_name TEXT, avatar_url TEXT, profile_url TEXT, updated_at BIGINT NOT NULL)`);
  await query(`CREATE TABLE IF NOT EXISTS tiktok_feed_cache (id INTEGER PRIMARY KEY CHECK (id=1), payload_json TEXT NOT NULL, updated_at BIGINT NOT NULL)`);
  await query(`CREATE TABLE IF NOT EXISTS tiktok_oauth_states (state_hash TEXT PRIMARY KEY, created_at BIGINT NOT NULL, expires_at BIGINT NOT NULL)`);
}
export const hashState = s => createHash('sha256').update(s).digest('hex');
export async function makeState() {
  await ensureTables();
  const state = randomBytes(24).toString('hex'); const now = Date.now();
  await query('DELETE FROM tiktok_oauth_states WHERE expires_at < $1', [now]);
  await query('INSERT INTO tiktok_oauth_states (state_hash, created_at, expires_at) VALUES ($1,$2,$3)', [hashState(state), now, now + 10*60*1000]);
  return state;
}
export async function consumeState(state) {
  if (!state) return false; await ensureTables();
  const { rows } = await query('DELETE FROM tiktok_oauth_states WHERE state_hash=$1 AND expires_at>$2 RETURNING state_hash', [hashState(state), Date.now()]);
  return rows.length > 0;
}
async function tokenRequest(params) {
  const { key, secret } = tiktokConfig();
  const body = new URLSearchParams({ client_key: key, client_secret: secret, ...params });
  const res = await fetch('https://open.tiktokapis.com/v2/oauth/token/', { method:'POST', headers:{'content-type':'application/x-www-form-urlencoded'}, body });
  const data = await res.json().catch(()=>({}));
  if (!res.ok || !data.access_token) throw new Error(data.error_description || data.error || `TikTok token error ${res.status}`);
  return data;
}
export const exchangeCode = code => tokenRequest({ code, grant_type:'authorization_code', redirect_uri: REDIRECT_URI });
export const refreshToken = refresh_token => tokenRequest({ grant_type:'refresh_token', refresh_token });
export async function saveConnection(tok, profile={}) {
  await ensureTables(); const now = Date.now();
  await query(`INSERT INTO tiktok_connection (id,token_payload,access_expires_at,refresh_expires_at,open_id,scope,display_name,avatar_url,profile_url,updated_at)
    VALUES (1,$1,$2,$3,$4,$5,$6,$7,$8,$9) ON CONFLICT (id) DO UPDATE SET token_payload=EXCLUDED.token_payload,access_expires_at=EXCLUDED.access_expires_at,refresh_expires_at=EXCLUDED.refresh_expires_at,open_id=EXCLUDED.open_id,scope=EXCLUDED.scope,display_name=COALESCE(EXCLUDED.display_name,tiktok_connection.display_name),avatar_url=COALESCE(EXCLUDED.avatar_url,tiktok_connection.avatar_url),profile_url=COALESCE(EXCLUDED.profile_url,tiktok_connection.profile_url),updated_at=EXCLUDED.updated_at`,
    [JSON.stringify(tok), now + (tok.expires_in||86400)*1000, now + (tok.refresh_expires_in||31536000)*1000, tok.open_id||'', tok.scope||SCOPES, profile.display_name||null, profile.avatar_url||null, profile.profile_url||null, now]);
}
export async function getConnection() {
  await ensureTables();
  const { rows } = await query('SELECT * FROM tiktok_connection WHERE id=1');
  if (!rows[0]) return null;
  let tok; try { tok = JSON.parse(rows[0].token_payload); } catch { return null; }
  if (Date.now() > Number(rows[0].access_expires_at) - 5*60*1000 && tok.refresh_token) {
    tok = await refreshToken(tok.refresh_token); await saveConnection(tok);
  }
  return { ...rows[0], tok };
}
export async function fetchProfile(access) {
  const res = await fetch('https://open.tiktokapis.com/v2/user/info/?fields=open_id,avatar_url,display_name,username', { headers:{Authorization:`Bearer ${access}`} });
  const data = await res.json().catch(()=>({})); return data?.data?.user || {};
}
export async function fetchVideos(access) {
  const fields = 'id,title,video_description,duration,cover_image_url,share_url,create_time,view_count,like_count';
  const res = await fetch(`https://open.tiktokapis.com/v2/video/list/?fields=${fields}`, { method:'POST', headers:{Authorization:`Bearer ${access}`,'content-type':'application/json'}, body: JSON.stringify({max_count:12}) });
  const data = await res.json().catch(()=>({}));
  if (!res.ok || data?.error?.code && data.error.code !== 'ok') throw new Error(data?.error?.message || `TikTok video error ${res.status}`);
  return data?.data?.videos || [];
}
