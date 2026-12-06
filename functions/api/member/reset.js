/* 비밀번호 다시 정하기 (복구 코드로)
   POST /api/member/reset { nick, recovery, password } → 새 복구 코드 + 로그인 */
import { json, bad, now, ipHash } from '../_util.js';
import { checkPw, hashPassword, newRecovery, normRecovery, sha256, newSession, sessionCookie, rules, publicMember } from '../_member.js';

export async function onRequestPost({ request, env }) {
  if (!env.DB) return bad('데이터베이스가 아직 연결되지 않았습니다', 503);
  let b; try { b = await request.json(); } catch { return bad('잘못된 요청입니다'); }
  const nick = String(b.nick || '').trim().replace(/\s+/g, ' ');
  const pwErr = checkPw(b.password);
  if (!nick || !b.recovery) return bad('닉네임과 복구 코드를 적어 주세요');
  if (pwErr) return bad(pwErr);
  try {
    const hash = await ipHash(request, env);
    const since = new Date(Date.now() - 15 * 60 * 1000).toISOString();
    const f = await env.DB.prepare('SELECT COUNT(*) AS n FROM mfail WHERE ip_hash = ? AND created_at > ?').bind(hash, since).first();
    if ((f?.n || 0) >= 8) return bad('시도가 너무 많아요. 15분 뒤에 다시 해 주세요', 429);
    const m = await env.DB.prepare('SELECT * FROM members WHERE nick = ?').bind(nick).first();
    if (!m || m.recovery !== (await sha256(normRecovery(b.recovery)))) {
      await env.DB.prepare('INSERT INTO mfail (ip_hash, created_at) VALUES (?,?)').bind(hash, now()).run();
      return bad('닉네임 또는 복구 코드가 맞지 않아요', 401);
    }
    const recovery = newRecovery();
    await env.DB.batch([
      env.DB.prepare('UPDATE members SET pw = ?, recovery = ?, last_login = ? WHERE id = ?').bind(await hashPassword(b.password), await sha256(normRecovery(recovery)), now(), m.id),
      env.DB.prepare('DELETE FROM msess WHERE member_id = ?').bind(m.id)
    ]);
    const token = await newSession(env, m.id);
    const R = await rules(env, request);
    return json({ member: publicMember(m, R), recovery }, 200, { 'Set-Cookie': sessionCookie(token) });
  } catch {
    return bad('처리하지 못했습니다. 잠시 후 다시 시도해 주세요', 500);
  }
}
