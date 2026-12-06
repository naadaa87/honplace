/* 로그아웃 POST /api/member/logout */
import { json } from '../_util.js';
import { endSession, clearCookie } from '../_member.js';

export async function onRequestPost({ request, env }) {
  try { if (env.DB) await endSession(env, request); } catch { /* 이미 끝난 세션 */ }
  return json({ ok: true }, 200, { 'Set-Cookie': clearCookie() });
}
