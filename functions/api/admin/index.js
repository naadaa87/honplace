/* 혼플 운영자 API
   Pages 설정에서 환경변수 ADMIN_KEY 를 만들고 ?key=... 로 호출합니다.

   GET  /api/admin?key=KEY&what=stats                   대시보드 숫자
   GET  /api/admin?key=KEY&what=posts&...               글 목록 (q, category, state, limit, offset)
   GET  /api/admin?key=KEY&what=reported                신고 쌓였거나 숨겨진 글
   GET  /api/admin?key=KEY&what=submissions&status=new  제보·수정 제안
   GET  /api/admin?key=KEY&what=comments&post=ID        특정 글의 답글
   GET  /api/admin?key=KEY&what=kpi&days=7              KPI (방문·클릭·체류·플레이스·회원). from/to 로 기간 지정 가능
   GET  /api/admin?key=KEY&what=photos&space=ID         한 지점의 사진 (숨긴 것 포함)
   GET  /api/admin?key=KEY&what=photo-summary           지점별 사진 수
   POST action: photo-add | photo-hide | photo-cover | photo-delete
   GET  /api/admin?key=KEY&what=google                  구글 지도 연결 현황·오늘 요청 수·지점별 연결 상태
   POST action: g-search {q} | g-auto {space_id,name,q} | g-set {space_id,place_id} | g-status {space_id,status} | g-clear {space_id}
   GET  /api/admin?key=KEY&what=sns&space=ID            한 지점의 인스타그램 게시물 (숨긴 것 포함)
   POST action: sns-add {space_id,url} | sns-hide {id,hidden} | sns-delete {id}

   POST /api/admin?key=KEY  {"action":"hide"|"unhide"|"delete","id":"p-..."}
   POST /api/admin?key=KEY  {"action":"bulk","ids":[...],"op":"hide"|"unhide"|"delete"}
   POST /api/admin?key=KEY  {"action":"submission","id":"s-...","status":"done"|"skip"|"new"}
   POST /api/admin?key=KEY  {"action":"comment-delete","id":"c-..."}
   POST /api/admin?key=KEY  {"action":"host","id":"h-...","status":"reviewing|verified|rejected|new","memo":"..."}
   GET  /api/admin?key=KEY&what=members&q=닉네임           회원 목록 (등급·포인트·도장)
   GET  /api/admin?key=KEY&what=tips                    최근 한 줄 팁
   POST action: member-status {id, status:'ok'|'blocked'} | tip-hide {id, hidden}
   제보를 'done'(반영)으로 바꾸면, 회원이 보낸 제보는 그 회원에게 ‘제보 반영’ 포인트가 갑니다.
*/
import { json, bad } from '../_util.js';
import { newHostKey } from '../host/_auth.js';
import { kpi } from './_kpi.js';
import { COLS as PHOTO_COLS, SPACE_ID, toPublic as photoPublic, parsePhoto, insertPhoto, makeCover } from '../_photos.js';
import { gkey, caps, spend, usage, search, sameName, PLACE_ID, mapsLink } from '../_google.js';
import { SNS_COLS, toPublic as snsPublic, parseInsta, insertSns } from '../_sns.js';
import { awardTo, rules } from '../_member.js';

const G_STATUS = new Set(['ok', 'auto', 'check', 'none', 'off']);
const gUpsert = (env, spaceId, placeId, status) => env.DB.prepare(
  `INSERT INTO gplaces (space_id, place_id, status, updated_at) VALUES (?, ?, ?, ?)
   ON CONFLICT (space_id) DO UPDATE SET place_id = excluded.place_id, status = excluded.status, updated_at = excluded.updated_at`
).bind(spaceId, placeId, status, new Date().toISOString()).run();

const auth = (request, env) => env.ADMIN_KEY && new URL(request.url).searchParams.get('key') === env.ADMIN_KEY;
const num = (v, d, max) => { const n = parseInt(v, 10); return Number.isFinite(n) ? Math.min(Math.max(n, 0), max) : d; };

