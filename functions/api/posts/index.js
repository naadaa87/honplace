import { json, bad, uid, now, ipHash, clean, validCat, looksBlocked, tooMany } from '../_util.js';
import { memberFromRequest, award } from '../_member.js';

const SEL = `id, category, nickname, body, space_id, space_name, metoo, thanks, going, comments, created_at`;

export async function onRequestGet({ request, env }) {
  if (!env.DB) return json({ ready: false, posts: [] }, 503);
  const u = new URL(request.url);
  const category = u.searchParams.get('category') || '';
  const space = u.searchParams.get('space') || '';
  const limit = Math.min(parseInt(u.searchParams.get('limit') || '30', 10) || 30, 100);
  const build = (withLv) => {
    let sql = withLv
      ? `SELECT ${SEL.split(', ').map((c) => 'p.' + c).join(', ')}, CASE WHEN m.show_badge = 1 THEN m.level END AS lv FROM posts p LEFT JOIN members m ON m.id = p.member_id WHERE p.hidden = 0`
      : `SELECT ${SEL} FROM posts p WHERE p.hidden = 0`;
    const args = [];
    if (category && validCat(category)) { sql += ' AND p.category = ?'; args.push(category); }
    if (space) { sql += ' AND p.space_id = ?'; args.push(space); }
    sql += ' ORDER BY p.created_at DESC LIMIT ?'; args.push(limit);
    return env.DB.prepare(sql).bind(...args).all();
  };
  let withLv = true;
  let results;
  try { ({ results } = await build(true)); } catch { withLv = false; ({ results } = await build(false)); }   // 회원 마이그레이션 전
  const ids = results.map((p) => p.id);
  const replies = {};
  if (ids.length) {
    const ph = ids.map(() => '?').join(',');
    const cq = withLv
      ? `SELECT c.id, c.post_id, c.nickname, c.body, c.is_host, c.created_at, CASE WHEN m.show_badge = 1 THEN m.level END AS lv FROM comments c LEFT JOIN members m ON m.id = c.member_id WHERE c.hidden = 0 AND c.post_id IN (${ph}) ORDER BY c.created_at ASC`
      : `SELECT id, post_id, nickname, body, is_host, created_at FROM comments WHERE hidden = 0 AND post_id IN (${ph}) ORDER BY created_at ASC`;
    const { results: cs } = await env.DB.prepare(cq).bind(...ids).all();
    for (const c of cs) (replies[c.post_id] = replies[c.post_id] || []).push(c);
  }
  return json({ ready: true, posts: results.map((p) => ({ ...p, replies: replies[p.id] || [] })) });
}

export async function onRequestPost({ request, env }) {
  if (!env.DB) return bad('데이터베이스가 아직 연결되지 않았습니다', 503);
  let b; try { b = await request.json(); } catch { return bad('잘못된 요청입니다'); }
  const category = clean(b.category, 20);
  const nickname = clean(b.nickname, 30) || '이름 없음';
  const body = clean(b.body, 600);
  if (!validCat(category)) return bad('글 종류가 올바르지 않습니다');
  if (body.length < 1) return bad('내용을 적어 주세요');
  if (looksBlocked(body)) return bad('연락처나 링크는 남길 수 없어요');
  const hash = await ipHash(request, env);
  if (await tooMany(env, 'posts', hash, 5)) return bad('잠시 후 다시 써 주세요', 429);
  const post = {
    id: uid('p'), category, nickname, body,
    space_id: clean(b.space_id, 60) || null, space_name: clean(b.space_name, 60) || null,
    metoo: 0, thanks: 0, going: 0, comments: 0, created_at: now()
  };
  const member = await memberFromRequest(request, env);
  if (member) {
    await env.DB.prepare(`INSERT INTO posts (id, category, nickname, body, space_id, space_name, ip_hash, member_id, created_at) VALUES (?,?,?,?,?,?,?,?,?)`)
      .bind(post.id, post.category, post.nickname, post.body, post.space_id, post.space_name, hash, member.id, post.created_at).run();
    if (member.show_badge) post.lv = member.level;
  } else {
    await env.DB.prepare(`INSERT INTO posts (id, category, nickname, body, space_id, space_name, ip_hash, created_at) VALUES (?,?,?,?,?,?,?,?)`)
      .bind(post.id, post.category, post.nickname, post.body, post.space_id, post.space_name, hash, post.created_at).run();
  }
  const g = member ? await award(env, request, member, 'post', post.id) : null;
  if (g?.levelUp && member.show_badge) post.lv = g.levelUp.lv;
  return json({ post: { ...post, replies: [] }, gained: g ? [g] : [], levelUp: g?.levelUp || null }, 201);
}
