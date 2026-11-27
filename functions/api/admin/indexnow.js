/* 검색엔진에 바뀐 주소 알리기 (IndexNow)
   POST /api/admin/indexnow?key=ADMIN_KEY
     {"scope":"recent","days":7}   최근 n일 동안 내용이 바뀐 페이지 (기본)
     {"scope":"all"}               사이트맵에 있는 모든 페이지
     {"scope":"urls","urls":[...]} 직접 고른 주소

   - 어떤 페이지가 언제 바뀌었는지는 빌드가 만든 /data/lastmod.json 을 읽습니다.
   - 키는 /data/seo.json 의 indexnowKey 이고, 같은 이름의 키 파일(/<키>.txt)이 사이트 맨 위에 있어야 합니다.
   - IndexNow 에 한 번 알리면 빙·네이버·얀덱스 등 참여 검색엔진이 서로 공유합니다.
     네이버는 서치어드바이저 주소로도 한 번 더 보냅니다. 구글은 IndexNow 를 쓰지 않으므로 사이트맵으로 알립니다. */
import { json, bad } from '../_util.js';

const SITE = 'https://honplace.com';   // tools/shell.mjs 의 SITE 와 같아야 합니다
const ENDPOINTS = [
  ['IndexNow (빙·얀덱스 등)', 'https://api.indexnow.org/indexnow'],
  ['네이버 서치어드바이저', 'https://searchadvisor.naver.com/indexnow']
];
const MEANING = {
  200: '접수됨', 202: '접수됨 (키 확인 중)', 400: '요청 형식 오류', 403: '키 파일을 찾지 못함',
  422: '이 사이트 주소가 아님', 429: '너무 자주 보냄 — 잠시 뒤에 다시'
};

export async function onRequestPost({ request, env }) {
  const u = new URL(request.url);
  if (!env.ADMIN_KEY || u.searchParams.get('key') !== env.ADMIN_KEY) return bad('권한이 없습니다', 401);
  let b; try { b = await request.json(); } catch { return bad('잘못된 요청입니다'); }

  const asset = async (p) => {
    const r = await env.ASSETS.fetch(new Request(new URL(p, u.origin)));
    if (!r.ok) throw new Error(p);
    return r.json();
  };
  let seo, lm;
  try { [seo, lm] = await Promise.all([asset('/data/seo.json'), asset('/data/lastmod.json')]); }
  catch { return bad('data/seo.json 또는 data/lastmod.json 을 읽지 못했습니다. 빌드를 한 번 돌렸는지 확인해 주세요', 500); }

  const key = seo.indexnowKey || '';
  if (!/^[a-zA-Z0-9-]{8,128}$/.test(key)) return bad('data/seo.json 에 indexnowKey 가 없습니다');

  let paths = [];
  if (b.scope === 'all') {
    paths = Object.keys(lm);
  } else if (b.scope === 'urls') {
    paths = (Array.isArray(b.urls) ? b.urls : []).map((x) => {
      try { const v = new URL(String(x).trim(), SITE); return v.origin === SITE ? v.pathname : null; } catch { return null; }
    }).filter(Boolean);
  } else {
    const days = Math.min(Math.max(parseInt(b.days, 10) || 7, 1), 90);
    const since = new Date(Date.now() + 9 * 3600e3 - days * 864e5).toISOString().slice(0, 10);
    paths = Object.keys(lm).filter((p) => (lm[p]?.d || '') >= since);
  }
  const urlList = [...new Set(paths)].slice(0, 10000).map((p) => SITE + (p === '/' ? '/' : p));
  if (!urlList.length) return json({ ok: true, sent: 0, results: [], note: '보낼 주소가 없습니다' });

  const body = JSON.stringify({ host: new URL(SITE).host, key, keyLocation: `${SITE}/${key}.txt`, urlList });
  const results = await Promise.all(ENDPOINTS.map(async ([name, url]) => {
    try {
      const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json; charset=utf-8' }, body });
      return { name, status: r.status, ok: r.status === 200 || r.status === 202, meaning: MEANING[r.status] || '응답 확인 필요' };
    } catch {
      return { name, status: 0, ok: false, meaning: '연결 실패' };
    }
  }));
  return json({ ok: results.some((x) => x.ok), sent: urlList.length, results, sample: urlList.slice(0, 5) });
}
