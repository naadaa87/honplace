/* 혼플 admin-photos.js — 관리자 ‘사진’ 탭
   지점을 고르고 → 사진을 올리거나, 위키미디어 공용에서 자유 이용 사진을 찾아 등록하거나, 주소로 등록합니다.
   올린 사진은 D1(photos 테이블)에 들어가 지점 페이지와 카드에 바로 보입니다.
   구글 지도 사진은 파일을 저장하지 않고 지점과 구글 장소를 연결만 해 둡니다(볼 때마다 구글에서 불러옴).
   인스타그램은 업체 게시물 주소를 넣으면 지점 페이지에 공식 퍼가기로 보입니다. */
(function () {
  const AP = {};
  window.HPPHOTOS = AP;
  const esc = (s) => H.esc(s);
  let root, api, post;
  let spaces = [], cats = {}, fixed = {}, summary = {}, ready = true;
  let cur = null;           // 고른 지점
  let list = [];            // 고른 지점의 올린 사진
  let q = '', onlyEmpty = false;
  let wm = { id: null, term: '', found: null };   // 위키미디어 공용 검색 결과
  let g = { key: false, ready: false, rows: {}, usage: null, caps: {} };   // 구글 지도 연결
  let gOnlyCheck = false, gFound = null, bulk = null;
  let snsList = [];
  const G_LABEL = { ok: '확인함', auto: '자동 연결', check: '확인 필요', none: '못 찾음', off: '쓰지 않음' };
  const G_SHOWN = (st) => st === 'ok' || st === 'auto';
  const gLink = (pid) => 'https://www.google.com/maps/place/?q=place_id:' + encodeURIComponent(pid);
  const gq = (s) => s.mapq || `${s.name} ${s.area}`;

  AP.mount = async (el, apiFn, postFn) => {
    root = el; api = apiFn; post = postFn;
    root.innerHTML = '<div class="sk">불러오는 중</div>';
    const [sp, ph, sm, gg] = await Promise.all([
      H.loadSpaces(),
      fetch('/data/photos.json', { cache: 'no-cache' }).then((r) => r.json()).catch(() => ({ photos: {} })),
      api('what=photo-summary').catch(() => ({ ready: false, spaces: [] })),
      api('what=google').catch(() => ({ key: false, ready: false, rows: [] }))
    ]);
    g = { key: !!gg.key, ready: !!gg.ready, usage: gg.usage || null, caps: gg.caps || {}, rows: Object.fromEntries((gg.rows || []).map((r) => [r.space_id, r])) };
    spaces = sp.spaces; sp.categories.forEach((c) => (cats[c.id] = c.label));
    fixed = ph.photos || {};
    ready = sm.ready !== false;
    summary = Object.fromEntries((sm.spaces || []).map((x) => [x.space_id, x]));
    const want = new URLSearchParams(location.hash.split('?')[1] || '').get('space');
    cur = spaces.find((s) => s.id === want) || null;
    paint();
    if (cur) pick(cur.id);
  };

  const countOf = (id) => (fixed[id] || []).length + ((summary[id]?.n || 0) - (summary[id]?.hidden || 0));

  function paint() {
    const withPhoto = spaces.filter((s) => countOf(s.id) > 0).length;
    const uploaded = Object.values(summary).reduce((a, x) => a + x.n, 0);
    const byHost = Object.values(summary).reduce((a, x) => a + (x.host || 0), 0);
    const places = spaces.filter((s) => s.kind === 'place');
    const gCount = (st) => places.filter((s) => g.rows[s.id]?.status === st).length;
    const gShown = gCount('ok') + gCount('auto');
    const unmatched = places.filter((s) => !g.rows[s.id]).length;
    const t = g.usage?.today || {}, m = g.usage?.month || {}, c = g.caps || {};
    root.innerHTML = `
      <div class="apx">
        ${ready ? '' : `<div class="ad-err">사진 테이블이 아직 없습니다. Cloudflare → D1 → honplace-db → Console 에서 <code>migrations/004-photos.sql</code> 내용을 실행해 주세요. 실행하기 전에는 사진을 올릴 수 없습니다.</div>`}
        <div class="ad-tiles apx-tiles">
          <div class="ad-tile"><small>사진이 있는 지점</small><b>${withPhoto}</b><span>전체 ${spaces.length}곳 중</span></div>
          <div class="ad-tile"><small>사진이 없는 지점</small><b>${spaces.length - withPhoto}</b><span>아래에서 골라 채워 주세요</span></div>
          <div class="ad-tile"><small>올린 사진</small><b>${uploaded}</b><span>호스트가 올린 것 ${byHost}장</span></div>
          <div class="ad-tile"><small>구글 지도 사진</small><b>${g.key ? gShown : '꺼짐'}</b><span>${g.key ? `확인 필요 ${gCount('check')}곳 · 못 찾음 ${gCount('none')}곳` : 'API 키를 넣으면 켜집니다'}</span></div>
        </div>
        <div class="apx-bulk">
          <h4>구글 지도 사진</h4>
          ${!g.key ? `<p class="muted small">꺼져 있습니다. Cloudflare Pages → 설정 → 환경 변수에 <code>GOOGLE_MAPS_KEY</code>(구글 클라우드에서 Places API (New)를 켠 API 키)를 넣고 다시 배포하면 켜집니다. 순서는 README 의 ‘구글 지도 사진’ 항목에 있습니다.</p>`
            : !g.ready ? `<div class="ad-err">구글 연결 기록 테이블이 없습니다. Cloudflare → D1 → honplace-db → Console 에서 <code>migrations/005-google-sns.sql</code> 내용을 실행해 주세요.</div>`
            : `<p class="apx-guse">오늘 구글 요청: 사진 ${t.photo || 0} / ${c.photo}장 · 사진 목록 ${t.details || 0} / ${c.details}회 · 장소 찾기 ${t.search || 0} / ${c.search}회<br>이번 달 사진 ${m.photo || 0}장 (구글 무료 구간은 사진 월 1,000장, 넘으면 1,000장당 7달러). 하루 한도를 넘으면 그날은 구글 사진 없이 보입니다.</p>
          <div class="row">
            <button type="button" class="btn sm" data-gbulk ${unmatched ? '' : 'disabled'}>아직 연결 안 된 지점 모두 찾기 (${unmatched}곳)</button>
            <label class="apx-chk"><input type="checkbox" data-gcheck${gOnlyCheck ? ' checked' : ''}> 구글 연결을 확인할 곳만 보기</label>
          </div>
          <div data-gbulk-out></div>`}
        </div>
        <p class="muted small apx-rule">직접 찍은 사진, 가게에서 받은 사진, 자유 이용이 허락된 사진(위키미디어 공용·공공누리)만 파일로 올려 주세요. 네이버 지도·블로그·인스타그램 사진은 파일로 가져다 쓸 수 없습니다. 구글 지도 사진은 연결만 해 두면 구글에서 불러와 보여 주고, 인스타그램은 업체 게시물 주소를 넣으면 공식 퍼가기로 보여 줍니다.</p>
        <div class="apx-cols">
          <div class="apx-list">
            <input type="search" data-q placeholder="지점 이름이나 동네" value="${esc(q)}" aria-label="지점 찾기">
            <label class="apx-chk"><input type="checkbox" data-empty${onlyEmpty ? ' checked' : ''}> 사진이 없는 곳만</label>
            <div class="apx-items" data-items></div>
          </div>
          <div class="apx-panel" data-panel><div class="empty"><b>지점을 골라 주세요</b>왼쪽에서 지점을 누르면 사진을 보고 올릴 수 있습니다.</div></div>
        </div>
      </div>`;
    paintItems();
    H.qs('[data-q]', root).addEventListener('input', (e) => { q = e.target.value.trim(); paintItems(); });
    H.qs('[data-empty]', root).addEventListener('change', (e) => { onlyEmpty = e.target.checked; paintItems(); });
    H.qs('[data-items]', root).addEventListener('click', (e) => { const b = e.target.closest('[data-id]'); if (b) pick(b.dataset.id); });
    const gc = H.qs('[data-gcheck]', root);
    if (gc) gc.addEventListener('change', (e) => { gOnlyCheck = e.target.checked; paintItems(); });
    const gb = H.qs('[data-gbulk]', root);
    if (gb) gb.addEventListener('click', runBulk);
    if (bulk) paintBulk();
  }

  /* ── 구글 지도: 아직 연결 안 된 지점을 차례로 찾기 ──
     찾은 이름·주소는 이 화면에서 확인용으로만 보여 주고 저장하지 않습니다(구글 약관). */
  async function runBulk() {
    if (bulk && bulk.running) { bulk.stop = true; return; }
    const todo = spaces.filter((s) => s.kind === 'place' && !g.rows[s.id]);
    if (!todo.length) return;
    if (!confirm(`${todo.length}곳을 구글 지도에서 찾습니다. 장소 찾기 요청이 ${todo.length}회 쓰입니다(구글 무료 구간: 월 5,000회). 찾는 동안 이 화면을 닫지 마세요.`)) return;
    bulk = { running: true, stop: false, done: 0, total: todo.length, items: [], error: '' };
    paintBulk();
    for (const s of todo) {
      if (bulk.stop) break;
      try {
        const r = await post({ action: 'g-auto', space_id: s.id, name: s.name, q: gq(s) });
        g.rows[s.id] = { space_id: s.id, place_id: r.top ? r.top.place_id : null, status: r.status, link: r.link };
        bulk.items.unshift({ s, top: r.top, status: r.status, link: r.link });
      } catch (err) { bulk.error = err.message; break; }
      bulk.done++;
      paintBulk();
    }
    bulk.running = false;
    paint();
  }
  function paintBulk() {
    const out = H.qs('[data-gbulk-out]', root); if (!out || !bulk) return;
    const btn = H.qs('[data-gbulk]', root);
    if (btn && bulk.running) { btn.disabled = false; btn.textContent = `멈추기 (${bulk.done} / ${bulk.total})`; }
    const bad = bulk.items.filter((x) => x.status !== 'auto').length;
    out.innerHTML = `
      <p class="muted small">${bulk.running ? '찾는 중…' : '끝났습니다.'} ${bulk.done}곳 찾음 · 자동 연결 ${bulk.done - bad}곳 · 확인할 곳 ${bad}곳${bulk.error ? ` · <span class="form-err">${esc(bulk.error)}</span>` : ''}</p>
      <ul class="apx-gres">${bulk.items.slice(0, 80).map((x) => `
        <li><span><b>${esc(x.s.name)}</b><small>${x.top ? `구글: ${esc(x.top.name)} · ${esc(x.top.addr)}` : '구글 지도에서 찾지 못했습니다'}</small></span>
          <span class="acts"><span class="st ${x.status}"><i></i>${G_LABEL[x.status]}</span>${x.link ? `<a href="${esc(x.link)}" target="_blank" rel="noopener">구글 지도에서 확인</a>` : ''}<button type="button" class="linkbtn" data-id="${esc(x.s.id)}">열기</button></span></li>`).join('')}</ul>`;
    out.onclick = (e) => { const b = e.target.closest('[data-id]'); if (b) pick(b.dataset.id); };
  }

  function paintItems() {
    const el = H.qs('[data-items]', root);
    let r = spaces.slice();
    if (q) { const k = q.toLowerCase(); r = r.filter((s) => (s.name + ' ' + s.area).toLowerCase().includes(k)); }
    if (onlyEmpty) r = r.filter((s) => !countOf(s.id));
    if (gOnlyCheck) r = r.filter((s) => s.kind === 'place' && ['check', 'none'].includes(g.rows[s.id]?.status));
    r.sort((a, b) => (a.kind === b.kind ? 0 : a.kind === 'place' ? -1 : 1) || a.name.localeCompare(b.name, 'ko'));
    el.innerHTML = r.length ? r.map((s) => {
      const n = countOf(s.id);
      const gs = g.key && g.rows[s.id] ? g.rows[s.id].status : '';
      return `<button type="button" class="apx-it${cur && cur.id === s.id ? ' on' : ''}" data-id="${esc(s.id)}"><span><b>${esc(s.name)}</b><small>${esc(cats[s.cat] || '')} · ${esc(s.area)}${gs ? `<span class="g"> · 구글 ${G_LABEL[gs]}</span>` : ''}</small></span><em class="${n ? 'has' : ''}">${n ? n + '장' : '없음'}</em></button>`;
    }).join('') : '<p class="muted small" style="padding:12px 4px">맞는 지점이 없습니다.</p>';
  }

  async function pick(id) {
    cur = spaces.find((s) => s.id === id); if (!cur) return;
    H.qsa('.apx-it', root).forEach((b) => b.classList.toggle('on', b.dataset.id === id));
    const panel = H.qs('[data-panel]', root);
    panel.innerHTML = '<div class="sk">불러오는 중</div>';
    const [ph, sn] = await Promise.all([
      api('what=photos&space=' + encodeURIComponent(id)).catch(() => ({ photos: [] })),
      api('what=sns&space=' + encodeURIComponent(id)).catch(() => ({ posts: [] }))
    ]);
    list = ph.photos || []; snsList = sn.posts || []; gFound = null;
    paintPanel();
    if (window.innerWidth < 900) panel.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  const fig = (p, i, isFixed) => `
    <figure class="apx-ph${p.hidden ? ' hid' : ''}" ${isFixed ? '' : `data-ph="${esc(p.id)}"`}>
      <img src="${esc(p.thumb || p.src)}" alt="" loading="lazy" referrerpolicy="no-referrer">
      <figcaption>
        <span class="apx-meta">${isFixed ? '<i class="tag">고정</i>' : p.by === 'host' ? '<i class="tag kind">호스트</i>' : ''}${p.hidden ? '<i class="tag">숨김</i>' : ''}${i === 0 && !p.hidden ? '<i class="tag kind">대표</i>' : ''}</span>
        <span class="apx-cr">${esc(p.credit || '출처 표기 없음')}${p.license ? ` (${esc(p.license)})` : ''}</span>
        ${isFixed ? '' : `<span class="apx-act">
          ${i === 0 || p.hidden ? '' : '<button type="button" class="linkbtn" data-cover>대표로</button>'}
          <button type="button" class="linkbtn" data-hide>${p.hidden ? '다시 보이기' : '숨기기'}</button>
          <button type="button" class="linkbtn" data-del>지우기</button>
        </span>`}
      </figcaption>
    </figure>`;

  function paintPanel() {
    const panel = H.qs('[data-panel]', root);
    const fx = fixed[cur.id] || [];
    const urlKind = list.filter((p) => p.kind === 'url' && !p.hidden);
    panel.innerHTML = `
      <div class="apx-h">
        <div><h3>${esc(cur.name)}</h3><p class="muted small">${esc(cats[cur.cat] || '')} · ${esc(cur.area)}${cur.addr ? ' · ' + esc(cur.addr) : ''}</p></div>
        <a class="btn ghost sm" href="/place/${encodeURIComponent(cur.id)}" target="_blank" rel="noopener">지점 페이지</a>
      </div>

      <h4>지금 보이는 사진 <small>${list.filter((p) => !p.hidden).length + fx.length}장</small></h4>
      ${list.length || fx.length ? `<div class="apx-grid">${list.map((p, i) => fig(p, i, false)).join('')}${fx.map((p, i) => fig(p, list.length ? 1 : i, true)).join('')}</div>` : '<p class="muted small">아직 사진이 없습니다. 아래 세 가지 방법 중 하나로 등록해 주세요.</p>'}
      ${fx.length ? '<p class="muted small">‘고정’ 사진은 <code>data/photos.json</code> 에 적힌 것이라 여기서는 지울 수 없습니다(플레이스 데이터와 함께 관리).</p>' : ''}

      ${gBox()}
      ${snsBox()}

      <details class="apx-box"${list.length ? '' : ' open'}>
        <summary>사진 파일 올리기</summary>
        <form data-up>
          <input type="file" name="files" accept="image/jpeg,image/png,image/webp,image/*" multiple required>
          <div class="apx-row">
            <label>사진 설명 <small>선택</small><input type="text" name="alt" maxlength="80" placeholder="예: 카운터 자리"></label>
            <label>출처 표기<input type="text" name="credit" maxlength="60" value="혼플" placeholder="찍은 사람이나 제공처"></label>
          </div>
          <label class="apx-chk"><input type="checkbox" name="rights" required> 직접 찍었거나, 가게에서 받았거나, 사용할 권리가 있는 사진입니다</label>
          <div class="apx-sub"><button class="btn sm" type="submit">올리기</button><span class="muted small" data-up-msg>긴 변 1600px 로 줄여서 올립니다. 한 번에 여러 장을 고를 수 있습니다.</span></div>
        </form>
      </details>

      <details class="apx-box">
        <summary>위키미디어 공용에서 찾기 <small>공공장소·미술관·공원 등 자유 이용 사진</small></summary>
        <form data-wm>
          <div class="apx-sub"><input type="search" name="q" value="${esc(cur.mapq || cur.name)}" placeholder="한글 이름이나 영문 이름" aria-label="검색어"><button class="btn sm" type="submit">찾기</button></div>
          <p class="muted small">한글 이름으로 안 나오면 영문 이름으로 찾아보세요(예: Deoksugung, Seoul Forest). 누르면 사진·작성자·라이선스가 함께 등록되고, 지점 페이지에 출처가 표시됩니다.</p>
        </form>
        <div class="apx-wm" data-wm-out></div>
      </details>

      <details class="apx-box">
        <summary>사진 주소로 등록 <small>공공누리 등 다른 곳의 자유 이용 사진</small></summary>
        <form data-url>
          <label>사진 주소<input type="url" name="url" placeholder="https://…" required></label>
          <label>작은 그림 주소 <small>선택</small><input type="url" name="thumb_url" placeholder="https://…"></label>
          <div class="apx-row">
            <label>사진 설명 <small>선택</small><input type="text" name="alt" maxlength="80"></label>
            <label>출처 표기<input type="text" name="credit" maxlength="60" placeholder="예: 한국관광공사" required></label>
          </div>
          <div class="apx-row">
            <label>라이선스<input type="text" name="license" maxlength="40" placeholder="예: 공공누리 1유형, CC BY 4.0"></label>
            <label>출처 페이지 <small>선택</small><input type="url" name="source" placeholder="https://…"></label>
          </div>
          <div class="apx-sub"><button class="btn sm" type="submit">등록</button></div>
        </form>
      </details>

      ${urlKind.length ? `<p class="apx-json"><button type="button" class="btn ghost sm" data-json>photos.json 조각 복사</button><span class="muted small">주소로 등록한 사진을 <code>data/photos.json</code> 에 붙여 넣고 빌드하면 검색엔진과 공유 미리보기에도 쓰입니다.</span></p>` : ''}`;
    bindPanel(panel);
  }

  function gBox() {
    const row = g.rows[cur.id];
    const st = row ? row.status : '';
    const explain = {
      '': '아직 찾지 않았습니다. 지점 페이지가 처음 열릴 때 자동으로 찾거나, 아래에서 직접 찾을 수 있습니다.',
      ok: '확인한 장소입니다. 지점 페이지에 구글 지도 사진이 보입니다.',
      auto: '이름이 맞아 자동으로 연결했고, 지점 페이지에 사진이 보입니다. 구글 지도에서 같은 곳인지 보고 맞으면 ‘맞는 곳입니다’를 눌러 주세요.',
      check: '찾은 장소의 이름이 달라 사진을 보여 주지 않고 있습니다. 구글 지도에서 확인해 맞으면 ‘맞는 곳입니다’를, 다르면 아래에서 다시 찾아 주세요.',
      none: '구글 지도에서 찾지 못했습니다. 검색어를 바꿔 다시 찾아 주세요.',
      off: '구글 사진을 쓰지 않도록 꺼 두었습니다.'
    }[st];
    let inner;
    if (cur.kind !== 'place') inner = '<p class="muted small">유형 항목은 특정 가게가 아니라 구글 사진을 쓰지 않습니다.</p>';
    else if (!g.key) inner = '<p class="muted small">꺼져 있습니다. 위의 ‘구글 지도 사진’ 안내를 봐 주세요.</p>';
    else if (!g.ready) inner = '<p class="muted small"><code>migrations/005-google-sns.sql</code> 을 먼저 실행해 주세요.</p>';
    else inner = `<div class="apx-g">
        <div><span class="st ${st || 'none'}"><i></i>${st ? G_LABEL[st] : '연결 전'}</span>${row?.place_id ? ` <a class="small" href="${esc(gLink(row.place_id))}" target="_blank" rel="noopener">구글 지도에서 확인</a>` : ''}</div>
        <p class="muted small" style="margin:0">${explain}</p>
        ${row ? `<div class="apx-sub">
          ${row.place_id && st !== 'ok' && st !== 'off' ? '<button type="button" class="btn sm" data-gst="ok">맞는 곳입니다</button>' : ''}
          ${row.place_id && st === 'off' ? '<button type="button" class="btn sm" data-gst="ok">다시 켜기</button>' : ''}
          ${row.place_id && st !== 'off' ? '<button type="button" class="btn ghost sm" data-gst="off">구글 사진 끄기</button>' : ''}
          <button type="button" class="linkbtn" data-gclear>연결 지우기</button>
        </div>` : ''}
        <form data-gsearch class="apx-sub"><input type="search" name="q" value="${esc(gq(cur))}" aria-label="구글 지도 검색어"><button class="btn sm" type="submit">구글 지도에서 찾기</button></form>
        <ul class="apx-gres" data-gres>${gFound ? gResults() : ''}</ul>
        ${G_SHOWN(st) ? '<div class="apx-sub"><button type="button" class="btn ghost sm" data-gpreview>사진 미리 보기</button><span class="muted small">사진 장수만큼 구글 사진 요청이 쓰입니다</span></div><div data-gprev></div>' : ''}
      </div>`;
    return `<details class="apx-box" open>
        <summary>구글 지도 사진 <small>파일을 저장하지 않고, 볼 때마다 구글에서 불러옵니다</small></summary>
        ${inner}
      </details>`;
  }
  const gResults = () => (gFound.length ? gFound.map((c) => `
    <li><span><b>${esc(c.name)}</b><small>${esc(c.addr)}</small></span>
      <span class="acts"><a href="${esc(gLink(c.place_id))}" target="_blank" rel="noopener">구글 지도에서 보기</a><button type="button" class="btn sm" data-gset="${esc(c.place_id)}">이곳으로 연결</button></span></li>`).join('')
    : '<li><span class="muted small">찾지 못했습니다. 동네 이름을 넣거나 다르게 적어 보세요.</span></li>');

  function snsBox() {
    const ig = cur.site && /instagram\.com/.test(cur.site) ? cur.site : '';
    return `<details class="apx-box"${snsList.length ? ' open' : ''}>
        <summary>인스타그램 게시물 넣기 <small>업체가 올린 게시물을 공식 퍼가기로 보여 줍니다 · ${snsList.length} / 6개</small></summary>
        ${cur.kind !== 'place' ? '<p class="muted small">유형 항목에는 넣지 않습니다.</p>' : `
        <p class="muted small">업체 인스타그램 게시물의 … 메뉴 → 링크 복사로 받은 주소를 넣으면, 지점 페이지 ‘업체 인스타그램’에 그 게시물이 그대로 보입니다. 사진 파일은 저장하지 않습니다.${ig ? ` <a href="${esc(ig)}" target="_blank" rel="noopener">이 지점의 인스타그램 열기</a>` : ''}</p>
        <form data-snsf class="apx-sub"><input type="url" name="url" placeholder="https://www.instagram.com/p/…" aria-label="인스타그램 게시물 주소" required><button class="btn sm" type="submit">넣기</button></form>
        ${snsList.length ? `<ul class="sns-list">${snsList.map((p) => `
          <li data-sn="${esc(p.id)}"><a href="${esc(p.url)}" target="_blank" rel="noopener">${esc(p.url.replace('https://www.', ''))}</a>
            ${p.by === 'host' ? '<i class="tag kind">호스트</i>' : ''}${p.hidden ? '<i class="tag">숨김</i>' : ''}
            <button type="button" class="linkbtn" data-sn-hide>${p.hidden ? '다시 보이기' : '숨기기'}</button>
            <button type="button" class="linkbtn" data-sn-del>빼기</button></li>`).join('')}</ul>` : ''}`}
      </details>`;
  }

  const refreshCount = () => {
    summary[cur.id] = { space_id: cur.id, n: list.length, hidden: list.filter((p) => p.hidden).length, host: list.filter((p) => p.by === 'host').length };
    try { sessionStorage.removeItem('hp_covers'); } catch { /* */ }
    paintItems();
  };
  const add = async (body) => {
    const r = await post(Object.assign({ action: 'photo-add', space_id: cur.id }, body));
    if (r && r.photo) list.push(r.photo);
    return r;
  };

  function bindPanel(panel) {
    /* 지금 보이는 사진: 대표·숨김·삭제
       (panel 은 다시 그릴 때마다 같은 요소라, 겹쳐 붙지 않게 onclick 으로 하나만 둡니다) */
    panel.onclick = async (e) => {
      try {
        const gst = e.target.closest('[data-gst]'), gset = e.target.closest('[data-gset]');
        if (gst) {
          await post({ action: 'g-status', space_id: cur.id, status: gst.dataset.gst });
          g.rows[cur.id].status = gst.dataset.gst;
          H.toast(gst.dataset.gst === 'off' ? '구글 사진을 껐습니다' : '구글 사진을 보여 줍니다'); paintPanel(); paintItems(); return;
        }
        if (gset) {
          const r = await post({ action: 'g-set', space_id: cur.id, place_id: gset.dataset.gset });
          g.rows[cur.id] = { space_id: cur.id, place_id: gset.dataset.gset, status: 'ok', link: r.link };
          gFound = null; H.toast('연결했습니다. 지점 페이지에 구글 지도 사진이 보입니다'); paintPanel(); paintItems(); return;
        }
        if (e.target.closest('[data-gclear]')) {
          if (!confirm('구글 지도 연결을 지웁니다. 지점 페이지가 다시 열리면 자동으로 다시 찾습니다.')) return;
          await post({ action: 'g-clear', space_id: cur.id });
          delete g.rows[cur.id]; H.toast('연결을 지웠습니다'); paintPanel(); paintItems(); return;
        }
        if (e.target.closest('[data-gpreview]')) {
          const box = H.qs('[data-gprev]', panel);
          box.innerHTML = '<p class="muted small">불러오는 중…</p>';
          const j = await fetch('/api/space/' + encodeURIComponent(cur.id) + '/gphotos').then((r) => r.json());
          box.innerHTML = (j.photos || []).length ? `<div class="apx-grid">${j.photos.map((p) => `<figure class="apx-ph"><img src="${esc(p.src)}" alt="" loading="lazy"><figcaption><span class="apx-cr">${esc(p.credit || '구글 지도 사용자')} · Google 지도</span></figcaption></figure>`).join('')}</div>`
            : `<p class="muted small">${j.capped ? '오늘 구글 요청 한도를 다 써서 불러오지 않았습니다.' : '구글 지도에 사진이 없거나 불러오지 못했습니다.'}</p>`;
          return;
        }
        const sn = e.target.closest('[data-sn]');
        if (sn) {
          const id = sn.dataset.sn, p = snsList.find((x) => x.id === id);
          if (e.target.closest('[data-sn-hide]')) { await post({ action: 'sns-hide', id, hidden: !p.hidden }); p.hidden = !p.hidden; H.toast(p.hidden ? '숨겼습니다' : '다시 보이게 했습니다'); }
          else if (e.target.closest('[data-sn-del]')) { if (!confirm('이 게시물을 뺍니다.')) return; await post({ action: 'sns-delete', id }); snsList = snsList.filter((x) => x.id !== id); H.toast('뺐습니다'); }
          else return;
          paintPanel(); return;
        }
      } catch (err) { H.toast(err.message); return; }
      const f = e.target.closest('[data-ph]'); if (!f) return;
      const id = f.dataset.ph;
      try {
        if (e.target.closest('[data-cover]')) {
          await post({ action: 'photo-cover', id });
          const p = list.find((x) => x.id === id); list = [p, ...list.filter((x) => x.id !== id)];
          H.toast('대표 사진으로 바꿨습니다');
        } else if (e.target.closest('[data-hide]')) {
          const p = list.find((x) => x.id === id);
          await post({ action: 'photo-hide', id, hidden: !p.hidden }); p.hidden = !p.hidden;
          H.toast(p.hidden ? '숨겼습니다' : '다시 보이게 했습니다');
        } else if (e.target.closest('[data-del]')) {
          if (!confirm('이 사진을 지웁니다. 되돌릴 수 없습니다.')) return;
          await post({ action: 'photo-delete', id }); list = list.filter((x) => x.id !== id);
          H.toast('지웠습니다');
        } else return;
        refreshCount(); paintPanel();
      } catch (err) { H.toast(err.message); }
    };

    /* 구글 지도에서 찾기 */
    const gs = H.qs('[data-gsearch]', panel);
    if (gs) gs.addEventListener('submit', async (e) => {
      e.preventDefault();
      const out = H.qs('[data-gres]', panel), btn = gs.querySelector('button');
      btn.disabled = true; out.innerHTML = '<li><span class="muted small">찾는 중…</span></li>';
      try { gFound = (await post({ action: 'g-search', q: gs.q.value.trim() })).found || []; out.innerHTML = gResults(); }
      catch (err) { out.innerHTML = `<li><span class="form-err">${esc(err.message)}</span></li>`; }
      btn.disabled = false;
    });

    /* 인스타그램 게시물 넣기 */
    const sf = H.qs('[data-snsf]', panel);
    if (sf) sf.addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        const r = await post({ action: 'sns-add', space_id: cur.id, url: sf.url.value.trim() });
        snsList.push(r.post); H.toast('넣었습니다. 지점 페이지에 1분 안에 보입니다'); paintPanel();
      } catch (err) { H.toast(err.message); }
    });

    /* 파일 올리기 */
    const up = H.qs('[data-up]', panel);
    up.addEventListener('submit', async (e) => {
      e.preventDefault();
      const msg = H.qs('[data-up-msg]', up), btn = up.querySelector('button[type="submit"]');
      const files = [...up.files.files];
      if (!files.length) return;
      btn.disabled = true;
      let ok = 0; const fails = [];
      for (let i = 0; i < files.length; i++) {
        msg.textContent = `${i + 1} / ${files.length} 올리는 중…`;
        try {
          const img = await H.shrinkImage(files[i]);
          await add({ kind: 'upload', ...img, alt: up.alt.value.trim(), credit: up.credit.value.trim() || '혼플' });
          ok++;
        } catch (err) { fails.push(`${files[i].name}: ${err.message}`); }
      }
      btn.disabled = false;
      refreshCount(); paintPanel();
      H.toast(ok ? `${ok}장 올렸습니다${fails.length ? ` · ${fails.length}장 실패` : ''}` : '올리지 못했습니다');
      if (fails.length) H.qs('[data-up-msg]', panel).textContent = fails.join(' / ');
    });

    /* 주소로 등록 */
    const uf = H.qs('[data-url]', panel);
    uf.addEventListener('submit', async (e) => {
      e.preventDefault();
      const v = Object.fromEntries(new FormData(uf).entries());
      try { await add({ kind: 'url', ...v }); refreshCount(); paintPanel(); H.toast('등록했습니다'); }
      catch (err) { H.toast(err.message); }
    });

    /* 위키미디어 공용 */
    const wf = H.qs('[data-wm]', panel), out = H.qs('[data-wm-out]', panel);
    const paintWm = () => {
      const found = wm.found || [];
      const have = new Set(list.map((p) => p.source));
      out.innerHTML = found.length ? `<div class="apx-grid">${found.map((c, i) => `
        <figure class="apx-ph" data-c="${i}">
          <a href="${esc(c.page)}" target="_blank" rel="noopener" title="위키미디어 공용에서 보기"><img src="${esc(c.thumb)}" alt="" loading="lazy" referrerpolicy="no-referrer"></a>
          <figcaption>
            <span class="apx-cr"><b>${esc(c.license || '라이선스 확인 필요')}</b> · ${esc(c.artist || '작성자 미상')}</span>
            <span class="apx-cr muted">${esc(c.name)} · ${c.w}×${c.h}</span>
            <span class="apx-act">${have.has(c.page) ? '<span class="muted">등록됨</span>' : c.license ? '<button type="button" class="btn sm" data-reg>이 사진 등록</button>' : '<span class="muted">라이선스 정보가 없어 등록할 수 없습니다</span>'}</span>
          </figcaption>
        </figure>`).join('')}</div>` : '<p class="muted small">찾지 못했습니다. 영문 이름이나 다른 표기로 다시 찾아보세요.</p>';
    };
    if (wm.id === cur.id && wm.found) { wf.closest('details').open = true; wf.q.value = wm.term; paintWm(); }
    wf.addEventListener('submit', async (e) => {
      e.preventDefault();
      const term = wf.q.value.trim(); if (!term) return;
      out.innerHTML = '<p class="muted small">찾는 중…</p>';
      try { wm = { id: cur.id, term, found: await searchCommons(term) }; paintWm(); }
      catch { out.innerHTML = '<p class="form-err">위키미디어 공용에 연결하지 못했습니다. 잠시 뒤 다시 시도해 주세요.</p>'; }
    });
    out.addEventListener('click', async (ev) => {
      const b = ev.target.closest('[data-reg]'); if (!b) return;
      const c = wm.found[+b.closest('[data-c]').dataset.c];
      b.disabled = true;
      try {
        await add({ kind: 'url', url: c.src, thumb_url: c.thumb, alt: cur.name, credit: (c.artist ? c.artist + ' / ' : '') + '위키미디어 공용', license: c.license, source: c.page, w: c.w, h: c.h });
        refreshCount(); paintPanel();
        H.toast('등록했습니다. 지점 페이지에 출처와 함께 표시됩니다');
      } catch (err) { b.disabled = false; H.toast(err.message); }
    });

    const jb = H.qs('[data-json]', panel);
    if (jb) jb.onclick = () => {
      const arr = list.filter((p) => p.kind === 'url' && !p.hidden).map((p) => ({ src: p.src, thumb: p.thumb, alt: p.alt || cur.name, credit: p.credit, ...(p.license ? { license: p.license } : {}), ...(p.source ? { source: p.source } : {}) }));
      const text = `"${cur.id}": ${JSON.stringify(arr, null, 2)},`;
      navigator.clipboard.writeText(text).then(() => H.toast('복사했습니다. data/photos.json 의 "photos" 안에 붙여 넣으세요')).catch(() => H.toast('복사하지 못했습니다'));
    };
  }

  /* ── 위키미디어 공용 검색 ──
     공용에는 자유 이용이 허락된 파일만 올라옵니다. 작성자와 라이선스를 함께 받아 출처로 표기합니다. */
  const plain = (html) => (new DOMParser().parseFromString(String(html || ''), 'text/html').body.textContent || '').replace(/\s+/g, ' ').trim();
  async function searchCommons(term) {
    const u = 'https://commons.wikimedia.org/w/api.php?' + new URLSearchParams({
      action: 'query', format: 'json', origin: '*',
      generator: 'search', gsrnamespace: '6', gsrsearch: term + ' filetype:bitmap', gsrlimit: '24',
      prop: 'imageinfo', iiprop: 'url|size|mime|extmetadata', iiurlwidth: '500',
      iiextmetadatafilter: 'LicenseShortName|Artist|ImageDescription'
    });
    const j = await fetch(u).then((r) => { if (!r.ok) throw new Error('commons'); return r.json(); });
    return Object.values((j.query && j.query.pages) || {})
      .sort((a, b) => (a.index || 0) - (b.index || 0))
      .map((p) => {
        const ii = p.imageinfo && p.imageinfo[0]; if (!ii) return null;
        if (!/^image\/(jpeg|png|webp)$/.test(ii.mime || '')) return null;
        if (Math.max(ii.width || 0, ii.height || 0) < 900) return null;
        const m = ii.extmetadata || {};
        const name = String(p.title || '').replace(/^File:/, '');
        const fp = 'https://commons.wikimedia.org/wiki/Special:FilePath/' + encodeURIComponent(name.replace(/ /g, '_'));
        const sc = Math.min(1, 960 / (ii.width || 960));
        return {
          name, page: ii.descriptionurl,
          thumb: ii.thumburl || fp + '?width=500',
          src: fp + '?width=960',
          w: Math.round((ii.width || 0) * sc), h: Math.round((ii.height || 0) * sc),
          license: plain(m.LicenseShortName && m.LicenseShortName.value).slice(0, 40),
          artist: plain(m.Artist && m.Artist.value).slice(0, 40)
        };
      }).filter(Boolean);
  }
  AP._searchCommons = searchCommons;
})();