export async function onRequestGet({ request, env }) {
  if (!env.DB) return bad('데이터베이스가 연결되지 않았습니다', 503);
  if (!auth(request, env)) return bad('권한이 없습니다', 401);

  const p = new URL(request.url).searchParams;
  const what = p.get('what') || 'reported';

  /* ── KPI ── */
  if (what === 'kpi') return json(await kpi(env, p));

  /* ── 대시보드 ── */
  if (what === 'stats') {
    const since = (days) => new Date(Date.now() - days * 86400000).toISOString();
    const one = async (sql, ...bind) => (await env.DB.prepare(sql).bind(...bind).first())?.n || 0;
    const [posts, visible, hidden, today, week, reported, comments, subsNew, subsAll, hostsNew, hostsVerified] = await Promise.all([
      one('SELECT COUNT(*) AS n FROM posts'),
      one('SELECT COUNT(*) AS n FROM posts WHERE hidden = 0'),
      one('SELECT COUNT(*) AS n FROM posts WHERE hidden = 1'),
      one('SELECT COUNT(*) AS n FROM posts WHERE created_at > ?', since(1)),
      one('SELECT COUNT(*) AS n FROM posts WHERE created_at > ?', since(7)),
      one('SELECT COUNT(*) AS n FROM posts WHERE reports > 0 AND hidden = 0'),
      one('SELECT COUNT(*) AS n FROM comments'),
      one(`SELECT COUNT(*) AS n FROM submissions WHERE status = 'new'`),
      one('SELECT COUNT(*) AS n FROM submissions'),
      one(`SELECT COUNT(*) AS n FROM hosts WHERE status IN ('new','reviewing')`).catch(() => 0),
      one(`SELECT COUNT(*) AS n FROM hosts WHERE status = 'verified'`).catch(() => 0)
    ]);
    const { results: byCat } = await env.DB.prepare(
      'SELECT category, COUNT(*) AS n FROM posts WHERE hidden = 0 GROUP BY category'
    ).all();
    const { results: topSpaces } = await env.DB.prepare(
      'SELECT space_id, space_name, COUNT(*) AS n FROM posts WHERE hidden = 0 AND space_id IS NOT NULL GROUP BY space_id ORDER BY n DESC LIMIT 10'
    ).all();
    const { results: daily } = await env.DB.prepare(
      `SELECT substr(created_at, 1, 10) AS d, COUNT(*) AS n FROM posts WHERE created_at > ? GROUP BY d ORDER BY d`
    ).bind(since(14)).all();
    /* 호스트센터 마이그레이션이 적용됐는지 — 관리자 화면에서 안내용 */
    let schemaOk = true;
    try { await env.DB.prepare('SELECT host_key FROM hosts LIMIT 1').first(); }
    catch { schemaOk = false; }
    return json({
      stats: { posts, visible, hidden, today, week, reported, comments, subsNew, subsAll, hostsNew, hostsVerified },
      byCat, topSpaces, daily, schemaOk
    });
  }

  /* ── 글 목록 ── */
  if (what === 'posts') {
    const limit = num(p.get('limit'), 30, 100);
    const offset = num(p.get('offset'), 0, 100000);
    const where = [];
    const bind = [];
    const state = p.get('state') || '';
    if (state === 'hidden') where.push('hidden = 1');
    else if (state === 'visible') where.push('hidden = 0');
    else if (state === 'reported') where.push('reports > 0');
    const cat = p.get('category') || '';
    if (cat) { where.push('category = ?'); bind.push(cat); }
    const q = (p.get('q') || '').trim();
    if (q) { where.push('(body LIKE ? OR nickname LIKE ? OR space_name LIKE ?)'); bind.push(`%${q}%`, `%${q}%`, `%${q}%`); }
    const w = where.length ? 'WHERE ' + where.join(' AND ') : '';
    const total = (await env.DB.prepare(`SELECT COUNT(*) AS n FROM posts ${w}`).bind(...bind).first())?.n || 0;
    const { results } = await env.DB.prepare(
      `SELECT id, category, nickname, body, space_id, space_name, metoo, thanks, going, comments, reports, hidden, created_at
       FROM posts ${w} ORDER BY created_at DESC LIMIT ? OFFSET ?`
    ).bind(...bind, limit, offset).all();
    return json({ posts: results, total, limit, offset });
  }

  /* ── 특정 글의 답글 ── */
  if (what === 'comments') {
    const post = p.get('post');
    if (!post) return bad('글 id가 필요합니다');
    const { results } = await env.DB.prepare(
      'SELECT id, post_id, nickname, body, hidden, created_at FROM comments WHERE post_id = ? ORDER BY created_at'
    ).bind(post).all();
    return json({ comments: results });
  }

  /* ── 호스트 등록 신청 ── */
  /* ── 사진 ── */
  if (what === 'photos' || what === 'photo-summary') {
    try {
      if (what === 'photo-summary') {
        const { results } = await env.DB.prepare(
          `SELECT space_id, COUNT(*) AS n, SUM(hidden) AS hidden, SUM(by = 'host') AS host FROM photos GROUP BY space_id`
        ).all();
        return json({ ready: true, spaces: results });
      }
      const space = p.get('space') || '';
      if (!SPACE_ID.test(space)) return bad('지점을 골라 주세요');
      const { results } = await env.DB.prepare(`SELECT ${PHOTO_COLS} FROM photos WHERE space_id = ? ORDER BY sort ASC, created_at ASC`).bind(space).all();
      return json({ ready: true, photos: results.map((r) => ({ ...photoPublic(r), kind: r.kind, hidden: !!r.hidden, created_at: r.created_at })) });
    } catch {
      /* 004 마이그레이션 전 */
      return json({ ready: false, photos: [], spaces: [] });
    }
  }

  /* ── 구글 지도 사진 연결 ── */
  if (what === 'google') {
    const base = { key: !!gkey(env), caps: caps(env) };
    try {
      const { results } = await env.DB.prepare('SELECT space_id, place_id, status, updated_at FROM gplaces').all();
      return json({ ...base, ready: true, usage: await usage(env), rows: results.map((r) => ({ ...r, link: r.place_id ? mapsLink(r.place_id) : '' })) });
    } catch {
      return json({ ...base, ready: false, rows: [] });   // 005 마이그레이션 전
    }
  }

  /* ── 인스타그램 게시물 ── */
  if (what === 'sns') {
    const space = p.get('space') || '';
    if (!SPACE_ID.test(space)) return bad('지점을 골라 주세요');
    try {
      const { results } = await env.DB.prepare(`SELECT ${SNS_COLS} FROM sns_posts WHERE space_id = ? ORDER BY sort ASC, created_at ASC`).bind(space).all();
      return json({ ready: true, posts: results.map((r) => ({ ...snsPublic(r), hidden: !!r.hidden })) });
    } catch {
      return json({ ready: false, posts: [] });
    }
  }

  if (what === 'hosts') {
    const status = p.get('status') || 'new';
    const sql = status === 'all'
      ? 'SELECT * FROM hosts ORDER BY created_at DESC LIMIT 300'
      : status === 'pending'
        ? `SELECT * FROM hosts WHERE status IN ('new','reviewing') ORDER BY created_at DESC LIMIT 300`
        : 'SELECT * FROM hosts WHERE status = ? ORDER BY created_at DESC LIMIT 300';
    const stmt = (status === 'all' || status === 'pending') ? env.DB.prepare(sql) : env.DB.prepare(sql).bind(status);
    const { results } = await stmt.all();
    return json({ hosts: results });
  }

  /* ── 제보·수정 제안 ── */
  if (what === 'submissions') {
    const status = p.get('status') || 'new';
    const sql = status === 'all'
      ? 'SELECT * FROM submissions ORDER BY created_at DESC LIMIT 300'
      : 'SELECT * FROM submissions WHERE status = ? ORDER BY created_at DESC LIMIT 300';
    const stmt = status === 'all' ? env.DB.prepare(sql) : env.DB.prepare(sql).bind(status);
    const { results } = await stmt.all();
    return json({ submissions: results });
  }

  /* ── 회원 ── */
  if (what === 'members') {
    try {
      const q = (p.get('q') || '').trim();
      const R = await rules(env, request);
      const { results } = await env.DB.prepare(
        `SELECT id, nick, points, level, stamps, streak, status, created_at, last_login FROM members
          ${q ? 'WHERE nick LIKE ?' : ''} ORDER BY points DESC LIMIT 200`
      ).bind(...(q ? [`%${q}%`] : [])).all();
      const total = (await env.DB.prepare('SELECT COUNT(*) AS n FROM members').first())?.n || 0;
      const { results: byLevel } = await env.DB.prepare('SELECT level, COUNT(*) AS n FROM members GROUP BY level').all();
      const week = (await env.DB.prepare('SELECT COUNT(*) AS n FROM members WHERE created_at > ?').bind(new Date(Date.now() - 7 * 86400000).toISOString()).first())?.n || 0;
      const stamps = (await env.DB.prepare('SELECT COUNT(*) AS n FROM mstamps').first())?.n || 0;
      return json({ ready: true, total, week, stamps, byLevel, levels: R.levels.map((l) => ({ lv: l.lv, name: l.name })), members: results });
    } catch { return json({ ready: false, members: [] }); }
  }
  if (what === 'tips') {
    try {
      const { results } = await env.DB.prepare(
        `SELECT t.id, t.space_id, t.body, t.hidden, t.created_at, m.nick, m.level FROM mtips t LEFT JOIN members m ON m.id = t.member_id ORDER BY t.created_at DESC LIMIT 200`
      ).all();
      return json({ tips: results });
    } catch { return json({ tips: [] }); }
  }

  /* ── 기본: 신고·숨김 ── */
  const { results } = await env.DB.prepare(
    `SELECT id, category, nickname, body, space_name, reports, hidden, created_at
     FROM posts WHERE reports > 0 OR hidden = 1 ORDER BY reports DESC, created_at DESC LIMIT 200`
  ).all();
  return json({ posts: results });
}

