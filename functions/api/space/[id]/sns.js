/* 한 지점의 업체 인스타그램 게시물 (공개)
   GET /api/space/<id>/sns → { posts: [{ id, url, kind, code }] } */
import { json } from '../../_util.js';
import { SPACE_ID } from '../../_photos.js';
import { SNS_COLS, toPublic } from '../../_sns.js';

export async function onRequestGet({ params, env }) {
  if (!env.DB) return json({ ready: false, posts: [] });
  if (!SPACE_ID.test(params.id || '')) return json({ posts: [] });
  try {
    const { results } = await env.DB.prepare(
      `SELECT ${SNS_COLS} FROM sns_posts WHERE space_id = ? AND hidden = 0 ORDER BY sort ASC, created_at ASC LIMIT 6`
    ).bind(params.id).all();
    return json({ ready: true, posts: results.map(toPublic) }, 200, { 'Cache-Control': 'public, max-age=60' });
  } catch {
    return json({ ready: false, posts: [] });
  }
}
