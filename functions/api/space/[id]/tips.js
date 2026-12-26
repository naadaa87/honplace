/* 플레이스 한 줄 팁
   GET    /api/space/<id>/tips              → { tips: [{ id, body, level, levelName, created_at, mine }] }
   POST   /api/space/<id>/tips { body }     data/members.json 의 tipFrom 등급(지금은 창가석) 이상 + 이곳에 도장을 찍은 회원만. 한 곳에 하나, 다시 쓰면 고쳐집니다
   DELETE /api/space/<id>/tips              내 팁 지우기
   팁에는 닉네임이 아니라 자리 등급만 붙습니다. */
import { json, bad, uid, now } from '../../_util.js';
import { looksBlocked, clean } from '../../_util.js';
import { memberFromRequest, needLogin, award, rules, tipFrom } from '../../_member.js';

const SPACE = /^[a-z0-9-]{2,60}$/;

export async function onRequestGet({ params, request, env }) {
  if (!env.DB || !SPACE.test(params.id || '')) return json({ tips: [] });
  try {
    const me = await memberFromRequest(request, env);
    const R = await rules(env, request);
    const { results } = await env.DB.prepare(
      `SELECT t.id, t.body, t.created_at, t.member_id, m.level FROM mtips t JOIN members m ON m.id = t.member_id
        WHERE t.space_id = ? AND t.hidden = 0 AND m.status = 'ok' ORDER BY m.level DESC, t.created_at DESC LIMIT 20`
    ).bind(params.id).all();
    const tips = results.map((t) => ({ id: t.id, body: t.body, created_at: t.created_at, level: t.level, levelName: (R.levels.find((x) => x.lv === t.level) || {}).name, mine: !!me && me.id === t.member_id }));
    return json({ tips }, 200, me ? {} : { 'Cache-Control': 'public, max-age=60' });
  } catch { return json({ tips: [] }); }
}

export async function onRequestPost({ params, request, env }) {
  const m = await memberFromRequest(request, env);
  if (!m) return needLogin();
  if (!SPACE.test(params.id || '')) return bad('잘못된 요청입니다');
  let b; try { b = await request.json(); } catch { return bad('잘못된 요청입니다'); }
  const body = clean(b.body, 120).replace(/\n+/g, ' ');
  if (body.length < 5) return bad('다섯 글자 이상 적어 주세요');
  if (looksBlocked(body)) return bad('연락처나 링크는 남길 수 없어요');
  const from = await tipFrom(env, request);
  if (m.level < from) {
    const R = await rules(env, request).catch(() => null);
    const nm = (R?.levels.find((x) => x.lv === from) || {}).name || '다음';
    return bad(`한 줄 팁은 ‘${nm}’ 등급부터 남길 수 있어요`);
  }
  const st = await env.DB.prepare('SELECT 1 AS y FROM mstamps WHERE member_id = ? AND space_id = ?').bind(m.id, params.id).first();
  if (!st) return bad('도장을 찍은 곳에만 팁을 남길 수 있어요');
  const old = await env.DB.prepare('SELECT id FROM mtips WHERE member_id = ? AND space_id = ?').bind(m.id, params.id).first();
  if (old) {
    await env.DB.prepare('UPDATE mtips SET body = ?, created_at = ? WHERE id = ?').bind(body, now(), old.id).run();
    return json({ ok: true, updated: true });
  }
  await env.DB.prepare('INSERT INTO mtips (id, member_id, space_id, body, created_at) VALUES (?,?,?,?,?)').bind(uid('t'), m.id, params.id, body, now()).run();
  const g = await award(env, request, m, 'tip', params.id);
  return json({ ok: true, gained: g ? [g] : [], levelUp: g?.levelUp || null }, 201);
}

export async function onRequestDelete({ params, request, env }) {
  const m = await memberFromRequest(request, env);
  if (!m) return needLogin();
  await env.DB.prepare('DELETE FROM mtips WHERE member_id = ? AND space_id = ?').bind(m.id, params.id).run();
  return json({ ok: true });
}