export async function onRequestPost({ request, env }) {
  if (!env.DB) return bad('데이터베이스가 연결되지 않았습니다', 503);
  if (!auth(request, env)) return bad('권한이 없습니다', 401);

  let b; try { b = await request.json(); } catch { return bad('잘못된 요청입니다'); }

  const del = (id) => [
    env.DB.prepare('DELETE FROM comments WHERE post_id = ?').bind(id),
    env.DB.prepare('DELETE FROM posts WHERE id = ?').bind(id)
  ];

  if (b.action === 'hide') {
    await env.DB.prepare('UPDATE posts SET hidden = 1 WHERE id = ?').bind(b.id).run();
  } else if (b.action === 'unhide') {
    await env.DB.prepare('UPDATE posts SET hidden = 0, reports = 0 WHERE id = ?').bind(b.id).run();
  } else if (b.action === 'delete') {
    await env.DB.batch(del(b.id));
  } else if (b.action === 'bulk') {
    const ids = Array.isArray(b.ids) ? b.ids.slice(0, 100) : [];
    if (!ids.length) return bad('선택된 글이 없습니다');
    if (b.op === 'delete') {
      const stmts = [];
      ids.forEach((id) => stmts.push(...del(id)));
      await env.DB.batch(stmts);
    } else if (b.op === 'hide' || b.op === 'unhide') {
      const hide = b.op === 'hide';
      await env.DB.batch(ids.map((id) =>
        env.DB.prepare(hide ? 'UPDATE posts SET hidden = 1 WHERE id = ?' : 'UPDATE posts SET hidden = 0, reports = 0 WHERE id = ?').bind(id)
      ));
    } else return bad('알 수 없는 작업입니다');
    return json({ ok: true, count: ids.length });
  } else if (b.action === 'submission') {
    const ok = ['new', 'done', 'skip'];
    const st = ok.includes(b.status) ? b.status : 'done';
    await env.DB.prepare('UPDATE submissions SET status = ? WHERE id = ?').bind(st, b.id).run();
    if (st === 'done') {
      const row = await env.DB.prepare('SELECT member_id FROM submissions WHERE id = ?').bind(b.id).first().catch(() => null);
      if (row?.member_id) await awardTo(env, request, row.member_id, 'adopt', b.id);
    }
  } else if (b.action === 'host') {
    const ok = ['new', 'reviewing', 'verified', 'rejected'];
    if (!ok.includes(b.status)) return bad('알 수 없는 상태입니다');
    const memo = typeof b.memo === 'string' ? b.memo.slice(0, 1000) : null;
    if (b.status === 'verified') {
      /* 승인: 키가 없으면 발급하고, 신청 때 적은 안내를 공개 안내의 초안으로 옮깁니다 */
      const cur = await env.DB.prepare(`SELECT host_key, pub_note, solo_note, solo_seats, link FROM hosts WHERE id = ?`).bind(b.id).first();
      if (!cur) return bad('신청을 찾을 수 없습니다', 404);
      const key = cur.host_key || newHostKey();
      await env.DB.prepare(
        `UPDATE hosts SET status = 'verified', admin_memo = ?, verified_at = ?, host_key = ?,
                pub_note = COALESCE(pub_note, solo_note), pub_seats = COALESCE(pub_seats, solo_seats),
                pub_link = COALESCE(pub_link, link), pub_title = COALESCE(pub_title, '운영자가 직접 쓴 안내')
          WHERE id = ?`
      ).bind(memo, new Date().toISOString(), key, b.id).run();
      return json({ ok: true, host_key: key });
    }
    await env.DB.prepare(`UPDATE hosts SET status = ?, admin_memo = ?, verified_at = NULL WHERE id = ?`)
      .bind(b.status, memo, b.id).run();
  } else if (b.action === 'host-rekey') {
    /* 키 분실 시 재발급. 이전 키는 즉시 무효가 됩니다 */
    const key = newHostKey();
    await env.DB.prepare(`UPDATE hosts SET host_key = ? WHERE id = ? AND status = 'verified'`).bind(key, b.id).run();
    return json({ ok: true, host_key: key });
  } else if (b.action === 'photo-add') {
    const space = String(b.space_id || '');
    if (!SPACE_ID.test(space)) return bad('지점을 골라 주세요');
    const ph = parsePhoto(b);
    if (ph.error) return bad(ph.error);
    try {
      const n = await env.DB.prepare('SELECT COUNT(*) AS n FROM photos WHERE space_id = ?').bind(space).first();
      if ((n?.n || 0) >= 30) return bad('한 지점에 사진은 30장까지 둘 수 있습니다');
      const row = await insertPhoto(env, space, ph, { by: 'admin' });
      return json({ ok: true, photo: { ...photoPublic(row), kind: row.kind, hidden: false, created_at: row.created_at } }, 201);
    } catch { return bad('사진 테이블이 아직 없습니다. migrations/004-photos.sql 을 실행해 주세요', 503); }
  } else if (b.action === 'photo-hide') {
    await env.DB.prepare('UPDATE photos SET hidden = ? WHERE id = ?').bind(b.hidden ? 1 : 0, String(b.id || '')).run();
  } else if (b.action === 'photo-cover') {
    const row = await env.DB.prepare('SELECT id, space_id FROM photos WHERE id = ?').bind(String(b.id || '')).first();
    if (!row) return bad('사진을 찾을 수 없습니다', 404);
    await makeCover(env, row.id, row.space_id);
  } else if (b.action === 'photo-delete') {
    await env.DB.prepare('DELETE FROM photos WHERE id = ?').bind(String(b.id || '')).run();
  } else if (b.action === 'g-search' || b.action === 'g-auto') {
    /* 구글 지도에서 장소 찾기. 찾은 이름·주소는 화면 확인용으로만 돌려주고 저장하지 않습니다 */
    if (!gkey(env)) return bad('구글 API 키가 없습니다. Cloudflare Pages 환경변수에 GOOGLE_MAPS_KEY 를 넣어 주세요', 503);
    const q = String(b.q || '').trim().slice(0, 120);
    if (!q) return bad('검색어를 넣어 주세요');
    try {
      if (!(await spend(env, 'search', caps(env).search))) return bad('오늘 장소 찾기 한도를 다 썼습니다. 내일 다시 하거나 GSEARCH_DAILY_CAP 을 늘려 주세요', 429);
      const found = await search(env, q);
      if (b.action === 'g-search') return json({ ok: true, found });
      const space = String(b.space_id || '');
      if (!SPACE_ID.test(space)) return bad('지점을 골라 주세요');
      const top = found[0] || null;
      const status = !top ? 'none' : sameName(b.name, top.name) ? 'auto' : 'check';
      await gUpsert(env, space, top ? top.place_id : null, status);
      return json({ ok: true, status, top, found, link: top ? mapsLink(top.place_id) : '' });
    } catch (e) {
      return bad(e.status ? e.message : '구글 지도 연결 기록 테이블이 없습니다. migrations/005-google-sns.sql 을 실행해 주세요', e.status || 503);
    }
  } else if (b.action === 'g-set') {
    const space = String(b.space_id || ''), pid = String(b.place_id || '');
    if (!SPACE_ID.test(space) || !PLACE_ID.test(pid)) return bad('지점이나 구글 장소가 올바르지 않습니다');
    await gUpsert(env, space, pid, 'ok');
    return json({ ok: true, status: 'ok', link: mapsLink(pid) });
  } else if (b.action === 'g-status') {
    const space = String(b.space_id || ''), st = String(b.status || '');
    if (!SPACE_ID.test(space) || !G_STATUS.has(st)) return bad('잘못된 요청입니다');
    const row = await env.DB.prepare('SELECT place_id FROM gplaces WHERE space_id = ?').bind(space).first();
    if (st === 'ok' && !row?.place_id) return bad('먼저 구글 지도에서 장소를 찾아 연결해 주세요');
    await gUpsert(env, space, row?.place_id || null, st);
  } else if (b.action === 'g-clear') {
    await env.DB.prepare('DELETE FROM gplaces WHERE space_id = ?').bind(String(b.space_id || '')).run();
  } else if (b.action === 'sns-add') {
    const space = String(b.space_id || '');
    if (!SPACE_ID.test(space)) return bad('지점을 골라 주세요');
    const ig = parseInsta(b.url);
    if (!ig) return bad('인스타그램 게시물 주소가 아닙니다. 게시물의 … 메뉴 → 링크 복사로 받은 주소를 넣어 주세요');
    try {
      const r = await insertSns(env, space, ig.url, { by: 'admin' });
      if (r.error) return bad(r.error);
      return json({ ok: true, post: { ...snsPublic(r.row), hidden: false } }, 201);
    } catch { return bad('게시물 테이블이 없습니다. migrations/005-google-sns.sql 을 실행해 주세요', 503); }
  } else if (b.action === 'sns-hide') {
    await env.DB.prepare('UPDATE sns_posts SET hidden = ? WHERE id = ?').bind(b.hidden ? 1 : 0, String(b.id || '')).run();
  } else if (b.action === 'sns-delete') {
    await env.DB.prepare('DELETE FROM sns_posts WHERE id = ?').bind(String(b.id || '')).run();
  } else if (b.action === 'member-status') {
    const st = b.status === 'blocked' ? 'blocked' : 'ok';
    await env.DB.prepare('UPDATE members SET status = ? WHERE id = ?').bind(st, b.id).run();
    if (st === 'blocked') await env.DB.prepare('DELETE FROM msess WHERE member_id = ?').bind(b.id).run();
  } else if (b.action === 'tip-hide') {
    await env.DB.prepare('UPDATE mtips SET hidden = ? WHERE id = ?').bind(b.hidden ? 1 : 0, b.id).run();
  } else if (b.action === 'comment-delete') {
    const c = await env.DB.prepare('SELECT post_id FROM comments WHERE id = ?').bind(b.id).first();
    await env.DB.batch([
      env.DB.prepare('DELETE FROM comments WHERE id = ?').bind(b.id),
      ...(c ? [env.DB.prepare('UPDATE posts SET comments = (SELECT COUNT(*) FROM comments WHERE post_id = ?) WHERE id = ?').bind(c.post_id, c.post_id)] : [])
    ]);
  } else {
    return bad('알 수 없는 작업입니다');
  }
  return json({ ok: true });
}
