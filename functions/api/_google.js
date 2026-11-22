/* 구글 지도(Places API, New) 연결
   - 지점마다 구글 지도 장소를 찾아 place ID 만 저장합니다(구글이 저장을 허용하는 값).
   - 사진 목록과 사진은 저장하지 않고, 페이지가 열릴 때마다 구글에서 불러옵니다.
   - 하루 요청 수를 세어 한도를 넘으면 더 부르지 않습니다(요금 보호).

   Cloudflare Pages 환경변수
     GOOGLE_MAPS_KEY    구글 클라우드 API 키 (Places API (New) 사용 설정). 없으면 이 기능은 꺼져 있습니다.
     GPHOTO_DAILY_CAP   하루 사진 요청 한도 (기본 30 → 한 달 약 900장, 무료 구간 1,000장 안. 넘으면 1,000장당 7달러)
     GPLACE_DAILY_CAP   하루 사진 목록 요청 한도 (기본 1000. photos 만 요청하므로 요금 없음)
     GSEARCH_DAILY_CAP  하루 장소 찾기 한도 (기본 300. 무료 구간 월 5,000회)
     GPHOTO_PER_PAGE    지점 페이지에 보여 줄 구글 사진 수 (기본 3, 최대 10) */
import { kst } from './_util.js';

const API = 'https://places.googleapis.com/v1';
export const PLACE_ID = /^[A-Za-z0-9_-]{10,300}$/;
export const PHOTO_NAME = /^places\/[A-Za-z0-9_-]{10,300}\/photos\/[A-Za-z0-9_-]{10,1000}$/;
export const SHOWN = new Set(['ok', 'auto']);   // 사진을 보여 주는 연결 상태

export const gkey = (env) => String(env.GOOGLE_MAPS_KEY || '').trim();
const int = (v, d, max = 100000) => { const n = parseInt(v, 10); return Number.isFinite(n) && n >= 0 ? Math.min(n, max) : d; };
export const caps = (env) => ({
  photo: int(env.GPHOTO_DAILY_CAP, 30),
  details: int(env.GPLACE_DAILY_CAP, 1000),
  search: int(env.GSEARCH_DAILY_CAP, 300),
  perPage: int(env.GPHOTO_PER_PAGE, 3, 10)
});

/* 오늘 한도 안이면 1을 더하고 true, 넘었으면 false */
export async function spend(env, kind, cap) {
  const { day } = kst();
  const row = await env.DB.prepare('SELECT n FROM gcount WHERE day = ? AND kind = ?').bind(day, kind).first();
  if ((row?.n || 0) >= cap) return false;
  await env.DB.prepare('INSERT INTO gcount (day, kind, n) VALUES (?, ?, 1) ON CONFLICT (day, kind) DO UPDATE SET n = n + 1').bind(day, kind).run();
  return true;
}

export async function usage(env) {
  const { day } = kst();
  const month = day.slice(0, 7);
  const today = {}, thisMonth = {};
  const { results } = await env.DB.prepare('SELECT day, kind, n FROM gcount WHERE day >= ?').bind(month + '-01').all();
  for (const r of results) {
    thisMonth[r.kind] = (thisMonth[r.kind] || 0) + r.n;
    if (r.day === day) today[r.kind] = r.n;
  }
  return { day, today, month: thisMonth };
}

async function call(env, url, init = {}, fieldMask = '') {
  const headers = { 'X-Goog-Api-Key': gkey(env), ...(init.headers || {}) };
  if (fieldMask) headers['X-Goog-FieldMask'] = fieldMask;
  const r = await fetch(url, { ...init, headers });
  if (!r.ok) {
    let msg = '';
    try { msg = (await r.json()).error?.message || ''; } catch { /* */ }
    const e = new Error(`구글 지도 요청이 실패했습니다 (${r.status}) ${msg}`.trim());
    e.status = r.status;
    throw e;
  }
  return r.json();
}

/* 장소 찾기 → [{ place_id, name, addr }] (이름·주소는 화면 확인용, 저장하지 않음) */
export async function search(env, q) {
  const j = await call(env, `${API}/places:searchText`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ textQuery: q, languageCode: 'ko', regionCode: 'KR', pageSize: 5 })
  }, 'places.id,places.displayName,places.formattedAddress');
  return (j.places || []).map((p) => ({ place_id: p.id, name: p.displayName?.text || '', addr: p.formattedAddress || '' }));
}

/* 사진 목록 — photos 만 요청하면 요금이 붙지 않는 IDs Only 등급으로 계산됩니다 */
export async function details(env, placeId) {
  return call(env, `${API}/places/${encodeURIComponent(placeId)}?languageCode=ko`, {}, 'photos');
}

/* 사진 한 장의 실제 주소 (구글 서버, 잠깐만 유효) */
export async function photoUri(env, name, w) {
  const j = await call(env, `${API}/${name}/media?maxWidthPx=${w}&skipHttpRedirect=true`);
  return j.photoUri || '';
}

/* 이름 비교: 괄호·띄어쓰기·기호를 빼고 한쪽이 다른 쪽을 포함하면 같은 곳으로 봅니다 */
export const norm = (s) => String(s || '').replace(/\([^)]*\)/g, '').replace(/[\s·.,'’"\-_&!:]/g, '').toLowerCase();
export const sameName = (ours, theirs) => {
  const a = norm(ours), b = norm(theirs);
  return !!a && !!b && (a.includes(b) || b.includes(a));
};

/* 지점 데이터 (정적 파일) */
export async function spaceOf(env, request, id) {
  const url = new URL('/data/spaces.json', request.url);
  const r = env.ASSETS ? await env.ASSETS.fetch(url) : await fetch(url);
  if (!r.ok) return null;
  const j = await r.json();
  return (j.spaces || []).find((s) => s.id === id) || null;
}

export const mapsLink = (placeId) => `https://www.google.com/maps/place/?q=place_id:${encodeURIComponent(placeId)}`;
