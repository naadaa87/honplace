/* 호스트센터 — 내 공간의 인스타그램 게시물
   GET    /api/host/sns              넣은 게시물 목록
   POST   /api/host/sns { url }      게시물 넣기 (인스타그램 게시물 주소)
   DELETE /api/host/sns?id=ID        빼기
   (Authorization: Bearer <host_key>)
   게시물 주소만 저장하고, 공간 페이지에서는 인스타그램 공식 퍼가기로 보여 줍니다. */
import { json, bad } from '../_util.js';
import { hostFromRequest } from './_auth.js';
import { SNS_COLS, SNS_LIMIT, toPublic, parseInsta, insertSns } from '../_sns.js';

const auth = async (request, env) => {
  if (!env.DB) return [null, bad('데이터베이스가 연결되지 않았습니다', 503)];
  const h = await hostFromRequest(request, env);
  if (!h) return [null, bad('호스트 키가 맞지 않거나 아직 인증되지 않았습니다', 401)];
  return [h, null];
};

export async function onRequestGet({ request, env }) {
  const [h, err] = await auth(request, env); if (err) return err;
  if (!h.space_id) return json({ posts: [], limit: SNS_LIMIT, ready: false });
  try {
    const { results } = await env.DB.prepare(`SELECT ${SNS_COLS} FROM sns_posts WHERE space_id = ? ORDER BY sort ASC, created_at ASC`).bind(h.space_id).all();
    return json({ posts: results.map((r) => ({ ...toPublic(r), hidden: !!r.hidden, mine: r.host_id === h.id })), limit: SNS_LIMIT, ready: true });
  } catch { return bad('인스타그램 기능이 아직 준비되지 않았습니다. 운영자에게 알려 주세요', 503); }
}

export async function onRequestPost({ request, env }) {
  const [h, err] = await auth(request, env); if (err) return err;
  if (!h.space_id) return bad('공간 페이지가 만들어진 뒤에 게시물을 넣을 수 있습니다');
  let b; try { b = await request.json(); } catch { return bad('잘못된 요청입니다'); }
  const ig = parseInsta(b.url);
  if (!ig) return bad('인스타그램 게시물 주소가 아닙니다. 게시물의 … 메뉴 → 링크 복사로 받은 주소를 넣어 주세요');
  try {
    const r = await insertSns(env, h.space_id, ig.url, { by: 'host', hostId: h.id });
    if (r.error) return bad(r.error);
    return json({ post: { ...toPublic(r.row), hidden: false, mine: true } }, 201);
  } catch { return bad('인스타그램 기능이 아직 준비되지 않았습니다. 운영자에게 알려 주세요', 503); }
}

export async function onRequestDelete({ request, env }) {
  const [h, err] = await auth(request, env); if (err) return err;
  const id = new URL(request.url).searchParams.get('id') || '';
  try {
    const r = await env.DB.prepare('DELETE FROM sns_posts WHERE id = ? AND space_id = ? AND host_id = ?').bind(id, h.space_id || '', h.id).run();
    if (!r.meta?.changes) return bad('직접 넣은 게시물만 뺄 수 있습니다', 403);
    return json({ ok: true });
  } catch { return bad('인스타그램 기능이 아직 준비되지 않았습니다', 503); }
}
