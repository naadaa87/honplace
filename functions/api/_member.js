/* 혼플 회원 공통
   - 로그인: 쿠키 hp_m (HttpOnly) 에 세션 토큰. DB 에는 토큰의 해시만 저장합니다.
   - 비밀번호: PBKDF2-SHA256 10만 회. 원래 비밀번호는 어디에도 남지 않습니다.
   - 포인트·등급·배지 규칙: /data/members.json (안내 페이지와 같은 파일) */
import { json, now, kst } from './_util.js';

export const COOKIE = 'hp_m';
const SESSION_DAYS = 90;
const ITER = 100000;

/* ── 정적 파일 읽기 (요청마다 다시 읽지 않도록 잠깐 보관) ── */
const cache = {};
async function asset(env, request, path) {
  const hit = cache[path];
  if (hit && Date.now() - hit.at < 5 * 60 * 1000) return hit.data;
  const r = await env.ASSETS.fetch(new Request(new URL(path, request.url)));
  if (!r.ok) throw new Error(path);
  const data = await r.json();
  cache[path] = { at: Date.now(), data };
  return data;
}
export const rules = (env, request) => asset(env, request, '/data/members.json');
/* 한 줄 팁을 남길 수 있는 가장 낮은 등급. 규칙 파일을 못 읽으면 예전 기준(3단계)으로 둡니다. */
export const tipFrom = async (env, request) => { try { return (await rules(env, request)).tipFrom || 3; } catch { return 3; } };
export async function spaceMap(env, request) {
  const d = await asset(env, request, '/data/spaces.json');
  if (!d._map) d._map = Object.fromEntries((d.spaces || []).map((s) => [s.id, s]));
  return d._map;
}

/* ── 암호 도구 ── */
const enc = new TextEncoder();
const hex = (buf) => Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, '0')).join('');
export const sha256 = async (s) => hex(await crypto.subtle.digest('SHA-256', enc.encode(s)));
export function randomToken(n = 32) {
  const b = new Uint8Array(n); crypto.getRandomValues(b); return hex(b);
}
async function pbkdf2(password, saltHex, iter) {
  const key = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveBits']);
  const salt = new Uint8Array(saltHex.match(/../g).map((h) => parseInt(h, 16)));
  return hex(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: iter }, key, 256));
}
export async function hashPassword(password) {
  const salt = randomToken(16);
  return `pbkdf2$${ITER}$${salt}$${await pbkdf2(password, salt, ITER)}`;
}
export async function checkPassword(password, stored) {
  const [alg, iter, salt, h] = String(stored || '').split('$');
  if (alg !== 'pbkdf2' || !salt || !h) return false;
  const got = await pbkdf2(password, salt, parseInt(iter, 10) || ITER);
  let diff = got.length ^ h.length;
  for (let i = 0; i < Math.min(got.length, h.length); i++) diff |= got.charCodeAt(i) ^ h.charCodeAt(i);
  return diff === 0;
}
/* 복구 코드: 헷갈리는 글자를 뺀 12자, 4자씩 끊어 보여 줌 */
export function newRecovery() {
  const chars = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  const b = new Uint8Array(12); crypto.getRandomValues(b);
  const s = Array.from(b, (x) => chars[x % chars.length]).join('');
  return `${s.slice(0, 4)}-${s.slice(4, 8)}-${s.slice(8)}`;
}
export const normRecovery = (s) => String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, '');

/* ── 닉네임·비밀번호 규칙 ── */
const RESERVED = /혼플|운영자|관리자|admin|honplace|호스트|운영진/i;
export function checkNick(nick) {
  const n = String(nick || '').trim().replace(/\s+/g, ' ');
  if (n.length < 2 || n.length > 12) return [null, '닉네임은 2~12자로 적어 주세요'];
  if (!/^[가-힣a-zA-Z0-9 _.\-]+$/.test(n)) return [null, '닉네임에는 한글·영문·숫자와 공백, _ . - 만 쓸 수 있어요'];
  if (RESERVED.test(n)) return [null, '쓸 수 없는 닉네임이에요'];
  return [n, ''];
}
export function checkPw(pw) {
  const p = String(pw || '');
  if (p.length < 8 || p.length > 72) return '비밀번호는 8자 이상으로 정해 주세요';
  if (!/[a-zA-Z]/.test(p) || !/[0-9]/.test(p)) return '비밀번호에는 영문과 숫자를 함께 넣어 주세요';
  return '';
}

