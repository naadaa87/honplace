/* 혼플 — 정적 페이지 생성기
   실행: node tools/build.mjs
   data/*.json 을 읽어 모든 html, sitemap.xml, rss.xml 을 다시 만듭니다. */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { shell, SITE, BRAND, BIZ, ICON, esc, setSeo, setLastmod, getLastmod, pageLog, setFootLinks, firstSeen, TODAY } from './shell.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => JSON.parse(fs.readFileSync(path.join(ROOT, p), 'utf-8'));
const written = [];

function write(file, html) {
  const full = path.join(ROOT, file);
  fs.mkdirSync(path.dirname(full), { recursive: true });
  fs.writeFileSync(full, html);
  written.push(file);
}

const { categories, spaces } = read('data/spaces.json');
const { groups, guides } = read('data/guides.json');
const { articles } = read('data/magazine.json');
const test = read('data/test.json');
const { prompts } = read('data/prompts.json');
const landing = read('data/landing.json');
const seo = read('data/seo.json');
const { picks } = read('data/picks.json');
const wordsData = read('data/words.json');
const MEM = read('data/members.json');
const MOODS = read('data/moods.json').moods;
setSeo(seo);
const SITEMAP_SKIP = new Set(['/404', '/space', '/admin', '/host/center']);   // 사이트맵·수정일 기록에서 빼는 주소
const LASTMOD_FILE = path.join(ROOT, 'data/lastmod.json');
setLastmod(fs.existsSync(LASTMOD_FILE) ? JSON.parse(fs.readFileSync(LASTMOD_FILE, 'utf-8')) : {});
const dayOfYear = (d = new Date()) => Math.floor((d - new Date(d.getFullYear(), 0, 0)) / 86400000);

const CAT = Object.fromEntries(categories.map((c) => [c.id, c]));
const TIME = { day: '낮', evening: '저녁', night: '밤늦게' };
const TALK = ['조용히 있어도 됨', '원하면 한마디', '이야기가 중심'];
const TALK_S = ['조용히', '원하면 한마디', '이야기 중심'];
const TIER = ['거의 무료', '1~2만 원', '3만 원 이상'];

const placeUrl = (id) => `/place/${id}`;
/* 숫자 표기: 실제 가게·장소(place)와 ‘이런 종류의 곳’ 소개(type)를 나눠 셉니다.
   페이지마다 213곳·236곳이 섞여 보이지 않도록 문구는 여기 값만 씁니다. */
const N_PLACE = spaces.filter((s) => s.kind === 'place').length;
const N_TYPE = spaces.length - N_PLACE;
const TIP_LV = MEM.levels.find((L) => L.lv === (MEM.tipFrom || 3)) || MEM.levels[2];
const COUNT_TEXT = `플레이스 ${N_PLACE}곳과 유형 소개 ${N_TYPE}개`;
const byId = Object.fromEntries(spaces.map((s) => [s.id, s]));

/* ── 지역 묶기 ─────────────────────────── */
/* area 문자열에서 대표 지역 키를 뽑습니다. */
const AREA_DEFS = [
  { slug: 'seoul-mapo', name: '마포·홍대·연남', match: /마포|홍대|연남|합정|망원|상수|서교/ },
  { slug: 'seoul-jung', name: '을지로·중구·종로', match: /중구|을지로|종로|서촌|광화문|경희궁|삼청|인사동/ },
  { slug: 'seoul-seongdong', name: '성수·성동', match: /성동구|성수|뚝섬|왕십리/ },
  { slug: 'seoul-yongsan', name: '용산·삼각지·이태원', match: /용산|삼각지|이태원|한남|해방촌/ },
  { slug: 'seoul-gangnam', name: '강남·서초·송파', match: /강남|서초|압구정|청담|잠실|송파|삼성동|역삼|가로수길/ },
  { slug: 'seoul-gwanak', name: '관악·동작·서울대입구', match: /관악|신림|동작|사당|서울대입구|노량진/ },
  { slug: 'seoul-yeongdeungpo', name: '영등포·문래·여의도', match: /영등포|문래|여의도|당산/ },
  { slug: 'seoul-seodaemun', name: '서대문·연희·신촌', match: /서대문|연희|신촌|이대|홍제/ },
  { slug: 'seoul-etc', name: '서울 그 밖', match: /서울/ },
  { slug: 'busan', name: '부산', region: '부산', match: /부산/ },
  { slug: 'daegu', name: '대구', region: '대구', match: /대구/ },
  { slug: 'incheon', name: '인천', region: '인천', match: /인천/ },
  { slug: 'daejeon', name: '대전', region: '대전', match: /대전/ },
  { slug: 'gwangju', name: '광주', region: '광주', match: /광주/ },
  { slug: 'jeju', name: '제주', region: '제주', match: /제주/ },
  { slug: 'gyeonggi', name: '경기·수도권', region: '경기', match: /경기|고양|성남|수원|용인|부천|일산|분당/ },
  { slug: 'gangwon', name: '강원 강릉·속초', region: '강원', match: /강원|강릉|속초/ }
];
const REGIONS = ['서울', ...AREA_DEFS.filter((a) => a.region).map((a) => a.region)];
function areasOf(s) {
  const head = s.area.split(' ')[0];
  /* 주소가 한 곳으로 정해진 지점은 시·도와 구·동으로만 묶습니다.
     ('해운대구'가 대구로, '삼성동'이 성동으로, '부산 중구'가 서울 중구로 걸리지 않게) */
  if (s.kind === 'place' && s.addr && REGIONS.includes(head) && !/지점|일대|전역/.test(s.area)) {
    if (head !== '서울') return AREA_DEFS.filter((a) => a.region === head);
    const hay = `${s.area} ${s.addr}`;
    const hit = AREA_DEFS.filter((a) => a.slug.startsWith('seoul-') && a.slug !== 'seoul-etc' && a.match.test(hay));
    return hit.length ? hit : AREA_DEFS.filter((a) => a.slug === 'seoul-etc');
  }
  /* 유형 항목과 지점이 여럿인 곳은 이름이 걸리는 동네에 모두 넣습니다 */
  const hay = `${s.area} ${s.addr || ''} ${(s.notes || []).join(' ')}`;
  const hit = AREA_DEFS.filter((a) => a.match.test(hay));
  // '서울 그 밖'은 다른 서울 구역에 안 걸렸을 때만
  const specific = hit.filter((a) => a.slug !== 'seoul-etc');
  if (specific.length) return specific;
  return hit;
}
const areaMap = new Map(AREA_DEFS.map((a) => [a.slug, { ...a, items: [] }]));
spaces.forEach((s) => areasOf(s).forEach((a) => areaMap.get(a.slug).items.push(s)));
const areas = [...areaMap.values()].filter((a) => a.items.length >= 2);

/* ══════════════════════════════════════════
   검색용 공통 조각
   - CK: 분류별 검색 문구(data/seo.json)
   - 동네×분류 페이지(/area/<동네>/<분류>): 실제 장소가 4곳 이상인 조합만 만듭니다.
     (곳이 적은 조합까지 찍어 내면 얇은 페이지가 늘어 검색 품질 평가에서 손해입니다)
   - 상황별 모음(/pick/<id>): data/picks.json 의 글 + 아래 PICK_FILTERS 의 조건
   ══════════════════════════════════════════ */
const CK = seo.categories;
const fmtN = (t, n) => String(t || '').replace(/\{n\}/g, n);
const isPlace = (s) => s.kind === 'place';
/* 받침에 따라 조사 고르기: J('옥동식', '은', '는') → '옥동식은' */
function batchim(w) {
  const ch = String(w).replace(/[\s)\]"'’”.,!?]+$/, '').slice(-1);
  const c = ch.charCodeAt(0);
  if (c >= 0xAC00 && c <= 0xD7A3) return (c - 0xAC00) % 28 !== 0;
  if (/[0-9]/.test(ch)) return '013678'.includes(ch);
  if (/[a-z]/i.test(ch)) return /[lmnr]/i.test(ch);
  return false;
}
const J = (w, a, b) => w + (batchim(w) ? a : b);
const names = (list, n = 3) => list.slice(0, n).map((s) => s.name).join(', ');
const bestFirst = (list) => [...list].sort((a, b) => b.solo - a.solo || (a.talk - b.talk) || Number(!!b.checked) - Number(!!a.checked) || a.name.localeCompare(b.name, 'ko'));
const primaryArea = (s) => areasOf(s)[0];
const dongOf = (s) => (isPlace(s) ? s.area.split(' ').slice(-1)[0] : '');

/* 동네×분류 */
const AREA_CAT_MIN = 4;
const areaCats = [];
for (const a of areas) {
  if (a.slug === 'seoul-etc') continue;
  for (const c of categories) {
    const list = a.items.filter((s) => s.cat === c.id && isPlace(s));
    if (list.length >= AREA_CAT_MIN) areaCats.push({ a, c, list: bestFirst(list), path: `/area/${a.slug}/${c.id}` });
  }
}
const areaCatOf = (slug, cat) => areaCats.find((x) => x.a.slug === slug && x.c.id === cat);

/* 마음으로 고르기 — 업종이 아니라 '지금 어떤 마음인가'로 나눕니다.
   기준은 data/moods.json 의 rule, 항목에 moods 를 직접 적었으면 그 값만 씁니다.
   같은 계산을 화면 쪽(assets/js/common.js 의 H.moodHas)도 합니다. 고칠 때는 둘 다 고치세요. */
const MOOD_IDS = new Set(MOODS.map((m) => m.id));
for (const s of spaces) for (const id of s.moods || []) if (!MOOD_IDS.has(id)) throw new Error(`${s.id}: 모르는 마음 "${id}" (data/moods.json 에 없는 값)`);
const moodRule = (m, s) => (m.rule || []).some((c) => (!c.talk || c.talk.includes(s.talk)) && (!c.soloMin || s.solo >= c.soloMin) && (!c.cats || c.cats.includes(s.cat)) && (!c.notCats || !c.notCats.includes(s.cat)));
const moodHas = (m, s) => (Array.isArray(s.moods) ? s.moods.includes(m.id) : moodRule(m, s));
const moodsOf = (s) => MOODS.filter((m) => moodHas(m, s));
const fmtNT = (t, n, k) => fmtN(t, n).replace(/\{t\}/g, k);
const moodList = MOODS.map((m) => {
  const list = bestFirst(spaces.filter((s) => isPlace(s) && moodHas(m, s)));
  const types = spaces.filter((s) => !isPlace(s) && moodHas(m, s));
  return { ...m, list, types, countText: [list.length ? `${list.length}곳` : '', types.length ? `유형 ${types.length}개` : ''].filter(Boolean).join(' · ') };
});
const MOOD_NOTE = '마음은 혼플이 대화 온도와 혼자 지수, 공간 성격을 보고 나눈 것입니다. 한 곳이 여러 마음에 들 수 있습니다.';

/* 상황별 모음 조건 */
const tagText = (s) => `${s.name} ${(s.tags || []).join(' ')}`;
const fullText = (s) => `${tagText(s)} ${s.intro} ${s.seats || ''} ${s.culture || ''}`;
const PICK_FILTERS = {
  'late-night': (s) => s.time.includes('night'),
  free: (s) => /무료/.test(s.price),
  counter: (s) => ['honbap', 'honsul', 'social'].includes(s.cat) && /카운터|다찌|바 좌석|바석|1인석|칸막이|바 테이블|1인 화로|1인 냄비|스탠딩/.test(fullText(s)),
  rainy: (s) => ['culture', 'cafe', 'play', 'learn'].includes(s.cat) && s.solo >= 4,
  cinema: (s) => s.cat === 'culture' && /영화|시네마|극장|씨네|상영/.test(tagText(s)),
  books: (s) => /도서관|서점|책방|책바|북카페|북바|서가|아트북|책/.test(tagText(s)),
  music: (s) => /재즈|LP|레코드|음악감상|리스닝/.test(fullText(s)),
  travel: (s) => !/^서울/.test(s.area),
  'solo-first': (s) => s.solo === 5,
  talk: (s) => s.talk >= 1 && ['honsul', 'social', 'learn'].includes(s.cat)
};
const PICK_GROUP = { counter: 'cat', 'solo-first': 'cat', talk: 'cat', 'late-night': 'cat' };
const pickList = picks.map((p) => {
  const f = PICK_FILTERS[p.id] || (() => false);
  return { ...p, list: bestFirst(spaces.filter((s) => isPlace(s) && f(s))), types: spaces.filter((s) => !isPlace(s) && f(s)) };
}).filter((p) => p.list.length >= 6);

/* 동네별 분포 문장: ‘마포·홍대·연남 12곳, 을지로·중구·종로 10곳’ */
function spread(list, n = 3) {
  const m = new Map();
  list.forEach((s) => { const a = primaryArea(s); if (a) { const k = a.slug === 'seoul-etc' ? '서울의 다른 동네' : a.name; m.set(k, (m.get(k) || 0) + 1); } });
  return [...m.entries()].sort((x, y) => y[1] - x[1]).slice(0, n).map(([k, v]) => `${k} ${v}곳`).join(', ');
}

/* 푸터 ‘많이 찾는 모음’ — 곳이 많은 동네×분류와 상황별 모음 */
setFootLinks([
  ...[...areaCats].sort((x, y) => y.list.length - x.list.length).slice(0, 8).map((x) => [x.path, `${x.a.name.split('·')[0]} ${CK[x.c.id].short}`]),
  ...pickList.slice(0, 6).map((p) => [`/pick/${p.id}`, p.h1])
]);

/* 한 줄 답 (플레이스) */
const ANSWER = { 5: '네, 혼자 가기 아주 편한 곳입니다.', 4: '네, 혼자 가기 편한 곳입니다.', 3: '갈 수 있습니다. 다만 일행과 온 손님이 더 많은 편입니다.', 2: '갈 수는 있지만 조금 용기가 필요한 곳입니다.', 1: '혼자 가는 손님은 드문 곳입니다.' };
const TALK_A = ['말을 걸어 오는 일은 거의 없습니다.', '원하면 한두 마디 나누는 정도입니다.', '이야기를 나누는 것이 이곳의 중심입니다.'];
/* 좌석 메모를 한 문장으로 — "카운터석 있음" → "카운터석이 있습니다." / 여러 문장이면 첫 문장만 */
function seatSentence(raw) {
  const t = String(raw || '').split(/\.\s+/)[0].replace(/\.$/, '').trim();
  if (!t) return '';
  const m = t.match(/^(.*?)\s*있음$/);
  if (m) {
    const body = m[1];
    return /[이가도께]$|까지$/.test(body) ? `${body} 있습니다.` : `${J(body, '이', '가')} 있습니다.`;
  }
  return `자리는 ${t}입니다.`;
}
function answerOf(s) {
  return [ANSWER[s.solo], seatSentence(s.seats), TALK_A[s.talk], `비용은 ${s.price}입니다.`].filter(Boolean).join(' ');
}
/* 플레이스를 부르는 말 (제목용) */
function kindWord(s) {
  const t = tagText(s);
  if (/도서관/.test(t)) return '도서관';
  if (/서점|책방/.test(t)) return '서점';
  if (/미술관|갤러리|아트/.test(s.name)) return '미술관';
  if (/박물관/.test(t)) return '박물관';
  if (/영화|시네마|극장|씨네/.test(t)) return '영화관';
  if (/재즈/.test(t)) return '재즈바';
  if (/찜질|사우나|온천|스파/.test(t)) return '찜질방';
  if (/공원|숲|한강|산책|정원|길/.test(t) && s.cat === 'rest') return '산책';
  return CK[s.cat]?.short || CAT[s.cat]?.label || '';
}
/* 구조화 데이터의 장소 종류 */
const LOCALBIZ = new Set(['LocalBusiness', 'Restaurant', 'BarOrPub', 'CafeOrCoffeeShop', 'BookStore', 'Library', 'ArtGallery', 'MovieTheater', 'EntertainmentBusiness', 'SportsActivityLocation', 'ExerciseGym', 'DaySpa', 'NightClub', 'BowlingAlley', 'IceSkatingRink']);
function placeType(s) {
  const t = tagText(s);
  if (s.cat === 'honbap') return 'Restaurant';
  if (s.cat === 'honsul') return /재즈|라이브/.test(t) ? 'NightClub' : 'BarOrPub';
  if (/도서관/.test(t)) return 'Library';
  if (/서점|책방/.test(t)) return 'BookStore';
  if (s.cat === 'cafe') return 'CafeOrCoffeeShop';
  if (/영화|시네마|극장|씨네/.test(t)) return 'MovieTheater';
  if (/박물관/.test(t)) return 'Museum';
  if (/미술관|아카이브/.test(t)) return 'ArtGallery';
  if (/재즈|음악감상|리스닝|공연/.test(t)) return 'MusicVenue';
  if (/찜질|사우나|온천|스파/.test(t)) return 'DaySpa';
  if (/빙상|아이스링크/.test(t)) return 'IceSkatingRink';
  if (/볼링/.test(t)) return 'BowlingAlley';
  if (s.cat === 'move') return 'SportsActivityLocation';
  if (s.cat === 'rest') return /궁|한옥마을/.test(t) ? 'TouristAttraction' : 'Park';
  if (s.cat === 'play') return 'EntertainmentBusiness';
  return 'LocalBusiness';
}

/* 요약 상자 · 비교표 */
const answerBox = (label, html) => `<div class="answer"><b>${esc(label)}</b><p>${html}</p></div>`;
function compareTable(list, caption) {
  return `<div class="ctable-wrap"><table class="ctable">
  <caption>${esc(caption)}</caption>
  <thead><tr><th scope="col">이름</th><th scope="col">혼자 지수</th><th scope="col">대화</th><th scope="col">비용</th><th scope="col">어울리는 시간</th><th scope="col">자리</th></tr></thead>
  <tbody>${list.map((s) => `<tr><th scope="row"><a href="${placeUrl(s.id)}">${esc(s.name)}</a><span>${esc(dongOf(s) || s.area)}</span></th><td>${s.solo}/5</td><td>${TALK_S[s.talk]}</td><td>${esc(s.price)}</td><td>${s.time.map((t) => TIME[t]).join('·')}</td><td>${esc(s.seats || '-')}</td></tr>`).join('')}</tbody>
</table></div>`;
}
const itemListLd = (name, list) => ({
  '@type': 'ItemList', name, numberOfItems: list.length,
  itemListElement: list.map((s, i) => ({ '@type': 'ListItem', position: i + 1, url: SITE + placeUrl(s.id), name: s.name }))
});
const faqLdOf = (faq) => ({ '@type': 'FAQPage', mainEntity: faq.map((f) => ({ '@type': 'Question', name: f.q, acceptedAnswer: { '@type': 'Answer', text: f.a } })) });
const faqHtml = (title, faq) => `<div class="faq"><h2 class="sec">${esc(title)}</h2>${faq.map((f) => `<details open><summary>${esc(f.q)}</summary><p>${esc(f.a)}</p></details>`).join('')}</div>`;

/* ── 조각 ──────────────────────────────── */
const seats = (n) => `<span class="seats" role="img" aria-label="혼자 지수 5점 만점에 ${n}점"><i class="${n >= 1 ? 'on' : ''}"></i><i class="${n >= 2 ? 'on' : ''}"></i><i class="${n >= 3 ? 'on' : ''}"></i><i class="${n >= 4 ? 'on' : ''}"></i><i class="${n >= 5 ? 'on' : ''}"></i></span>`;

function row(s, opt = {}) {
  const c = CAT[s.cat] || {};
  return `<a class="row" href="${placeUrl(s.id)}">
  <div class="c1">${seats(s.solo)}</div>
  <div class="c2">
    <div class="name">${esc(s.name)}${s.kind === 'type' ? '<span class="tag kind">유형</span>' : ''}</div>
    <div class="area">${esc(s.area)}${opt.cat === false ? '' : `<span class="cat">${esc(c.label || '')}</span>`}</div>
    ${opt.intro === false ? '' : `<p class="intro">${esc(s.intro)}</p>`}
  </div>
  <div class="meta"><span class="talk t${s.talk}">${TALK_S[s.talk]}</span><span class="num">${esc(s.price)}</span><span>${s.time.map((t) => TIME[t]).join(', ')}</span></div>
</a>`;
}
const sheetHead = `<div class="thead"><span>혼자 지수</span><span>어떤 곳</span><span>대화</span><span>비용</span><span>시간</span></div>`;
const sheet = (list, opt) => sheetHead + `<div class="sheet">${list.map((s) => row(s, opt)).join('')}</div>`;

/* ── 사진과 카드 ───────────────────────────
   data/photos.json 에 적힌 사진은 빌드할 때 페이지에 그대로 들어갑니다(검색·공유 미리보기용).
   관리자·호스트가 올린 사진은 D1 에 있고, 페이지가 열릴 때 place.js·cards.js 가 끼워 넣습니다. */
const photoData = read('data/photos.json').photos || {};
const photosOf = (id) => (photoData[id] || []).filter((p) => p && p.src);
const hasPhoto = (s) => photosOf(s.id).length > 0;
const absUrl = (u) => (/^https?:/.test(u) ? u : SITE + u);
const photoFirst = (list) => [...list].sort((a, b) => Number(hasPhoto(b)) - Number(hasPhoto(a)));

/* 사진이 없을 때의 표지 — 한 줄에 늘어선 자리, 혼자 지수만큼 불이 켜짐 */
const bench = (n) => `<span class="bench" aria-hidden="true">${[1, 2, 3, 4, 5].map((i) => `<i${n >= i ? ' class="on"' : ''}></i>`).join('')}</span>`;
/* 표지 안쪽: 이 곳을 가장 잘 말해 주는 꼬리표 두세 개 + 분류 그림 + 자리 */
const coverInner = (s, n = 2) => `<span class="cv-tags" aria-hidden="true">${(s.tags || []).slice(0, n).map((t) => `<span>${esc(t)}</span>`).join('')}</span>${ICON('cat-' + s.cat)}${bench(s.solo)}`;
function media(s) {
  const p = photosOf(s.id)[0];
  return `<span class="pc-media${p ? ' has' : ''}" data-cover><span class="pc-ph">${coverInner(s)}</span>${p ? `<img src="${esc(p.thumb || p.src)}" alt="${esc(p.alt || s.name)}" loading="lazy" decoding="async" referrerpolicy="no-referrer" onerror="this.parentNode.classList.remove('has');this.remove()">` : ''}</span>`;
}
function card(s, opt = {}) {
  const c = CAT[s.cat] || {};
  return `<a class="pc" href="${placeUrl(s.id)}" data-id="${esc(s.id)}">
  ${media(s)}
  <span class="pc-body">
    <span class="pc-top"><span>${esc(s.area)}</span>${opt.cat === false ? '' : `<span class="pc-cat">${esc(c.label || '')}</span>`}</span>
    <b class="pc-name">${esc(s.name)}${s.kind === 'type' ? '<span class="tag kind">유형</span>' : ''}</b>
    <span class="pc-intro">${esc(s.intro)}</span>
    <span class="pc-facts">${seats(s.solo)}<span class="talk t${s.talk}">${TALK_S[s.talk]}</span><span class="num">${esc(s.price)}</span></span>
  </span>
</a>`;
}
const grid = (list, opt = {}) => `<div class="pgrid${opt.cols ? ' c' + opt.cols : ''}">${list.map((s) => card(s, opt)).join('')}</div>`;

/* 오늘의 혼플 카드 (홈) — home.js 가 날짜에 맞춰 다시 그립니다 */
function todayCard(s) {
  const c = CAT[s.cat] || {};
  return `<a class="tp" href="${placeUrl(s.id)}" data-track="cta" data-track-label="today-pick">
    <div class="tp-l"><small>오늘의 혼플 · ${esc(c.label || '')}</small><b>${esc(s.name)}</b><span class="area">${esc(s.area)}</span></div>
    <p>${esc(s.intro)}</p>
    <div class="tp-m">${seats(s.solo)}<span class="talk t${s.talk}">${TALK_S[s.talk]}</span><span class="num">${esc(s.price)}</span></div>
  </a>`;
}
const TEST_TYPES = Object.entries(test.types).map(([k, t]) => ({ key: k, ...t }));

/* 블록 렌더링 (가이드·매거진 공용) */
function blocks(bs) {
  let hi = 0;
  return bs.map((b) => {
    const arr = b.x ?? b.items ?? [];
    if (b.t === 'h') return `<h2 id="s${++hi}">${esc(b.x)}</h2>`;
    if (b.t === 'p') return `<p>${esc(b.x)}</p>`;
    if (b.t === 'ul') return `<ul>${arr.map((i) => `<li>${esc(i)}</li>`).join('')}</ul>`;
    if (b.t === 'ol') return `<ol>${arr.map((i) => `<li>${esc(i)}</li>`).join('')}</ol>`;
    if (b.t === 'quote') return `<blockquote>${esc(b.x)}</blockquote>`;
    if (b.t === 'places') {
      const list = arr.map((id) => byId[id]).filter(Boolean);
      if (!list.length) return '';
      return `<div class="inline-places"><p class="il-label">여기에 해당하는 곳</p>${sheet(list, { intro: false })}</div>`;
    }
    if (b.t === 'faq') {
      return `<div class="faq"><h2>자주 묻는 것</h2>${arr.map((f) => `<details><summary>${esc(f.q)}</summary><p>${esc(f.a)}</p></details>`).join('')}</div>`;
    }
    return '';
  }).join('\n');
}
/* 소제목이 4개 이상인 글의 목차 */
function toc(bs) {
  const hs = bs.filter((b) => b.t === 'h');
  if (hs.length < 4) return '';
  return `<nav class="toc-box" aria-label="이 글의 목차"><b>이 글의 순서</b><ol>${hs.map((b, i) => `<li><a href="#s${i + 1}">${esc(b.x)}</a></li>`).join('')}</ol></nav>`;
}
const faqLd = (bs) => {
  const f = bs.find((b) => b.t === 'faq');
  if (!f) return null;
  return {
    '@type': 'FAQPage',
    mainEntity: (f.x ?? f.items ?? []).map((q) => ({ '@type': 'Question', name: q.q, acceptedAnswer: { '@type': 'Answer', text: q.a } }))
  };
};

