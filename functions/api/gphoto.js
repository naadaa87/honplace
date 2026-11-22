/* 구글 지도 사진 한 장 (공개)
   GET /api/gphoto?n=places/…/photos/…  → 구글 사진 주소로 넘겨 줍니다(302).
   API 키가 화면에 드러나지 않게 이 주소를 거칩니다. 사진은 저장하지 않습니다.
   혼플 페이지 밖에서 이 주소를 불러 요금을 쓰지 못하게 같은 사이트 요청만 받습니다. */
import { gkey, caps, spend, photoUri, PHOTO_NAME } from './_google.js';

const empty = (status) => new Response(null, { status, headers: { 'Cache-Control': 'no-store' } });

export async function onRequestGet({ request, env }) {
  const u = new URL(request.url);
  const n = u.searchParams.get('n') || '';
  if (!gkey(env) || !PHOTO_NAME.test(n)) return empty(404);
  const site = request.headers.get('Sec-Fetch-Site');
  if (site && site !== 'same-origin' && site !== 'none') return empty(403);
  const w = Math.min(Math.max(parseInt(u.searchParams.get('w'), 10) || 1200, 200), 1600);
  try {
    if (env.DB && !(await spend(env, 'photo', caps(env).photo))) return empty(429);
    const uri = await photoUri(env, n, w);
    if (!uri) return empty(404);
    /* 같은 사람이 다시 볼 때 요청이 또 나가지 않도록 그 브라우저에서만 한 시간 기억 */
    return new Response(null, { status: 302, headers: { Location: uri, 'Cache-Control': 'private, max-age=3600' } });
  } catch {
    return empty(502);
  }
}
