/* 업체 인스타그램 게시물 — 관리자·호스트·공개 API 가 함께 쓰는 조각
   게시물 주소만 저장하고, 화면에서는 인스타그램 공식 퍼가기(embed)로 보여 줍니다.
   사진 파일은 저장하지 않습니다. */
import { uid, now } from './_util.js';

export const SNS_LIMIT = 6;
export const SNS_COLS = 'id, space_id, url, by, host_id, sort, hidden, created_at';

/* https://www.instagram.com/p/CODE/ , /reel/CODE/ , /사용자명/p/CODE/ → 정리된 주소 */
export function parseInsta(input) {
  const s = String(input || '').trim();
  const m = /^https?:\/\/(?:www\.)?instagram\.com\/(?:[A-Za-z0-9_.]{1,30}\/)?(p|reel|tv)\/([A-Za-z0-9_-]{5,40})/i.exec(s);
  if (!m) return null;
  const kind = m[1].toLowerCase() === 'tv' ? 'p' : m[1].toLowerCase();
  return { url: `https://www.instagram.com/${kind}/${m[2]}/`, kind, code: m[2] };
}

export const toPublic = (r) => {
  const p = parseInsta(r.url) || {};
  return { id: r.id, url: r.url, kind: p.kind || 'p', code: p.code || '', by: r.by };
};

export async function insertSns(env, spaceId, url, { by = 'admin', hostId = null } = {}) {
  const dup = await env.DB.prepare('SELECT id FROM sns_posts WHERE space_id = ? AND url = ?').bind(spaceId, url).first();
  if (dup) return { error: '이미 넣은 게시물입니다' };
  const n = await env.DB.prepare('SELECT COUNT(*) AS n FROM sns_posts WHERE space_id = ?').bind(spaceId).first();
  if ((n?.n || 0) >= SNS_LIMIT) return { error: `한 지점에 게시물은 ${SNS_LIMIT}개까지 넣을 수 있습니다` };
  const row = { id: uid('sn'), space_id: spaceId, url, by, host_id: hostId, sort: 100, hidden: 0, created_at: now() };
  await env.DB.prepare('INSERT INTO sns_posts (id, space_id, url, by, host_id, sort, hidden, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
    .bind(row.id, row.space_id, row.url, row.by, row.host_id, row.sort, row.hidden, row.created_at).run();
  return { row };
}
