/* 혼플 — 공통 셸 템플릿
   모든 페이지의 <head>, 헤더, 푸터, 탭바를 한 곳에서 만듭니다. */
import { createHash } from 'node:crypto';
import fs from 'node:fs';

/* CSS·JS 파일 내용이 바뀌면 주소 뒤 ?v= 값이 바뀌어, 방문자 브라우저에 남은 예전 파일 대신 새 파일을 받습니다. */
const ASSET_ROOT = new URL('../assets/', import.meta.url);
const VER = new Map();
const AV = (rel) => {
  if (!VER.has(rel)) {
    try { VER.set(rel, createHash('sha1').update(fs.readFileSync(new URL(rel, ASSET_ROOT))).digest('hex').slice(0, 8)); }
    catch { VER.set(rel, ''); }
  }
  const v = VER.get(rel);
  return `/assets/${rel}${v ? `?v=${v}` : ''}`;
};

const ogFor = (p) => {
  if (!p || p === '/') return '';
  const rel = `og/${String(p).replace(/^\//, '').replace(/\//g, '-')}.jpg`;
  return fs.existsSync(new URL(rel, ASSET_ROOT)) ? `${SITE}${AV(rel)}` : '';
};

/* 사이트의 정식 주소. canonical·og:url·sitemap·rss·JSON-LD 가 모두 이 값을 씁니다.
   주소를 바꿀 때는 이 한 줄만 고치고 `node tools/build.mjs` 를 실행하면
   전 페이지에 반영됩니다. 끝에 슬래시를 붙이지 않습니다.
   ※ 실제로 열리는 주소인지 확인한 뒤에 바꿔야 합니다. 열리지 않는 주소로 바꾸면
      모든 페이지의 canonical 이 없는 곳을 가리켜 검색 노출에 손해가 큽니다. */
export const SITE = 'https://honplace.com';
export const BRAND = '혼플';
export const TAGLINE = '혼자 가기 좋은 플레이스';

/* 운영 사업자 정보 — 사업자등록증 기준.
   푸터·이용약관·개인정보처리방침이 모두 이 값을 씁니다. 바뀌면 여기만 고치세요.
   ※ 전화번호는 공개 여부를 운영자가 정하도록 비워 두었습니다.
      넣으려면 phone 값을 채우고 빌드하면 푸터와 방침에 함께 표시됩니다. */
export const BIZ = {
  company: '주식회사 블랭크',
  ceo: '최시준',
  bizNo: '161-86-03494',
  corpNo: '110111-9085609',
  addr: '서울특별시 강남구 영동대로 602, 6층 제트71(삼성동, 삼성동 미켈란 107)',
  email: 'spaceblank0100@gmail.com',
  phone: '',
  privacyOfficer: '최시준',
  opened: '2025년 1월 2일'
};
/* 검색 설정(data/seo.json) — build.mjs 가 setSeo() 로 넘겨 줍니다 */
let SEO = { verify: {} };
export const setSeo = (x) => { if (x) SEO = x; };

/* 페이지별 마지막 수정일 (data/lastmod.json)
   제목·설명·본문이 바뀐 날에만 날짜가 바뀝니다. 사이트맵 lastmod, 글의 dateModified 가 이 값을 씁니다.
   (매번 오늘 날짜를 찍으면 검색엔진이 lastmod 를 믿지 않게 됩니다) */
let LASTMOD = {};
export const pageLog = [];
export const setLastmod = (store) => { LASTMOD = store || {}; };
export const getLastmod = () => LASTMOD;
export const TODAY = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);   // 한국 날짜
function stamp(path, ...parts) {
  const h = createHash('sha1').update(parts.join('\u0000')).digest('hex').slice(0, 16);
  const cur = LASTMOD[path];
  if (cur && cur.h === h) return cur.d;
  LASTMOD[path] = { h, d: TODAY, p: cur?.p || TODAY };   // p: 처음 만든 날
  return TODAY;
}
/* 처음 만든 날 (가이드처럼 날짜가 따로 없는 글의 datePublished) */
export const firstSeen = (path) => LASTMOD[path]?.p || TODAY;
/* JSON-LD 안의 '@lastmod' 를 실제 날짜로 */
const fillDates = (v, d) => {
  if (Array.isArray(v)) return v.map((x) => fillDates(x, d));
  if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, fillDates(x, d)]));
  return v === '@lastmod' ? d : v;
};

