/* 혼플 — 페이지별 공유 이미지(og:image) 만들기
   실행: node tools/og.mjs            (없는 것만 새로 만듭니다)
         node tools/og.mjs --all      (전부 다시 만듭니다)
   결과: assets/og/<주소를 -로 이은 이름>.jpg  (1200×630)

   카카오톡·인스타그램·문자에 링크를 붙였을 때 보이는 미리보기 그림입니다.
   build.mjs 는 이 폴더에 그 페이지의 그림이 있으면 그것을, 없으면 기본 그림(assets/img/og.png)을 씁니다.
   그래서 새 플레이스를 넣은 뒤 이 도구를 돌리지 않아도 사이트는 정상입니다. 그림만 기본 그림으로 나옵니다.

   Playwright(크로미움)가 필요합니다: npm i -D playwright && npx playwright install chromium
   먼저 node tools/build.mjs 로 html 을 만든 뒤 실행하세요. 끝나면 build.mjs 를 한 번 더 돌려야 주소가 반영됩니다. */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, 'assets/og');
const ALL = process.argv.includes('--all');
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const slugOf = (p) => p.replace(/^\//, '').replace(/\//g, '-');

const { categories, spaces } = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/spaces.json'), 'utf-8'));
const CAT = Object.fromEntries(categories.map((c) => [c.id, c]));
const TALK = ['조용히 있어도 됨', '원하면 한마디', '이야기가 중심'];

/* 만들 목록: 플레이스는 data 에서, 나머지는 sitemap 에 있는 주소의 html 에서 제목을 읽습니다 */
const jobs = [];
for (const s of spaces) {
  jobs.push({
    path: `/place/${s.id}`,
    kicker: s.kind === 'place' ? '혼자 가도 될까' : `혼자 가도 되는 ${CAT[s.cat]?.label || ''}`,
    title: s.name,
    sub: s.kind === 'place' ? `${s.area} · ${CAT[s.cat]?.label || ''} · ${TALK[s.talk] || ''}` : s.intro,
    lit: s.solo
  });
}
const KICK = [[/^\/c\//, '종류별로 고르기'], [/^\/area\//, '동네별로 찾기'], [/^\/pick\//, '상황별로 고르기'], [/^\/mood\//, '마음으로 고르기'], [/^\/magazine\//, '혼플 매거진'], [/^\/guide\//, '혼자 하는 법'], [/^\/test\/result\//, '혼자력 테스트 결과']];
const sitemap = fs.readFileSync(path.join(ROOT, 'sitemap.xml'), 'utf-8');
for (const m of sitemap.matchAll(/<loc>https?:\/\/[^/]+(\/[^<]*)<\/loc>/g)) {
  const p = m[1].replace(/\/$/, '');
  const k = KICK.find(([re]) => re.test(p));
  if (!k) continue;
  const file = path.join(ROOT, p.slice(1) + '.html');
  if (!fs.existsSync(file)) continue;
  const html = fs.readFileSync(file, 'utf-8');
  const h1 = (html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/) || [])[1] || '';
  const text = (t) => t.replace(/<br\s*\/?>/g, ' ').replace(/<\/span>\s*<span/g, '</span> <span').replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').replace(/&#39;|&apos;/g, "'").replace(/&quot;/g, '"').replace(/\s+/g, ' ').trim();
  const desc = (html.match(/<meta name="description" content="([^"]*)"/) || [])[1] || '';
  if (!h1) continue;
  jobs.push({ path: p, kicker: k[1], title: text(h1), sub: text(desc).split(/(?<=[.?!다요])\s/)[0].slice(0, 70), lit: 1 });
}

const page = (j) => {
  const len = [...j.title].length;
  const size = len <= 9 ? 104 : len <= 14 ? 88 : len <= 22 ? 72 : len <= 34 ? 60 : 50;
  const lights = [0, 1, 2, 3, 4].map((i) => `<i class="${i < j.lit ? 'on' : ''}"></i>`).join('');
  return `<!doctype html><html lang="ko"><head><meta charset="utf-8">
<link href="https://fonts.googleapis.com/css2?family=Gowun+Batang:wght@400;700&family=Noto+Sans+KR:wght@400;500;700&display=swap" rel="stylesheet">
<style>
*{margin:0;padding:0;box-sizing:border-box}
body{width:1200px;height:630px;background:#fff;color:#1c1c21;font-family:"Noto Sans KR",sans-serif;padding:64px 96px 0;display:flex;flex-direction:column;overflow:hidden}
.top{display:flex;align-items:center;justify-content:space-between}
.logo{display:flex;align-items:center;gap:18px;font-family:"Gowun Batang",serif;font-weight:700;font-size:44px}
.logo svg{width:56px;height:40px}
.kick{font-size:26px;color:#9a6512;font-weight:700}
h1{margin-top:auto;font-family:"Gowun Batang",serif;font-weight:700;font-size:${size}px;line-height:1.28;letter-spacing:-.01em;word-break:keep-all;display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical;overflow:hidden}
.sub{margin-top:22px;font-size:29px;line-height:1.45;color:#55555c;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.row{margin-top:34px;height:112px;position:relative;display:flex;align-items:flex-start;gap:118px;padding-left:118px}
.row::after{content:"";position:absolute;left:0;right:0;top:52px;height:2px;background:#1c1c21}
.row i{width:28px;height:28px;border-radius:50%;border:2px solid #8c8c94;background:#fff;margin-top:8px;position:relative}
.row i.on{border:0;width:32px;height:32px;margin-top:6px;background:#f3b640;box-shadow:0 0 0 14px rgba(243,182,64,.18),0 0 34px 18px rgba(243,182,64,.28)}
</style></head><body>
<div class="top"><div class="logo"><svg viewBox="0 0 56 40"><circle cx="18" cy="14" r="10" fill="#f3b640"/><circle cx="42" cy="17" r="7" fill="#fff" stroke="#1c1c21" stroke-width="3"/><rect x="0" y="33" width="56" height="4" fill="#1c1c21"/></svg>혼플</div><div class="kick">${esc(j.kicker)}</div></div>
<h1>${esc(j.title)}</h1>
<p class="sub">${esc(j.sub)}</p>
<div class="row">${lights}</div>
</body></html>`;
};

const todo = jobs.filter((j) => ALL || !fs.existsSync(path.join(OUT, slugOf(j.path) + '.jpg')));
if (!todo.length) { console.log(`새로 만들 그림이 없습니다 (${jobs.length}개 모두 있음). 전부 다시 만들려면 --all`); process.exit(0); }

let chromium;
try { ({ chromium } = await import('playwright')); }
catch {
  /* 전역으로 설치된 경우(NODE_PATH)도 찾아봅니다 */
  try { ({ chromium } = (await import('node:module')).createRequire(import.meta.url)('playwright')); } catch { /* 아래에서 안내 */ }
}
if (!chromium) { console.error('Playwright 가 없습니다. npm i -D playwright && npx playwright install chromium 후 다시 실행해 주세요.'); process.exit(1); }

fs.mkdirSync(OUT, { recursive: true });
const proxy = process.env.HTTPS_PROXY || process.env.https_proxy;
const browser = await chromium.launch(proxy ? { proxy: { server: proxy } } : {});
const ctx = await browser.newContext({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 1, ignoreHTTPSErrors: !!proxy });
const pg = await ctx.newPage();
let n = 0;
for (const j of todo) {
  await pg.setContent(page(j), { waitUntil: 'load' });
  await pg.evaluate(() => document.fonts.ready);
  await pg.screenshot({ path: path.join(OUT, slugOf(j.path) + '.jpg'), type: 'jpeg', quality: 86 });
  if (++n % 50 === 0) console.log(`${n} / ${todo.length}`);
}
await browser.close();
console.log(`공유 이미지 ${n}개를 만들었습니다 → assets/og/  (이어서 node tools/build.mjs 를 한 번 더 실행하세요)`);