/* ══════════════════════════════════════════
   1. 홈
   ══════════════════════════════════════════ */
{
  const places = spaces.filter((s) => s.kind === 'place');
  const todayPick = places[dayOfYear() % places.length];
  const featured = [todayPick, ...photoFirst(places.filter((s) => s.id !== todayPick.id)).slice(0, 6)];
  write('index.html', shell({
    path: '/', file: 'index.html',
    title: BRAND,
    desc: `혼밥, 혼술, 혼영, 혼자 놀기 좋은 곳 ${N_PLACE}곳을 골라 모았습니다. 서울과 전국의 혼자 가기 좋은 플레이스를 혼자 지수와 대화 온도로 골라 보세요.`,
    scripts: ['feed.js', 'home.js'],
    ld: [{
      '@type': 'CollectionPage',
      '@id': SITE + '/#webpage',
      url: SITE + '/',
      name: `${BRAND} — 혼자 가기 좋은 플레이스`,
      isPartOf: { '@id': SITE + '/#website' },
      about: { '@type': 'Thing', name: '혼자 가기 좋은 장소' },
      dateModified: '@lastmod',
      hasPart: [...categories.map((c) => ({ '@type': 'CollectionPage', name: fmtN(CK[c.id].title, ''), url: `${SITE}/c/${c.id}` })), ...moodList.map((m) => ({ '@type': 'CollectionPage', name: m.h1, url: `${SITE}/mood/${m.id}` })), ...pickList.map((p) => ({ '@type': 'CollectionPage', name: p.h1, url: `${SITE}/pick/${p.id}` }))]
    }],
    body: `
<section class="hero"><div class="wrap">
  <p class="now" data-now>지금 갈 수 있는 플레이스부터 골라 두었어요.</p>
  <h1>오늘은 혼자 가기<br>좋은 플레이스로.</h1>
  <div class="moodfirst">
    <div class="mf-h"><h2>지금 어떤 마음인가요</h2><a href="/mood">마음으로 고르기 전체</a></div>
    <div class="moodgrid">
${moodList.map((m) => `      <a class="moodcard" href="/mood/${m.id}" data-track="cta" data-track-label="home-mood-${m.id}">${ICON('mood-' + m.id)}<span class="t">${esc(m.label)}</span><span class="d">${esc(m.short)}</span></a>`).join('\n')}
    </div>
  </div>
  <p class="sent-h">조건으로 바로 찾기</p>
  <p class="sentence" data-sentence>오늘은 <button type="button" class="blank" data-k="mood" data-ph="어떤" data-empty="true" aria-expanded="false">어떤</button> 날이에요. <button type="button" class="blank" data-k="time" data-ph="언제" data-empty="true" aria-expanded="false">언제</button> 나갈 생각이고, 쓸 수 있는 돈은 <button type="button" class="blank" data-k="budget" data-ph="얼마쯤" data-empty="true" aria-expanded="false">얼마쯤</button>.</p>
  <div class="options" data-options></div>
  <p class="hint">빈칸을 눌러 채우면 맞는 플레이스가 나옵니다. 하나만 채워도 됩니다.</p>
  <div class="lights" data-lights aria-hidden="true"></div>
  <div class="picks" data-picks></div>
</div></section>

<section class="ed"><div class="wrap">
  <div class="lead">
    <h2>어떤 곳이<br>있나</h2>
    <p>혼자여도 눈에 띄지 않는 정도를 혼자 지수로, 말을 얼마나 하게 되는지를 대화 온도로 적어 두었습니다. 좋고 나쁨이 아니라 오늘 기분에 맞는지를 보는 표시입니다.</p>
    <a class="more" href="/spaces">플레이스 ${N_PLACE}곳 전체 보기</a>
  </div>
  <div class="toc">
${categories.map((c) => {
  const n = spaces.filter((s) => s.cat === c.id).length;
  return `    <a href="/c/${c.id}">${ICON('cat-' + c.id)}<span><span class="t">${esc(c.label)}</span><span class="d">${esc(c.desc)}</span></span><span class="n">${n}곳</span></a>`;
}).join('\n')}
  </div>
</div></section>

<section class="ed"><div class="wrap">
  <div class="lead">
    <h2>상황별로<br>고르기</h2>
    <p>비 오는 날, 밤늦게, 돈 없이, 처음 혼자. 지금 상황에 맞는 곳만 모아 두었습니다.</p>
    <a class="more" href="/pick">상황별 모음 전체</a>
  </div>
  <div class="chips wrapchips">
${pickList.map((p) => `    <a class="chip" href="/pick/${p.id}">${esc(p.h1)} <span class="n">${p.list.length}</span></a>`).join('\n')}
  </div>
</div></section>

<section class="band"><div class="wrap">
  <p class="q">혼자 사는 사람 둘 중 하나는 외롭다고 답했습니다. 이상한 게 아니라, 지금 대부분이 놓인 상태입니다.</p>
  <div class="r">
    <p>혼플은 관계를 만들어 주지 않습니다. 대신 혼자 나가도 괜찮은 곳이 어디인지 알려 주고, 이름 없이 말할 수 있는 자리를 둡니다. 외로울 때 필요한 것이 꼭 사람은 아닙니다. 사람 기척이 있는 곳에 혼자 앉아 있는 것만으로 나아지는 날이 있습니다.</p>
    <span class="src">국가데이터처 「2025년 사회조사」, 1인 가구 48.9%가 평소 외로움을 느낀다고 응답</span>
    <div class="actions"><a class="btn" href="/magazine/loneliness-data">혼자 사는 사람의 외로움</a><a class="btn ghost" href="/guide/one-small-step">오늘 할 수 있는 가장 작은 것</a></div>
  </div>
</div></section>

<section class="ed"><div class="wrap">
  <div class="lead">
    <h2>동네별로<br>찾기</h2>
    <p>같은 혼술이라도 동네마다 문법이 다릅니다. 가려는 지역부터 고르면 실패가 줄어듭니다.</p>
  </div>
  <div>
  <div class="chips wrapchips">
${areas.map((a) => `    <a class="chip" href="/area/${a.slug}">${esc(a.name)} <span class="n">${a.items.length}</span></a>`).join('\n')}
  </div>
  <p class="chips-h">동네와 종류로 바로 가기</p>
  <div class="chips wrapchips">
${[...areaCats].sort((x, y) => y.list.length - x.list.length).map((x) => `    <a class="chip" href="${x.path}">${esc(x.a.name.split('·')[0])} ${esc(CK[x.c.id].short)} <span class="n">${x.list.length}</span></a>`).join('\n')}
  </div>
  </div>
</div></section>

<section class="ed"><div class="wrap">
  <div class="lead">
    <h2>오늘의<br>혼플</h2>
    <p>하루에 한 곳씩, 날짜가 고릅니다. 실제로 운영 중인 곳들이고 눌러 보면 분위기와 처음 가면 알아 둘 것이 적혀 있습니다.</p>
    <a class="more" href="/spaces">전부 보기</a>
  </div>
  <div>
    <div class="today-pick" data-today-pick>${todayCard(todayPick)}</div>
    ${grid(featured.slice(1), { cols: 3 })}
  </div>
</div></section>

<section class="ed"><div class="wrap">
  <div class="lead">
    <h2>혼자력<br>테스트</h2>
    <p>열 가지 상황을 고르면 어떤 소리와 거리에서 혼자가 편한지 알려 드립니다. 점수는 없고 결과는 다섯 가지입니다.</p>
  </div>
  <div class="tt-home">
    <div class="tt-grid">
${TEST_TYPES.map((t) => `      <a class="tt-card" href="/test/result/${t.id}"><b>${esc(t.name)}</b><span>${esc(t.sub)}</span></a>`).join('\n')}
    </div>
    <p style="margin:16px 0 0"><a class="btn lamp" href="/test" data-track="cta" data-track-label="home-test">2분이면 끝나요 — 테스트 하기</a></p>
  </div>
</div></section>

<section class="ed"><div class="wrap">
  <div class="lead">
    <h2>이름 없이<br>남긴 이야기</h2>
    <p>가입도 프로필도 없습니다. 그날의 이름 하나로 쓰고, 끝에 서명만 남깁니다.</p>
    <a class="more" href="/board">더 읽기</a>
  </div>
  <div>
    <div class="today-q" data-today-q>
      <small>오늘의 질문</small>
      <p data-today-q-text>${esc(prompts[dayOfYear() % prompts.length])}</p>
      <a class="btn sm" href="/board?answer=1" data-track="cta" data-track-label="home-today-q">이 질문에 답하기</a>
    </div>
    <div class="feed" data-home-feed><div class="sk">불러오는 중</div></div>
    <p style="margin:18px 0 0"><a class="btn lamp" href="/board">한마디 남기기</a></p>
  </div>
</div></section>

<section class="wrap" style="padding-top:8px;padding-bottom:8px">
  <div class="host-cta mem-band">
    <div>
      <b>다녀온 곳에 도장을 찍어 보세요</b>
      닉네임만으로 가입하면 혼자 다녀온 플레이스에 도장을 찍고, 입구에서 명예석까지 여섯 단계 자리를 하나씩 옮겨 앉습니다. 게시판은 지금처럼 이름 없이 그대로입니다.
    </div>
    <a class="btn lamp" href="/members" data-track="cta" data-track-label="home-members">회원 등급 보기</a>
  </div>
</section>

<section class="wrap" style="padding-top:8px;padding-bottom:8px">
  <div class="host-cta">
    <div>
      <b>공간을 운영하고 계신가요</b>
      혼자 오는 손님을 받는 가게라면 호스트로 등록해 보세요. 1인 좌석과 편한 시간대를 직접 안내하고, 사진을 올리고, 다녀간 손님의 이야기에 답하실 수 있습니다. 등록과 이용은 무료이고 순위나 광고는 없습니다.
    </div>
    <a class="btn" href="/host" data-track="cta" data-track-label="home-host">호스트 등록 안내</a>
  </div>
</section>

<section class="ed"><div class="wrap">
  <div class="lead">
    <h2>읽을거리</h2>
    <p>혼자 나가기 전에 알아 두면 편한 것들을 정리했습니다.</p>
    <a class="more" href="/magazine">매거진 전체</a>
  </div>
  <div class="gtoc">
${articles.slice(0, 5).map((a) => `    <a class="gi" href="/magazine/${a.id}"><span class="l1"><span class="t">${esc(a.title)}</span><span class="lead-line"></span><span class="m">${a.minutes}분</span></span><span class="sub">${esc(a.lead)}</span></a>`).join('\n')}
  </div>
</div></section>
`
  }));
}

/* ══════════════════════════════════════════
   2. 플레이스 목록
   ══════════════════════════════════════════ */
{
  const sorted = [...spaces].sort((a, b) => (a.kind === b.kind ? 0 : a.kind === 'place' ? -1 : 1) || b.solo - a.solo);
  write('spaces.html', shell({
    path: '/spaces', file: 'spaces.html',
    title: `혼자 가기 좋은 플레이스 ${N_PLACE}곳`,
    desc: `혼술바, 혼밥 식당, 카페·서점, 영화관, 사우나까지 혼자 가기 좋은 플레이스 ${N_PLACE}곳. 혼자 지수와 대화 온도, 예산과 시간대로 골라 보세요.`,
    scripts: ['spaces.js'],
    crumbs: [{ name: '플레이스', path: '/spaces' }],
    ld: [{
      '@type': 'ItemList',
      name: '혼자 가기 좋은 플레이스',
      numberOfItems: spaces.length,
      itemListElement: sorted.slice(0, 50).map((s, i) => ({
        '@type': 'ListItem', position: i + 1, url: SITE + placeUrl(s.id), name: s.name
      }))
    }],
    body: `
<section class="ph"><div class="wrap">
  <h1>혼자 가기 좋은 플레이스</h1>
  <p>혼자 지수는 혼자여도 눈에 띄지 않는 정도, 대화 온도는 말을 얼마나 하게 되는지입니다. 순위가 아니라 오늘 기분에 맞는 곳을 고르기 위한 표시입니다. 지금 실제로 갈 수 있는 ${COUNT_TEXT}가 등록되어 있습니다.</p>
</div></section>
<section><div class="wrap">
  <div class="filters" data-filters>
    <label class="search">${ICON('i-search')}<input type="search" data-q placeholder="이름, 동네, 분위기로 찾기" aria-label="플레이스 검색"></label>
    <div class="frow"><span class="fl">마음</span><div class="chips scroll">
      <button class="chip" data-k="mood" data-v="">전부</button>
${moodList.map((m) => `      <button class="chip" data-k="mood" data-v="${m.id}">${esc(m.label)}</button>`).join('\n')}
    </div></div>
    <div class="frow"><span class="fl">종류</span><div class="chips scroll" data-f-cat></div></div>
    <div class="frow"><span class="fl">대화</span><div class="chips scroll">
      <button class="chip" data-k="talk" data-v="">전부</button>
      <button class="chip" data-k="talk" data-v="0">조용히 있어도 됨</button>
      <button class="chip" data-k="talk" data-v="1">원하면 한마디</button>
      <button class="chip" data-k="talk" data-v="2">이야기가 중심</button>
    </div></div>
    <div class="frow"><span class="fl">시간</span><div class="chips scroll">
      <button class="chip" data-k="time" data-v="">아무 때나</button>
      <button class="chip" data-k="time" data-v="day">낮</button>
      <button class="chip" data-k="time" data-v="evening">저녁</button>
      <button class="chip" data-k="time" data-v="night">밤늦게</button>
    </div></div>
    <div class="frow hide" data-f-saved><span class="fl">저장</span><div class="chips scroll">
      <button class="chip" data-k="saved" data-v="">전부</button>
      <button class="chip" data-k="saved" data-v="1">${ICON('i-heart')}저장한 곳 <span class="n" data-saved-n></span></button>
    </div></div>
  </div>
  <div class="listbar">
    <div class="count" data-count>플레이스 ${N_PLACE}곳 · 유형 ${N_TYPE}개</div>
    <div class="viewsw" role="group" aria-label="보기 방식">
      <button type="button" class="on" data-view="card" aria-pressed="true">${ICON('i-grid')}사진으로</button>
      <button type="button" data-view="row" aria-pressed="false">${ICON('i-rows')}표로</button>
    </div>
  </div>
  <div class="listshare hide" data-listshare></div>
  <div data-list>${grid(photoFirst(sorted))}</div>
  <p class="small muted" style="margin:28px 0 8px">여기 없는 곳을 알고 있다면 <a href="/submit">알려 주세요</a>. 보내는 사람의 이름은 묻지 않습니다. 공간을 직접 운영하신다면 <a href="/host" data-track="cta" data-track-label="spaces-host">호스트 등록</a>으로 페이지를 직접 관리하실 수 있습니다.</p>
</div></section>

<section class="ed"><div class="wrap">
  <div class="lead"><h2>동네로<br>좁히기</h2><p>지역을 먼저 고르면 선택지가 훨씬 줄어듭니다.</p></div>
  <div class="chips wrapchips">
${areas.map((a) => `    <a class="chip" href="/area/${a.slug}">${esc(a.name)} <span class="n">${a.items.length}</span></a>`).join('\n')}
  </div>
</div></section>
<section class="ed"><div class="wrap">
  <div class="lead"><h2>상황으로<br>고르기</h2><p>오늘 상황에 맞는 곳만 모아 둔 목록입니다.</p></div>
  <div class="chips wrapchips">
${pickList.map((p) => `    <a class="chip" href="/pick/${p.id}">${esc(p.h1)} <span class="n">${p.list.length}</span></a>`).join('\n')}
  </div>
</div></section>
`
  }));
}

/* ══════════════════════════════════════════
   3. 플레이스 상세 (정적)
   사진 → 이름·요약 → [본문 | 요약 카드] → 이야기 → 근처·비슷한 곳 → 관련 글
   ══════════════════════════════════════════ */
const SOLO_L = { 5: '혼자 오는 것이 기본인 곳', 4: '혼자 온 손님이 흔한 곳', 3: '혼자 가도 무리 없는 곳', 2: '조금 용기가 필요한 곳', 1: '혼자는 드문 곳' };
const FEE_CATS = new Set(['culture', 'rest', 'play', 'move', 'learn', 'social']);
const ymText = (v) => (v || '').replace(/^(\d{4})-(\d{2})$/, (_, y, m) => `${y}년 ${+m}월`);
const hostOf = (u) => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch { return ''; } };
const siteLabel = (u) => (/instagram\.com/.test(u) ? '인스타그램' : /cafe\.naver\.com/.test(u) ? '네이버 카페' : '공식 홈페이지');

/* 사진 출처 한 줄 — 같은 출처는 한 번만 */
function creditLine(ps) {
  const seen = new Set();
  const photo = [], ill = [];
  for (const p of ps) {
    const key = `${p.credit || ''}|${p.license || ''}`;
    if (!p.credit || seen.has(key)) continue;
    seen.add(key);
    const text = esc(p.credit) + (p.license ? ` (${esc(p.license)})` : '');
    (/일러스트/.test(p.credit) ? ill : photo).push(p.source ? `<a href="${esc(p.source)}" target="_blank" rel="noopener nofollow">${text}</a>` : text);
  }
  return [photo.length ? `사진 ${photo.join(', ')}` : '', ill.length ? `그림 ${ill.join(', ')}` : ''].filter(Boolean).map((x) => `<span>${x}</span>`).join('<span class="sep"></span>');
}

function gallery(s) {
  const ps = photosOf(s.id);
  const q = encodeURIComponent(s.mapq || s.name);
  const naverLink = `<a href="https://map.naver.com/p/search/${q}" target="_blank" rel="noopener nofollow">네이버지도에서 사진 보기</a>`;
  if (!ps.length) {
    return `<div class="gal none" data-gallery><div class="gal-cover">${coverInner(s, 3)}</div></div>
  <p class="gal-note" data-gal-note>${s.kind === 'type' ? '특정 가게가 아닌 유형이라 대표 사진이 없습니다.' : `아직 등록된 사진이 없습니다. ${naverLink}`}</p>`;
  }
  const show = ps.slice(0, 3);
  return `<div class="gal n${show.length}" data-gallery>
    ${show.map((p, i) => `<button type="button" class="gal-i" data-i="${i}" aria-label="사진 ${i + 1} 크게 보기"><img src="${esc(i === 0 ? p.src : (p.thumb || p.src))}" alt="${esc(p.alt || s.name)}" ${i === 0 ? 'fetchpriority="high"' : 'loading="lazy"'} decoding="async" referrerpolicy="no-referrer">${i === 2 && ps.length > 3 ? `<span class="gal-more">사진 ${ps.length}장 모두 보기</span>` : ''}</button>`).join('\n    ')}
    ${show.length === 1 ? `<span class="gal-side" aria-hidden="true">${coverInner(s, 3)}</span>` : ''}
  </div>
  <p class="gal-note" data-gal-note>${creditLine(ps)}${s.kind === 'place' ? `${creditLine(ps) ? '<span class="sep"></span>' : ''}${naverLink}` : ''}</p>`;
}

/* 지점마다 달라지는 값으로 만든 자주 묻는 것 */
function placeFaq(s) {
  const out = [];
  const time = s.time.map((t) => TIME[t]).join(', ');
  out.push({
    q: `${s.name}, 혼자 가도 괜찮나요?`,
    a: ({
      5: '네. 혼자 오는 손님이 기본인 곳입니다.',
      4: '네. 혼자 온 손님이 흔하고 혼자 앉을 자리가 있습니다.',
      3: '갈 수 있습니다. 다만 일행과 온 손님이 더 많은 편이라 붐비는 시간은 피하는 것이 편합니다.',
      2: '갈 수는 있지만 조금 용기가 필요한 곳입니다. 한가한 시간대를 고르세요.',
      1: '혼자 온 손님은 드문 곳입니다.'
    })[s.solo] + ` 혼플의 혼자 지수는 5점 만점에 ${s.solo}점입니다.`
  });
  out.push({
    q: '가면 말을 걸어 오나요?',
    a: [
      '거의 걸지 않습니다. 조용히 있어도 되는 곳으로 분류했습니다.',
      '사장님이나 직원이 가볍게 말을 걸 수 있지만, 원하지 않으면 짧게 답하고 있어도 됩니다.',
      '네. 사장님이나 다른 손님과 이야기를 나누는 것이 이곳의 중심입니다. 조용히 있고 싶은 날에는 맞지 않을 수 있습니다.'
    ][s.talk]
  });
  out.push({
    q: '비용은 얼마나 드나요?',
    a: `혼자 한 번 다녀오는 데 ${s.price} 정도입니다${s.menu ? ` (${s.menu})` : ''}. 가격은 바뀔 수 있습니다.`
  });
  out.push({
    q: '언제 가는 게 좋나요?',
    a: `${time}에 어울리는 곳입니다.`
      + (s.hours ? ` 평소 운영 시간은 ${s.hours}${/[.다]$/.test(s.hours) ? '' : '입니다.'}` : '')
      + (s.closed ? (/연중무휴|없음/.test(s.closed) ? ' 정기 휴무는 없습니다.' : ` 쉬는 날은 ${s.closed}${/[.다]$/.test(s.closed) ? '' : '입니다.'}`) : '')
      + ' 운영 시간은 바뀔 수 있으니 가기 전에 지도에서 한 번 확인하세요.'
  });
  if (s.kind === 'place' && (s.transit || s.addr)) {
    out.push({ q: '어떻게 가나요?', a: (s.transit ? `${s.transit}${/[.다]$/.test(s.transit) ? '' : '.'} ` : '') + (s.addr ? `주소는 ${s.addr}입니다.` : '') });
  }
  if (s.kind === 'type') {
    out.push({ q: '어디에 있나요?', a: '특정 가게가 아니라 이런 종류의 곳을 묶어 소개한 항목입니다. 지도 버튼을 누르면 가까운 곳을 찾을 수 있습니다.' });
  }
  return out;
}

/* 이 지점이 나오는 글 (매거진·가이드) */
const mentionsOf = (id) => [
  ...articles.filter((a) => a.blocks.some((b) => b.t === 'places' && (b.x || []).includes(id))).map((a) => ({ url: `/magazine/${a.id}`, title: a.title, lead: a.lead, minutes: a.minutes })),
  ...guides.filter((g) => (g.blocks || []).some((b) => b.t === 'places' && (b.x ?? b.items ?? []).includes(id))).map((g) => ({ url: `/guide/${g.id}`, title: g.title, lead: g.lead || g.summary || '', minutes: g.minutes }))
].slice(0, 4);

