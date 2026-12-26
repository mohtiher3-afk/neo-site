import { json, query } from '../../lib/vercel/shared.js';
import { ensureTables, getConnection, fetchVideos } from '../../lib/vercel/tiktok.js';
export async function GET() {
  try {
    await ensureTables();
    const { rows } = await query('SELECT payload_json, updated_at FROM tiktok_feed_cache WHERE id=1');
    const cached = rows[0] ? JSON.parse(rows[0].payload_json) : null;
    if (cached && Date.now() - Number(rows[0].updated_at) < 30*60*1000) return json(cached);
    const conn = await getConnection();
    if (!conn) return json(cached || { connected:false, videos:[] });
    const videos = await fetchVideos(conn.tok.access_token);
    const payload = { connected:true, displayName:conn.display_name, avatarUrl:conn.avatar_url, profileUrl:conn.profile_url, videos: videos.map(v=>({id:v.id,title:v.title||v.video_description||'NEO on TikTok',cover:v.cover_image_url,url:v.share_url,views:v.view_count||0,likes:v.like_count||0,createdAt:v.create_time||null})) };
    await query(`INSERT INTO tiktok_feed_cache (id,payload_json,updated_at) VALUES (1,$1,$2) ON CONFLICT (id) DO UPDATE SET payload_json=EXCLUDED.payload_json,updated_at=EXCLUDED.updated_at`, [JSON.stringify(payload), Date.now()]);
    return json(payload);
  } catch (e) { return json({ connected:false, videos:[], error:String(e.message||e) }, 200); }
}