/* 푸터의 ‘많이 찾는 모음’ 링크 — build.mjs 가 채웁니다 */
let FOOT = [];
export const setFootLinks = (x) => { FOOT = x || []; };

export const ICON = (id, cls = '') => `<svg class="${cls}" aria-hidden="true"><use href="/assets/img/icons.svg#${id}"></use></svg>`;

export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/* 사이트 전역 구조화 데이터 */
const orgLd = {
  '@type': 'Organization',
  '@id': SITE + '/#org',
  name: BRAND,
  alternateName: ['혼플', 'honplace', '혼자 가기 좋은 플레이스'],
  url: SITE + '/',
  logo: { '@type': 'ImageObject', url: SITE + '/assets/img/og.png', width: 1200, height: 630 },
  description: '혼자 가기 좋은 플레이스를 모으고, 혼자 지수와 대화 온도로 고를 수 있게 정리하는 서비스입니다. 혼밥, 혼술, 혼영, 혼자 쉬기 좋은 곳을 전국에서 골라 소개합니다.',
  email: BIZ.email,
  founder: { '@type': 'Person', name: BIZ.ceo },
  parentOrganization: {
    '@type': 'Organization', name: BIZ.company, legalName: BIZ.company, taxID: BIZ.bizNo,
    address: { '@type': 'PostalAddress', streetAddress: BIZ.addr, addressCountry: 'KR' }
  },
  contactPoint: { '@type': 'ContactPoint', contactType: 'customer support', email: BIZ.email, availableLanguage: 'ko' },
  areaServed: { '@type': 'Country', name: '대한민국' },
  knowsAbout: ['혼밥', '혼술', '혼영', '혼자 놀기', '혼자 여행', '혼자 가기 좋은 곳', '1인 가구의 여가']
};
const siteLd = {
  '@type': 'WebSite',
  '@id': SITE + '/#website',
  url: SITE + '/',
  name: BRAND,
  alternateName: '혼자 가기 좋은 플레이스',
  description: '혼밥, 혼술, 혼영, 혼자 쉬기 좋은 곳을 혼자 지수와 대화 온도로 고르는 사이트',
  inLanguage: 'ko-KR',
  publisher: { '@id': SITE + '/#org' }
};

/**
 * @param {object} o
 *  path      '/', '/spaces', '/place/xxx' — 슬래시로 시작하는 정식 경로(확장자 없음)
 *  file      실제 파일 경로 (예: 'place/xxx.html')
 *  title     <title> 에 들어갈 문구 (브랜드 접미사는 자동)
 *  desc      meta description
 *  body      본문 HTML
 *  scripts   ['home.js'] 형태
 *  ld        추가 JSON-LD 객체 배열
 *  crumbs    [{name, path}] 빵부스러기 (마지막 항목이 현재 페이지)
 *  ogType    기본 website
 *  noTab     하단 탭바 숨김
 *  noIndex   검색 제외
 *  head      <head> 에 덧붙일 문자열
 *  published 처음 낸 날 (글) — article:published_time
 *  ld 안에 dateModified: '@lastmod' 를 넣으면 이 페이지의 마지막 수정일로 바뀝니다.
 */