for (const s of spaces) {
  const c = CAT[s.cat] || {};
  const q = encodeURIComponent(s.mapq || s.name);
  const naver = 'https://map.naver.com/p/search/' + q;
  const google = 'https://www.google.com/maps/search/?api=1&query=' + q;
  const kakao = 'https://map.kakao.com/?q=' + q;
  const myAreas = areasOf(s);
  const sameArea = s.kind === 'place'
    ? photoFirst(spaces.filter((x) => x.id !== s.id && x.kind === 'place' && areasOf(x).some((a) => myAreas.some((b) => b.slug === a.slug)))).slice(0, 3)
    : [];
  const more = photoFirst(spaces.filter((x) => x.cat === s.cat && x.id !== s.id && !sameArea.includes(x))).slice(0, 3);
  const ps = photosOf(s.id);
  const faq = placeFaq(s);
  const mentions = mentionsOf(s.id);
  const dong = s.kind === 'place' ? s.area.split(' ').slice(-1)[0] : '';
  const time = s.time.map((t) => TIME[t]).join(', ');
  const info = [
    s.seats && ['자리', s.seats],
    s.menu && [FEE_CATS.has(s.cat) ? '요금' : '메뉴와 가격', s.menu]
  ].filter(Boolean);

  const ptype = s.kind === 'place' ? placeType(s) : 'Thing';
  const [region, locality] = s.area.split(' ');
  const answer = answerOf(s);
  const ac = s.kind === 'place' && myAreas[0] ? areaCatOf(myAreas[0].slug, s.cat) : null;
  const ld = [{
    '@type': ptype,
    '@id': SITE + placeUrl(s.id) + '#place',
    name: s.name,
    description: s.intro,
    url: SITE + placeUrl(s.id),
    ...(ps.length ? { image: ps.map((p) => absUrl(p.src)) } : {}),
    ...(s.addr ? { address: { '@type': 'PostalAddress', streetAddress: s.addr, addressRegion: region, ...(locality ? { addressLocality: locality } : {}), addressCountry: 'KR' } } : {}),
    ...(s.kind === 'place' ? { hasMap: naver } : {}),
    ...(LOCALBIZ.has(ptype) && s.price ? { priceRange: s.price } : {}),
    ...(/무료/.test(s.price) ? { isAccessibleForFree: true } : {}),
    ...(s.tags?.length ? { keywords: s.tags.join(', ') } : {}),
    additionalProperty: [
      { '@type': 'PropertyValue', name: '혼자 지수', value: s.solo, minValue: 1, maxValue: 5, description: SOLO_L[s.solo] },
      { '@type': 'PropertyValue', name: '대화 온도', value: TALK[s.talk] },
      { '@type': 'PropertyValue', name: '어울리는 시간', value: time }
    ],
    ...(s.site ? { sameAs: [s.site] } : {})
  }, {
    '@type': 'WebPage',
    url: SITE + placeUrl(s.id),
    name: `${s.name} — 혼자 가도 될까`,
    description: answer,
    isPartOf: { '@id': SITE + '/#website' },
    about: { '@id': SITE + placeUrl(s.id) + '#place' },
    dateModified: '@lastmod',
    primaryImageOfPage: ps.length ? absUrl(ps[0].src) : SITE + '/assets/img/og.png'
  }, {
    '@type': 'FAQPage',
    mainEntity: faq.map((f) => ({ '@type': 'Question', name: f.q, acceptedAnswer: { '@type': 'Answer', text: f.a } }))
  }];

  write(`place/${s.id}.html`, shell({
    path: placeUrl(s.id), file: `place/${s.id}.html`,
    title: s.kind === 'place'
      ? `${s.name} 혼자 가도 될까 — ${dong && !s.name.includes(dong) ? dong + ' ' : ''}${kindWord(s)}`
      : `${s.name} — 혼자 가도 되는 ${c.label}`,
    desc: (s.kind === 'place' ? `${s.name}(${dong || s.area}) 혼자 가도 될까? ${answer} ${s.intro}` : `${s.intro} 혼자 지수 ${s.solo}/5, 대화 온도 ‘${TALK[s.talk]}’, 비용 ${s.price}.`).slice(0, 180),
    scripts: ['gallery.js', 'feed.js', 'place.js'],
    ogType: 'article',
    ...(ps.length ? { ogImage: absUrl(ps[0].src) } : {}),
    crumbs: [{ name: '플레이스', path: '/spaces' }, { name: c.label, path: `/c/${s.cat}` }, { name: s.name, path: placeUrl(s.id) }],
    ld,
    head: `<meta name="keywords" content="${esc([s.name, s.area, c.label, dong ? `${dong} 혼자` : '', '혼자 가기 좋은 곳', ...(s.tags || [])].filter(Boolean).join(', '))}">`,
    body: `
<article class="sp" data-space-id="${esc(s.id)}" data-space-name="${esc(s.name)}" data-kind="${esc(s.kind)}" data-cat="${esc(s.cat)}" data-solo="${s.solo}" data-tags="${esc((s.tags || []).slice(0, 3).join('|'))}">
<div class="wrap sp-top">
  ${gallery(s)}
  <script type="application/json" data-photos>${JSON.stringify(ps).replace(/</g, '\\u003c')}</script>

</div>

<div class="wrap sp-cols">
  <header class="sp-head">
    <div class="cat"><a href="/c/${s.cat}">${esc(c.label)}</a>${s.kind === 'type' ? '<span class="tag kind">유형</span>' : ''}<span class="sp-area">${esc(s.area)}</span></div>
    <h1>${esc(s.name)}${s.host?.verified ? `<span class="hb-badge" title="운영자가 확인한 호스트">${ICON('i-check')}호스트 확인</span>` : ''}</h1>
    <p class="sp-lede">${esc(s.intro)}</p>
    <p class="sp-answer"><b>혼자 가도 될까?</b> ${esc(answer)}</p>
    <div class="sp-like">
      <button class="like-btn" type="button" data-like aria-pressed="false">${ICON('i-heart')}<span data-like-label>가고 싶어요</span><b class="num" data-like-n></b></button>
      ${s.kind === 'place' ? `<button class="like-btn stamp-btn" type="button" data-stamp aria-pressed="false" title="다녀온 곳에 도장을 찍으면 자리 등급 포인트가 쌓입니다">${ICON('i-stamp')}<span data-stamp-label>다녀왔어요</span></button>` : ''}
      <button class="like-btn" type="button" data-share>${ICON('i-share')}<span>공유</span></button>
      <a class="small muted" href="/spaces?saved=1">저장한 곳 보기</a>
    </div>
  </header>
  <aside class="sp-side" aria-label="한눈에 보기">
    <div class="sp-card">
      <h2>한눈에 보기</h2>
      <dl>
        <dt>혼자 지수</dt><dd>${seats(s.solo)}<span class="sub">${SOLO_L[s.solo] || ''}</span></dd>
        <dt>대화 온도</dt><dd><span class="talk t${s.talk}">${TALK[s.talk]}</span></dd>
        <dt>비용</dt><dd class="num">${esc(s.price)}</dd>
        <dt>어울리는 시간</dt><dd>${time}</dd>
        ${s.hours ? `<dt>운영 시간</dt><dd>${esc(s.hours)}</dd>` : ''}
        ${s.closed ? `<dt>쉬는 날</dt><dd>${esc(s.closed)}</dd>` : ''}
        ${s.kind === 'place' ? `<dt>위치</dt><dd>${esc(s.addr || s.area)}${s.transit ? `<span class="sub">${esc(s.transit)}</span>` : ''}</dd>` : ''}
      </dl>
      <div class="sp-card-b">
        <a class="btn" href="${naver}" target="_blank" rel="noopener nofollow">${ICON('i-pin')}네이버지도</a>
        <a class="btn ghost" href="${google}" target="_blank" rel="noopener nofollow">구글지도</a>
      </div>
      <p class="sp-checked">${s.kind === 'type' ? '유형 항목이라 가게마다 다릅니다.' : s.checked ? `${ymText(s.checked)}에 확인한 정보입니다. 운영 시간과 가격은 바뀔 수 있으니 가기 전에 지도에서 한 번 확인하세요.` : '운영 시간과 규칙은 바뀔 수 있습니다. 가기 전에 지도에서 한 번 확인하세요.'}</p>
      <a class="sp-fix" href="/submit?fix=${encodeURIComponent(s.id)}" rel="nofollow">정보가 다르다면 알려 주세요</a>
      ${s.kind === 'place' && !s.host?.verified ? `<a class="sp-fix sp-own" href="/host?space=${encodeURIComponent(s.id)}" rel="nofollow" data-host-cta data-track="cta" data-track-label="place-host-side">이 공간을 운영하시나요? 직접 관리하기</a>` : ''}
    </div>
  </aside>
  <div class="sp-main">
    ${s.verify ? `<div class="notice">${ICON('i-info')}<div>최근 영업 여부를 다시 확인하고 있는 곳입니다. 가기 전에 지도에서 영업 중인지 꼭 확인해 주세요.</div></div>` : ''}
    <div class="sp-body">
      <h2>분위기</h2>
      <p>${esc(s.culture)}</p>

      ${info.length ? `<h2>이용 정보</h2>
      <dl class="sp-info">
        ${info.map(([k, v]) => `<dt>${k}</dt><dd>${esc(v)}</dd>`).join('\n        ')}
        ${s.site ? `<dt>공식 채널</dt><dd><a href="${esc(s.site)}" target="_blank" rel="noopener nofollow">${siteLabel(s.site)}</a> <span class="muted small">${esc(hostOf(s.site))}</span></dd>` : ''}
      </dl>` : (s.site ? `<h2>이용 정보</h2><dl class="sp-info"><dt>공식 채널</dt><dd><a href="${esc(s.site)}" target="_blank" rel="noopener nofollow">${siteLabel(s.site)}</a> <span class="muted small">${esc(hostOf(s.site))}</span></dd></dl>` : '')}

      <h2>처음 간다면</h2>
      <p>${esc(s.first)}</p>

      <div data-host-slot>${s.host?.note ? `<div class="host-box">
        <div class="hb-head">
          <span class="hb-badge">${ICON('i-check')}호스트 안내</span>
          ${s.host.verified ? `<span class="hb-date">${esc(s.host.verified)} 확인</span>` : ''}
        </div>
        <h2 style="margin:0 0 10px">${esc(s.host.title || '운영자가 직접 쓴 안내')}</h2>
        ${s.host.seats || s.host.hours ? `<dl>
          ${s.host.seats ? `<dt>1인 좌석</dt><dd>${esc(s.host.seats)}</dd>` : ''}
          ${s.host.hours ? `<dt>운영 시간</dt><dd>${esc(s.host.hours)}</dd>` : ''}
        </dl>` : ''}
        <p>${esc(s.host.note)}</p>
        <div class="hb-foot">이 공간을 운영하는 분이 직접 적은 내용입니다. 혼플은 등급이나 순위를 매기지 않으며, 호스트 등록 여부는 혼자 지수·대화 온도에 영향을 주지 않습니다.${s.host.link ? ` <a href="${esc(s.host.link)}" target="_blank" rel="noopener nofollow">공식 채널</a>` : ''}</div>
      </div>` : ''}</div>

      ${s.notes?.length ? `<h2>알아 둘 것</h2>
      <ul>${s.notes.map((n) => `<li>${esc(n)}</li>`).join('')}</ul>` : ''}
      ${s.kind === 'place' ? `<section class="sp-tips" data-tips>
        <h2>다녀온 사람의 한 줄</h2>
        <ul class="tip-list" data-tip-list></ul>
        <p class="muted small" data-tip-empty>아직 남은 한 줄이 없습니다. 다녀왔다면 <b>다녀왔어요</b> 도장을 찍고, <a href="/members">${esc(TIP_LV.name)} 등급</a>부터 한 줄 팁을 남길 수 있어요.</p>
        <form class="tip-form" data-tip-form hidden>
          <label class="sr" for="tip-body">한 줄 팁</label>
          <input id="tip-body" name="body" maxlength="120" placeholder="예: 카운터 끝자리가 제일 조용해요. 평일 7시 전엔 바로 앉을 수 있었어요" autocomplete="off">
          <button class="btn sm" type="submit">남기기</button>
          <button class="btn ghost sm" type="button" data-tip-del hidden>지우기</button>
        </form>
      </section>` : ''}
      ${s.kind === 'place' ? `<section class="sp-sns" data-sns hidden>
        <h2>업체 인스타그램</h2>
        <p class="muted small">이 공간이 인스타그램에 직접 올린 게시물을 그대로 불러와 보여 줍니다. 게시물의 권리는 올린 곳에 있습니다.</p>
        <div class="sns-grid" data-sns-list></div>
      </section>` : ''}
      ${s.tags?.length ? `<div class="tags">${s.tags.map((t) => `<span class="tag">${esc(t)}</span>`).join('')}</div>` : ''}
      ${moodsOf(s).length ? `<div class="sp-moods"><span class="fl">이런 마음일 때</span>${moodsOf(s).map((m) => `<a class="chip sm" href="/mood/${m.id}">${ICON('mood-' + m.id)}${esc(m.label)}</a>`).join('')}</div>` : ''}

      <h2 id="way">${s.kind === 'type' ? '가까운 곳 찾기' : '찾아가는 길'}</h2>
      ${s.kind === 'type' ? `<p>특정 가게가 아니라 이런 종류의 곳을 묶어 소개한 항목입니다. 지도에서 가까운 곳을 찾아보세요.</p>` : `<dl class="sp-info">
        ${s.addr ? `<dt>주소</dt><dd>${esc(s.addr)} <button type="button" class="linkbtn" data-copy="${esc(s.addr)}">주소 복사</button></dd>` : `<dt>위치</dt><dd>${esc(s.area)}</dd>`}
        ${s.transit ? `<dt>가는 길</dt><dd>${esc(s.transit)}</dd>` : ''}
      </dl>
      <div class="sp-map" data-map="${esc(`${s.name} ${s.addr || s.area}`)}">
        <button type="button" class="btn ghost" data-map-open>${ICON('i-pin')}여기에 지도 펼치기</button>
        <span class="muted small">구글 지도를 불러옵니다</span>
      </div>`}
      <div class="actions">
        <a class="btn" href="${naver}" target="_blank" rel="noopener nofollow">${ICON('i-pin')}네이버지도${s.kind === 'type' ? '에서 찾기' : ''}</a>
        <a class="btn" href="${google}" target="_blank" rel="noopener nofollow">${ICON('i-pin')}구글지도${s.kind === 'type' ? '에서 찾기' : ''}</a>
        <a class="btn ghost" href="${kakao}" target="_blank" rel="noopener nofollow">카카오맵</a>
      </div>

      <div class="faq sp-faq">
        <h2>자주 묻는 것</h2>
        ${faq.map((f) => `<details><summary>${esc(f.q)}</summary><p>${esc(f.a)}</p></details>`).join('\n        ')}
      </div>
    </div>
  </div>

</div>
</article>

<section class="ed"><div class="wrap">
  <div class="lead"><h2>혼자 다녀온<br>이야기</h2><p>여기에 혼자 다녀온 사람들이 이름 없이 남겼습니다.</p></div>
  <div>
    <div data-space-notice></div>
    <div class="starters" data-starters>
      <small>무엇을 쓸지 막막하면 눌러서 시작해 보세요</small>
      <div class="chips wrapchips">
        <button type="button" class="chip sm" data-start="앉은 자리는 ">앉은 자리</button>
        <button type="button" class="chip sm" data-start="혼자 온 손님은 ">혼자 온 손님</button>
        <button type="button" class="chip sm" data-start="주문은 ">주문 방법</button>
        <button type="button" class="chip sm" data-start="다음에 갈 분께, ">다음 사람에게 한마디</button>
      </div>
    </div>
    <div data-space-composer></div>
    <div class="feed" data-space-feed></div>
  </div>
</div></section>

${sameArea.length || more.length ? `<section class="sp-more"><div class="wrap">
  ${sameArea.length ? `<div class="sp-more-h"><h2>${esc(myAreas[0]?.name || '근처')}의 다른 곳</h2>${myAreas[0] ? `<a href="/area/${myAreas[0].slug}">이 동네 전부 보기</a>` : ''}</div>
  ${grid(sameArea, { cols: 3 })}` : ''}
  ${more.length ? `<div class="sp-more-h"><h2>비슷한 ${esc(c.label)}</h2>${ac ? `<a href="${ac.path}">${esc(ac.a.name)} ${esc(CK[s.cat].phrase)} ${ac.list.length}곳</a>` : ''}<a href="/c/${s.cat}">${esc(c.label)} 전부 보기</a></div>
  ${grid(more, { cols: 3, cat: false })}` : ''}
</div></section>` : ''}

${mentions.length ? `<section class="ed"><div class="wrap">
  <div class="lead"><h2>이 곳이<br>나오는 글</h2><p>이 곳을 다룬 글입니다.</p></div>
  <div class="gtoc">${mentions.map((m) => `<a class="gi" href="${m.url}"><span class="l1"><span class="t">${esc(m.title)}</span><span class="lead-line"></span>${m.minutes ? `<span class="m">${m.minutes}분</span>` : ''}</span><span class="sub">${esc(m.lead)}</span></a>`).join('')}</div>
</div></section>` : ''}

${s.kind === 'place' && !s.host?.verified ? `<section class="wrap" style="padding-top:8px;padding-bottom:44px" data-host-cta>
  <div class="host-cta">
    <div>
      <b>이 공간을 운영하고 계신가요</b>
      호스트로 등록하시면 사진과 안내를 직접 올리고, 운영 정보를 바로잡고, 남겨진 후기에 답하실 수 있습니다. 이 페이지를 몇 명이 봤는지도 확인하실 수 있습니다. 등록과 이용은 무료입니다.
    </div>
    <a class="btn" href="/host?space=${encodeURIComponent(s.id)}" rel="nofollow" data-track="cta" data-track-label="place-host">호스트 등록 안내</a>
  </div>
</section>` : ''}
`
  }));
}

/* ══════════════════════════════════════════
   4. 카테고리 랜딩
   ══════════════════════════════════════════ */
for (const c of categories) {
  const list = spaces.filter((s) => s.cat === c.id).sort((a, b) => b.solo - a.solo);
  if (!list.length) continue;
  const quiet = list.filter((s) => s.talk === 0);
  const talky = list.filter((s) => s.talk === 2);
  const cheap = list.filter((s) => s.tier === 0);
  const night = list.filter((s) => s.time.includes('night'));
  const rel = articles.filter((a) => a.blocks.some((b) => b.t === 'places' && b.x.some((id) => byId[id]?.cat === c.id))).slice(0, 4);
  const L = landing.categories[c.id] || { intro: [], faq: [] };

  const ck = CK[c.id];
  const real = bestFirst(list.filter(isPlace));
  const top5 = real.filter((s) => s.solo === 5).slice(0, 3);
  const acs = areaCats.filter((x) => x.c.id === c.id).sort((x, y) => y.list.length - x.list.length);
  const typeN = list.length - real.length;
  const short = `${J(ck.phrase, '은', '는')} 지금 ${list.length}곳이 있습니다${typeN ? `(가게 종류 소개 ${typeN}곳 포함)` : ''}. 동네로 보면 ${spread(real)} 순으로 많습니다.`
    + (top5.length ? ` 처음이라면 혼자 지수 5점인 ${names(top5)}부터 가 보세요.` : '')
    + (quiet.length ? ` ${quiet.length}곳은 말을 걸어 올 일이 거의 없는 곳이고,` : '')
    + (night.length ? ` ${night.length}곳은 밤늦게도 갈 수 있습니다.` : (quiet.length ? ' 운영 시간은 각 페이지에서 확인하세요.' : ''));
  write(`c/${c.id}.html`, shell({
    path: `/c/${c.id}`, file: `c/${c.id}.html`,
    title: fmtN(ck.title, list.length),
    desc: fmtN(ck.desc, list.length),
    crumbs: [{ name: '플레이스', path: '/spaces' }, { name: c.label, path: `/c/${c.id}` }],
    ld: [{ ...itemListLd(ck.phrase, list), description: fmtN(ck.desc, list.length) },
      { '@type': 'CollectionPage', name: ck.phrase, url: `${SITE}/c/${c.id}`, isPartOf: { '@id': SITE + '/#website' }, dateModified: '@lastmod' },
      ...(L.faq?.length ? [faqLd([{ t: 'faq', x: L.faq }])] : [])],
    body: `
<section class="ph"><div class="wrap">
  <h1>${esc(ck.phrase)}</h1>
  <p>${esc(c.desc)}. 지금 ${list.length}곳이 등록되어 있습니다. 혼자 지수가 높은 순서로 정렬했습니다.</p>
</div></section>
<div class="wrap">${answerBox('짧게 답하면', esc(short.replace(/,$/, '.')))}</div>
${L.intro?.length ? `<div class="wrap"><div class="read landing-intro">${L.intro.map((t) => `<p>${esc(t)}</p>`).join('')}</div></div>` : ''}
${(() => {
  const ms = moodList.map((m) => ({ m, n: spaces.filter((x) => x.cat === c.id && moodHas(m, x)).length })).filter((x) => x.n >= 2);
  return ms.length >= 2 ? `<div class="wrap"><h2 class="sec">마음으로 좁히기</h2><div class="chips wrapchips">${ms.map(({ m, n }) => `<a class="chip" href="/spaces?mood=${m.id}&cat=${c.id}">${ICON('mood-' + m.id)}${esc(m.label)} <span class="n">${n}</span></a>`).join('')}</div></div>` : '';
})()}
${acs.length ? `<div class="wrap"><h2 class="sec">동네별 ${esc(ck.phrase)}</h2><div class="chips wrapchips">${acs.map((x) => `<a class="chip" href="${x.path}">${esc(x.a.name)} <span class="n">${x.list.length}</span></a>`).join('')}</div></div>` : ''}
<div class="wrap">
  <h2 class="sec">${esc(c.label)} ${list.length}곳</h2>
  ${grid(photoFirst(list), { cat: false })}
  ${quiet.length && quiet.length < list.length ? `<h2 class="sec">아무 말도 하기 싫은 날</h2>${sheet(quiet, { cat: false, intro: false })}` : ''}
  ${talky.length ? `<h2 class="sec">몇 마디 나누고 싶은 날</h2>${sheet(talky, { cat: false, intro: false })}` : ''}
  ${cheap.length && cheap.length < list.length ? `<h2 class="sec">돈이 거의 들지 않는 곳</h2>${sheet(cheap, { cat: false, intro: false })}` : ''}
  ${night.length && night.length < list.length ? `<h2 class="sec">밤늦게도 되는 곳</h2>${sheet(night, { cat: false, intro: false })}` : ''}
</div>
${L.faq?.length ? `<div class="wrap"><div class="read faq"><h2 class="sec">${esc(c.label)}, 자주 묻는 것</h2>${L.faq.map((f) => `<details><summary>${esc(f.q)}</summary><p>${esc(f.a)}</p></details>`).join('')}</div></div>` : ''}
${rel.length ? `<section class="ed"><div class="wrap">
  <div class="lead"><h2>함께 읽기</h2><p>${esc(c.label)}과 관련된 글입니다.</p></div>
  <div class="gtoc">${rel.map((a) => `<a class="gi" href="/magazine/${a.id}"><span class="l1"><span class="t">${esc(a.title)}</span><span class="lead-line"></span><span class="m">${a.minutes}분</span></span><span class="sub">${esc(a.lead)}</span></a>`).join('')}</div>
</div></section>` : ''}
<section class="wrap" style="padding-bottom:40px">
  <h2 class="sec">다른 종류</h2>
  <div class="chips wrapchips">${categories.filter((x) => x.id !== c.id).map((x) => `<a class="chip" href="/c/${x.id}">${esc(x.label)}</a>`).join('')}</div>
</section>
`
  }));
}

/* ══════════════════════════════════════════
   5. 지역 랜딩
   ══════════════════════════════════════════ */
for (const a of areas) {
  const list = a.items.sort((x, y) => b_solo(y) - b_solo(x));
  function b_solo(s) { return s.solo; }
  const catsHere = categories.filter((c) => list.some((s) => s.cat === c.id));
  const L = landing.areas[a.slug] || { intro: '', faq: [] };
  const relA = articles.filter((x) => x.blocks.some((b) => b.t === 'places' && b.x.some((id) => list.some((s) => s.id === id)))).slice(0, 3);
  const realA = list.filter(isPlace);
  const catCount = catsHere.map((c) => [c, realA.filter((s) => s.cat === c.id)]).filter(([, l]) => l.length).sort((x, y) => y[1].length - x[1].length);
  const firstPicks = catCount.slice(0, 3).map(([c, l]) => `${bestFirst(l)[0].name}(${CK[c.id].short})`);
  const typeA = list.length - realA.length;
  const shortA = `${a.name}에서 혼자 가기 좋은 곳은 지금 ${list.length}곳입니다${typeA ? `(가게 종류 소개 ${typeA}곳 포함)` : ''}. 가게는 ${catCount.map(([c, l]) => `${CK[c.id].short} ${l.length}곳`).join(', ')}이 있고,`
    + (firstPicks.length ? ` 처음이라면 ${firstPicks.join(', ')}부터 가 보세요.` : '');
  write(`area/${a.slug}.html`, shell({
    path: `/area/${a.slug}`, file: `area/${a.slug}.html`,
    title: `${a.name} 혼자 갈 만한 곳 ${list.length}곳 — ${catCount.slice(0, 3).map(([c]) => CK[c.id].short).join('·')}`,
    desc: `${a.name}에서 혼자 가기 좋은 곳 ${list.length}곳. ${catCount.slice(0, 4).map(([c, l]) => `${CK[c.id].short} ${l.length}곳`).join(', ')}을 혼자 지수와 대화 온도로 정리했습니다. ${names(bestFirst(realA), 4)} 등.`,
    crumbs: [{ name: '플레이스', path: '/spaces' }, { name: a.name, path: `/area/${a.slug}` }],
    ld: [itemListLd(`${a.name} 혼자 가기 좋은 곳`, list),
      { '@type': 'CollectionPage', name: `${a.name}에서 혼자 가기 좋은 곳`, url: `${SITE}/area/${a.slug}`, isPartOf: { '@id': SITE + '/#website' }, dateModified: '@lastmod', about: { '@type': 'Place', name: a.name } },
      ...(L.faq?.length ? [faqLd([{ t: 'faq', x: L.faq }])] : [])],
    body: `
<section class="ph"><div class="wrap">
  <h1>${esc(a.name)}에서 혼자 가기 좋은 곳</h1>
  <p>${esc(a.name)} 일대에서 혼자 가기 좋은 곳 ${list.length}곳입니다. 종류별로 묶어 두었습니다.</p>
</div></section>
${realA.length ? `<div class="wrap">${answerBox('짧게 답하면', esc(shortA.replace(/,$/, '.')))}</div>` : ''}
${L.intro ? `<div class="wrap"><div class="read landing-intro"><p>${esc(L.intro)}</p></div></div>` : ''}
<div class="wrap">
${catsHere.map((c) => {
  const sub = list.filter((s) => s.cat === c.id);
  const ac = areaCatOf(a.slug, c.id);
  return `  <h2 class="sec">${esc(c.label)} <small>${sub.length}곳</small></h2>${ac ? `<p class="sec-more"><a href="${ac.path}">${esc(a.name)} ${esc(CK[c.id].phrase)} ${ac.list.length}곳 비교해 보기</a></p>` : ''}${grid(photoFirst(sub), { cat: false })}`;
}).join('\n')}
</div>
${L.faq?.length ? `<div class="wrap"><div class="read faq"><h2 class="sec">${esc(a.name)}, 자주 묻는 것</h2>${L.faq.map((f) => `<details><summary>${esc(f.q)}</summary><p>${esc(f.a)}</p></details>`).join('')}</div></div>` : ''}
${relA.length ? `<section class="ed"><div class="wrap">
  <div class="lead"><h2>함께 읽기</h2><p>${esc(a.name)}의 플레이스가 나오는 글입니다.</p></div>
  <div class="gtoc">${relA.map((x) => `<a class="gi" href="/magazine/${x.id}"><span class="l1"><span class="t">${esc(x.title)}</span><span class="lead-line"></span><span class="m">${x.minutes}분</span></span><span class="sub">${esc(x.lead)}</span></a>`).join('')}</div>
</div></section>` : ''}
<section class="wrap" style="padding:30px 0 40px">
  <h2 class="sec">다른 동네</h2>
  <div class="chips wrapchips">${areas.filter((x) => x.slug !== a.slug).map((x) => `<a class="chip" href="/area/${x.slug}">${esc(x.name)} <span class="n">${x.items.length}</span></a>`).join('')}</div>
</section>
`
  }));
}


