/* 혼플 spaces.js */
(async function () {
  const { categories, spaces } = await H.loadSpaces();
  const moods = await H.loadMoods();
  const url = new URL(location.href);
  const state = {
    mood: url.searchParams.get('mood') || '',
    cat: url.searchParams.get('cat') || '',
    talk: url.searchParams.get('talk') || '',   // '', '0', '1', '2', '12'
    time: url.searchParams.get('time') || '',
    q: url.searchParams.get('q') || '',
    saved: url.searchParams.get('saved') || ''
  };
  /* 공유받은 목록: /spaces?list=id1,id2 … 로 들어오면 그 곳들만 보여 줍니다 */
  const known = new Set(spaces.map((s) => s.id));
  const shared = (url.searchParams.get('list') || '').split(',').map((x) => x.trim()).filter((x) => known.has(x)).slice(0, 60);
  /* 플레이스 페이지에서 '가고 싶어요'로 저장한 곳 (이 기기에만 있음) */
  let saved = [];
  try { saved = JSON.parse(localStorage.getItem('hp_liked') || '[]'); } catch { saved = []; }
  const savedRow = H.qs('[data-f-saved]');
  const paintSavedRow = () => {
    if (!savedRow || !(saved.length || state.saved)) return;
    savedRow.classList.remove('hide');
    H.qs('[data-saved-n]', savedRow).textContent = saved.length;
  };
  paintSavedRow();

  /* 저장한 곳 공유 · 공유받은 목록 안내 */
  const shareBox = H.qs('[data-listshare]');
  function paintShare() {
    if (!shareBox) return;
    if (shared.length) {
      const fresh = shared.filter((x) => !saved.includes(x));
      shareBox.innerHTML = `<p><b>공유받은 목록 ${shared.length}곳</b>누군가 혼자 가기 좋았던 곳을 골라 보냈습니다.</p>
        <div class="ls-b">${fresh.length ? `<button type="button" class="btn sm" data-ls-keep>내 ‘가고 싶어요’에 담기</button>` : '<span class="small muted">모두 내 목록에 담겨 있어요</span>'}<a class="btn ghost sm" href="/spaces">전체 목록 보기</a></div>`;
      shareBox.classList.remove('hide');
    } else if (state.saved && saved.length) {
      shareBox.innerHTML = `<p><b>저장한 곳 ${saved.length}곳</b>이 목록을 링크 하나로 보낼 수 있습니다. 받는 사람은 가입 없이 바로 볼 수 있어요.</p>
        <div class="ls-b"><button type="button" class="btn sm" data-ls-share>목록 링크 보내기</button></div>`;
      shareBox.classList.remove('hide');
    } else { shareBox.classList.add('hide'); shareBox.innerHTML = ''; }
  }
  shareBox?.addEventListener('click', async (e) => {
    if (e.target.closest('[data-ls-share]')) {
      const link = location.origin + '/spaces?list=' + saved.slice(0, 60).join(',');
      H.track('share', 'saved-list');
      if (navigator.share) { try { await navigator.share({ title: '혼자 가기 좋은 곳 — 혼플', text: `혼자 가려고 담아 둔 곳 ${saved.length}곳`, url: link }); } catch { /* 취소 */ } return; }
      try { await navigator.clipboard.writeText(link); H.toast('목록 링크를 복사했습니다'); } catch { prompt('아래 주소를 복사해 주세요', link); }
    }
    if (e.target.closest('[data-ls-keep]')) {
      saved = [...new Set([...saved, ...shared])];
      try { localStorage.setItem('hp_liked', JSON.stringify(saved)); } catch { /* */ }
      H.track('cta', 'shared-list-keep');
      H.toast('내 목록에 담았습니다');
      paintSavedRow(); paintShare();
    }
  });

  const catRow = H.qs('[data-f-cat]');
  catRow.innerHTML = `<button class="chip" data-k="cat" data-v="">전체</button>` +
    categories.map((c) => `<button class="chip" data-k="cat" data-v="${c.id}">${H.esc(c.label)}</button>`).join('');

  const root = H.qs('[data-filters]');
  const list = H.qs('[data-list]');
  const count = H.qs('[data-count]');
  const input = H.qs('[data-q]');
  input.value = state.q;

  function paint() {
    H.qsa('.chip', root).forEach((c) => {
      const k = c.dataset.k, v = c.dataset.v;
      c.setAttribute('aria-pressed', String((state[k] || '') === v));
    });
  }
  /* 보기 방식: 사진 카드(기본) / 표. 고른 쪽을 이 기기에 기억합니다 */
  let view = 'card';
  try { view = localStorage.getItem('hp_view') === 'row' ? 'row' : 'card'; } catch { /* */ }
  let covers = {};
  const viewBtns = H.qsa('[data-view]');
  const paintView = () => viewBtns.forEach((b) => { const on = b.dataset.view === view; b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); });
  viewBtns.forEach((b) => b.addEventListener('click', () => {
    if (view === b.dataset.view) return;
    view = b.dataset.view;
    try { localStorage.setItem('hp_view', view); } catch { /* */ }
    paintView(); first = false; apply(); H.track('filter', 'view:' + view);
  }));
  paintView();
  /* 사진이 있는 곳을 앞에 — 같은 조건이면 혼자 지수 순 */
  const order = (a, b) => (view === 'card' ? Number(!!covers[b.id]) - Number(!!covers[a.id]) : 0) || b.solo - a.solo || a.name.localeCompare(b.name, 'ko');

  function apply() {
    if (first && view === 'card' && !state.mood && !state.cat && !state.talk && !state.time && !state.q && !state.saved && !shared.length) { first = false; paint(); return; }
    first = false;
    let r = shared.length ? spaces.filter((s) => shared.includes(s.id)) : spaces.slice();
    const mood = state.mood && moods.find((m) => m.id === state.mood);
    if (mood) r = r.filter((s) => H.moodHas(mood, s));
    if (state.cat) r = r.filter((s) => s.cat === state.cat);
    if (state.talk === '0') r = r.filter((s) => s.talk === 0);
    if (state.talk === '1') r = r.filter((s) => s.talk === 1);
    if (state.talk === '2') r = r.filter((s) => s.talk === 2);
    if (state.talk === '12') r = r.filter((s) => s.talk >= 1);
    if (state.time) r = r.filter((s) => s.time.includes(state.time));
    if (state.saved) r = r.filter((s) => saved.includes(s.id));
    if (state.q) {
      const q = state.q.toLowerCase();
      r = r.filter((s) => [s.name, s.area, s.intro, ...(s.tags || [])].join(' ').toLowerCase().includes(q));
    }
    r.sort(order);
    const nType = r.filter((s) => s.kind === 'type').length;
    count.textContent = !r.length ? '' : nType && nType < r.length ? `플레이스 ${r.length - nType}곳 · 유형 ${nType}개` : nType ? `유형 ${nType}개` : `${r.length}곳`;
    paintShare();
    if (!r.length && state.saved && !saved.length) {
      list.innerHTML = `<div class="empty"><b>아직 저장한 곳이 없어요</b>플레이스 페이지에서 ‘가고 싶어요’를 누르면 이 기기에 저장되고 여기 모입니다.</div>`;
      count.textContent = '';
      return;
    }
    if (!r.length) {
      list.innerHTML = `<div class="empty"><b>이 조건에 맞는 곳이 아직 없어요</b>조건을 하나 풀어 보거나, 아는 곳이 있다면 <a href="/submit" style="text-decoration:underline">알려 주세요</a>.</div>`;
      return;
    }
    list.innerHTML = view === 'card'
      ? `<div class="pgrid">${r.map((s) => H.spaceCard(s, covers, { cat: !state.cat })).join('')}</div>`
      : H.sheetHead() + `<div class="sheet">${r.map((s) => H.spaceRow(s, { cat: !state.cat })).join('')}</div>`;
    const p = new URLSearchParams();
    Object.entries(state).forEach(([k, v]) => v && p.set(k, v));
    if (shared.length) p.set('list', shared.join(','));
    history.replaceState(null, '', location.pathname + (p.toString() ? '?' + p : ''));
    paint();
  }

  let first = true;
  root.addEventListener('click', (e) => {
    const c = e.target.closest('.chip'); if (!c) return;
    state[c.dataset.k] = c.dataset.v; apply();
    if (c.dataset.v) H.track('filter', c.dataset.k + ':' + c.dataset.v);
  });
  let tm, tq, lastQ = '';
  input.addEventListener('input', () => {
    clearTimeout(tm); tm = setTimeout(() => { state.q = input.value.trim(); apply(); }, 180);
    /* 검색어는 입력을 멈춘 뒤에 한 번만 기록 */
    clearTimeout(tq); tq = setTimeout(() => { const v = input.value.trim(); if (v.length >= 2 && v !== lastQ) { lastQ = v; H.track('search', v); } }, 1200);
  });
  /* 사진 표지를 받아 오면, 이미 조건을 건드린 뒤라면 다시 그립니다 */
  H.loadCovers().then((c) => { covers = c; if (!first) apply(); });
  apply();
})();