export function shell(o) {
  const isHome = o.path === '/';
  const fullTitle = isHome ? `${BRAND} — ${TAGLINE}` : `${o.title} | ${BRAND}`;
  const url = SITE + o.path;
  /* 공유 미리보기 그림: 페이지가 따로 정한 것 → tools/og.mjs 가 만들어 둔 것(assets/og/) → 기본 그림 순서 */
  const ogImage = o.ogImage || ogFor(o.path) || SITE + '/assets/img/og.png';
  const lastmod = stamp(o.path, o.title, o.desc, o.body);
  pageLog.push({ path: o.path, lastmod, noIndex: !!o.noIndex, title: o.title, desc: o.desc, sitemap: o.sitemap });
  const V = SEO.verify || {};

  const graph = [orgLd, siteLd];
  if (o.crumbs?.length) {
    graph.push({
      '@type': 'BreadcrumbList',
      itemListElement: [{ name: '홈', path: '/' }, ...o.crumbs].map((c, i) => ({
        '@type': 'ListItem', position: i + 1, name: c.name, item: SITE + c.path
      }))
    });
  }
  if (o.ld) graph.push(...fillDates(o.ld, lastmod));

  const nav = [
    ['/spaces', '플레이스'],
    ['/mood', '마음으로 고르기'],
    ['/guide', '혼자 하는 법'],
    ['/magazine', '매거진'],
    ['/board', '이름 없는 이야기'],
    ['/about', '소개']
  ];

  return `<!doctype html>
<html lang="ko">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>${esc(fullTitle)}</title>
<meta name="description" content="${esc(o.desc)}">
<link rel="canonical" href="${url}">
${o.noIndex ? '<meta name="robots" content="noindex, nofollow">' : '<meta name="robots" content="index, follow, max-image-preview:large, max-snippet:-1">'}
<meta name="author" content="${BRAND}">
<meta property="og:title" content="${esc(fullTitle)}">
<meta property="og:description" content="${esc(o.desc)}">
<meta property="og:type" content="${o.ogType || 'website'}">
<meta property="og:site_name" content="${BRAND}">
<meta property="og:locale" content="ko_KR">
<meta property="og:url" content="${url}">
<meta property="og:image" content="${ogImage}">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${esc(fullTitle)}">
<meta name="twitter:description" content="${esc(o.desc)}">
<meta name="twitter:image" content="${ogImage}">
${o.ogType === 'article' ? `<meta property="article:modified_time" content="${lastmod}">
${o.published ? `<meta property="article:published_time" content="${o.published}">
` : ''}` : ''}<meta name="theme-color" content="#ffffff">
<meta name="format-detection" content="telephone=no">
<!-- 검색엔진 소유 확인 (data/seo.json 의 verify) -->
${V.naver ? `<meta name="naver-site-verification" content="${esc(V.naver)}">
` : ''}${V.google ? `<meta name="google-site-verification" content="${esc(V.google)}">
` : ''}${V.bing ? `<meta name="msvalidate.01" content="${esc(V.bing)}">
` : ''}
<link rel="icon" href="/assets/img/favicon.svg" type="image/svg+xml">
<link rel="alternate" type="application/rss+xml" title="${BRAND} 새 글" href="${SITE}/rss.xml">
<link rel="preconnect" href="https://cdn.jsdelivr.net">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<!-- 글꼴은 화면 그리기를 막지 않도록 나중에 붙입니다 (먼저 기본 글꼴로 보이고 곧 바뀜) -->
<link rel="preload" as="style" href="https://cdn.jsdelivr.net/gh/orioncactus/pretendard@v1.3.9/dist/web/variable/pretendardvariable-dynamic-subset.min.css" onload="this.onload=null;this.rel='stylesheet'">
<link rel="preload" as="style" href="https://fonts.googleapis.com/css2?family=Gowun+Batang:wght@400;700&display=swap" onload="this.onload=null;this.rel='stylesheet'">
<noscript><link rel="stylesheet" href="https://cdn.jsdelivr.net/gh/orioncactus/pretendard@v1.3.9/dist/web/variable/pretendardvariable-dynamic-subset.min.css"><link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Gowun+Batang:wght@400;700&display=swap"></noscript>
<link rel="stylesheet" href="${AV('css/style.css')}">
<script type="application/ld+json">${JSON.stringify({ '@context': 'https://schema.org', '@graph': graph })}</script>
${o.head || ''}
</head>
<body class="${o.noTab ? '' : 'has-tabbar'}">
<a class="sr" href="#main">본문으로 건너뛰기</a>
<header class="top"><div class="wrap">
  <a class="brand" href="/">${ICON('mark', 'mark')}${BRAND}</a>
  <nav class="nav" aria-label="주요 메뉴">
${nav.map(([h, t]) => `    <a href="${h}">${t}</a>`).join('\n')}
  </nav>
  <div class="top-r">
    <a class="me-link" href="/join" data-me-link>${ICON('i-seat')}<span data-me-text>로그인</span></a>
    <a class="btn lamp sm write-link" href="/board" data-track="cta" data-track-label="header-write">한마디 남기기</a>
  </div>
</div></header>
${o.crumbs?.length ? `<nav class="crumbs" aria-label="현재 위치"><div class="wrap"><a href="/">홈</a>${o.crumbs.map((c, i) => i === o.crumbs.length - 1 ? `<span aria-current="page">${esc(c.name)}</span>` : `<a href="${c.path}">${esc(c.name)}</a>`).join('')}</div></nav>` : ''}
<main id="main">
${o.body}
</main>
<footer class="foot"><div class="wrap">
  <div>
    <a class="brand" href="/">${ICON('mark', 'mark')}${BRAND}</a>
    <p class="tag-line">혼플은 ‘혼자 가기 좋은 플레이스’를 줄인 말입니다. 이름은 묻지 않습니다.</p>
  </div>
  ${FOOT.length ? `<nav class="links popular" aria-label="많이 찾는 모음"><b>많이 찾는 모음</b>${FOOT.map(([h, t]) => `<a href="${h}">${esc(t)}</a>`).join('')}</nav>` : ''}
  <nav class="links" aria-label="푸터 메뉴">
    <a href="/spaces">플레이스 찾기</a><a href="/guide">혼자 하는 법</a><a href="/magazine">매거진</a><a href="/board">이름 없는 이야기</a><a href="/about">소개</a>
    <a href="/mood">마음으로 고르기</a><a href="/pick">상황별로 고르기</a><a href="/words">혼자 사전</a><a href="/test">혼자력 테스트</a><a href="/members">회원 등급</a><a href="/submit">플레이스 알려 주기</a><a href="/host">호스트 등록</a><a href="/about#rules">게시판 규칙</a><a href="/terms">이용약관</a><a href="/privacy">개인정보처리방침</a>
  </nav>
<div role="navigation" aria-label="패밀리 사이트" data-fam8 style="grid-column:1/-1;width:100%;margin:26px 0 0;padding:18px 0 4px;border-top:1px solid rgba(128,128,128,.32);font-size:13px;line-height:1.55;text-align:left"><p style="margin:0 0 8px;font-size:13px;font-weight:700">패밀리 사이트</p><dl style="margin:0;padding:0;display:grid;gap:6px"><div style="display:flex;flex-wrap:wrap;gap:2px 14px;align-items:baseline"><dt style="margin:0;font-weight:600;opacity:.72;min-width:6.2em">휴식·뷰티</dt><dd style="margin:0;padding:0;display:flex;flex-wrap:wrap;gap:2px 16px"><a href="https://restel.kr/" target="_blank" rel="noopener" title="시간제 휴식 공간" style="color:inherit;text-decoration:none;display:inline-block;padding:3px 0">레스텔 <span style="opacity:.62;font-weight:400">시간제 휴식 공간</span></a><a href="https://blancroche.life/" target="_blank" rel="noopener" title="합정 · 홍대 공유뷰티샵" style="color:inherit;text-decoration:none;display:inline-block;padding:3px 0">블랑로쉬 <span style="opacity:.62;font-weight:400">합정 · 홍대 공유뷰티샵</span></a><a href="https://lullies.kr/" target="_blank" rel="noopener" title="수면 · 낮잠 플랫폼" style="color:inherit;text-decoration:none;display:inline-block;padding:3px 0">룰리즈 <span style="opacity:.62;font-weight:400">수면 · 낮잠 플랫폼</span></a><a href="https://todaymind.life/" target="_blank" rel="noopener" title="3분 명상 · 힐링 클래스" style="color:inherit;text-decoration:none;display:inline-block;padding:3px 0">오늘마음 <span style="opacity:.62;font-weight:400">3분 명상 · 힐링 클래스</span></a></dd></div><div style="display:flex;flex-wrap:wrap;gap:2px 14px;align-items:baseline"><dt style="margin:0;font-weight:600;opacity:.72;min-width:6.2em">동네·맛</dt><dd style="margin:0;padding:0;display:flex;flex-wrap:wrap;gap:2px 16px"><a href="https://ssok.today/" target="_blank" rel="noopener" title="전국 길 · 골목 안내" style="color:inherit;text-decoration:none;display:inline-block;padding:3px 0">쏙 <span style="opacity:.62;font-weight:400">전국 길 · 골목 안내</span></a><a href="https://currentranking.today/" target="_blank" rel="noopener" title="요즘 뜨는 곳 순위" style="color:inherit;text-decoration:none;display:inline-block;padding:3px 0">요즘랭킹 <span style="opacity:.62;font-weight:400">요즘 뜨는 곳 순위</span></a><a href="https://myeonmyeon.com/" target="_blank" rel="noopener" title="라면 순위 · 도감" style="color:inherit;text-decoration:none;display:inline-block;padding:3px 0">면면 <span style="opacity:.62;font-weight:400">라면 순위 · 도감</span></a><a href="https://sweetboost.life/" target="_blank" rel="noopener" title="디저트 순위 · 큐레이션" style="color:inherit;text-decoration:none;display:inline-block;padding:3px 0">당충전 <span style="opacity:.62;font-weight:400">디저트 순위 · 큐레이션</span></a><a href="https://cupping.today/" target="_blank" rel="noopener" title="카페 지도" style="color:inherit;text-decoration:none;display:inline-block;padding:3px 0">커핑 <span style="opacity:.62;font-weight:400">카페 지도</span></a><a href="https://hellomingle.kr/" target="_blank" rel="noopener" title="24시간 무인 디저트카페" style="color:inherit;text-decoration:none;display:inline-block;padding:3px 0">밍글 <span style="opacity:.62;font-weight:400">24시간 무인 디저트카페</span></a></dd></div></dl></div>
  <div class="legal">
    <p>혼플은 <b>주식회사 블랭크</b>가 운영합니다.</p>
    <p>대표 ${BIZ.ceo} &nbsp;·&nbsp; 사업자등록번호 ${BIZ.bizNo} &nbsp;·&nbsp; 법인등록번호 ${BIZ.corpNo}<br>
    ${BIZ.addr}<br>
    개인정보보호책임자 ${BIZ.privacyOfficer} &nbsp;·&nbsp; 문의 <!--email_off--><a href="mailto:${BIZ.email}">${BIZ.email}</a><!--/email_off--></p>
    <p>플레이스 정보는 공개 자료와 방문자·호스트 제보를 바탕으로 하며, 운영 시간과 규칙은 방문 전 확인이 필요합니다.<br>© ${new Date().getFullYear()} ${BRAND}. All rights reserved.</p>
  </div>
</div></footer>
${o.noTab ? '' : `<nav class="tabbar" aria-label="하단 메뉴">
  <a href="/">${ICON('nav-home')}<span>홈</span></a>
  <a href="/spaces">${ICON('nav-spaces')}<span>플레이스</span></a>
  <a href="/board">${ICON('nav-board')}<span>이야기</span></a>
  <a href="/guide">${ICON('nav-guide')}<span>하는 법</span></a>
</nav>`}
<script src="${AV('js/common.js')}"></script>
${(o.scripts || []).map((s) => `<script src="${AV(`js/${s}`)}"></script>`).join('\n')}
<script defer src="https://choisijun.com/k1.js" integrity="sha384-E7Xl7wiU1vNu5AUY41kJB1uV52L+UEvqwYRzRj4zdaBGAeyRfCll926ETRo39Jm6" crossorigin="anonymous"></script>
</body>
</html>
`;
}