/* ══════════════════════════════════════════
   5-1. 동네×분류 (예: /area/seoul-mapo/honbap — 마포·홍대·연남 혼밥하기 좋은 곳)
   짧은 답 → 비교표 → 카드 → 데이터로 만든 자주 묻는 것 → 이웃 링크
   ══════════════════════════════════════════ */
const FIRST_VERB = { honsul: '혼술하는', honbap: '혼밥하는', cafe: '혼자 카페에 가는', culture: '혼자 관람하는', play: '혼자 노는', move: '혼자 운동하는', rest: '혼자 쉬러 가는', learn: '혼자 배우러 가는', social: '혼자 모임에 가는' };
for (const ac of areaCats) {
  const { a, c, list } = ac;
  const ck = CK[c.id];
  const quiet = list.filter((s) => s.talk === 0);
  const talky = list.filter((s) => s.talk === 2);
  const night = list.filter((s) => s.time.includes('night'));
  const cheap = list.filter((s) => s.tier === 0);
  const easy = list.filter((s) => s.solo >= 4 && s.talk === 0);
  const heading = `${a.name} ${ck.phrase}`;
  const factDefs = [[quiet, '조용히 있어도 되는 곳'], [night, '밤늦게도 갈 수 있는 곳'], [cheap, '1만 원 안쪽으로 다녀올 수 있는 곳']];
  const allF = factDefs.filter(([l]) => l.length === list.length).map(([, t]) => t);
  const someF = factDefs.filter(([l]) => l.length && l.length < list.length).map(([l, t]) => `${l.length}곳은 ${t}`);
  const shortFixed = `${J(heading, '은', '는')} 지금 ${list.length}곳이 있습니다. 혼자 지수가 높은 순서로 ${names(list)}${list.length > 3 ? ' 등' : ''}입니다.`
    + (allF.length && someF.length ? ` ${list.length}곳 모두 ${allF.join('이고, ')}이고, ${someF.join(', ')}입니다.`
      : allF.length ? ` ${list.length}곳 모두 ${allF.join('이고, ')}입니다.`
      : someF.length ? ` 이 가운데 ${someF.join(', ')}입니다.` : '');
  const faq = [];
  if (easy.length) faq.push({ q: `${a.name}에서 처음 ${FIRST_VERB[c.id]} 사람에게 맞는 곳은 어디인가요?`, a: `혼자 온 손님이 흔하고 말을 걸 일이 적은 ${names(easy)}부터 가 보세요. 혼플의 혼자 지수가 4~5점이고 대화 온도가 ‘조용히 있어도 됨’인 곳입니다.` });
  if (night.length) faq.push({ q: '밤늦게 갈 수 있는 곳도 있나요?', a: `네. ${J(names(night), '은', '는')} 밤늦게도 혼자 들르기 좋은 곳입니다. 운영 시간은 바뀔 수 있으니 가기 전에 지도에서 확인하세요.` });
  if (cheap.length) faq.push({ q: '1만 원 안쪽으로 다녀올 수 있는 곳은요?', a: `${J(names(cheap), '은', '는')} 혼자 1만 원 안쪽으로 다녀올 수 있는 곳입니다. 가격은 바뀔 수 있습니다.` });
  faq.push({ q: '말을 걸어 올까 봐 걱정되는데요.', a: `${list.length}곳 가운데 ${quiet.length}곳은 대화 온도가 ‘조용히 있어도 됨’입니다.` + (talky.length ? ` 반대로 ${J(names(talky), '은', '는')} 사장님이나 다른 손님과 이야기를 나누는 쪽이니 조용히 있고 싶은 날에는 피하세요.` : ' 이야기가 중심인 곳은 이 목록에 없습니다.') });
  const sibs = areaCats.filter((x) => x.a.slug === a.slug && x.c.id !== c.id);
  const others = areaCats.filter((x) => x.c.id === c.id && x.a.slug !== a.slug);
  const inPicks = pickList.filter((pk) => pk.list.some((s) => list.includes(s))).slice(0, 4);
  write(`area/${a.slug}/${c.id}.html`, shell({
    path: ac.path, file: `area/${a.slug}/${c.id}.html`,
    title: `${heading} ${list.length}곳 — ${names(list, 2)} 등`,
    desc: `${a.name}에서 ${ck.phrase} ${list.length}곳을 혼자 지수, 대화 온도, 비용, 시간으로 비교했습니다. ${names(list, 4)}${list.length > 4 ? ' 등' : ''}.`,
    crumbs: [{ name: '플레이스', path: '/spaces' }, { name: a.name, path: `/area/${a.slug}` }, { name: c.label, path: ac.path }],
    ld: [itemListLd(heading, list), faqLdOf(faq),
      { '@type': 'CollectionPage', name: heading, url: SITE + ac.path, isPartOf: { '@id': SITE + '/#website' }, dateModified: '@lastmod', about: [{ '@type': 'Place', name: a.name }, { '@type': 'Thing', name: ck.short }] }],
    body: `
<section class="ph"><div class="wrap">
  <h1>${esc(heading)}</h1>
  <p>${esc(a.name)} 일대의 ${esc(c.label)} ${list.length}곳을 한 표에 모아 비교했습니다. 혼자 지수가 높은 순서입니다.</p>
</div></section>
<div class="wrap">${answerBox('짧게 답하면', esc(shortFixed))}</div>
<div class="wrap">
  ${compareTable(list, `${heading} ${list.length}곳 비교`)}
  <h2 class="sec">${esc(c.label)} ${list.length}곳 자세히</h2>
  ${grid(photoFirst(list), { cat: false })}
</div>
<div class="wrap"><div class="read">${faqHtml(`${heading}, 자주 묻는 것`, faq)}</div></div>
<section class="wrap" style="padding-top:24px;padding-bottom:40px">
  ${sibs.length ? `<h2 class="sec">${esc(a.name)}의 다른 종류</h2><div class="chips wrapchips">${sibs.map((x) => `<a class="chip" href="${x.path}">${esc(CK[x.c.id].phrase)} <span class="n">${x.list.length}</span></a>`).join('')}<a class="chip" href="/area/${a.slug}">${esc(a.name)} 전체</a></div>` : `<p><a class="chip" href="/area/${a.slug}">${esc(a.name)} 전체 보기</a></p>`}
  ${others.length ? `<h2 class="sec">다른 동네의 ${esc(ck.phrase)}</h2><div class="chips wrapchips">${others.map((x) => `<a class="chip" href="${x.path}">${esc(x.a.name)} <span class="n">${x.list.length}</span></a>`).join('')}<a class="chip" href="/c/${c.id}">전국 ${esc(c.label)}</a></div>` : ''}
  ${inPicks.length ? `<h2 class="sec">상황별로 보기</h2><div class="chips wrapchips">${inPicks.map((pk) => `<a class="chip" href="/pick/${pk.id}">${esc(pk.h1)}</a>`).join('')}</div>` : ''}
</section>
`
  }));
}

/* ══════════════════════════════════════════
   5-2. 상황별 모음 (/pick, /pick/<id>)
   ══════════════════════════════════════════ */
write('pick.html', shell({
  path: '/pick', file: 'pick.html',
  title: '상황별로 고르는 혼자 갈 만한 곳 — 밤늦게, 비 오는 날, 무료, 처음 혼자',
  desc: `밤늦게, 비 오는 날, 돈 없이, 처음 혼자, 혼영, 책 읽기, 음악, 혼자 여행. 상황별로 혼자 갈 만한 곳 ${pickList.length}가지 모음을 정리했습니다.`,
  crumbs: [{ name: '상황별로 고르기', path: '/pick' }],
  ld: [{ '@type': 'ItemList', name: '상황별로 고르는 혼자 갈 만한 곳', itemListElement: pickList.map((p, i) => ({ '@type': 'ListItem', position: i + 1, url: `${SITE}/pick/${p.id}`, name: p.h1 })) }],
  body: `
<section class="ph"><div class="wrap read"><h1>상황별로 고르기</h1><p>‘어디 가지’보다 ‘지금 어떤 상황이지’로 고르면 빨리 정해집니다. 상황마다 맞는 곳만 모아 두었습니다. 조용히 있고 싶은지, 누군가와 어울리고 싶은지처럼 마음이 먼저라면 <a href="/mood" style="text-decoration:underline">마음으로 고르기</a>가 맞습니다.</p></div></section>
<div class="wrap read" style="padding-top:12px">
  <div class="gtoc">
${pickList.map((p) => `    <a class="gi" href="/pick/${p.id}"><span class="l1"><span class="t">${esc(p.h1)}</span><span class="lead-line"></span><span class="m">${p.list.length}곳</span></span><span class="sub">${esc(p.lead)}</span></a>`).join('\n')}
  </div>
</div>
`
}));

for (const p of pickList) {
  const list = p.list;
  const by = PICK_GROUP[p.id] || 'area';
  const groupsP = new Map();
  list.forEach((s) => {
    const key = by === 'cat' ? CAT[s.cat].label : (primaryArea(s)?.name || s.area.split(' ')[0]);
    if (!groupsP.has(key)) groupsP.set(key, []);
    groupsP.get(key).push(s);
  });
  const ordered = [...groupsP.entries()].sort((x, y) => y[1].length - x[1].length);
  const shortP = `${p.lead} 지금 ${list.length}곳이 있고, ${by === 'cat' ? ordered.slice(0, 3).map(([k, v]) => `${k} ${v.length}곳`).join(', ') : spread(list)} 순으로 많습니다.`;
  const faq = [...p.faq, { q: '어느 동네에 많나요?', a: `혼플에 등록된 곳으로 보면 ${spread(list, 4)} 순입니다. 동네를 먼저 정하면 고르기가 쉬워집니다.` }];
  const mags = (p.mag || []).map((id) => articles.find((a) => a.id === id)).filter(Boolean);
  const gds = (p.guide || []).map((id) => guides.find((g) => g.id === id)).filter(Boolean);
  write(`pick/${p.id}.html`, shell({
    path: `/pick/${p.id}`, file: `pick/${p.id}.html`,
    title: fmtN(p.title, list.length),
    desc: fmtN(p.desc, list.length),
    crumbs: [{ name: '상황별로 고르기', path: '/pick' }, { name: p.h1, path: `/pick/${p.id}` }],
    ld: [itemListLd(p.h1, list), faqLdOf(faq),
      { '@type': 'CollectionPage', name: p.h1, url: `${SITE}/pick/${p.id}`, description: p.lead, isPartOf: { '@id': SITE + '/#website' }, dateModified: '@lastmod' }],
    body: `
<section class="ph"><div class="wrap">
  <h1>${esc(p.h1)}</h1>
  <p>${esc(fmtN(p.desc, list.length))}</p>
</div></section>
<div class="wrap"><div class="read">
  ${answerBox('짧게 답하면', esc(shortP))}
  <h2 class="sec">고르는 법</h2>
  <ul class="tips">${p.tips.map((t) => `<li>${esc(t)}</li>`).join('')}</ul>
</div></div>
<div class="wrap">
${ordered.map(([k, v]) => `  <h2 class="sec">${esc(k)} <small>${v.length}곳</small></h2>${grid(photoFirst(v), { cat: by !== 'cat' })}`).join('\n')}
  ${p.types.length ? `<h2 class="sec">가게 종류로 찾기</h2><p class="muted small">특정 가게가 아니라 이런 종류의 곳입니다. 눌러서 지도로 가까운 곳을 찾으세요.</p><div class="chips wrapchips">${p.types.map((t) => `<a class="chip" href="${placeUrl(t.id)}">${esc(t.name)}</a>`).join('')}</div>` : ''}
</div>
<div class="wrap"><div class="read">${faqHtml(`${p.h1}, 자주 묻는 것`, faq)}</div></div>
${mags.length || gds.length ? `<section class="ed"><div class="wrap">
  <div class="lead"><h2>함께<br>읽기</h2><p>이 상황을 더 길게 다룬 글입니다.</p></div>
  <div class="gtoc">${[...gds.map((g) => ({ url: `/guide/${g.id}`, t: g.title, l: g.lead, m: g.minutes })), ...mags.map((a) => ({ url: `/magazine/${a.id}`, t: a.title, l: a.lead, m: a.minutes }))].map((x) => `<a class="gi" href="${x.url}"><span class="l1"><span class="t">${esc(x.t)}</span><span class="lead-line"></span><span class="m">${x.m}분</span></span><span class="sub">${esc(x.l)}</span></a>`).join('')}</div>
</div></section>` : ''}
<section class="wrap" style="padding-top:24px;padding-bottom:40px">
  <h2 class="sec">다른 상황</h2>
  <div class="chips wrapchips">${pickList.filter((x) => x.id !== p.id).map((x) => `<a class="chip" href="/pick/${x.id}">${esc(x.h1)} <span class="n">${x.list.length}</span></a>`).join('')}</div>
</section>
`
  }));
}

/* ══════════════════════════════════════════
   5-2b. 마음으로 고르기 (/mood, /mood/<id>)
   업종이 아니라 '지금 어떤 마음인가'로 나눈 모음입니다. 글과 기준은 data/moods.json.
   ══════════════════════════════════════════ */
write('mood.html', shell({
  path: '/mood', file: 'mood.html',
  title: '마음으로 고르기 — 혼자 조용히, 함께 어울리기, 인연 만나기, 사람 아닌 존재와',
  desc: '혼자 조용히 있고 싶을 때, 사람들과 어울리고 싶을 때, 인연을 만나고 싶을 때, 동물이나 캐릭터 곁에 있고 싶을 때. 업종이 아니라 지금 마음에 맞춰 혼자 갈 곳을 고릅니다.',
  crumbs: [{ name: '마음으로 고르기', path: '/mood' }],
  ld: [{ '@type': 'CollectionPage', name: '마음으로 고르기', url: SITE + '/mood', isPartOf: { '@id': SITE + '/#website' }, dateModified: '@lastmod',
    hasPart: moodList.map((m) => ({ '@type': 'CollectionPage', name: m.h1, url: `${SITE}/mood/${m.id}` })) }],
  body: `
<section class="ph"><div class="wrap"><h1>마음으로 고르기</h1><p>같은 카페라도 조용히 있으려고 가는 날이 있고, 누군가와 이야기하려고 가는 날이 있습니다. 혼플은 업종보다 먼저 지금 어떤 마음인지로 갈 곳을 나눠 두었습니다.</p></div></section>
<div class="wrap" style="padding-top:12px">
  <div class="moodgrid wide">
${moodList.map((m) => `    <a class="moodcard" href="/mood/${m.id}">${ICON('mood-' + m.id)}<span class="t">${esc(m.label)}</span><span class="d">${esc(m.short)}</span><span class="n">${m.countText}</span></a>`).join('\n')}
  </div>
  <p class="muted small" style="margin:16px 0 0">${MOOD_NOTE} <a href="/spaces" style="text-decoration:underline">플레이스 목록</a>에서 마음과 종류, 시간을 함께 걸어 볼 수도 있습니다.</p>
</div>
<section class="wrap" style="padding-top:28px;padding-bottom:40px">
  <h2 class="sec">다른 방법으로 고르기</h2>
  <div class="chips wrapchips"><a class="chip" href="/pick">상황별로 고르기</a><a class="chip" href="/spaces">종류별로 보기</a><a class="chip" href="/test">혼자력 테스트</a></div>
</section>
`
}));

for (const m of moodList) {
  const list = m.list, types = m.types;
  const nP = list.length, nT = types.length;
  const groupsM = new Map();
  list.forEach((s) => { const k = CAT[s.cat].label; if (!groupsM.has(k)) groupsM.set(k, []); groupsM.get(k).push(s); });
  const ordered = [...groupsM.entries()].sort((x, y) => y[1].length - x[1].length);
  const grouped = nP >= 12;
  const shortM = nP
    ? `${m.lead} 지금 ${nP}곳${nT ? `과 유형 소개 ${nT}개` : ''}가 있${nP >= 12 ? `고, ${ordered.slice(0, 3).map(([k, v]) => `${k} ${v.length}곳`).join(', ')} 순으로 많습니다.` : '습니다.'}`
    : `${m.lead} 지금은 유형 소개 ${nT}개가 있습니다.`;
  const faq = nP >= 12 ? [...m.faq, { q: '어느 동네에 많나요?', a: `혼플에 등록된 곳으로 보면 ${spread(list, 4)} 순입니다. 동네를 먼저 정하면 고르기가 쉬워집니다.` }] : m.faq;
  const title = fmtNT(m.title, nP, nT), desc = fmtNT(m.desc, nP, nT);
  write(`mood/${m.id}.html`, shell({
    path: `/mood/${m.id}`, file: `mood/${m.id}.html`,
    title, desc,
    crumbs: [{ name: '마음으로 고르기', path: '/mood' }, { name: m.label, path: `/mood/${m.id}` }],
    ld: [itemListLd(m.h1, [...list, ...types]), faqLdOf(faq),
      { '@type': 'CollectionPage', name: m.h1, url: `${SITE}/mood/${m.id}`, description: m.lead, isPartOf: { '@id': SITE + '/#website' }, dateModified: '@lastmod' }],
    body: `
<section class="ph"><div class="wrap">
  <p class="mood-eyebrow">${ICON('mood-' + m.id)}마음으로 고르기 · ${esc(m.label)}</p>
  <h1>${esc(m.h1)}</h1>
  <p>${esc(desc)}</p>
</div></section>
<div class="wrap"><div class="read">
  ${answerBox('짧게 답하면', esc(shortM))}
  <h2 class="sec">고르는 법</h2>
  <ul class="tips">${m.tips.map((t) => `<li>${esc(t)}</li>`).join('')}</ul>
</div></div>
<div class="wrap">
${grouped
    ? ordered.map(([k, v]) => `  <h2 class="sec">${esc(k)} <small>${v.length}곳</small></h2>${grid(photoFirst(v), { cat: false })}`).join('\n')
    : nP ? `  <h2 class="sec">지금 갈 수 있는 곳 <small>${nP}곳</small></h2>${grid(photoFirst(list))}` : ''}
  ${nT ? `<h2 class="sec">${nP ? '이런 종류의 곳도 있습니다' : '이런 자리가 있습니다'} <small>${nT}개</small></h2>
  <p class="muted small">특정 가게가 아니라 이런 종류의 곳을 소개한 항목입니다. 어떤 분위기인지, 처음 갈 때 무엇을 보면 되는지 적어 두었습니다.</p>
  ${grid(types)}` : ''}
  ${nP < 12 ? `<div class="mood-more">
    <b>${nP ? '아직 등록된 곳이 많지 않습니다' : '혼플이 직접 확인한 가게는 아직 없습니다'}</b>
    <p>이 마음에 맞는 곳을 알고 계시면 알려 주세요. 확인한 뒤 올립니다. 직접 운영하시는 곳이라면 호스트로 등록해 소개 글을 쓸 수 있습니다.</p>
    <div class="actions"><a class="btn sm" href="/submit?mood=${m.id}" data-track="cta" data-track-label="mood-submit-${m.id}">아는 곳 알려 주기</a><a class="btn ghost sm" href="/host" data-track="cta" data-track-label="mood-host-${m.id}">호스트 등록</a></div>
  </div>` : ''}
  <p class="muted small" style="margin:18px 0 0">${MOOD_NOTE}${nP ? ` <a href="/spaces?mood=${m.id}" style="text-decoration:underline">목록에서 종류·시간까지 함께 걸어 보기</a>` : ''}</p>
</div>
<div class="wrap"><div class="read">${faqHtml(`${m.label}, 자주 묻는 것`, faq)}</div></div>
<section class="wrap" style="padding-top:24px;padding-bottom:40px">
  <h2 class="sec">다른 마음</h2>
  <div class="chips wrapchips">${moodList.filter((x) => x.id !== m.id).map((x) => `<a class="chip" href="/mood/${x.id}">${ICON('mood-' + x.id)}${esc(x.label)}</a>`).join('')}</div>
</section>
`
  }));
}

