/* 회원 가입
   POST /api/member/join { nick, password, agree }
   → { member, recovery } + 로그인 쿠키. 복구 코드는 이때 한 번만 보여 줍니다. */
import { json, bad, uid, now, ipHash } from '../_util.js';
import { checkNick, checkPw, hashPassword, newRecovery, normRecovery, sha256, newSession, sessionCookie, award, rules, publicMember } from '../_member.js';

export async function onRequestPost({ request, env }) {
  if (!env.DB) return bad('데이터베이스가 아직 연결되지 않았습니다', 503);
  let b; try { b = await request.json(); } catch { return bad('잘못된 요청입니다'); }
  if (!b.agree) return bad('이용약관과 개인정보 처리에 동의해 주세요');
  const [nick, nickErr] = checkNick(b.nick);
  if (!nick) return bad(nickErr);
  const pwErr = checkPw(b.password);
  if (pwErr) return bad(pwErr);
  try {
    /* 같은 곳에서 하루 다섯 번 넘게 가입하지 못하게 */
    const hash = await ipHash(request, env);
    const since = new Date(Date.now() - 86400000).toISOString();
    const n = await env.DB.prepare(`SELECT COUNT(*) AS n FROM mpoints WHERE kind = 'join' AND ref = ? AND created_at > ?`).bind(hash, since).first().catch(() => null);
    if ((n?.n || 0) >= 5) return bad('오늘은 더 가입할 수 없어요. 내일 다시 시도해 주세요', 429);

    const exists = await env.DB.prepare('SELECT 1 AS y FROM members WHERE nick = ?').bind(nick).first();
    if (exists) return bad('이미 쓰고 있는 닉네임이에요');
    const id = uid('m');
    const recovery = newRecovery();
    await env.DB.prepare(`INSERT INTO members (id, nick, pw, recovery, created_at, last_login) VALUES (?,?,?,?,?,?)`)
      .bind(id, nick, await hashPassword(b.password), await sha256(normRecovery(recovery)), now(), now()).run();
    const member = { id, nick, points: 0, level: 1, stamps: 0, streak: 0, show_badge: 1, show_rank: 0, created_at: now() };
    const gained = await award(env, request, member, 'join', hash);
    const token = await newSession(env, id);
    const R = await rules(env, request);
    return json({ member: publicMember(member, R), recovery, gained: gained ? [gained] : [] }, 201, { 'Set-Cookie': sessionCookie(token) });
  } catch (e) {
    if (String(e).includes('no such table')) return bad('회원 기능을 준비하고 있어요. 조금 뒤에 다시 와 주세요', 503);
    return bad('가입하지 못했습니다. 잠시 후 다시 시도해 주세요', 500);
  }
}
