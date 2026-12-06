/* 로그인 POST /api/member/login { nick, password } */
import { json, bad, now, ipHash } from '../_util.js';
import { checkPassword, newSession, sessionCookie, rules, publicMember } from '../_member.js';

export async function onRequestPost({ request, env }) {
  if (!env.DB) return bad('데이터베이스가 아직 연결되지 않았습니다', 503);
  let b; try { b = await request.json(); } catch { return bad('잘못된 요청입니다'); }
  const nick = String(b.nick || '').trim().replace(/\s+/g, ' ');
  if (!nick || !b.password) return bad('닉네임과 비밀번호를 적어 주세요');
  try {
    const hash = await ipHash(request, env);
    const since = new Date(Date.now() - 15 * 60 * 1000).toISOString();
    const f = await env.DB.prepare('SELECT COUNT(*) AS n FROM mfail WHERE ip_hash = ? AND created_at > ?').bind(hash, since).first();
    if ((f?.n || 0) >= 8) return bad('로그인 시도가 너무 많아요. 15분 뒤에 다시 해 주세요', 429);
    const m = await env.DB.prepare('SELECT * FROM members WHERE nick = ?').bind(nick).first();
    if (!m || !(await checkPassword(String(b.password), m.pw))) {
      await env.DB.prepare('INSERT INTO mfail (ip_hash, created_at) VALUES (?,?)').bind(hash, now()).run();
      return bad('닉네임 또는 비밀번호가 맞지 않아요', 401);
    }
    if (m.status !== 'ok') return bad('이용이 멈춘 계정이에요. 문의 메일로 알려 주세요', 403);
    await env.DB.prepare('UPDATE members SET last_login = ? WHERE id = ?').bind(now(), m.id).run();
    const token = await newSession(env, m.id);
    const R = await rules(env, request);
    return json({ member: publicMember(m, R) }, 200, { 'Set-Cookie': sessionCookie(token) });
  } catch (e) {
    if (String(e).includes('no such table')) return bad('회원 기능을 준비하고 있어요. 조금 뒤에 다시 와 주세요', 503);
    return bad('로그인하지 못했습니다. 잠시 후 다시 시도해 주세요', 500);
  }
}