/* ══════════════════════════════════════════
   5-3. 혼자 사전 (/words) — 정의를 묻는 검색과 AI 답변용
   ══════════════════════════════════════════ */
{
  const W = wordsData.words;
  write('words.html', shell({
    path: '/words', file: 'words.html',
    title: '혼자 사전 — 혼밥·혼술·혼영·혼코노·타치노미·다찌 뜻',
    desc: '혼밥, 혼술, 혼영, 혼코노, 혼캉스 같은 말과 카운터석(다찌), 타치노미, 리스닝 바, 커버차지, 예술영화관처럼 혼자 다닐 때 자주 보는 말의 뜻을 정리했습니다.',
    crumbs: [{ name: '혼자 사전', path: '/words' }],
    ld: [{
      '@type': 'DefinedTermSet', '@id': SITE + '/words#set', name: '혼자 사전', url: SITE + '/words',
      hasDefinedTerm: W.map((w) => ({ '@type': 'DefinedTerm', '@id': `${SITE}/words#${w.id}`, name: w.term.replace(/\s*\(.*\)$/, ''), ...(/\(/.test(w.term) ? { alternateName: w.term.match(/\((.*)\)/)[1] } : {}), description: w.def, inDefinedTermSet: SITE + '/words#set', url: `${SITE}/words#${w.id}` }))
    }, faqLdOf(W.filter((w) => w.group === 'act' || w.id === 'counter-seat' || w.id === 'tachinomi').map((w) => ({ q: `${J(w.term.replace(/\s*\(.*\)$/, ''), '은', '는')} 무슨 뜻인가요?`, a: w.def })))],
    body: `
<section class="ph"><div class="wrap read"><h1>혼자 사전</h1><p>혼자 다닐 때 자주 보게 되는 말을 풀어 두었습니다. 뜻 아래 링크를 누르면 그 말에 맞는 곳으로 갑니다.</p></div></section>
<div class="wrap read words">
${wordsData.groups.map((g) => `  <h2 class="sec">${esc(g.label)}</h2>
  <dl class="wordlist">
${W.filter((w) => w.group === g.id).map((w) => `    <div id="${w.id}"><dt>${esc(w.term)}</dt><dd><p>${esc(w.def)}</p>${w.link ? `<a href="${w.link}">${esc(w.linkLabel || '관련 페이지')}</a>` : ''}</dd></div>`).join('\n')}
  </dl>`).join('\n')}
</div>
`
  }));
}

/* ══════════════════════════════════════════
   6. 가이드 (목차 + 정적 글)
   ══════════════════════════════════════════ */
// 폴더 대표 페이지는 guide.html 처럼 한 단계 위에 둔다.
// (guide/index.html 로 두면 /guide 가 /guide/ 로 한 번 넘어가 사이트맵·대표 주소와 어긋난다)
write('guide.html', shell({
  path: '/guide', file: 'guide.html',
  title: '혼자 하는 법 — 혼밥·혼술·혼영 처음 하는 사람을 위한 안내',
  desc: '혼술바에 처음 가는 법, 혼밥이 어색한 사람을 위한 순서, 혼자 영화 보는 법, 서서 마시는 술집 이용법, 잠 안 오는 밤에 갈 수 있는 곳. 혼자 하는 법을 정리한 안내 모음입니다.',
  crumbs: [{ name: '혼자 하는 법', path: '/guide' }],
  ld: [{ '@type': 'ItemList', name: '혼자 하는 법', itemListElement: guides.map((g, i) => ({ '@type': 'ListItem', position: i + 1, url: SITE + '/guide/' + g.id, name: g.title })) }],
  body: `
<section class="ph"><div class="wrap read"><h1>혼자 하는 법</h1><p>처음 가는 사람을 위한 안내와, 혼자에 대한 짧은 글. 읽는 데 몇 분이면 됩니다.</p></div></section>
<div class="wrap read" style="padding-top:12px">
${groups.map((g) => {
  const items = guides.filter((x) => x.group === g.id);
  if (!items.length) return '';
  return `<section class="g-group"><h2>${esc(g.label)}</h2><div class="gtoc">${items.map((x) => `<a class="gi" href="/guide/${x.id}"><span class="l1"><span class="t">${esc(x.title)}</span><span class="lead-line"></span><span class="m">${x.minutes}분</span></span><span class="sub">${esc(x.lead)}</span></a>`).join('')}</div></section>`;
}).join('\n')}
<section class="g-group"><h2>더 긴 글</h2><div class="gtoc">${articles.slice(0, 4).map((a) => `<a class="gi" href="/magazine/${a.id}"><span class="l1"><span class="t">${esc(a.title)}</span><span class="lead-line"></span><span class="m">${a.minutes}분</span></span><span class="sub">${esc(a.lead)}</span></a>`).join('')}</div>
<p style="margin:16px 0 0"><a class="btn ghost sm" href="/magazine">매거진 전체 보기</a></p></section>
</div>
`
}));

for (const g of guides) {
  const grp = groups.find((x) => x.id === g.group);
  const others = guides.filter((x) => x.id !== g.id && x.group === g.group).slice(0, 3);
  const gPath = '/guide/' + g.id;
  const fitting = g.cat ? bestFirst(spaces.filter((x) => x.cat === g.cat && isPlace(x))).slice(0, 6) : [];
  const gPicks = pickList.filter((pk) => (pk.guide || []).includes(g.id));
  const ld = [{
    '@type': 'Article',
    headline: g.title,
    description: g.lead,
    abstract: (g.summary || []).join(' '),
    inLanguage: 'ko-KR',
    datePublished: firstSeen(gPath),
    dateModified: '@lastmod',
    author: { '@type': 'Organization', name: `${BRAND} 편집팀`, url: SITE + '/about' },
    publisher: { '@id': SITE + '/#org' },
    mainEntityOfPage: SITE + gPath,
    image: SITE + '/assets/img/og.png',
    ...(g.cat ? { about: { '@type': 'Thing', name: CK[g.cat].phrase } } : {}),
    ...(fitting.length ? { mentions: fitting.map((x) => ({ '@type': 'Place', name: x.name, url: SITE + placeUrl(x.id) })) } : {})
  }];
  const f = faqLd(g.blocks); if (f) ld.push(f);
  write(`guide/${g.id}.html`, shell({
    path: '/guide/' + g.id, file: `guide/${g.id}.html`,
    title: g.title,
    desc: g.summary?.length ? `${g.lead} ${g.summary[0]}`.slice(0, 160) : g.lead,
    ogType: 'article',
    published: firstSeen(gPath),
    crumbs: [{ name: '혼자 하는 법', path: '/guide' }, { name: g.title, path: '/guide/' + g.id }],
    ld,
    body: `
<article class="article wrap read">
  <div class="kicker">${esc(grp?.label || '')}<span style="margin-left:12px">${g.minutes}분 읽기</span></div>
  <h1>${esc(g.title)}</h1>
  <p class="lead">${esc(g.lead)}</p>
  ${g.summary?.length ? `<div class="answer"><b>핵심만</b><ul>${g.summary.map((x) => `<li>${esc(x)}</li>`).join('')}</ul></div>` : ''}
  ${blocks(g.blocks)}
  <div class="end">
    <a class="btn ghost" href="/guide">다른 안내 보기</a>
    <a class="btn ghost" href="/spaces">플레이스 찾기</a>
  </div>
</article>
${fitting.length ? `<section class="wrap" style="padding-bottom:24px">
  <div class="sp-more-h"><h2>이 글과 맞는 곳</h2><a href="/c/${g.cat}">${esc(CK[g.cat].phrase)} 전부 보기</a></div>
  ${grid(photoFirst(fitting), { cols: 3 })}
  ${gPicks.length ? `<div class="chips wrapchips" style="margin-top:16px">${gPicks.map((pk) => `<a class="chip" href="/pick/${pk.id}">${esc(pk.h1)} <span class="n">${pk.list.length}</span></a>`).join('')}</div>` : ''}
</section>` : ''}
${others.length ? `<section class="ed"><div class="wrap"><div class="lead"><h2>이어서<br>읽기</h2></div><div class="gtoc">${others.map((x) => `<a class="gi" href="/guide/${x.id}"><span class="l1"><span class="t">${esc(x.title)}</span><span class="lead-line"></span><span class="m">${x.minutes}분</span></span><span class="sub">${esc(x.lead)}</span></a>`).join('')}</div></div></section>` : ''}
`
  }));
}

/* ══════════════════════════════════════════
   7. 매거진
   ══════════════════════════════════════════ */
write('magazine.html', shell({
  path: '/magazine', file: 'magazine.html',
  title: '매거진 — 혼자 보내는 시간에 대하여',
  desc: '서울 혼술 지도, 혼밥 레벨, 주말에 혼자 뭐 하지, 비 오는 날 갈 만한 곳. 혼자 보내는 시간을 다룬 글 모음입니다.',
  crumbs: [{ name: '매거진', path: '/magazine' }],
  ld: [{ '@type': 'Blog', name: `${BRAND} 매거진`, url: SITE + '/magazine', publisher: { '@id': SITE + '/#org' } }],
  body: `
<section class="ph"><div class="wrap read"><h1>매거진</h1><p>혼자 보내는 시간에 대해 쓴 글들입니다. 어디로 갈지 정하기 전에 읽으면 선택이 쉬워집니다.</p></div></section>
<div class="wrap read" style="padding-top:12px">
  <div class="gtoc">
${articles.map((a) => `    <a class="gi" href="/magazine/${a.id}"><span class="l1"><span class="t">${esc(a.title)}</span><span class="lead-line"></span><span class="m">${a.minutes}분</span></span><span class="sub">${esc(a.lead)}</span></a>`).join('\n')}
  </div>
  <p class="small muted" style="margin:28px 0">${BRAND} 매거진은 <a href="/rss.xml">RSS</a>로도 구독할 수 있습니다. 등록된 플레이스를 숫자로 정리한 <a href="/report">숫자로 본 혼플</a>도 있습니다.</p>
</div>
`
}));

for (const a of articles) {
  const others = articles.filter((x) => x.id !== a.id).slice(0, 3);
  const placesIn = [...new Set(a.blocks.filter((b) => b.t === 'places').flatMap((b) => b.x || []))].map((id) => byId[id]).filter(Boolean);
  const aPicks = pickList.filter((pk) => (pk.mag || []).includes(a.id));
  const ld = [{
    '@type': 'Article',
    headline: a.title,
    description: a.lead,
    datePublished: a.date,
    dateModified: '@lastmod',
    inLanguage: 'ko-KR',
    keywords: (a.keywords || []).join(', '),
    author: { '@type': 'Organization', name: `${BRAND} 편집팀`, url: SITE + '/about' },
    publisher: { '@id': SITE + '/#org' },
    mainEntityOfPage: SITE + '/magazine/' + a.id,
    image: SITE + '/assets/img/og.png',
    wordCount: a.blocks.reduce((n, b) => n + JSON.stringify(b.x ?? b.items ?? '').length, 0),
    ...(placesIn.length ? { mentions: placesIn.map((x) => ({ '@type': 'Place', name: x.name, url: SITE + placeUrl(x.id) })) } : {})
  }];
  const f = faqLd(a.blocks); if (f) ld.push(f);
  write(`magazine/${a.id}.html`, shell({
    path: '/magazine/' + a.id, file: `magazine/${a.id}.html`,
    title: a.title,
    desc: a.lead,
    ogType: 'article',
    crumbs: [{ name: '매거진', path: '/magazine' }, { name: a.title, path: '/magazine/' + a.id }],
    ld,
    published: a.date,
    head: `<meta name="keywords" content="${esc((a.keywords || []).join(', '))}">`,
    body: `
<article class="article wrap read">
  <div class="kicker">매거진<span style="margin-left:12px">${a.minutes}분 읽기</span><span style="margin-left:12px"><time datetime="${esc(a.date)}">${esc(a.date)}</time></span></div>
  <h1>${esc(a.title)}</h1>
  <p class="lead">${esc(a.lead)}</p>
  ${toc(a.blocks)}
  ${blocks(a.blocks)}
  ${aPicks.length ? `<p class="small muted">이 글과 이어지는 모음: ${aPicks.map((pk) => `<a href="/pick/${pk.id}">${esc(pk.h1)}</a>`).join(' · ')}</p>` : ''}
  <div class="end">
    <a class="btn ghost" href="/magazine">매거진 전체</a>
    <a class="btn ghost" href="/spaces">플레이스 찾기</a>
  </div>
</article>
<section class="ed"><div class="wrap"><div class="lead"><h2>이어서<br>읽기</h2></div><div class="gtoc">${others.map((x) => `<a class="gi" href="/magazine/${x.id}"><span class="l1"><span class="t">${esc(x.title)}</span><span class="lead-line"></span><span class="m">${x.minutes}분</span></span><span class="sub">${esc(x.lead)}</span></a>`).join('')}</div></div></section>
`
  }));
}

/* ══════════════════════════════════════════
   8. 나머지 고정 페이지
   ══════════════════════════════════════════ */
write('board.html', shell({
  path: '/board', file: 'board.html',
  title: '이름 없는 이야기 — 익명 게시판',
  desc: '가입도 프로필도 없는 익명 게시판. 오늘 한마디, 그냥 이야기, 혼자 다녀온 곳, 어디 갈까요.',
  scripts: ['feed.js', 'board.js'],
  crumbs: [{ name: '이름 없는 이야기', path: '/board' }],
  body: `
<section class="ph"><div class="wrap read">
  <a class="back hide" data-back href="/board">게시판으로 돌아가기</a>
  <h1>이름 없이 남기는 이야기</h1>
  <p>가입도 프로필도 없습니다. 오늘의 이름 하나로 쓰고, 쓴 사람은 찾을 수 없습니다.</p>
  <div class="board-tabs" data-tabs></div>
</div></section>
<div class="wrap read">
  <div data-notice></div>
  <div class="today-q" data-today-q>
    <small>오늘의 질문</small>
    <p data-today-q-text>${esc(prompts[dayOfYear() % prompts.length])}</p>
    <button class="btn sm" type="button" data-answer data-track="cta" data-track-label="today-q">이 질문에 답하기</button>
  </div>
  <div class="week-spaces hide" data-week-spaces></div>
  <div data-composer-slot></div>
  <div class="feed" data-feed><div class="sk">불러오는 중</div></div>
  <p class="small muted" style="margin:26px 0 8px">지켜 주세요. 특정인을 지목하지 않기, 연락처를 주고받지 않기, 홍보하지 않기. <a href="/about#rules">전체 규칙</a></p>
</div>
`
}));

/* ── 호스트 등록 ───────────────────────── */
/* 자주 묻는 것은 화면과 검색용 구조화 데이터가 같은 내용을 쓰도록 한곳에 둡니다 */
const HOST_FAQ = [
  { q: '호스트 등록은 유료인가요?', a: '아닙니다. 등록과 이용 모두 무료입니다. 광고비를 받고 순위를 올려 주는 구조가 아니기 때문에 비용을 받지 않습니다.' },
  { q: '사업자등록번호를 꼭 적어야 하나요?', a: '신청할 때는 비워 두셔도 됩니다. 다만 그 공간을 실제로 운영하는 분인지는 확인해야 하므로, 확인 단계에서 사업자등록번호나 공식 채널(매장 인스타그램, 지도에 등록된 매장 전화 등) 가운데 편한 방법으로 확인합니다. 받은 번호는 확인에만 쓰고 사이트에 공개하지 않습니다.' },
  { q: '등록하면 검색 순위가 올라가나요?', a: '올라가지 않습니다. 혼플은 공간에 등급이나 순위를 매기지 않습니다. 대신 혼자 오는 손님이 알아야 할 정보를 호스트가 직접 쓸 수 있습니다.' },
  { q: '아직 혼플에 등록되지 않은 공간도 신청할 수 있나요?', a: '가능합니다. 신청 내용을 확인한 뒤 새로 등록해 드립니다.' },
  { q: '확인에는 얼마나 걸리나요?', a: '보통 며칠 안에 적어 주신 메일로 연락드립니다.' },
  { q: '사진은 어떻게 올리나요?', a: '인증이 끝나면 호스트센터에서 직접 올립니다. 한 공간에 여덟 장까지이고, 직접 찍었거나 사용할 권리가 있는 사진만 올려 주세요.' },
  { q: '등록을 취소하고 싶으면요?', a: '문의 메일로 알려 주시면 호스트 정보와 수집한 연락처를 지워 드립니다.' }
];
write('host.html', shell({
  path: '/host', file: 'host.html',
  title: '호스트 등록 — 공간을 운영하고 계신가요',
  desc: '혼자 오는 손님을 받는 공간이라면 호스트로 등록하세요. 공식 안내와 사진을 직접 올리고, 운영 정보를 고치고, 혼자 다녀간 손님의 이야기에 답할 수 있습니다. 등록과 이용은 무료입니다.',
  scripts: ['host.js'],
  crumbs: [{ name: '호스트 등록', path: '/host' }],
  ld: [faqLd([{ t: 'faq', x: HOST_FAQ }])],
  body: `
<section class="ph"><div class="wrap read">
  <h1>공간을 운영하고 계신가요</h1>
  <p>혼플에는 혼자 가기 좋은 플레이스 ${N_PLACE}곳의 페이지가 있습니다. 운영하시는 공간이 이미 올라와 있다면 그 페이지를 직접 관리하실 수 있고, 아직 없다면 새로 등록해 드립니다. 등록과 이용은 무료입니다.</p>
  <div class="host-hero-b">
    <a class="btn lamp" href="#form" data-track="cta" data-track-label="host-top-apply">신청하기</a>
    <a class="btn ghost" href="#find">내 공간이 올라와 있는지 찾기</a>
  </div>
</div></section>

<div class="wrap read">
  <div class="host-find" id="find" data-host-find>
    <h2 class="sec">내 공간 찾기</h2>
    <p class="small muted" style="margin:0 0 12px">가게나 공간 이름을 두 글자 이상 적어 보세요. 손님에게 지금 어떻게 소개되고 있는지 먼저 확인하실 수 있습니다.</p>
    <label class="search">${ICON('i-search')}<input type="search" data-hf-q placeholder="예: 가게 이름" aria-label="공간 이름으로 찾기" autocomplete="off"></label>
    <div class="hf-res" data-hf-res></div>
  </div>

  <div class="host-why">
    <h2 class="sec">호스트가 되면</h2>
    <div class="hw-list">
      <div class="hw"><span class="hw-n">01</span><div>
        <b>공식 안내를 직접 씁니다</b>
        혼자 온 손님이 가장 궁금해하는 것은 ‘혼자 가도 되는지’입니다. 1인 좌석이 몇 개인지, 혼자 와도 편한 시간대가 언제인지, 1인 메뉴가 있는지를 호스트가 직접 적어 두면 손님이 망설이지 않습니다. 이 글은 익명 후기와 구분된 자리에 <b>호스트 안내</b>로 표시됩니다.
      </div></div>
      <div class="hw"><span class="hw-n">02</span><div>
        <b>사진과 인스타그램 게시물을 올립니다</b>
        공간 사진을 여덟 장까지 직접 올리고, 매장 인스타그램에 올린 게시물을 페이지에 불러올 수 있습니다. 좌석과 조명이 보이는 사진 한 장이 긴 설명보다 빨리 전달됩니다.
      </div></div>
      <div class="hw"><span class="hw-n">03</span><div>
        <b>정보를 바로잡을 수 있습니다</b>
        혼플의 정보는 공개 자료를 바탕으로 정리한 것이라 실제와 다를 수 있습니다. 운영 시간이나 가격이 바뀌면 호스트가 알려 주는 내용이 가장 정확합니다.
      </div></div>
      <div class="hw"><span class="hw-n">04</span><div>
        <b>손님의 이야기에 답할 수 있습니다</b>
        혼자 다녀간 분들이 공간 페이지에 이름 없이 후기를 남깁니다. 인증된 호스트는 그 글에 답을 달 수 있고, 답글에는 호스트 표시가 붙습니다.
      </div></div>
      <div class="hw"><span class="hw-n">05</span><div>
        <b>내 페이지를 얼마나 봤는지 확인합니다</b>
        최근 30일 동안 페이지가 열린 횟수, 지도를 눌러 본 횟수, ‘가고 싶어요’에 담긴 수를 호스트센터에서 볼 수 있습니다.
      </div></div>
      <div class="hw"><span class="hw-n">06</span><div>
        <b>매장에 둘 안내 카드를 인쇄합니다</b>
        ‘혼자 오셔도 좋습니다’ 문구와 공간 페이지로 연결되는 QR이 들어간 카드를 호스트센터에서 바로 인쇄할 수 있습니다. 문 앞이나 계산대에 두면 혼자 온 손님이 들어오기 쉬워집니다. 공간 페이지에는 <b>호스트 확인</b> 표시가 붙습니다.
      </div></div>
    </div>
  </div>

  <div class="host-sample">
    <h2 class="sec">공간 페이지에는 이렇게 들어갑니다</h2>
    <div class="host-box">
      <div class="hb-head">
        <span class="hb-badge">${ICON('i-check')}호스트 안내</span>
        <span class="hb-date">예시</span>
      </div>
      <h2 style="margin:0 0 10px">운영자가 직접 쓴 안내</h2>
      <dl>
        <dt>1인 좌석</dt><dd>카운터 6석, 창가 1인석 2자리</dd>
        <dt>운영 시간</dt><dd>평일 17:00~24:00, 일요일 쉼</dd>
      </dl>
      <p>평일 저녁에는 손님 대부분이 혼자 오십니다. 주문은 자리에서 QR로 하시면 되고, 먼저 말을 걸지 않습니다. 주말 7시 이후에는 일행 손님이 많아 혼자 오시기엔 평일이 편합니다.</p>
      <div class="hb-foot">화면을 보여 드리기 위한 예시이며 실제 공간이 아닙니다.</div>
    </div>
  </div>

  <div class="host-steps">
    <h2 class="sec">신청부터 호스트센터까지</h2>
    <ol>
      <li><b>신청서를 보냅니다</b>공간 이름과 회신받을 이메일만 있으면 됩니다. 3분이면 끝납니다.</li>
      <li><b>운영자가 확인합니다</b>실제로 운영하시는 분인지 확인한 뒤, 적어 주신 메일로 호스트 키를 보내 드립니다.</li>
      <li><b>호스트센터에서 직접 관리합니다</b>키로 들어와 안내와 사진을 올리고, 후기에 답하고, 안내 카드를 인쇄합니다.</li>
    </ol>
  </div>

  <div class="host-not">
    <h2 class="sec">한 가지는 미리 말씀드립니다</h2>
    <p>혼플은 공간에 <b>등급이나 순위를 매기지 않습니다.</b> 호스트로 등록해도 목록에서 위로 올라가지 않고, 광고비를 받고 노출을 올려 주는 자리도 없습니다. 혼자 지수와 대화 온도는 호스트 등록 여부와 상관없이 같은 기준으로 적습니다.</p>
    <p>그래서 호스트가 쓰는 글은 <b>광고가 아니라 안내</b>였으면 합니다. ‘맛있습니다’ 같은 홍보 문구보다, 혼자 온 손님이 문을 열기 전에 알고 싶은 사실을 적어 주세요. 그편이 실제로 손님을 데려옵니다.</p>
  </div>

  <h2 class="sec" id="form">신청하기</h2>
  <p class="small muted" style="margin:0 0 18px">꼭 적어야 하는 것은 공간 이름과 이메일 두 가지입니다. 적어 주신 연락처는 확인과 회신에만 쓰고 사이트에 공개하지 않습니다. 자세한 내용은 <a href="/privacy">개인정보처리방침</a>을 봐 주세요.</p>

  <form class="form" data-host-form>
    <div class="field">
      <label for="h-space">공간 이름 <span class="req">필수</span></label>
      <input id="h-space" type="text" name="space_name" placeholder="가게 또는 공간의 정식 이름" required>
      <p class="help" data-match></p>
      <input type="hidden" name="space_id" value="">
    </div>

    <div class="field">
      <label for="h-email">이메일 <span class="req">필수</span></label>
      <input id="h-email" type="email" name="email" placeholder="확인 결과와 호스트 키를 받을 주소" required>
    </div>

    <div class="field">
      <label>어떤 마음에 맞는 곳인가요 <small>선택 · 여러 개 골라도 됩니다</small></label>
      <div class="chips moodpick" data-moodpick>${moodList.map((m) => `<button type="button" class="chip" data-v="${m.id}" aria-pressed="false">${esc(m.label)}</button>`).join('')}</div>
      <p class="help">손님이 어떤 마음으로 찾으면 좋은 공간인지 골라 주세요. 등록할 때 참고합니다.</p>
    </div>
    <div class="field">
      <label for="h-note">혼자 오는 손님을 위한 안내 <small>지금 적으면 인증과 함께 페이지에 올라갑니다</small></label>
      <textarea id="h-note" name="solo_note" placeholder="예: 바 좌석이 여섯 자리 있고 평일 저녁에는 대부분 혼자 오십니다. 주문은 자리에서 QR로 하시면 되고 말을 걸지 않습니다. 주말 7시 이후에는 일행 손님이 많아 혼자 오시기엔 평일이 편합니다."></textarea>
      <p class="help">혼자 온 손님이 문을 열기 전에 알고 싶은 것을 적어 주세요. 비워 두고 나중에 호스트센터에서 쓰셔도 됩니다.</p>
    </div>

    <details class="more">
      <summary>더 적어 주시면 확인이 빨라집니다 <small>선택</small></summary>
      <div class="more-in">
        <div class="field">
          <label for="h-biz">사업자등록번호 <small>선택</small></label>
          <input id="h-biz" type="text" name="biz_no" inputmode="numeric" placeholder="000-00-00000">
          <p class="help">실제 운영자인지 확인하는 용도로만 씁니다. 적지 않으시면 매장 인스타그램이나 매장 전화 등 다른 방법으로 확인합니다.</p>
        </div>

        <div class="grid2">
          <div class="field">
            <label for="h-owner">담당자 이름 <small>선택</small></label>
            <input id="h-owner" type="text" name="owner_name" placeholder="연락받으실 분">
          </div>
          <div class="field">
            <label for="h-phone">연락처 <small>선택</small></label>
            <input id="h-phone" type="text" name="phone" inputmode="tel" placeholder="전화번호">
          </div>
        </div>

        <div class="grid2">
          <div class="field">
            <label for="h-cat">종류</label>
            <select id="h-cat" name="cat">
              <option value="">고르지 않음</option>
${categories.map((c) => `              <option value="${c.id}">${esc(c.label)}</option>`).join('\n')}
            </select>
          </div>
          <div class="field">
            <label for="h-area">동네 <small>시·구·동</small></label>
            <input id="h-area" type="text" name="area" placeholder="예: 서울 마포구 연남동">
          </div>
        </div>

        <div class="field">
          <label for="h-addr">주소</label>
          <input id="h-addr" type="text" name="addr" placeholder="도로명 주소">
        </div>

        <div class="grid2">
          <div class="field">
            <label for="h-link">홈페이지·SNS</label>
            <input id="h-link" type="text" name="link" placeholder="인스타그램 주소 등">
          </div>
          <div class="field">
            <label for="h-seats">1인 좌석</label>
            <input id="h-seats" type="text" name="solo_seats" placeholder="예: 카운터 6석, 창가 1인석 2자리">
          </div>
        </div>

        <div class="field">
          <label for="h-msg">하고 싶은 말</label>
          <textarea id="h-msg" name="message" placeholder="고쳤으면 하는 정보, 궁금한 점 등"></textarea>
        </div>
      </div>
    </details>

    <label class="agree">
      <input type="checkbox" data-agree required>
      <span>개인정보 수집·이용에 동의합니다. 이메일과, 적어 주신 경우 담당자 이름·연락처·사업자등록번호를 호스트 확인과 회신 목적으로 수집하며, 인증 해지 또는 삭제 요청 시까지 보관합니다. 동의를 거부하실 수 있으나 그 경우 호스트 등록이 어렵습니다. <a href="/privacy" target="_blank" rel="noopener">자세히</a></span>
    </label>

    <div class="submit">
      <button class="btn lamp" type="submit">신청 보내기</button>
      <a class="small muted" href="/spaces">그만두기</a>
    </div>
    <p class="form-err hide" data-err></p>
  </form>

  <div class="form hide" data-host-done>
    <div class="ok"><b>신청을 받았습니다.</b>적어 주신 메일로 확인 결과를 알려 드리겠습니다. 보통 며칠 안에 연락드립니다.
      <p class="hide small" data-done-demo style="margin:10px 0 0;color:var(--honey)">지금은 체험 모드라 이 기기에만 저장되었습니다. 데이터베이스 연결 후에는 운영자에게 바로 전달됩니다.</p>
    </div>
    <div class="submit"><a class="btn ghost" href="/spaces">플레이스 둘러보기</a><a class="btn ghost" href="/">처음으로</a></div>
  </div>

  <h2 class="sec">자주 묻는 것</h2>
  <div class="faq">
${HOST_FAQ.map((f) => `    <details><summary>${esc(f.q)}</summary><p>${esc(f.a)}</p></details>`).join('\n')}
  </div>

  <div class="host-cta" style="margin-top:28px">
    <div>
      <b>이미 인증을 받으셨나요</b>
      승인 메일로 받은 호스트 키로 들어오시면 안내를 고치고 후기에 답할 수 있습니다.
    </div>
    <a class="btn" href="/host/center">호스트센터 열기</a>
  </div>

  <p class="small muted" style="margin:28px 0 40px">손님으로서 좋았던 곳을 알려 주시려면 <a href="/submit">플레이스 알려 주기</a>를 이용해 주세요. 그쪽은 이름을 묻지 않습니다.</p>
</div>
`
}));

/* ── 호스트센터 (인증된 호스트 전용, 검색 제외) ── */
write('host/center.html', shell({
  path: '/host/center', file: 'host/center.html',
  title: '호스트센터',
  desc: '인증된 호스트가 공간 안내를 고치고 손님의 후기에 답하는 곳입니다.',
  scripts: ['upload.js', 'qrcode.js', 'hostcenter.js'],
  noIndex: true,
  crumbs: [{ name: '호스트 등록', path: '/host' }, { name: '호스트센터', path: '/host/center' }],
  body: `
<section class="ph"><div class="wrap read hc-wide">
  <h1>호스트센터</h1>
  <p>인증된 호스트가 공간 안내를 직접 고치고, 혼자 다녀간 손님의 이야기에 답하는 곳입니다.</p>
</div></section>

<div class="wrap read hc-wide" data-hc data-biz-email="${BIZ.email}">
  <div class="hc-login" data-hc-login>
    <form class="form" data-hc-form>
      <div class="field">
        <label for="hc-key">호스트 키</label>
        <input id="hc-key" type="text" name="key" placeholder="hk-로 시작하는 키" autocomplete="off" spellcheck="false" required>
        <p class="help">호스트 인증이 끝나면 적어 주신 메일로 키를 보내 드립니다. 키는 비밀번호와 같으니 다른 사람과 나누지 말아 주세요.</p>
      </div>
      <div class="submit">
        <button class="btn lamp" type="submit">들어가기</button>
        <a class="small muted" href="/host">아직 등록 전이라면 호스트 등록</a>
      </div>
      <p class="form-err hide" data-err></p>
    </form>
    <div class="host-not">
      <h2 class="sec">키를 잃어버리셨나요</h2>
      <p>등록할 때 적은 이메일로 <!--email_off--><a href="mailto:${BIZ.email}?subject=${encodeURIComponent('[혼플] 호스트 키 재발급 요청')}">${BIZ.email}</a><!--/email_off-->에 공간 이름과 함께 보내 주세요. 확인 후 새 키를 보내 드리고, 이전 키는 쓸 수 없게 됩니다.</p>
    </div>
  </div>

  <div class="hc-main hide" data-hc-main></div>
</div>
`
}));

write('submit.html', shell({
  path: '/submit', file: 'submit.html',
  title: '혼자 가기 좋은 플레이스 알려 주기',
  desc: '혼자 가도 괜찮았던 곳을 알려 주세요. 확인 후 혼플에 등록합니다. 보내는 사람의 이름은 묻지 않습니다.',
  scripts: ['submit.js'],
  crumbs: [{ name: '플레이스 알려 주기', path: '/submit' }],
  body: `
<section class="ph"><div class="wrap read"><h1 data-form-title>혼자 가기 좋은 플레이스 알려 주기</h1><p data-form-lead>혼자 가도 괜찮았던 곳을 알려 주세요. 확인 후 등록합니다. 보내는 사람의 이름은 묻지 않습니다.</p></div></section>
<div class="wrap read">
  <form class="form" data-submit-form>
    <input type="hidden" name="fix_id" value="">
    <div class="grid2">
      <div class="field"><label for="f-name">이름</label><input id="f-name" type="text" name="name" placeholder="가게 이름 또는 장소 이름" required></div>
      <div class="field"><label for="f-area">동네<small>시·구·동 정도면 됩니다</small></label><input id="f-area" type="text" name="area" placeholder="예: 서울 마포구 연남동"></div>
    </div>
    <div class="field"><label for="f-cat">종류</label>
      <select id="f-cat" name="cat">
${categories.map((c) => `        <option value="${c.id}">${esc(c.label)}</option>`).join('\n')}
      </select>
    </div>
    <div class="field" data-hide-on-fix><label>혼자 지수<small>혼자여도 눈에 띄지 않는 정도</small></label>
      <div class="seg"><input type="hidden" name="solo" value="4">
        <button type="button" class="chip" data-v="1">1, 튄다</button><button type="button" class="chip" data-v="2">2</button><button type="button" class="chip" data-v="3">3</button><button type="button" class="chip" data-v="4" aria-pressed="true">4</button><button type="button" class="chip" data-v="5">5, 아무도 안 본다</button>
      </div>
    </div>
    <div class="field" data-hide-on-fix><label>대화 온도<small>말을 얼마나 하게 되나요</small></label>
      <div class="seg"><input type="hidden" name="talk" value="0">
        <button type="button" class="chip" data-v="0" aria-pressed="true">조용히 있어도 됨</button><button type="button" class="chip" data-v="1">원하면 한마디</button><button type="button" class="chip" data-v="2">이야기가 중심</button>
      </div>
    </div>
    <div class="field" data-hide-on-fix>
      <label>어떤 마음에 맞는 곳인가요 <small>선택 · 여러 개 골라도 됩니다</small></label>
      <div class="chips moodpick" data-moodpick>${moodList.map((m) => `<button type="button" class="chip" data-v="${m.id}" aria-pressed="false">${esc(m.label)}</button>`).join('')}</div>
      <p class="help">혼플은 업종보다 먼저 마음으로 곳을 나눕니다. 고르지 않아도 됩니다.</p>
    </div>
    <div class="field"><label for="f-note">어떤 곳인가요<small>분위기, 규칙, 처음 가면 알아 둘 것</small></label><textarea id="f-note" name="note" placeholder="예: 바 자리만 있고 혼자 온 손님이 대부분. 사장이 말을 걸어 주지만 조용히 있어도 됨. 일행은 따로 앉힘." required></textarea></div>
    <div class="field" data-hide-on-fix><label for="f-time">어울리는 시간<small>선택</small></label><input id="f-time" type="text" name="time" placeholder="예: 평일 저녁, 주말 낮"></div>
    <p class="help">보내 주신 내용은 확인 후 등록하며, 보낸 사람의 정보는 저장하지 않습니다.</p>
    <div class="submit"><button class="btn lamp" type="submit">보내기</button><a class="small muted" href="/spaces">그만두기</a></div>
  </form>
  <div class="form hide" data-submit-done>
    <div class="ok"><b>보냈어요. 고마워요.</b>확인 후 혼플에 올립니다. 보통 며칠 안에 반영됩니다.<p class="hide small" data-done-demo style="margin:10px 0 0;color:var(--honey)">지금은 체험 모드라 이 기기에만 저장되었습니다. 데이터베이스 연결 후에는 운영자에게 바로 전달됩니다.</p></div>
    <div class="submit"><a class="btn ghost" href="/spaces">플레이스로</a><a class="btn ghost" href="/submit">하나 더 알려 주기</a></div>
  </div>
</div>
`
}));

write('about.html', shell({
  path: '/about', file: 'about.html',
  title: '소개 — 혼플은 무엇을 하는가',
  desc: '혼플은 혼자 가기 좋은 플레이스를 모으는 서비스입니다. 관계를 만들어 주지 않고, 이름을 묻지 않으며, 등급을 매기지 않습니다.',
  crumbs: [{ name: '소개', path: '/about' }],
  ld: [faqLd([{ t: 'faq', x: [
    { q: '혼플은 무슨 뜻인가요?', a: '‘혼자 가기 좋은 플레이스’를 줄인 말입니다.' },
    { q: '혼자 지수는 무엇인가요?', a: '혼자여도 눈에 띄지 않는 정도를 1에서 5까지로 표시한 것입니다. 5에 가까울수록 혼자 있는 것이 전혀 드러나지 않습니다.' },
    { q: '대화 온도는 무엇인가요?', a: '그곳에서 말을 얼마나 하게 되는지를 세 단계로 나눈 것입니다. 조용히 있어도 되는 곳, 원하면 한마디 할 수 있는 곳, 이야기가 중심인 곳입니다.' },
    { q: '가입을 해야 하나요?', a: '아닙니다. 가입도 프로필도 없습니다. 게시판에 글을 쓸 때 그날의 이름이 자동으로 하나 붙고, 다음 글에서 바꿔도 됩니다.' },
    { q: '플레이스 정보는 어디서 가져오나요?', a: '공개된 자료와 방문자 제보를 바탕으로 정리합니다. 운영 시간과 규칙은 바뀔 수 있으니 방문 전 확인이 필요합니다.' }
  ] }])],
  body: `
<div class="wrap prose about">
  <aside class="side">
    <a href="#what">무엇을 하는가</a>
    <a href="#not">무엇을 하지 않는가</a>
    <a href="#index">혼자 지수와 대화 온도</a>
    <a href="#why">왜 이름을 묻지 않는가</a>
    <a href="#rules">게시판에서 지켜 주세요</a>
    <a href="#info">플레이스 정보에 대하여</a>
  </aside>
  <article class="read">
    <h1>혼자 가기 좋은 플레이스.</h1>
    <p>혼플은 ‘혼자 가기 좋은 플레이스’를 줄인 말입니다. 국밥집 카운터, 도서관 창가, 밤의 한강 계단, 서서 마시는 술집, 그리고 낯선 사람과 몇 마디 나누게 되는 혼술바까지. 혼자 들어가도 어색하지 않은 곳들을 모아 두고, 각 곳이 어떤 분위기인지 적어 둡니다.</p>
    <p>지금 직접 찾아갈 수 있는 ${COUNT_TEXT}가 등록되어 있고, 계속 늘려 가고 있습니다. 유형 소개는 특정 가게가 아니라 ‘동네 목욕탕’처럼 어느 동네에나 있는 곳을 묶어 설명한 항목입니다.</p>

    <h2 id="what">무엇을 하는가</h2>
    <ul>
      <li>혼자 가기 좋은 플레이스를 모으고, 각 곳의 분위기와 문화, 처음 가면 알아 둘 것을 적어 둡니다.</li>
      <li>혼자 하는 법을 안내합니다. 혼술바에 처음 가는 법, 혼밥이 어색한 사람을 위한 순서, 잠 안 오는 밤에 갈 수 있는 곳 같은 것들입니다.</li>
      <li>이름 없이 이야기를 남길 수 있는 자리를 둡니다. 오늘 한마디, 그냥 이야기, 혼자 다녀온 곳, 어디 갈까요.</li>
    </ul>

    <h2 id="not">무엇을 하지 않는가</h2>
    <div class="nots">
      <div class="not">${ICON('i-no')}<div><b>관계를 만들어 주지 않습니다</b>매칭도, 소개도, 모임 주선도 하지 않습니다. 혼플은 혼자 나갈 수 있게 돕는 곳이지 누군가를 붙여 주는 곳이 아닙니다.</div></div>
      <div class="not">${ICON('i-lock')}<div><b>이름을 묻지 않습니다</b>가입도 프로필도 없습니다. 글마다 그날의 이름이 하나 붙고, 그 이름은 다음 글에서 바꿔도 됩니다. 쓴 사람을 찾을 수 없다는 것이 이 게시판의 약속입니다.</div></div>
      <div class="not">${ICON('i-mute')}<div><b>등급을 매기지 않습니다</b>각 곳을 검증하거나 점수로 줄 세우지 않습니다. 혼자 지수와 대화 온도는 좋고 나쁨이 아니라 오늘 내 기분에 맞는지를 고르기 위한 표시입니다.</div></div>
    </div>

    <h2 id="index">혼자 지수와 대화 온도</h2>
    <p><b>혼자 지수</b>는 혼자여도 눈에 띄지 않는 정도입니다. 1에 가까울수록 혼자 있는 것이 드러나고, 5에 가까울수록 아무도 신경 쓰지 않습니다. 국밥집이 5라면 네 명짜리 테이블만 있는 고깃집은 2쯤입니다.</p>
    <p><b>대화 온도</b>는 그곳에서 말을 얼마나 하게 되는지입니다. 세 단계로 나눠 두었습니다.</p>
    <ul>
      <li><b>조용히 있어도 됨</b> — 아무 말도 하지 않아도 아무 문제가 없습니다. 도서관, 북바, 영화관.</li>
      <li><b>원하면 한마디</b> — 말을 걸면 받아 주고, 가만히 있으면 내버려 둡니다. 바 좌석이 있는 술집, 동네 단골집.</li>
      <li><b>이야기가 중심</b> — 대화가 전제입니다. 대화형 혼술바, 게스트하우스의 저녁.</li>
    </ul>
    <p>어느 쪽이 낫다는 뜻이 아닙니다. 아무 말도 하기 싫은 날과 몇 마디는 나누고 싶은 날에 맞는 곳이 각각 다르기 때문에 나눠 둔 것입니다.</p>

    <h2 id="why">왜 이름을 묻지 않는가</h2>
    <p>친구에게는 못 하는 말이 있습니다. 말하면 그 말이 관계에 남기 때문입니다. 처음 보는 사람에게는 반대입니다. 말하면 그 자리에서 사라집니다. 혼술바에 가는 사람들이 가장 자주 말하는 만족의 이유가 이것이고, 혼플의 게시판이 이름을 묻지 않는 이유도 같습니다. <a href="/guide/why-anonymous">더 읽기</a></p>

    <h2 id="rules">게시판에서 지켜 주세요</h2>
    <p>이름이 없기 때문에 더 조심해야 하는 것들입니다. 아래에 해당하는 글은 신고가 쌓이면 보이지 않게 되고, 운영자가 확인 후 지웁니다.</p>
    <ul>
      <li>특정인을 알아볼 수 있게 지목하지 않습니다. 실명, 사진 설명, 근무지 같은 것들입니다.</li>
      <li>연락처를 남기거나 요구하지 않습니다. 관계는 여기서만 유지됩니다.</li>
      <li>가게, 서비스, 모임을 홍보하지 않습니다. 다녀온 이야기와 홍보는 다릅니다.</li>
      <li>혐오 표현, 성적인 내용, 자해나 타해를 부추기는 내용을 쓰지 않습니다.</li>
      <li>힘든 밤에 쓴 글은 환영합니다. 다만 지금 당장 위험하다고 느낀다면 자살예방상담전화 109(24시간)로 먼저 연락해 주세요.</li>
    </ul>

    <h2 id="info">플레이스 정보에 대하여</h2>
    <p>플레이스 정보는 공개 자료와 방문자 제보를 바탕으로 합니다. 운영 시간, 가격, 입장 규칙은 자주 바뀌니 방문 전 확인이 필요합니다. 틀린 정보를 발견하면 각 페이지의 ‘정보 수정 제안’으로 알려 주세요. 이름은 묻지 않습니다.</p>

    <p>등록된 곳을 종류·동네·혼자 지수별로 세어 본 자료는 <a href="/report">숫자로 본 혼플</a>에 모아 두었습니다.</p>

    <div class="form"><div class="submit"><a class="btn" href="/spaces">플레이스 찾기</a><a class="btn ghost" href="/submit">혼자 가기 좋은 곳 알려 주기</a></div></div>
  </article>
</div>
`
}));

/* ── 숫자로 본 혼플 (data/spaces.json 을 그대로 센 페이지) ───
   숫자는 빌드할 때마다 다시 세므로 플레이스를 더하면 저절로 바뀝니다.
   혼플이 고른 곳만 센 것이라 전체 시장의 통계처럼 읽히지 않게 본문에서 분명히 밝힙니다. */
{
  const P = spaces.filter(isPlace);
  const pct = (n, d = P.length) => { const v = Math.round((n / d) * 100); return n > 0 && v === 0 ? '1% 미만' : `${v}%`; };
  const rt = (head, rows) => `<table class="hc-table rp-table"><thead><tr>${head.map((h) => `<th>${h}</th>`).join('')}</tr></thead><tbody>${rows.map((r) => `<tr>${r.map((c, i) => `<td${i ? ' class="num"' : ''}>${c}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
  const byCat = categories.map((c) => ({ c, n: P.filter((s) => s.cat === c.id).length })).sort((a, b) => b.n - a.n);
  const byArea = areas.map((a) => ({ a, n: a.items.filter(isPlace).length })).filter((x) => x.n).sort((x, y) => y.n - x.n);
  const seoulN = P.filter((s) => s.area.startsWith('서울')).length;
  const solo = [5, 4, 3, 2, 1].map((v) => ({ v, n: P.filter((s) => s.solo === v).length }));
  const talk = [0, 1, 2].map((v) => ({ v, n: P.filter((s) => s.talk === v).length }));
  const tier = [0, 1, 2].map((v) => ({ v, n: P.filter((s) => s.tier === v).length }));
  const time = Object.keys(TIME).map((k) => ({ k, n: P.filter((s) => (s.time || []).includes(k)).length }));
  const quietTop = categories.map((c) => { const l = P.filter((s) => s.cat === c.id); return { c, n: l.length, q: l.filter((s) => s.talk === 0).length }; }).filter((x) => x.n >= 5).sort((a, b) => b.q / b.n - a.q / a.n);
  const checked = P.map((s) => s.checked).filter(Boolean).sort();
  const hi = solo.filter((x) => x.v >= 4).reduce((a, x) => a + x.n, 0);
  const SOLO_T = { 5: '아무도 보지 않는다', 4: '혼자가 자연스럽다', 3: '혼자도 괜찮다', 2: '조금 눈에 띈다', 1: '눈에 띈다' };

  write('report.html', shell({
    path: '/report', file: 'report.html',
    title: `숫자로 본 혼플 — 혼자 가기 좋은 플레이스 ${N_PLACE}곳`,
    desc: `혼플에 등록된 혼자 가기 좋은 플레이스 ${N_PLACE}곳을 종류, 동네, 혼자 지수, 대화 온도, 비용, 시간대로 세어 본 자료입니다.`,
    crumbs: [{ name: '소개', path: '/about' }, { name: '숫자로 본 혼플', path: '/report' }],
    ogType: 'article',
    ld: [{ '@type': 'Dataset', name: `혼자 가기 좋은 플레이스 ${N_PLACE}곳 분류 통계`, description: `혼플에 등록된 플레이스를 종류·동네·혼자 지수·대화 온도·비용·시간대로 센 자료`, url: SITE + '/report', creator: { '@type': 'Organization', name: BRAND, url: SITE }, dateModified: '@lastmod', license: SITE + '/terms' }],
    body: `
<section class="ph"><div class="wrap read">
  <h1>숫자로 본 혼플</h1>
  <p>혼플에 올라와 있는 플레이스 ${N_PLACE}곳을 여러 기준으로 세어 보았습니다. 플레이스가 늘거나 정보가 바뀌면 이 숫자도 함께 바뀝니다.</p>
</div></section>

<div class="wrap read rp">
  <div class="host-not" style="margin-top:0">
    <h2 class="sec">먼저 읽어 주세요</h2>
    <p>이 숫자는 <b>혼플이 골라 등록한 곳</b>을 센 것입니다. 전국의 식당이나 술집 전체를 조사한 통계가 아니므로, ‘혼자 가기 좋은 곳으로 소개된 곳들은 이런 모습이다’ 정도로 읽어 주세요. 특정 가게가 아닌 유형 소개 ${N_TYPE}개는 세지 않았습니다.</p>
  </div>

  <h2 class="sec">한눈에</h2>
  <div class="ad-tiles hc-tiles">
    <div class="ad-tile"><small>플레이스</small><b>${N_PLACE}</b><span>직접 찾아갈 수 있는 곳</span></div>
    <div class="ad-tile"><small>혼자 지수 4점 이상</small><b>${pct(hi)}</b><span>${hi}곳</span></div>
    <div class="ad-tile"><small>말하지 않아도 되는 곳</small><b>${pct(talk[0].n)}</b><span>${talk[0].n}곳</span></div>
    <div class="ad-tile"><small>서울 밖</small><b>${pct(P.length - seoulN)}</b><span>${P.length - seoulN}곳</span></div>
  </div>

  <h2 class="sec">무엇을 하러 가는 곳인가</h2>
  <p>가장 많은 것은 ${esc(byCat[0].c.label)}(${byCat[0].n}곳)이고, ${esc(byCat[1].c.label)}(${byCat[1].n}곳)과 ${esc(byCat[2].c.label)}(${byCat[2].n}곳)이 뒤를 잇습니다. 세 분류를 합치면 전체의 ${pct(byCat[0].n + byCat[1].n + byCat[2].n)}입니다.</p>
  ${rt(['종류', '곳', '비중'], byCat.map((x) => [`<a href="/c/${x.c.id}">${esc(x.c.label)}</a>`, x.n, pct(x.n)]))}

  <h2 class="sec">어느 동네에 많은가</h2>
  <p>서울이 ${seoulN}곳(${pct(seoulN)})으로 대부분이고, 나머지 ${P.length - seoulN}곳은 부산·대구·제주 등 다른 지역입니다. 여러 지점이 있는 곳은 해당하는 동네마다 한 번씩 세었습니다.</p>
  ${rt(['동네', '곳'], byArea.map((x) => [`<a href="/area/${x.a.slug}">${esc(x.a.name)}</a>`, x.n]))}

  <h2 class="sec">혼자여도 눈에 띄지 않는 정도</h2>
  <p>혼자 지수는 혼자 앉아 있어도 눈에 띄지 않는 정도를 1~5로 적은 표시입니다. 좋고 나쁨이 아니라 그날 기분에 맞는 곳을 고르기 위한 것입니다.</p>
  ${rt(['혼자 지수', '곳', '비중'], solo.filter((x) => x.n).map((x) => [`${x.v}점 <span class="muted small">${SOLO_T[x.v]}</span>`, x.n, pct(x.n)]))}

  <h2 class="sec">말을 얼마나 하게 되는가</h2>
  <p>${pct(talk[0].n)}는 한마디도 하지 않아도 되는 곳입니다. 처음 본 사람과 이야기하는 것이 중심인 곳은 ${talk[2].n}곳(${pct(talk[2].n)})입니다.</p>
  ${rt(['대화 온도', '곳', '비중'], talk.map((x) => [TALK[x.v], x.n, pct(x.n)]))}
  ${quietTop.length ? `<p>종류별로 보면 ‘조용히 있어도 됨’의 비중이 가장 높은 것은 ${esc(quietTop[0].c.label)}(${pct(quietTop[0].q, quietTop[0].n)})이고, 가장 낮은 것은 ${esc(quietTop[quietTop.length - 1].c.label)}(${pct(quietTop[quietTop.length - 1].q, quietTop[quietTop.length - 1].n)})입니다.</p>
  ${rt(['종류', '조용히 있어도 되는 곳', '비중'], quietTop.map((x) => [esc(x.c.label), `${x.q} / ${x.n}`, pct(x.q, x.n)]))}` : ''}

  <h2 class="sec">얼마나 드는가</h2>
  ${rt(['한 번에 드는 돈', '곳', '비중'], tier.map((x) => [TIER[x.v], x.n, pct(x.n)]))}

  <h2 class="sec">언제 가기 좋은가</h2>
  <p>한 곳이 여러 시간대에 걸쳐 있을 수 있어 합계는 ${N_PLACE}곳을 넘습니다.</p>
  ${rt(['시간대', '곳', '비중'], time.map((x) => [TIME[x.k], x.n, pct(x.n)]))}

  <h2 class="sec">이 자료에 대하여</h2>
  <ul>
    <li>대상: 혼플에 등록된 플레이스 ${N_PLACE}곳 (유형 소개 ${N_TYPE}개 제외)</li>
    <li>기준일: ${TODAY}${checked.length ? ` · 정보 확인 시기 ${ymText(checked[0])} ~ ${ymText(checked[checked.length - 1])} (확인 월을 적어 둔 ${checked.length}곳 기준)` : ''}</li>
    <li>혼자 지수와 대화 온도는 공개 자료와 방문자 제보를 바탕으로 혼플이 적은 표시이며, 가게의 등급이나 순위가 아닙니다.</li>
    <li>인용하실 때는 ‘혼플(honplace.com)’로 출처를 적어 주세요. 원자료는 <a href="/llms-full.txt">전체 목록</a>에서 볼 수 있습니다.</li>
  </ul>

  <div class="form" style="margin:28px 0 40px"><div class="submit"><a class="btn" href="/spaces">플레이스 찾기</a><a class="btn ghost" href="/about">혼플 소개</a></div></div>
</div>
`
  }));
}

write('terms.html', shell({
  path: '/terms', file: 'terms.html', title: '이용약관', desc: `혼플 이용약관 — 서비스의 범위, 플레이스 정보의 성격, 익명 게시물에 관한 규칙과 이용자의 책임을 정리했습니다.`,
  crumbs: [{ name: '이용약관', path: '/terms' }],
  body: `
<article class="prose wrap read">
  <h1>이용약관</h1>
  <p class="small muted">시행일 2026년 (월) (일). 초안이며 법률 검토 후 확정합니다.</p>
  <h2>1. 서비스</h2>
  <p>혼플(이하 ‘서비스’)은 ${BIZ.company}가 운영하며, 혼자 이용할 수 있는 곳과 활동에 대한 정보를 제공하고 이용자가 익명으로 글을 남길 수 있는 게시판을 운영합니다. 서비스는 회원 가입 없이 누구나 이용할 수 있습니다.</p>
  <h2>2. 정보의 성격</h2>
  <p>플레이스 정보는 공개된 자료와 이용자 제보를 바탕으로 작성되며, 운영자는 그 정확성과 최신성을 보증하지 않습니다. 운영 시간, 가격, 입장 조건 등은 방문 전 이용자가 직접 확인해야 합니다. 서비스는 특정 장소의 이용을 권유하거나 보증하지 않으며, 이용 과정에서 발생한 손해에 대해 책임지지 않습니다.</p>
  <h2>3. 게시물</h2>
  <p>이용자는 이름을 밝히지 않고 글을 남길 수 있습니다. 다음에 해당하는 게시물은 예고 없이 숨기거나 삭제할 수 있습니다.</p>
  <ul>
    <li>특정인을 식별할 수 있는 정보를 담거나 명예를 훼손하는 내용</li>
    <li>연락처를 남기거나 요구하는 내용, 만남을 목적으로 하는 내용</li>
    <li>상업적 홍보, 광고, 반복 게시</li>
    <li>혐오 표현, 성적인 내용, 자해·타해를 부추기는 내용</li>
    <li>법령이나 공공질서에 어긋나는 내용</li>
  </ul>
  <p>게시물의 저작권은 작성자에게 있으며, 작성자는 서비스가 게시물을 서비스 내에 게시·보관하는 것을 허락합니다. 익명 게시물의 특성상 작성자 본인 확인이 어려우므로, 게시 후 수정·삭제 요청은 처리하지 못할 수 있습니다.</p>
  <h2>3-1. 사진</h2>
  <p>플레이스 페이지의 사진은 운영자가 직접 찍었거나, 누구나 쓸 수 있도록 공개된 자료(크리에이티브 커먼즈, 공공누리 등)이거나, 그 공간의 호스트가 제공한 것입니다. 사진마다 출처와 이용 조건을 함께 적습니다.</p>
  <p>구글 지도 사진과 업체 인스타그램 게시물은 서비스가 파일을 보관하지 않고, 구글 지도와 인스타그램이 제공하는 공식 방법으로 그때그때 불러와 보여 줍니다. 사진과 게시물의 권리는 올린 사람에게 있으며, 촬영자나 게시한 곳을 함께 표시합니다. 업체가 연결을 원하지 않으면 알려 주시는 대로 바로 끊습니다.</p>
  <ul>
    <li>호스트는 직접 찍었거나 사용할 권리가 있는 사진만 올릴 수 있습니다. 올린 사진의 저작권은 호스트에게 그대로 있으며, 호스트는 서비스가 그 사진을 해당 플레이스 페이지와 목록, 검색·공유 미리보기에 쓰는 것을 허락합니다.</li>
    <li>다른 사람의 얼굴을 알아볼 수 있는 사진, 다른 곳에서 가져온 사진, 실제와 다르게 보이도록 꾸민 사진은 숨기거나 삭제할 수 있습니다.</li>
    <li>호스트는 호스트센터에서 자신이 올린 사진을 언제든 지울 수 있습니다. 사진의 권리자가 삭제를 요청하면 확인 후 지체 없이 내립니다.</li>
  </ul>
  <h2>4. 호스트 등록</h2>
  <p>공간을 운영하는 자(이하 ‘호스트’)는 호스트 등록을 신청할 수 있습니다. 등록과 이용에는 비용이 들지 않습니다.</p>
  <ul>
    <li>신청자는 해당 공간을 실제로 운영할 권한이 있어야 하며, 운영자는 사업자등록번호 등으로 이를 확인합니다. 허위 신청이 확인되면 인증을 취소하고 등록을 거부할 수 있습니다.</li>
    <li>인증된 호스트는 자신의 공간 페이지에 공식 안내와 사진을 게재하고 운영 정보의 정정을 요청할 수 있으며, 그 공간에 달린 익명 후기에 호스트 표시가 붙은 답글을 남길 수 있습니다.</li>
    <li>호스트가 제공한 정보의 정확성에 대한 책임은 호스트에게 있습니다. 허위·과장 표현, 다른 공간에 대한 비방, 혼자 방문과 무관한 홍보성 내용은 게재를 거부하거나 삭제할 수 있습니다.</li>
    <li><b>호스트 등록은 노출 순서나 평가에 영향을 주지 않습니다.</b> 운영자는 대가를 받고 특정 공간의 노출을 올리거나 평가를 조정하지 않습니다. 혼자 지수와 대화 온도는 호스트 등록 여부와 무관하게 같은 기준으로 적용합니다.</li>
    <li>호스트는 언제든 등록 해지를 요청할 수 있으며, 해지 시 호스트 안내와 수집된 연락처를 삭제합니다.</li>
  </ul>

  <h2>4-1. 회원과 자리 등급</h2>
  <ul>
    <li>회원 가입은 선택입니다. 가입하지 않아도 플레이스 보기, 게시판 쓰기, 가고 싶어요 등 기본 기능을 모두 쓸 수 있습니다. 만 14세 미만은 가입할 수 없습니다.</li>
    <li>회원은 다녀온 플레이스에 스스로 도장을 찍고, 활동에 따라 포인트와 자리 등급을 받습니다. 포인트는 현금이나 상품으로 바꿀 수 없고 다른 회원에게 넘길 수 없습니다.</li>
    <li>포인트·등급 기준은 <a href="/members">회원 등급 안내</a>에 공개하며, 운영자는 서비스 운영을 위해 기준을 바꿀 수 있습니다. 중요한 변경은 서비스 안에 알립니다.</li>
    <li>여러 계정을 만들거나 같은 글을 반복해서 포인트를 부풀리는 등 비정상적인 방법으로 등급을 올리면, 운영자는 해당 포인트를 지우거나 계정 이용을 멈출 수 있습니다.</li>
    <li>한 줄 팁에는 게시물 규칙이 똑같이 적용되며, 운영자는 규칙에 맞지 않는 팁을 숨길 수 있습니다.</li>
    <li>회원은 언제든 내 혼플에서 탈퇴할 수 있습니다. 비밀번호와 복구 코드를 모두 잃어버리면 계정을 되찾을 수 없습니다.</li>
  </ul>

  <h2>5. 이용자의 책임</h2>
  <p>이용자는 게시물에 대한 법적 책임을 스스로 집니다. 서비스는 이용자 간 분쟁에 개입하지 않습니다.</p>
  <h2>6. 서비스의 변경과 중단</h2>
  <p>운영자는 서비스의 내용을 변경하거나 운영을 중단할 수 있으며, 중요한 변경은 서비스 내에 공지합니다.</p>
  <h2>7. 운영자</h2>
  <p>${BIZ.company} &nbsp;·&nbsp; 대표 ${BIZ.ceo} &nbsp;·&nbsp; 사업자등록번호 ${BIZ.bizNo}<br>${BIZ.addr}<br>문의 <!--email_off--><a href="mailto:${BIZ.email}">${BIZ.email}</a><!--/email_off--></p>

  <h2>8. 준거법</h2>
  <p>이 약관은 대한민국 법률에 따릅니다. 서비스 이용과 관련한 분쟁은 운영자의 주소지를 관할하는 법원을 전속 관할로 합니다.</p>
</article>
`
}));

write('privacy.html', shell({
  path: '/privacy', file: 'privacy.html', title: '개인정보처리방침',
  desc: `혼플의 개인정보처리방침 — 일반 이용자에게는 개인정보를 요구하지 않으며, 호스트 등록 신청에 한해 수집하는 항목과 목적, 보유 기간을 정리했습니다.`,
  crumbs: [{ name: '개인정보처리방침', path: '/privacy' }],
  body: `
<article class="prose wrap read">
  <h1>개인정보처리방침</h1>
  <p class="small muted">시행일 2026년 (월) (일). 초안이며 법률 검토 후 확정합니다. 운영자 ${BIZ.company}(이하 ‘회사’)는 아래와 같이 개인정보를 처리합니다.</p>

  <h2>1. 일반 이용자에게는 개인정보를 요구하지 않습니다</h2>
  <p>플레이스를 찾아보고, 글을 읽고, 익명 게시판에 글을 남기는 데는 회원 가입이 필요하지 않습니다. 이름·이메일·전화번호·프로필을 요구하지 않습니다. 게시물에 붙는 이름은 이용자의 기기에서 무작위로 만들어지는 임시 이름이며 특정 개인과 연결되지 않습니다.</p>

  <h2>1-1. 회원 가입을 선택한 경우</h2>
  <p>도장·포인트·자리 등급 기능을 쓰려고 <a href="/members">회원 가입</a>을 하는 경우에 한해 아래 정보를 처리합니다. 가입은 선택이며 실명·이메일·전화번호는 받지 않습니다.</p>
  <table class="pv-table">
    <thead><tr><th>구분</th><th>항목</th><th>목적</th><th>보유 기간</th></tr></thead>
    <tbody>
      <tr><td>필수</td><td>닉네임, 비밀번호(복원할 수 없는 방식으로 암호화), 복구 코드의 해시</td><td>회원 식별, 로그인, 비밀번호 재설정</td><td>탈퇴 시까지</td></tr>
      <tr><td>자동</td><td>도장 찍은 플레이스, 포인트 기록, 한 줄 팁, 설정, 로그인 세션 정보</td><td>등급·배지 계산, 내 혼플 화면 제공</td><td>탈퇴 시까지 (세션은 최대 90일)</td></tr>
      <tr><td>자동</td><td>접속 IP의 해시값</td><td>비밀번호 대입·반복 가입 방지</td><td>최대 6개월</td></tr>
    </tbody>
  </table>
  <p>회원이 쓴 게시판 글과 답글에는 닉네임이 표시되지 않으며, 회원이 원할 때만 자리 등급이 함께 표시됩니다. 닉네임은 회원이 공개를 켠 경우에 한해 ‘이달의 단골’·‘명예석’ 명단에 실립니다. 탈퇴하면 계정·도장·포인트·한 줄 팁은 바로 삭제되고, 게시판 글과 답글은 회원 연결을 끊은 익명 게시물로 남습니다. 만 14세 미만은 가입할 수 없습니다.</p>

  <h2>2. 호스트 등록 신청 시 수집하는 개인정보</h2>
  <p>공간 운영자가 <a href="/host">호스트 등록</a>을 신청하는 경우에 한해 아래 정보를 수집합니다. 신청은 선택이며, 신청하지 않으면 수집하지 않습니다.</p>
  <table class="pv-table">
    <thead><tr><th>구분</th><th>항목</th><th>목적</th><th>보유 기간</th></tr></thead>
    <tbody>
      <tr><td>필수</td><td>이메일</td><td>호스트 자격 확인, 심사 결과 회신</td><td>인증 해지 또는 삭제 요청 시까지</td></tr>
      <tr><td>선택</td><td>담당자 이름, 사업자등록번호, 전화번호, 홈페이지·SNS 주소</td><td>호스트 자격 확인, 확인 과정의 연락</td><td>인증 해지 또는 삭제 요청 시까지</td></tr>
      <tr><td>자동</td><td>접속 IP의 해시값</td><td>중복·악용 신청 방지</td><td>수집 시점부터 최대 6개월</td></tr>
    </tbody>
  </table>
  <p>공간 이름·주소·운영 정보·사진 등 공간에 관한 내용은 개인정보가 아니며, 인증 후 사이트에 공개될 수 있습니다. <b>담당자 이름·연락처·사업자등록번호는 사이트에 공개하지 않습니다.</b></p>
  <p>이용자는 개인정보 수집·이용에 동의하지 않을 권리가 있습니다. 다만 필수 항목에 동의하지 않으면 호스트 등록 심사가 어렵습니다.</p>

  <h2>3. 게시판 운영을 위해 처리하는 정보</h2>
  <ul>
    <li>게시물 내용, 게시 시각, 임시 이름은 게시판 운영을 위해 저장합니다.</li>
    <li>접속 IP를 복원할 수 없는 형태(해시)로 변환한 값은 도배와 악용을 막기 위한 목적으로만 보관하며, 원래 IP는 저장하지 않습니다.</li>
    <li>기기에 저장되는 정보(localStorage) 중 임시 이름, 반응 기록, ‘저장한 곳’ 목록은 이용자의 브라우저에만 저장되며 서버로 전송되지 않습니다. 브라우저 데이터를 지우면 함께 삭제됩니다.</li>
  </ul>

  <h2>3-1. 방문 통계</h2>
  <p>어떤 페이지와 장소가 도움이 되는지 알고 서비스를 고치기 위해, 회사가 직접 아래의 방문 통계를 수집합니다. 외부 분석·광고 도구는 쓰지 않으며, 이 정보로 개인을 식별하거나 다른 정보와 결합하지 않습니다.</p>
  <table class="pv-table">
    <thead><tr><th>항목</th><th>내용</th><th>보유 기간</th></tr></thead>
    <tbody>
      <tr><td>방문 기록</td><td>본 페이지 주소, 방문 시각, 들어온 경로(검색엔진·SNS 등 이전 사이트의 도메인), 기기 종류(휴대폰·컴퓨터·태블릿), 페이지를 화면에 띄워 둔 시간</td><td>최대 400일 후 자동 삭제</td></tr>
      <tr><td>행동 기록</td><td>지도 버튼·외부 링크·공유 버튼을 누른 것, 사진을 크게 보거나 지도를 펼친 것, 플레이스 목록에서 입력한 검색어와 고른 조건, 혼자력 테스트 결과 유형</td><td>최대 400일 후 자동 삭제</td></tr>
      <tr><td>브라우저 식별값</td><td>브라우저에서 무작위로 만든 번호. 같은 브라우저의 방문을 묶어 세는 데만 쓰며, 이름·연락처·IP 주소와 연결하지 않습니다</td><td>브라우저 데이터를 지우면 새 번호가 됩니다</td></tr>
      <tr><td>가고 싶어요</td><td>누른 플레이스, 브라우저 식별값, 반복 누르기를 막기 위한 접속 IP의 해시값</td><td>버튼을 다시 눌러 취소하면 삭제</td></tr>
    </tbody>
  </table>
  <p>쿠키는 사용하지 않습니다. 브라우저 설정에서 ‘추적 안 함(Do Not Track)’ 또는 GPC(Global Privacy Control)를 켜 두면 방문 통계를 보내지 않으며, 브라우저의 사이트 데이터를 지우면 그때까지의 식별값과 연결이 끊어집니다.</p>

  <h2>4. 제3자 제공과 처리 위탁</h2>
  <p>회사는 수집한 개인정보를 제3자에게 제공하지 않습니다. 다만 서비스 운영을 위해 아래와 같이 처리를 위탁하고 있습니다.</p>
  <ul>
    <li><b>Cloudflare, Inc.</b> — 웹사이트 호스팅과 데이터 보관. 데이터는 국외 서버에 저장될 수 있습니다.</li>
  </ul>
  <p>웹 글꼴은 외부 CDN에서 불러오며, 지도 버튼은 외부 지도 서비스로 연결됩니다. 플레이스 페이지의 ‘여기에 지도 펼치기’는 누른 뒤에만 구글 지도를 페이지 안에 불러옵니다. 일부 사진은 위키미디어 공용 같은 외부 서버에서 불러오며, 이때 보고 있던 페이지 주소는 함께 보내지 않습니다. 플레이스 페이지의 구글 지도 사진은 구글 서버에서 불러오고, ‘업체 인스타그램’ 게시물은 그 칸이 화면에 가까워질 때 인스타그램(Meta) 서버에서 불러옵니다. 이때 해당 회사가 브라우저 정보(IP 주소 등)를 받을 수 있습니다. 각 서비스의 개인정보 처리는 해당 서비스의 방침을 따릅니다. 광고 추적 도구는 사용하지 않습니다.</p>

  <h2>5. 파기</h2>
  <p>보유 기간이 지나거나 처리 목적이 달성된 개인정보는 지체 없이 파기합니다. 전자적 파일은 복구할 수 없는 방법으로 삭제합니다.</p>

  <h2>6. 이용자의 권리</h2>
  <p>이용자는 자신의 개인정보에 대해 열람·정정·삭제·처리정지를 요구할 수 있습니다. 아래 문의처로 연락하시면 지체 없이 처리합니다. 다만 익명 게시물은 작성자 확인이 어려워 요청을 처리하지 못할 수 있습니다.</p>

  <h2>7. 안전조치</h2>
  <p>개인정보에 접근할 수 있는 인원을 최소한으로 제한하고, 전송 구간은 암호화(HTTPS)하며, 접속 IP는 복원할 수 없는 해시로만 보관합니다. 방문 통계는 관리자만 볼 수 있고 개별 방문이 아닌 합계로만 확인합니다.</p>

  <h2>8. 아동의 이용</h2>
  <p>혼플은 주류 관련 장소 정보를 포함하므로 만 19세 미만의 이용을 권장하지 않습니다. 만 14세 미만 아동의 개인정보는 수집하지 않습니다.</p>

  <h2>9. 개인정보보호책임자</h2>
  <p>성명 ${BIZ.privacyOfficer}<br>
  소속 ${BIZ.company}<br>
  이메일 <!--email_off--><a href="mailto:${BIZ.email}">${BIZ.email}</a><!--/email_off-->${BIZ.phone ? `<br>전화 ${BIZ.phone}` : ''}</p>
  <p>개인정보 침해에 대한 신고나 상담이 필요하시면 개인정보침해신고센터(privacy.kisa.or.kr, 118), 개인정보분쟁조정위원회(kopico.go.kr, 1833-6972), 대검찰청 사이버수사과(1301), 경찰청 사이버수사국(182)으로 문의하실 수 있습니다.</p>

  <h2>10. 방침의 변경</h2>
  <p>이 방침이 변경되는 경우 시행 7일 전부터 사이트에 공지합니다. 다만 이용자 권리에 중대한 영향을 주는 변경은 30일 전에 공지합니다.</p>
</article>
`
}));

write('404.html', shell({
  path: '/404', file: '404.html', title: '찾는 곳이 없어요', desc: '찾으시는 페이지가 없거나 주소가 바뀌었습니다. 플레이스 목록이나 매거진에서 다시 찾아보세요.', noTab: true, noIndex: true,
  body: `
<div class="wrap read nf">
  <h1>이 곳은 비어 있어요.</h1>
  <p>찾으시는 페이지가 없거나 주소가 바뀌었습니다.</p>
  <div style="display:flex;gap:10px;flex-wrap:wrap"><a class="btn" href="/">처음으로</a><a class="btn ghost" href="/spaces">플레이스 찾기</a><a class="btn ghost" href="/magazine">매거진</a></div>
</div>
`
}));

/* ── 회원 · 자리 등급 ─────────────────────
   규칙은 data/members.json. 서버 포인트 계산과 이 안내 페이지가 같은 파일을 읽습니다. */
{
  const CATN = Object.fromEntries(categories.map((c) => [c.id, c.label]));
  const cond = (L) => {
    const a = [];
    if (L.min) a.push(`${L.min.toLocaleString()}P`);
    if (L.stamps) a.push(`도장 ${L.stamps}곳`);
    if (L.cats) a.push(`분류 ${L.cats}가지`);
    if (L.regions) a.push(`동네 ${L.regions}곳`);
    return a.length ? a.join(' · ') : '가입하면 바로';
  };
  const seatsRow = (lv) => `<span class="seatrow" aria-hidden="true">${MEM.levels.map((L) => `<i class="${L.lv <= lv ? 'on' : ''}"></i>`).join('')}</span>`;
  const memFaq = [
    { q: '혼플 회원 가입은 꼭 해야 하나요?', a: '아니요. 플레이스 보기, 이야기 쓰기, 가고 싶어요는 가입하지 않아도 그대로 쓸 수 있습니다. 가입하면 다녀온 곳에 도장을 찍고 포인트와 자리 등급을 모을 수 있습니다.' },
    { q: '가입할 때 무엇을 적나요?', a: '닉네임과 비밀번호만 적습니다. 이메일, 전화번호, 실명은 받지 않습니다. 대신 가입할 때 한 번 보여 드리는 복구 코드로 비밀번호를 다시 정할 수 있으니 꼭 저장해 두세요.' },
    { q: '게시판에 내 닉네임이 보이나요?', a: '보이지 않습니다. 이야기 게시판에는 지금처럼 그날의 이름만 붙고, 원하면 자리 등급 하나만 옆에 붙습니다. 누가 쓴 글인지는 회원이어도 알 수 없습니다.' },
    { q: '등급은 어떻게 올라가나요?', a: `포인트와 도장 수를 함께 봅니다. 예를 들어 바 좌석은 ${MEM.levels[2].min}포인트와 도장 ${MEM.levels[2].stamps}곳(분류 ${MEM.levels[2].cats}가지)이 모두 채워져야 올라갑니다. 글만 많이 써서는 오르지 않고, 실제로 혼자 다녀와야 오르도록 만들었습니다.` },
    { q: '도장은 다녀온 걸 어떻게 확인하나요?', a: '따로 확인하지 않습니다. 다녀온 곳에 스스로 찍는 기록입니다. 대신 하루에 포인트가 붙는 도장은 세 곳까지라 몰아서 찍어도 등급이 빨리 오르지 않습니다.' },
    { q: '탈퇴하면 어떻게 되나요?', a: '내 혼플 맨 아래에서 비밀번호를 넣고 탈퇴하면 계정, 도장, 포인트, 한 줄 팁이 바로 지워집니다. 게시판에 쓴 글과 답글은 누가 썼는지 알 수 없는 익명 글로 남습니다.' }
  ];
  write('members.html', shell({
    path: '/members', file: 'members.html',
    title: '혼플 회원 등급 — 다녀온 곳에 도장 찍고 자리 옮겨 앉기',
    desc: `혼플 회원은 혼자 다녀온 곳에 도장을 찍고, 입구에서 명예석까지 여섯 단계 자리 등급을 올립니다. 포인트 쌓는 법, 등업 조건, 배지 ${MEM.badges.length}가지를 정리했습니다.`,
    crumbs: [{ name: '회원 등급', path: '/members' }],
    scripts: ['member.js'],
    ld: [faqLdOf(memFaq)],
    body: `
<section class="ph mem-hero"><div class="wrap">
  <h1>혼자 다녀온 곳마다 도장 하나,<br>자리 하나씩 안쪽으로</h1>
  <p>혼플 회원은 다녀온 플레이스에 도장을 찍습니다. 도장과 포인트가 쌓이면 입구에서 창가석, 바 좌석, 카운터석을 거쳐 단골석과 명예석까지 자리를 옮겨 앉습니다.</p>
  <div class="mem-cta" data-mem-cta><a class="btn lamp" href="/join">닉네임만으로 가입하기</a><a class="btn ghost" href="/join#login">로그인</a></div>
</div></section>

<div class="wrap">
  <div class="answer"><b>짧게 답하면</b><ul><li>가입은 닉네임과 비밀번호만 받습니다. 이메일·전화번호는 받지 않습니다.</li><li>다녀온 곳에 <b>다녀왔어요</b> 도장을 찍으면 ${MEM.points.find((x) => x.kind === 'stamp').pts}포인트, 글·답글·제보에도 포인트가 쌓입니다.</li><li>등급은 포인트와 도장 수를 함께 봐서, 실제로 혼자 다녀와야 올라갑니다.</li><li>게시판에는 지금처럼 그날의 이름만 붙고, 원하면 자리 등급만 함께 보입니다.</li></ul></div>

  <h2 class="sec" id="levels">여섯 가지 자리</h2>
  <ol class="lv-ladder">
    ${MEM.levels.map((L) => `<li class="lv-step lv${L.lv}">
      <div class="lv-head">${seatsRow(L.lv)}<span class="lv-no">${L.lv}단계</span></div>
      <h3>${esc(L.name)}</h3>
      <p class="lv-line">${esc(L.line)}</p>
      <p class="lv-cond"><b>오르는 조건</b> ${esc(cond(L))}</p>
      <p class="lv-perk"><b>달라지는 것</b> ${esc(L.perk)}</p>
    </li>`).join('')}
  </ol>
  <p class="muted small">조건은 모두 채워야 올라갑니다. ‘분류’는 혼밥·혼술·카페처럼 플레이스의 아홉 가지 분류, ‘동네’는 마포구·중구처럼 시·구 단위입니다.</p>

  <h2 class="sec" id="points">포인트 쌓는 법</h2>
  <div class="ctable-wrap"><table class="ctable mem-table">
    <thead><tr><th scope="col">활동</th><th scope="col">포인트</th><th scope="col">언제</th></tr></thead>
    <tbody>${MEM.points.map((x) => `<tr><th scope="row">${esc(x.label)}</th><td>+${x.pts}</td><td>${esc(x.how)}</td></tr>`).join('')}</tbody>
  </table></div>

  <h2 class="sec" id="badges">배지 ${MEM.badges.length}가지</h2>
  <ul class="badge-grid">
    ${MEM.badges.map((b) => `<li><span class="bdg">${ICON('i-stamp')}</span><b>${esc(b.name)}</b><span>${esc(b.how)}</span></li>`).join('')}
  </ul>

  <section class="mem-rank" data-rank hidden>
    <h2 class="sec">이달의 단골</h2>
    <p class="muted small">카운터석 이상 회원 가운데 이번 달 포인트를 많이 모은 분들입니다. 명단 공개를 켠 분만 보입니다.</p>
    <ol class="rank-list" data-rank-month></ol>
    <div data-rank-honor hidden><h3 class="chips-h">명예석</h3><p class="honor-list" data-rank-honor-list></p></div>
  </section>

  <div class="read">
    <h2 class="sec">익명은 그대로입니다</h2>
    <p>혼플은 <a href="/guide/why-anonymous">이름을 묻지 않는 게시판</a>에서 시작했습니다. 회원 기능을 더해도 이 원칙은 바꾸지 않습니다. 게시판 글에는 그날의 이름만 붙고, 회원 닉네임은 나만 보는 내 혼플과, 직접 공개를 켠 경우의 단골 명단에만 쓰입니다. 한 줄 팁에도 닉네임 대신 자리 등급만 붙습니다.</p>
    ${faqHtml('회원 등급, 자주 묻는 것', memFaq)}
  </div>
</div>
`
  }));

  write('join.html', shell({
    path: '/join', file: 'join.html',
    title: '가입 · 로그인',
    desc: '닉네임과 비밀번호만으로 혼플 회원이 되어 다녀온 곳에 도장을 찍고 자리 등급을 모읍니다.',
    noIndex: true,
    scripts: ['member.js'],
    crumbs: [{ name: '회원 등급', path: '/members' }, { name: '가입 · 로그인', path: '/join' }],
    body: `
<section class="ph"><div class="wrap read">
  <h1>혼플 회원</h1>
  <p>닉네임과 비밀번호만 받습니다. 가입하면 다녀온 곳에 도장을 찍고 <a href="/members">자리 등급</a>을 모을 수 있어요.</p>
</div></section>
<div class="wrap read" data-join>
  <div class="seg" role="tablist" aria-label="가입 또는 로그인">
    <button type="button" role="tab" data-mode="join" aria-selected="true">가입</button>
    <button type="button" role="tab" data-mode="login" aria-selected="false">로그인</button>
    <button type="button" role="tab" data-mode="reset" aria-selected="false">비밀번호 다시 정하기</button>
  </div>

  <form class="form" data-form="join">
    <div class="field"><label for="j-nick">닉네임</label><input id="j-nick" name="nick" maxlength="12" autocomplete="username" required><p class="help">2~12자. 게시판에는 보이지 않고, 로그인할 때와 내 혼플에서만 씁니다.</p></div>
    <div class="field"><label for="j-pw">비밀번호</label><input id="j-pw" name="password" type="password" minlength="8" autocomplete="new-password" required><p class="help">8자 이상, 영문과 숫자를 함께.</p></div>
    <label class="agree"><input type="checkbox" name="agree" required><span>만 14세 이상이며, <a href="/terms" target="_blank" rel="noopener">이용약관</a>과 <a href="/privacy" target="_blank" rel="noopener">개인정보처리방침</a>에 동의합니다. 닉네임·비밀번호(암호화)·활동 기록을 회원 서비스 제공을 위해 탈퇴할 때까지 보관합니다.</span></label>
    <div class="submit"><button class="btn lamp" type="submit">가입하기</button></div>
    <p class="form-err hide" data-err></p>
  </form>

  <form class="form hide" data-form="login">
    <div class="field"><label for="l-nick">닉네임</label><input id="l-nick" name="nick" maxlength="12" autocomplete="username" required></div>
    <div class="field"><label for="l-pw">비밀번호</label><input id="l-pw" name="password" type="password" autocomplete="current-password" required></div>
    <div class="submit"><button class="btn lamp" type="submit">로그인</button></div>
    <p class="form-err hide" data-err></p>
  </form>

  <form class="form hide" data-form="reset">
    <p class="small muted" style="margin:0 0 14px">가입할 때 받은 복구 코드로 비밀번호를 다시 정합니다. 이메일을 받지 않기 때문에 복구 코드가 없으면 계정을 되찾을 수 없어요.</p>
    <div class="field"><label for="r-nick">닉네임</label><input id="r-nick" name="nick" maxlength="12" autocomplete="username" required></div>
    <div class="field"><label for="r-code">복구 코드</label><input id="r-code" name="recovery" placeholder="XXXX-XXXX-XXXX" autocomplete="off" spellcheck="false" required></div>
    <div class="field"><label for="r-pw">새 비밀번호</label><input id="r-pw" name="password" type="password" minlength="8" autocomplete="new-password" required></div>
    <div class="submit"><button class="btn lamp" type="submit">비밀번호 바꾸기</button></div>
    <p class="form-err hide" data-err></p>
  </form>

  <div class="recovery hide" data-recovery>
    <h2>복구 코드를 저장해 주세요</h2>
    <p>비밀번호를 잊었을 때 이 코드로만 다시 정할 수 있습니다. 혼플도 이 코드를 다시 보여 드릴 수 없어요.</p>
    <code data-code></code>
    <div class="submit"><button class="btn ghost" type="button" data-copy>복사하기</button><button class="btn lamp" type="button" data-done>저장했어요</button></div>
  </div>
</div>
`
  }));

  write('me.html', shell({
    path: '/me', file: 'me.html',
    title: '내 혼플',
    desc: '내 자리 등급, 도장, 배지, 포인트 기록.',
    noIndex: true,
    scripts: ['member.js'],
    crumbs: [{ name: '내 혼플', path: '/me' }],
    body: `
<div class="wrap" data-me>
  <p class="muted" style="padding:60px 0" data-me-loading>불러오는 중…</p>
</div>
`
  }));
}

/* 옛 주소 호환: /space.html?id=xxx → /place/xxx */
write('space.html', shell({
  path: '/space', file: 'space.html', title: '이동 중', desc: '플레이스 페이지로 이동합니다', noIndex: true, noTab: true,
  head: `<script>(function(){var id=new URLSearchParams(location.search).get('id');location.replace(id?'/place/'+encodeURIComponent(id):'/spaces');})();</script>`,
  body: `<div class="wrap read nf"><h1>이동 중입니다</h1><p><a href="/spaces">플레이스 목록으로</a></p></div>`
}));

/* ══════════════════════════════════════════
   8b. 혼자력 테스트 — /test, /test/result/<type>
   질문은 정적으로 렌더링(검색엔진이 읽음), 채점은 test.js 가 합니다.
   ══════════════════════════════════════════ */
const testPick = (t) => {
  const f = t.filter;
  const okCat = new Set(t.cats || []);
  const pool = spaces.filter((s) => s.solo >= f.solo && f.talk.includes(s.talk) && (!f.tier || f.tier.includes(s.tier)));
  /* 선호 분류 먼저, 그 안에서 실제 장소를 앞에, 혼자 지수 높은 순 */
  const score = (s) => (okCat.has(s.cat) ? 0 : 10) + (s.kind === 'place' ? 0 : 1) + (5 - s.solo);
  return pool.sort((a, b) => score(a) - score(b)).slice(0, 8);
};
{
  const resultUrl = (t) => `/test/result/${t.id}`;
  const typeCards = TEST_TYPES.map((t) => `<a class="tt-card" href="${resultUrl(t)}"><b>${esc(t.name)}</b><span>${esc(t.sub)}</span></a>`).join('');
  write('test.html', shell({
    path: '/test', file: 'test.html',
    title: '혼자력 테스트 — 나는 어떤 곳에서 혼자가 편할까',
    desc: '열 가지 상황을 고르면 당신이 혼자 있기 편한 공간의 결을 알려 드립니다. 입문형·침묵형·배경음형·한마디형·대화형 다섯 가지 결과와 어울리는 플레이스.',
    scripts: ['test.js'],
    crumbs: [{ name: '혼자력 테스트', path: '/test' }],
    head: `<meta name="keywords" content="혼자력 테스트, 혼자 성향 테스트, 혼자 놀기 테스트, 혼밥 레벨 테스트, 혼술 테스트, 혼자 가기 좋은 곳">`,
    ld: [{ '@type': 'WebPage', name: '혼자력 테스트', description: test.lead, isPartOf: { '@type': 'WebSite', name: BRAND, url: SITE } }],
    body: `
<section class="ph"><div class="wrap read">
  <h1>${esc(test.title)}</h1>
  <p>${esc(test.lead)}</p>
</div></section>

<div class="wrap read" data-test>
  <div class="tq-progress"><span data-progress style="width:0%"></span></div>
  <form class="tq" data-test-form>
${test.questions.map((q, i) => `    <fieldset class="tq-q" data-q="${i}">
      <legend><small>${String(i + 1).padStart(2, '0')} / ${test.questions.length}</small>${esc(q.q)}</legend>
      <div class="tq-a">
${q.a.map((a, j) => `        <label><input type="radio" name="q${i}" value="${j}" required><span>${esc(a.t)}</span></label>`).join('\n')}
      </div>
    </fieldset>`).join('\n')}
    <div class="tq-nav">
      <button class="btn ghost" type="button" data-prev disabled>이전</button>
      <button class="btn lamp" type="button" data-next>다음</button>
      <button class="btn lamp hide" type="submit" data-finish>결과 보기</button>
    </div>
  </form>

  <div class="tq-types">
    <h2 class="sec">결과는 다섯 가지 중 하나입니다</h2>
    <div class="tt-grid">${typeCards}</div>
    <p class="small muted" style="margin:14px 0 0">점수나 등급이 아니라 ‘어떤 소리와 거리에서 혼자가 편한가’를 나누는 분류입니다. 결과 페이지에는 그 결에 맞는 플레이스와 글을 모아 두었습니다.</p>
  </div>
</div>
`
  }));

  for (const t of TEST_TYPES) {
    const picks = testPick(t);
    const mags = (t.magazine || []).map((id) => articles.find((a) => a.id === id)).filter(Boolean);
    const others = TEST_TYPES.filter((x) => x.key !== t.key);
    write(`test/result/${t.id}.html`, shell({
      path: resultUrl(t), file: `test/result/${t.id}.html`,
      title: `혼자력 테스트 결과 — ${t.name}, ${t.sub}`,
      desc: t.line,
      scripts: ['card.js', 'test.js'],
      ogType: 'article',
      crumbs: [{ name: '혼자력 테스트', path: '/test' }, { name: t.name, path: resultUrl(t) }],
      head: `<meta name="keywords" content="혼자력 테스트 ${esc(t.name)}, ${esc(t.sub)}, 혼자 가기 좋은 곳, 혼자 성향">`,
      ld: [{ '@type': 'Article', headline: `혼자력 테스트 결과 — ${t.name}`, description: t.line, author: { '@type': 'Organization', name: BRAND }, publisher: { '@type': 'Organization', name: BRAND, url: SITE }, mainEntityOfPage: SITE + resultUrl(t) }],
      body: `
<article class="wrap read tr" data-test-result="${t.id}">
  <div class="tr-head">
    <div class="cat"><a href="/test">혼자력 테스트</a> 결과</div>
    <h1><span class="tr-name">${esc(t.name)}</span><span class="tr-sub">${esc(t.sub)}</span></h1>
    <p class="tr-line">${esc(t.line)}</p>
    <div class="tr-share">
      <button class="btn sm" data-share>결과 공유</button>
      <button class="btn ghost sm" data-card data-avoid="${esc(t.avoid)}">이미지로 저장</button>
      <button class="btn ghost sm" data-copy>링크 복사</button>
      <a class="btn ghost sm" href="/test">다시 하기</a>
    </div>
  </div>

  <div class="tr-body">
    ${t.desc.map((d) => `<p>${esc(d)}</p>`).join('\n    ')}
    <div class="tr-avoid"><b>이런 곳은 조금 뒤로</b>${esc(t.avoid)}</div>
  </div>

  <h2 class="sec">${esc(t.name)}에게 맞는 플레이스</h2>
  <p class="small muted" style="margin:0 0 14px">혼자 지수와 대화 온도를 기준으로 골랐습니다. 아래 기준으로 <a href="/spaces">플레이스 전체</a>에서 더 찾을 수 있습니다.</p>
  ${grid(picks, { cols: 2 })}

  ${mags.length ? `<h2 class="sec">읽어 보면 좋은 글</h2>
  <div class="tr-mags">${mags.map((a) => `<a class="tr-mag" href="/magazine/${a.id}"><b>${esc(a.title)}</b><span>${esc(a.lead)}</span></a>`).join('')}</div>` : ''}

  <h2 class="sec">다른 결과도 궁금하다면</h2>
  <div class="tt-grid">${others.map((o) => `<a class="tt-card" href="${resultUrl(o)}"><b>${esc(o.name)}</b><span>${esc(o.sub)}</span></a>`).join('')}</div>
  <p style="margin:22px 0 40px"><a class="btn" href="/test">테스트 처음부터</a></p>
</article>
`
    }));
  }
}

/* 관리자 */
write('admin.html', shell({
  path: '/admin', file: 'admin.html', title: '관리자', desc: '혼플 운영 관리 화면입니다. 검색에 노출되지 않습니다.', noIndex: true, noTab: true,
  scripts: ['upload.js', 'card.js', 'admin-kpi.js', 'admin-photos.js', 'admin-sns.js', 'admin.js'],
  body: `
<div class="wrap admin" data-admin>
  <div class="sk">불러오는 중</div>
</div>
`
}));

/* ══════════════════════════════════════════
   9. sitemap · rss · robots
   ══════════════════════════════════════════ */
{
  /* 사이트맵 — 실제로 만든 페이지(pageLog) 가운데 검색 제외가 아닌 것. lastmod 는 본문이 바뀐 날입니다. */
  const SKIP = SITEMAP_SKIP;
  const freqOf = (p) => (p === '/' || p === '/spaces' || p === '/board' ? 'daily' : /^\/(c|area|pick|mood)\b/.test(p) || p === '/magazine' || p === '/guide' ? 'weekly' : /^\/(terms|privacy)$/.test(p) ? 'yearly' : 'monthly');
  const priOf = (p) => (p === '/' ? '1.0' : p === '/spaces' ? '0.9' : /^\/(c\/|pick|mood)/.test(p) ? '0.8' : /^\/area\/[^/]+\/[^/]+$/.test(p) ? '0.8' : /^\/area\//.test(p) || /^\/magazine\//.test(p) || p === '/magazine' || p === '/guide' || p === '/words' ? '0.7' : /^\/(place|guide)\//.test(p) ? '0.6' : /^\/(terms|privacy)$/.test(p) ? '0.2' : '0.5');
  const seen = new Set();
  const urls = pageLog.filter((x) => !x.noIndex && !SKIP.has(x.path) && !seen.has(x.path) && seen.add(x.path));
  write('sitemap.xml', `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.map((u) => `  <url><loc>${SITE}${u.path}</loc><lastmod>${u.lastmod}</lastmod><changefreq>${freqOf(u.path)}</changefreq><priority>${priOf(u.path)}</priority></url>`).join('\n')}
</urlset>
`);

  /* robots — 검색로봇별 묶음을 따로 두면 그 로봇은 자기 묶음만 따르고 공통 규칙(* 묶음)을 건너뛴다.
     그래서 한 묶음으로 두고 제외 경로를 모두에게 똑같이 적용한다.
     네이버(Yeti), 다음(Daumoa), 구글, 빙과 AI 검색 로봇(OAI-SearchBot, ChatGPT-User, GPTBot,
     Claude-SearchBot, ClaudeBot, PerplexityBot, Google-Extended 등)이 모두 이 규칙을 따릅니다. */
  write('robots.txt', `User-agent: *
Allow: /
Disallow: /admin
Disallow: /api/
Disallow: /cdn-cgi/
Disallow: /submit?
Disallow: /board?
Disallow: /spaces?

Sitemap: ${SITE}/sitemap.xml
Sitemap: ${SITE}/rss.xml
${seo.verify?.daum ? `\n${seo.verify.daum.startsWith('#') ? seo.verify.daum : '#DaumWebMasterTool:' + seo.verify.daum}\n` : ''}`);

  /* RSS — 매거진과 가이드, 상황별 모음. 네이버 서치어드바이저에 RSS 로 제출하면 새 글을 빨리 가져갑니다. */
  const lmOf = (p) => (getLastmod()[p]?.d) || TODAY;
  const rssDate = (d) => new Date(d + 'T09:00:00+09:00').toUTCString();
  const feed = [
    ...articles.map((a) => ({ t: a.title, url: `/magazine/${a.id}`, date: a.date, desc: a.lead, cat: '매거진' })),
    ...guides.map((g) => ({ t: g.title, url: `/guide/${g.id}`, date: firstSeen(`/guide/${g.id}`), desc: [g.lead, ...(g.summary || [])].join(' '), cat: '혼자 하는 법' })),
    ...pickList.map((p) => ({ t: p.h1, url: `/pick/${p.id}`, date: firstSeen(`/pick/${p.id}`), desc: p.lead, cat: '상황별로 고르기' }))
  ].sort((x, y) => (y.date > x.date ? 1 : y.date < x.date ? -1 : 0));
  write('rss.xml', `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">
<channel>
  <title>${BRAND} — 혼자 가기 좋은 플레이스</title>
  <link>${SITE}/</link>
  <atom:link href="${SITE}/rss.xml" rel="self" type="application/rss+xml"/>
  <description>혼밥, 혼술, 혼영, 혼자 쉬기 좋은 곳과 혼자 보내는 시간에 대해 쓴 글</description>
  <language>ko</language>
  <lastBuildDate>${rssDate(feed[0].date)}</lastBuildDate>
${feed.map((x) => `  <item>
    <title>${esc(x.t)}</title>
    <link>${SITE}${x.url}</link>
    <guid isPermaLink="true">${SITE}${x.url}</guid>
    <pubDate>${rssDate(x.date)}</pubDate>
    <category>${esc(x.cat)}</category>
    <description>${esc(x.desc)}</description>
  </item>`).join('\n')}
</channel>
</rss>
`);

  /* llms.txt — AI 검색·대화 서비스가 사이트를 빨리 파악하도록 쓰는 안내문 (https://llmstxt.org)
     구글 검색은 이 파일을 쓰지 않지만, 다른 AI 서비스가 읽을 수 있어 둡니다. */
  const places = spaces.filter(isPlace);
  const line = (s) => `- [${s.name}](${SITE}${placeUrl(s.id)}): ${s.area}. ${CAT[s.cat].label}. 혼자 지수 ${s.solo}/5(${SOLO_L[s.solo]}), 대화 온도 ‘${TALK[s.talk]}’, 비용 ${s.price}. ${s.intro}`;
  write('llms.txt', `# ${BRAND} (honplace.com)

> ${BRAND}은 ‘혼자 가기 좋은 플레이스’를 줄인 말입니다. 혼밥, 혼술, 혼영, 혼자 놀기·쉬기 좋은 곳 ${places.length}곳(서울과 부산·대구·인천·경기·강원·광주·대전·전주·제주)을 골라 소개하고, 곳마다 혼자 지수(1~5점)와 대화 온도(조용히 있어도 됨 / 원하면 한마디 / 이야기가 중심)를 붙여 둡니다. 운영: ${BIZ.company}.

이 사이트의 정보는 공개 자료와 방문자·운영자 제보를 바탕으로 하며, 곳마다 마지막으로 확인한 달을 적어 둡니다. 운영 시간과 가격은 바뀔 수 있습니다. 인용할 때는 해당 플레이스 페이지 주소를 함께 적어 주세요.

## 혼플의 표시
- 혼자 지수: 혼자 온 손님이 얼마나 자연스러운지 1~5점. 5점은 혼자 오는 손님이 기본인 곳.
- 대화 온도: 그곳에서 말을 얼마나 하게 되는지 세 단계.
- 유형 항목: 특정 가게가 아니라 ‘코인 노래방’처럼 가게의 종류를 소개한 항목.
- 용어 풀이: [혼자 사전](${SITE}/words)

## 종류별
${categories.map((c) => `- [${CK[c.id].phrase}](${SITE}/c/${c.id}): ${spaces.filter((x) => x.cat === c.id).length}곳. ${c.desc}`).join('\n')}

## 동네별
${areas.map((a) => `- [${a.name}](${SITE}/area/${a.slug}): ${a.items.length}곳`).join('\n')}

## 동네×종류 비교
${areaCats.map((x) => `- [${x.a.name} ${CK[x.c.id].phrase}](${SITE}${x.path}): ${x.list.length}곳`).join('\n')}

## 마음별 모음
${moodList.map((m) => `- [${m.h1}](${SITE}/mood/${m.id}): ${m.countText}. ${m.lead}`).join('\n')}

## 상황별 모음
${pickList.map((p) => `- [${p.h1}](${SITE}/pick/${p.id}): ${p.list.length}곳. ${p.lead}`).join('\n')}

## 혼자 하는 법
${guides.map((g) => `- [${g.title}](${SITE}/guide/${g.id}): ${(g.summary || [g.lead])[0]}`).join('\n')}

## 매거진
${articles.map((a) => `- [${a.title}](${SITE}/magazine/${a.id}): ${a.lead}`).join('\n')}

## Optional
- [모든 플레이스 자료 (llms-full.txt)](${SITE}/llms-full.txt)
- [플레이스 원자료 JSON](${SITE}/data/spaces.json)
- [소개](${SITE}/about)
`);
  write('llms-full.txt', `# ${BRAND} — 모든 플레이스 (${TODAY} 기준)

> 혼자 가기 좋은 플레이스 ${places.length}곳과 유형 항목 ${spaces.length - places.length}개입니다. 형식: 이름(주소) — 종류 · 혼자 지수 · 대화 온도 · 비용 · 어울리는 시간 · 운영 시간 · 확인한 달, 그리고 소개와 처음 갈 때 알아 둘 것.

${categories.map((c) => {
  const list = bestFirst(spaces.filter((x) => x.cat === c.id));
  if (!list.length) return '';
  return `## ${CK[c.id].phrase} (${list.length}곳)\n\n${list.map((s) => `### ${s.name}
- 주소: ${s.addr || s.area}${s.transit ? ` (${s.transit})` : ''}
- 혼자 지수 ${s.solo}/5 · 대화 온도 ‘${TALK[s.talk]}’ · 비용 ${s.price} · 어울리는 시간 ${s.time.map((t) => TIME[t]).join(', ')}${s.hours ? ` · 운영 ${s.hours}` : ''}${s.closed ? ` · 쉬는 날 ${s.closed}` : ''}${s.seats ? ` · 자리 ${s.seats}` : ''}${s.checked ? ` · ${ymText(s.checked)} 확인` : ''}${s.kind === 'type' ? ' · 유형 항목(특정 가게 아님)' : ''}
- 페이지: ${SITE}${placeUrl(s.id)}
- ${s.intro} ${s.culture || ''}
${s.first ? `- 처음이라면: ${Array.isArray(s.first) ? s.first.join(' ') : s.first}\n` : ''}`).join('\n')}`;
}).filter(Boolean).join('\n\n')}
`);

  /* IndexNow — 새 주소를 네이버·빙 등에 바로 알리는 공개 키 파일 (관리자 ‘검색’ 탭에서 보냅니다) */
  if (seo.indexnowKey) write(`${seo.indexnowKey}.txt`, seo.indexnowKey);

  /* /space 는 리다이렉트하지 않습니다. space.html 이 ?id= 를 읽어
     /place/<id> 로 보내 주어야 옛 주소가 살아납니다. */
  /* pages.dev 로 들어온 접속은 정식 도메인으로 보냅니다.
     같은 내용이 두 주소로 열리면 검색엔진이 중복으로 보기 때문입니다.
     (honplace.com 요청은 아래 규칙에 걸리지 않으므로 무한 반복이 생기지 않습니다.) */
  write('_redirects', `https://honplace.pages.dev/*  ${SITE}/:splat  301
/places  /spaces  301
/places.html  /spaces  301
`);
}

/* ══════════════════════════════════════════
   10. 정리 — 더 이상 생성되지 않는 페이지 삭제
   데이터에서 항목을 지우면(폐업 등) 그 페이지가 남아 계속 서비스되는 것을 막습니다.
   아래 폴더만 건드리며, 그 밖의 파일은 손대지 않습니다.
   ══════════════════════════════════════════ */
{
  const managed = ['place', 'c', 'area', 'guide', 'magazine', 'test/result', 'pick'];
  const keep = new Set(written.map((f) => f.replace(/\\/g, '/')));
  const removed = [];
  const sweep = (dir) => {
    const full = path.join(ROOT, dir);
    if (!fs.existsSync(full)) return;
    for (const ent of fs.readdirSync(full, { withFileTypes: true })) {
      const rel = `${dir}/${ent.name}`;
      if (ent.isDirectory()) { if (dir === 'area') sweep(rel); continue; }   // 동네×분류 폴더
      if (!ent.name.endsWith('.html') || keep.has(rel)) continue;
      fs.unlinkSync(path.join(ROOT, rel));
      removed.push(rel);
    }
  };
  managed.forEach(sweep);
  if (removed.length) console.log(`정리 — 삭제된 페이지 ${removed.length}개: ${removed.join(', ')}`);
}

/* 마지막 수정일 기록 저장 — 사이트맵에 넣은 페이지만 남깁니다.
   관리자 ‘검색 노출’ 탭과 IndexNow 알리기가 이 파일을 읽습니다. */
{
  const live = new Set(pageLog.filter((x) => !x.noIndex && !SITEMAP_SKIP.has(x.path)).map((x) => x.path));
  const store = getLastmod();
  const out = Object.fromEntries(Object.keys(store).filter((k) => live.has(k)).sort().map((k) => [k, store[k]]));
  fs.writeFileSync(LASTMOD_FILE, JSON.stringify(out, null, 0).replace(/\},"/g, '},\n"') + '\n');
}

console.log(`생성 완료 — ${written.length}개 파일`);
console.log(`  플레이스 ${spaces.length} · 카테고리 ${categories.length} · 지역 ${areas.length} · 동네×종류 ${areaCats.length} · 상황별 ${pickList.length} · 가이드 ${guides.length} · 매거진 ${articles.length}`);
