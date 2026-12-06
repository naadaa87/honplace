/* 그 밖의 활동 포인트 POST /api/member/event { kind: 'test', ref } */
import { json, bad } from '../_util.js';
import { memberFromRequest, needLogin, award } from '../_member.js';

const ALLOWED = { test: () => 'test' };   // 혼자력 테스트는 계정당 한 번

export async function onRequestPost({ request, env }) {
  const m = await memberFromRequest(request, env);
  if (!m) return needLogin();
  let b; try { b = await request.json(); } catch { return bad('잘못된 요청입니다'); }
  const f = ALLOWED[b.kind];
  if (!f) return bad('알 수 없는 활동이에요');
  const g = await award(env, request, m, b.kind, f(b));
  return json({ gained: g ? [g] : [], levelUp: g?.levelUp || null });
}
