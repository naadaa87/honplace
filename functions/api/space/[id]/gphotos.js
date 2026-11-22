/* 한 지점의 구글 지도 사진 (공개)
   GET /api/space/<id>/gphotos → { ready, photos: [{ src, thumb, w, h, credit, source, google:true }], maps }

   처음 보는 지점이면 구글 지도에서 장소를 찾아 place ID 를 저장해 둡니다.
   우리 이름과 구글 이름이 맞으면 바로 보이고(auto), 다르면 관리자가 확인하기 전까지 보이지 않습니다(check).
   사진 목록은 저장하지 않습니다. */
import { json } from '../../_util.js';
import { SPACE_ID } from '../../_photos.js';
import { gkey, caps, spend, search, details, sameName, spaceOf, mapsLink, SHOWN } from '../../_google.js';

const reply = (extra = {}) => json({ ready: true, photos: [], ...extra }, 200, { 'Cache-Control': 'private, max-age=300' });

export async function onRequestGet({ params, env, request }) {
  if (!env.DB || !gkey(env)) return json({ ready: false, photos: [] });
  const id = params.id || '';
  if (!SPACE_ID.test(id)) return reply();
  const cap = caps(env);
  try {
    let row = await env.DB.prepare('SELECT place_id, status FROM gplaces WHERE space_id = ?').bind(id).first();

    if (!row) {
      const s = await spaceOf(env, request, id);
      if (!s) return reply();
      const stamp = new Date().toISOString();
      if (s.kind !== 'place') {
        /* 유형 항목은 특정 가게가 아니라 구글 사진을 쓰지 않습니다 */
        await env.DB.prepare('INSERT OR IGNORE INTO gplaces (space_id, place_id, status, updated_at) VALUES (?, NULL, ?, ?)').bind(id, 'off', stamp).run();
        return reply();
      }
      if (!(await spend(env, 'search', cap.search))) return reply({ capped: true });
      const top = (await search(env, s.mapq || `${s.name} ${s.area}`))[0];
      row = { place_id: top ? top.place_id : null, status: !top ? 'none' : sameName(s.name, top.name) ? 'auto' : 'check' };
      await env.DB.prepare('INSERT OR IGNORE INTO gplaces (space_id, place_id, status, updated_at) VALUES (?, ?, ?, ?)')
        .bind(id, row.place_id, row.status, stamp).run();
    }

    if (!row.place_id || !SHOWN.has(row.status)) return reply();
    if (!(await spend(env, 'details', cap.details))) return reply({ capped: true });

    const d = await details(env, row.place_id);
    const photos = (d.photos || []).slice(0, cap.perPage).map((p) => {
      const a = (p.authorAttributions || [])[0] || {};
      const u = `/api/gphoto?n=${encodeURIComponent(p.name)}`;
      return { src: u, thumb: u, w: p.widthPx || null, h: p.heightPx || null, alt: '', credit: a.displayName || '', source: a.uri || '', google: true };
    });
    return reply({ photos, maps: mapsLink(row.place_id) });
  } catch {
    /* 005 마이그레이션 전이거나 구글 요청 실패 — 사진 없이 */
    return json({ ready: false, photos: [] });
  }
}
