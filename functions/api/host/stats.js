/* 호스트센터 — 내 공간 페이지 통계
   GET /api/host/stats   (Authorization: Bearer <host_key>)
   최근 30일 동안 공간 페이지가 열린 횟수, 지도·공식 채널을 누른 횟수, ‘가고 싶어요’와 도장 수를 돌려줍니다.
   방문 기록(pv·ev)은 이름이나 IP 없이 쌓인 것이라, 여기서도 합계만 내보냅니다. */
import { json, bad, kst } from '../_util.js';
import { hostFromRequest } from './_auth.js';

const DAYS = 30;
const dayAgo = (n) => kst(new Date(Date.now() - n * 86400000)).day;

export async function onRequestGet({ request, env }) {
  if (!env.DB) return bad('데이터베이스가 연결되지 않았습니다', 503);
  const h = await hostFromRequest(request, env);
  if (!h) return bad('호스트 키가 맞지 않거나 아직 인증되지 않았습니다', 401);
  if (!h.space_id) return json({ ready: false, reason: 'no-space' });

  const id = h.space_id;
  const from = dayAgo(DAYS - 1);          // 오늘 포함 30일
  const prevFrom = dayAgo(DAYS * 2 - 1);  // 그 앞 30일

  try {
    const [daily, uniq, refs, evs, like, stamp] = await Promise.all([
      env.DB.prepare('SELECT day, COUNT(*) AS n FROM pv WHERE day >= ? AND space_id = ? GROUP BY day').bind(prevFrom, id).all(),
      env.DB.prepare('SELECT COUNT(DISTINCT vid) AS n FROM pv WHERE day >= ? AND space_id = ?').bind(from, id).first(),
      env.DB.prepare('SELECT ref_type AS k, COUNT(*) AS n FROM pv WHERE day >= ? AND space_id = ? AND entry = 1 GROUP BY ref_type').bind(from, id).all(),
      env.DB.prepare(`SELECT type AS k, COUNT(*) AS n FROM ev WHERE day >= ? AND space_id = ? AND type IN ('map','map_embed','out','share','photo') GROUP BY type`).bind(from, id).all(),
      env.DB.prepare('SELECT COUNT(*) AS total, COALESCE(SUM(CASE WHEN created_at >= ? THEN 1 ELSE 0 END), 0) AS recent FROM likes WHERE space_id = ?')
        .bind(new Date(Date.now() - DAYS * 86400000).toISOString(), id).first(),
      env.DB.prepare('SELECT COUNT(*) AS n FROM mstamps WHERE space_id = ?').bind(id).first().catch(() => ({ n: 0 }))
    ]);

    const byDay = Object.fromEntries((daily.results || []).map((r) => [r.day, r.n]));
    let views = 0, prevViews = 0;
    for (const [d, n] of Object.entries(byDay)) { if (d >= from) views += n; else prevViews += n; }

    /* 최근 4주를 주 단위로 (가장 최근 주가 맨 앞) */
    const weeks = [0, 1, 2, 3].map((w) => {
      const a = dayAgo(w * 7 + 6), b = dayAgo(w * 7);
      let n = 0;
      for (const [d, c] of Object.entries(byDay)) if (d >= a && d <= b) n += c;
      return { from: a, to: b, views: n };
    });

    const ev = Object.fromEntries((evs.results || []).map((r) => [r.k, r.n]));
    const ref = Object.fromEntries((refs.results || []).map((r) => [r.k, r.n]));

    return json({
      ready: true,
      days: DAYS,
      views,
      prevViews,
      visitors: uniq?.n || 0,
      map: (ev.map || 0) + (ev.map_embed || 0),
      out: ev.out || 0,
      share: ev.share || 0,
      photo: ev.photo || 0,
      likes: like?.total || 0,
      likesRecent: like?.recent || 0,
      stamps: stamp?.n || 0,
      refs: {
        search: ref.search || 0,
        social: ref.social || 0,
        campaign: ref.campaign || 0,
        ref: ref.ref || 0,
        direct: ref.direct || 0
      },
      weeks
    });
  } catch {
    /* 통계 테이블이 아직 없는 데이터베이스 (migrations/003 실행 전) */
    return json({ ready: false, reason: 'no-table' });
  }
}