/* ── 세션 ── */
function readCookie(request, name) {
  const c = request.headers.get('Cookie') || '';
  const m = c.match(new RegExp('(?:^|;\\s*)' + name + '=([^;]+)'));
  return m ? decodeURIComponent(m[1]) : '';
}
export function sessionCookie(token) {
  return `${COOKIE}=${token}; Path=/; Max-Age=${SESSION_DAYS * 86400}; HttpOnly; Secure; SameSite=Lax`;
}
export const clearCookie = () => `${COOKIE}=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Lax`;

export async function newSession(env, memberId) {
  const token = randomToken(32);
  const t = now();
  const exp = new Date(Date.now() + SESSION_DAYS * 86400000).toISOString();
  await env.DB.prepare('INSERT INTO msess (token, member_id, created_at, expires_at) VALUES (?,?,?,?)')
    .bind(await sha256(token), memberId, t, exp).run();
  return token;
}
export async function endSession(env, request) {
  const tok = readCookie(request, COOKIE);
  if (tok) await env.DB.prepare('DELETE FROM msess WHERE token = ?').bind(await sha256(tok)).run();
}

const MCOLS = 'm.id, m.nick, m.points, m.level, m.stamps, m.streak, m.last_day, m.show_badge, m.show_rank, m.status, m.created_at';
/* 로그인한 회원 행 또는 null. 테이블이 아직 없으면(마이그레이션 전) null */
export async function memberFromRequest(request, env) {
  const tok = readCookie(request, COOKIE);
  if (!tok || tok.length < 32 || !env.DB) return null;
  try {
    const m = await env.DB.prepare(
      `SELECT ${MCOLS} FROM msess s JOIN members m ON m.id = s.member_id WHERE s.token = ? AND s.expires_at > ? LIMIT 1`
    ).bind(await sha256(tok), now()).first();
    return m && m.status === 'ok' ? m : null;
  } catch { return null; }
}

/* ── 등급 계산 ── */
export async function stampStats(env, memberId) {
  const { results } = await env.DB.prepare('SELECT space_id, cat, region, city, night, talk FROM mstamps WHERE member_id = ?').bind(memberId).all();
  const cats = {}; const regions = new Set(); const cities = new Set(); let night = 0; let talk2 = 0;
  for (const s of results) {
    if (s.cat) cats[s.cat] = (cats[s.cat] || 0) + 1;
    if (s.region) regions.add(s.region);
    if (s.city) cities.add(s.city);
    if (s.night) night++;
    if (s.talk === 2) talk2++;
  }
  return { list: results, n: results.length, cats, catCount: Object.keys(cats).length, regions: regions.size, cities: [...cities], night, talk2 };
}
export function levelOf(R, points, st) {
  let cur = R.levels[0];
  for (const L of R.levels) {
    if (points >= L.min && st.n >= L.stamps && st.catCount >= (L.cats || 0) && st.regions >= (L.regions || 0)) cur = L;
    else break;
  }
  return cur;
}
/* 다음 등급까지 남은 조건 */
export function nextNeeds(R, cur, points, st) {
  const nx = R.levels.find((L) => L.lv === cur.lv + 1);
  if (!nx) return null;
  const need = [];
  if (points < nx.min) need.push({ k: 'points', label: '포인트', have: points, want: nx.min });
  if (st.n < nx.stamps) need.push({ k: 'stamps', label: '도장', have: st.n, want: nx.stamps });
  if (st.catCount < (nx.cats || 0)) need.push({ k: 'cats', label: '도장 찍은 분류', have: st.catCount, want: nx.cats });
  if (st.regions < (nx.regions || 0)) need.push({ k: 'regions', label: '도장 찍은 동네', have: st.regions, want: nx.regions });
  return { lv: nx.lv, name: nx.name, need };
}

/* ── 포인트 쌓기 ──
   같은 (회원, 종류, 대상)은 한 번만. cap 이 있으면 하루 그 횟수까지만.
   돌려주는 값: { pts, label } 또는 null(이미 받았거나 오늘 한도) */
