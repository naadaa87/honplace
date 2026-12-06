/* 이달의 단골 · 명예석 명단 (공개)
   GET /api/member/rank → { month: [{nick, level, levelName, pts}], honor: [{nick}], total }
   이름은 '명단 공개'를 켠 회원만 나옵니다. */
import { json, kst } from '../_util.js';
import { rules } from '../_member.js';

export async function onRequestGet({ request, env }) {
  if (!env.DB) return json({ month: [], honor: [], total: 0 });
  try {
    const R = await rules(env, request);
    const name = (lv) => (R.levels.find((x) => x.lv === lv) || {}).name || '';
    const ym = kst().day.slice(0, 7);
    const { results: month } = await env.DB.prepare(
      `SELECT m.nick, m.level, SUM(p.pts) AS pts FROM mpoints p JOIN members m ON m.id = p.member_id
        WHERE p.day >= ? AND m.show_rank = 1 AND m.status = 'ok' AND m.level >= 4
        GROUP BY m.id ORDER BY pts DESC LIMIT 10`
    ).bind(ym + '-01').all();
    const { results: honor } = await env.DB.prepare(
      `SELECT nick FROM members WHERE level >= 6 AND show_rank = 1 AND status = 'ok' ORDER BY points DESC LIMIT 50`
    ).all();
    const total = (await env.DB.prepare(`SELECT COUNT(*) AS n FROM members WHERE status = 'ok'`).first())?.n || 0;
    const byLevel = (await env.DB.prepare(`SELECT level, COUNT(*) AS n FROM members WHERE status = 'ok' GROUP BY level`).all()).results;
    return json({ month: month.map((x) => ({ ...x, levelName: name(x.level) })), honor, total, byLevel }, 200, { 'Cache-Control': 'public, max-age=120' });
  } catch {
    return json({ month: [], honor: [], total: 0, byLevel: [] });
  }
}
