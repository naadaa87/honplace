/* 다녀왔어요 도장
   GET  /api/member/stamp?space=ID   → { stamped, tip, canTip, level }
   POST /api/member/stamp { space_id, on }  도장 찍기(on=true) / 지우기(on=false, 포인트는 남음) */
import { json, bad, now } from '../_util.js';
import { memberFromRequest, needLogin, spaceMap, stampMeta, award, refreshLevel, rules, tipFrom } from '../_member.js';

const SPACE = /^[a-z0-9-]{2,60}$/;

export async function onRequestGet({ request, env }) {
  const m = await memberFromRequest(request, env);
  const id = new URL(request.url).searchParams.get('space') || '';
  if (!m) return json({ member: false });
  if (!SPACE.test(id)) return bad('잘못된 요청입니다');
  const s = await env.DB.prepare('SELECT created_at FROM mstamps WHERE member_id = ? AND space_id = ?').bind(m.id, id).first();
  const t = await env.DB.prepare('SELECT id, body, hidden FROM mtips WHERE member_id = ? AND space_id = ?').bind(m.id, id).first();
  return json({ member: true, stamped: !!s, at: s?.created_at || null, tip: t || null, level: m.level, canTip: !!s && m.level >= await tipFrom(env, request) });
}

export async function onRequestPost({ request, env }) {
  const m = await memberFromRequest(request, env);
  if (!m) return needLogin();
  let b; try { b = await request.json(); } catch { return bad('잘못된 요청입니다'); }
  const id = String(b.space_id || '');
  if (!SPACE.test(id)) return bad('잘못된 요청입니다');
  const map = await spaceMap(env, request);
  const sp = map[id];
  if (!sp) return bad('없는 플레이스예요', 404);
  if (sp.kind !== 'place') return bad('가게 종류를 소개한 항목에는 도장을 찍을 수 없어요. 실제로 다녀온 가게를 찾아 찍어 주세요');
  const gained = [];
  if (b.on === false) {
    await env.DB.prepare('DELETE FROM mstamps WHERE member_id = ? AND space_id = ?').bind(m.id, id).run();
  } else {
    const meta = stampMeta(sp);
    const r = await env.DB.prepare('INSERT OR IGNORE INTO mstamps (member_id, space_id, cat, region, city, night, talk, created_at) VALUES (?,?,?,?,?,?,?,?)')
      .bind(m.id, id, meta.cat, meta.region, meta.city, meta.night, meta.talk, now()).run();
    if (r.meta.changes) {
      const g = await award(env, request, m, 'stamp', id);
      if (g) gained.push(g);
    }
  }
  const up = await refreshLevel(env, request, m);
  const R = await rules(env, request);
  const lvName = (R.levels.find((x) => x.lv === m.level) || {}).name;
  const levelUp = gained.find((g) => g.levelUp)?.levelUp || up;
  return json({ ok: true, stamped: b.on !== false, stamps: m.stamps, level: m.level, levelName: lvName, gained, levelUp, canTip: b.on !== false && m.level >= (R.tipFrom || 3) });
}
