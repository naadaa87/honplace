import { json, bad } from '../../_util.js';
export async function onRequestGet({ params, env }) {
  if (!env.DB) return json({ ready: false }, 503);
  let p, results;
  try {
    p = await env.DB.prepare(`SELECT p.id, p.category, p.nickname, p.body, p.space_id, p.space_name, p.metoo, p.thanks, p.going, p.comments, p.created_at, CASE WHEN m.show_badge = 1 THEN m.level END AS lv FROM posts p LEFT JOIN members m ON m.id = p.member_id WHERE p.id = ? AND p.hidden = 0`).bind(params.id).first();
    if (!p) return bad('글을 찾을 수 없습니다', 404);
    ({ results } = await env.DB.prepare(`SELECT c.id, c.nickname, c.body, c.is_host, c.created_at, CASE WHEN m.show_badge = 1 THEN m.level END AS lv FROM comments c LEFT JOIN members m ON m.id = c.member_id WHERE c.post_id = ? AND c.hidden = 0 ORDER BY c.created_at ASC`).bind(params.id).all());
  } catch {
    /* 회원 마이그레이션 전 */
    p = await env.DB.prepare(`SELECT id, category, nickname, body, space_id, space_name, metoo, thanks, going, comments, created_at FROM posts WHERE id = ? AND hidden = 0`).bind(params.id).first();
    if (!p) return bad('글을 찾을 수 없습니다', 404);
    ({ results } = await env.DB.prepare(`SELECT id, nickname, body, is_host, created_at FROM comments WHERE post_id = ? AND hidden = 0 ORDER BY created_at ASC`).bind(params.id).all());
  }
  return json({ post: { ...p, replies: results } });
}