export async function award(env, request, member, kind, ref, opt = {}) {
  if (!member) return null;
  try {
    const R = await rules(env, request);
    const rule = R.points.find((x) => x.kind === kind);
    if (!rule) return null;
    const { day } = kst();
    if (rule.cap) {
      const c = await env.DB.prepare('SELECT COUNT(*) AS n FROM mpoints WHERE member_id = ? AND kind = ? AND day = ?').bind(member.id, kind, day).first();
      if ((c?.n || 0) >= rule.cap) return null;
    }
    const pts = opt.pts ?? rule.pts;
    const r = await env.DB.prepare('INSERT OR IGNORE INTO mpoints (member_id, kind, ref, pts, day, created_at) VALUES (?,?,?,?,?,?)')
      .bind(member.id, kind, String(ref).slice(0, 120), pts, day, now()).run();
    if (!r.meta.changes) return null;
    await env.DB.prepare('UPDATE members SET points = points + ? WHERE id = ?').bind(pts, member.id).run();
    member.points = (member.points || 0) + pts;
    const up = await refreshLevel(env, request, member);
    return { pts, label: rule.label, levelUp: up };
  } catch { return null; }
}
/* 등급을 다시 계산해 저장. 올랐으면 새 등급을 돌려줍니다 */
export async function refreshLevel(env, request, member) {
  const R = await rules(env, request);
  const st = await stampStats(env, member.id);
  const L = levelOf(R, member.points || 0, st);
  const before = member.level || 1;
  if (L.lv !== before || st.n !== member.stamps) {
    await env.DB.prepare('UPDATE members SET level = ?, stamps = ? WHERE id = ?').bind(L.lv, st.n, member.id).run();
    member.level = L.lv; member.stamps = st.n;
  }
  return L.lv > before ? { lv: L.lv, name: L.name } : null;
}

/* 다른 사람 글이 받은 공감처럼, 로그인한 사람이 아닌 회원에게 포인트를 줄 때 */
export async function awardTo(env, request, memberId, kind, ref) {
  if (!memberId) return null;
  try {
    const m = await env.DB.prepare('SELECT id, points, level, stamps, status FROM members WHERE id = ?').bind(memberId).first();
    if (!m || m.status !== 'ok') return null;
    return award(env, request, m, kind, ref);
  } catch { return null; }
}

/* ── 배지 ── */
export async function badgesOf(env, R, member, st) {
  const { results } = await env.DB.prepare('SELECT kind, COUNT(*) AS n FROM mpoints WHERE member_id = ? GROUP BY kind').bind(member.id).all();
  const kinds = Object.fromEntries(results.map((r) => [r.kind, r.n]));
  const ok = (rule) => {
    if (rule.stamps) return st.n >= rule.stamps;
    if (rule.cat) return (st.cats[rule.cat] || 0) >= rule.n;
    if (rule.cats) return rule.cats.reduce((a, c) => a + (st.cats[c] || 0), 0) >= rule.n;
    if (rule.talk) return st.talk2 >= rule.n;
    if (rule.night) return st.night >= rule.night;
    if (rule.regions) return st.regions >= rule.regions;
    if (rule.outside) return st.cities.some((c) => c && c !== '서울');
    if (rule.catCount) return st.catCount >= rule.catCount;
    if (rule.streak) return (kinds.streak7 || 0) >= 1 || (member.streak || 0) >= rule.streak;
    if (rule.kind) return (kinds[rule.kind] || 0) >= rule.n;
    return false;
  };
  return R.badges.map((b) => ({ id: b.id, name: b.name, how: b.how, got: ok(b.rule) }));
}

/* 지점 → 도장에 기록할 분류·동네 */
export function stampMeta(space) {
  const parts = String(space.area || '').split(/\s+/);
  const city = parts[0] || '';
  const region = parts.slice(0, 2).join(' ');
  return { cat: space.cat, region, city, night: (space.time || []).includes('night') ? 1 : 0, talk: space.talk ?? 0 };
}

export const publicMember = (m, R) => {
  const L = R.levels.find((x) => x.lv === m.level) || R.levels[0];
  return { nick: m.nick, points: m.points, level: m.level, levelName: L.name, stamps: m.stamps, streak: m.streak, show_badge: !!m.show_badge, show_rank: !!m.show_rank, since: m.created_at };
};

export const needLogin = () => json({ error: '로그인이 필요합니다', login: true }, 401);
