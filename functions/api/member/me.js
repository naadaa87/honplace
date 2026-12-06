/* 내 혼플
   GET    /api/member/me            → 로그인 안 했으면 { member: null }
                                      했으면 등급·다음 등급 조건·도장·배지·최근 포인트 (하루 첫 방문 포인트도 여기서)
   POST   /api/member/me { show_badge, show_rank }   설정 바꾸기
   DELETE /api/member/me { password }                탈퇴 (모든 기록 삭제) */
import { json, bad, now, kst } from '../_util.js';
import { memberFromRequest, needLogin, rules, stampStats, levelOf, nextNeeds, badgesOf, award, publicMember, checkPassword, clearCookie } from '../_member.js';

const dayBefore = (day) => new Date(new Date(day + 'T00:00:00Z').getTime() - 86400000).toISOString().slice(0, 10);

export async function onRequestGet({ request, env }) {
  const m = await memberFromRequest(request, env);
  if (!m) return json({ member: null });
  const gained = [];
  /* 하루 첫 방문 · 연속 방문 */
  const { day } = kst();
  if (m.last_day !== day) {
    const streak = m.last_day === dayBefore(day) ? (m.streak || 0) + 1 : 1;
    await env.DB.prepare('UPDATE members SET last_day = ?, streak = ? WHERE id = ?').bind(day, streak, m.id).run();
    m.last_day = day; m.streak = streak;
    const g = await award(env, request, m, 'daily', day); if (g) gained.push(g);
    if (streak % 7 === 0) { const g7 = await award(env, request, m, 'streak7', day); if (g7) gained.push(g7); }
  }
  const R = await rules(env, request);
  const st = await stampStats(env, m.id);
  const L = levelOf(R, m.points, st);
  const full = new URL(request.url).searchParams.get('full') === '1';
  const out = { member: publicMember({ ...m, level: L.lv }, R), gained };
  if (full) {
    const { results: log } = await env.DB.prepare('SELECT kind, ref, pts, created_at FROM mpoints WHERE member_id = ? ORDER BY id DESC LIMIT 30').bind(m.id).all();
    const { results: stamps } = await env.DB.prepare('SELECT space_id, cat, region, created_at FROM mstamps WHERE member_id = ? ORDER BY created_at DESC').bind(m.id).all();
    const { results: tips } = await env.DB.prepare('SELECT space_id, body, hidden, created_at FROM mtips WHERE member_id = ? ORDER BY created_at DESC').bind(m.id).all();
    Object.assign(out, {
      next: nextNeeds(R, L, m.points, st),
      progress: { stamps: st.n, cats: st.cats, catCount: st.catCount, regions: st.regions, night: st.night },
      badges: await badgesOf(env, R, m, st),
      log: log.map((x) => ({ ...x, label: (R.points.find((p) => p.kind === x.kind) || {}).label || x.kind })),
      stamps, tips
    });
  }
  return json(out);
}

export async function onRequestPost({ request, env }) {
  const m = await memberFromRequest(request, env);
  if (!m) return needLogin();
  let b; try { b = await request.json(); } catch { return bad('잘못된 요청입니다'); }
  const sb = b.show_badge === undefined ? m.show_badge : (b.show_badge ? 1 : 0);
  const sr = b.show_rank === undefined ? m.show_rank : (b.show_rank ? 1 : 0);
  await env.DB.prepare('UPDATE members SET show_badge = ?, show_rank = ? WHERE id = ?').bind(sb, sr, m.id).run();
  return json({ ok: true, show_badge: !!sb, show_rank: !!sr });
}

export async function onRequestDelete({ request, env }) {
  const m = await memberFromRequest(request, env);
  if (!m) return needLogin();
  let b; try { b = await request.json(); } catch { return bad('잘못된 요청입니다'); }
  const row = await env.DB.prepare('SELECT pw FROM members WHERE id = ?').bind(m.id).first();
  if (!row || !(await checkPassword(String(b.password || ''), row.pw))) return bad('비밀번호가 맞지 않아요', 401);
  /* 글·답글은 익명 글로 남기고 회원 연결만 끊습니다. 도장·팁·포인트·세션·계정은 지웁니다. */
  await env.DB.batch([
    env.DB.prepare('UPDATE posts SET member_id = NULL WHERE member_id = ?').bind(m.id),
    env.DB.prepare('UPDATE comments SET member_id = NULL WHERE member_id = ?').bind(m.id),
    env.DB.prepare('UPDATE submissions SET member_id = NULL WHERE member_id = ?').bind(m.id),
    env.DB.prepare('DELETE FROM mtips WHERE member_id = ?').bind(m.id),
    env.DB.prepare('DELETE FROM mstamps WHERE member_id = ?').bind(m.id),
    env.DB.prepare('DELETE FROM mpoints WHERE member_id = ?').bind(m.id),
    env.DB.prepare('DELETE FROM msess WHERE member_id = ?').bind(m.id),
    env.DB.prepare('DELETE FROM members WHERE id = ?').bind(m.id)
  ]);
  return json({ ok: true, at: now() }, 200, { 'Set-Cookie': clearCookie() });
}
