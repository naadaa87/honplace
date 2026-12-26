/* 혼플 admin-sns.js — 관리자 ‘SNS 카드’ 탭
   플레이스 하나를 골라 인스타그램·블로그에 올릴 이미지 카드와 소개 글을 만듭니다.
   사진 없이 글자만으로 만드는 카드라 저작권 걱정 없이 바로 쓸 수 있습니다. */
(function () {
  const TALK = ['조용히 있어도 됨', '원하면 한마디', '이야기가 중심'];
  const TAG = { honsul: '혼술', honbap: '혼밥', cafe: '혼카페', culture: '혼영', play: '혼자놀기', move: '혼자운동', rest: '혼자쉬기', learn: '혼자배우기', social: '혼자모임' };
  let places = [], cats = {}, cur = null, size = [1080, 1350];

  const doy = () => { const d = new Date(); return Math.floor((d - new Date(d.getFullYear(), 0, 0)) / 86400000); };
  const today = () => places[doy() % places.length];
  const link = (s) => `https://honplace.com/place/${s.id}?utm_source=instagram&utm_medium=social&utm_campaign=today`;
  const spec = (s) => ({
    kicker: cur === today() ? '오늘의 혼플' : '혼자 가기 좋은 플레이스',
    title: s.name,
    sub: `${s.area} · ${(cats[s.cat] || {}).label || ''}`,
    solo: s.solo,
    body: s.intro,
    chips: (s.tags || []).slice(0, 3),
    foot: 'honplace.com',
    size
  });
  function caption(s) {
    const dong = s.area.split(' ').slice(-1)[0].replace(/[^가-힣0-9a-zA-Z]/g, '');
    const tags = ['혼플', '혼자가기좋은곳', TAG[s.cat], dong ? dong + (TAG[s.cat] || '') : '', dong].filter(Boolean);
    return [
      `${s.name} (${s.area})`,
      '',
      s.intro,
      '',
      `혼자 지수 ${s.solo}/5 · ${TALK[s.talk] || ''} · ${s.price || ''}`,
      s.first ? `처음 간다면: ${s.first}` : '',
      '',
      `자세한 안내: honplace.com/place/${s.id}`,
      '',
      [...new Set(tags)].map((t) => '#' + t).join(' ')
    ].filter((x, i, a) => !(x === '' && a[i - 1] === '')).join('\n');
  }

  async function mount(el) {
    if (!places.length) {
      const j = await (await fetch('/data/spaces.json', { cache: 'no-cache' })).json();
      places = j.spaces.filter((s) => s.kind === 'place');
      cats = Object.fromEntries(j.categories.map((c) => [c.id, c]));
    }
    if (!cur) cur = today();
    el.innerHTML = `
      <h2 class="ad-h">SNS 카드 만들기</h2>
      <p class="muted small" style="margin:0 0 16px">플레이스를 고르면 이미지와 소개 글이 만들어집니다. 이미지는 저장해서 올리고, 글은 복사해 붙여 넣으면 됩니다. 처음 열면 홈의 ‘오늘의 혼플’과 같은 곳이 골라져 있습니다.</p>
      <div class="sns-make">
        <div>
          <div class="chips wrapchips" style="margin-bottom:12px">
            <button type="button" class="chip sm" data-sn-today>오늘의 혼플</button>
            <button type="button" class="chip sm" data-sn-rand>다른 곳 아무거나</button>
            <button type="button" class="chip sm" data-sn-size="1080,1350" aria-pressed="true">세로 4:5</button>
            <button type="button" class="chip sm" data-sn-size="1080,1080" aria-pressed="false">정사각</button>
          </div>
          <label class="search" style="margin-bottom:4px">${H.icon('i-search')}<input type="search" data-sn-q placeholder="이름이나 동네로 찾기" aria-label="플레이스 찾기" autocomplete="off"></label>
          <div class="chips wrapchips" data-sn-hits style="margin:8px 0 14px"></div>
          <div class="sns-canvas"><canvas data-sn-canvas></canvas></div>
        </div>
        <div>
          <div class="field">
            <label for="sn-cap"><b>소개 글</b> <span class="muted small">고쳐 쓰셔도 됩니다</span></label>
            <textarea id="sn-cap" data-sn-cap rows="14"></textarea>
          </div>
          <div class="submit" style="margin-top:12px;display:flex;gap:8px;flex-wrap:wrap">
            <button type="button" class="btn lamp sm" data-sn-save>이미지 저장</button>
            <button type="button" class="btn ghost sm" data-sn-copy>소개 글 복사</button>
            <button type="button" class="btn ghost sm" data-sn-link>방문 집계용 링크 복사</button>
          </div>
          <p class="muted small" style="margin-top:14px">‘방문 집계용 링크’를 프로필이나 스토리 링크에 넣으면, 그 글을 보고 들어온 방문이 KPI 탭의 캠페인 항목(instagram / today)에 따로 잡힙니다.</p>
        </div>
      </div>`;
    const canvas = H.qs('[data-sn-canvas]', el);
    const cap = H.qs('[data-sn-cap]', el);
    const paint = async () => { cap.value = caption(cur); await HCard.draw(canvas, spec(cur)); };
    await paint();

    H.qs('[data-sn-today]', el).onclick = () => { cur = today(); paint(); };
    H.qs('[data-sn-rand]', el).onclick = () => { cur = places[Math.floor(Math.random() * places.length)]; paint(); };
    H.qsa('[data-sn-size]', el).forEach((b) => b.onclick = () => {
      size = b.dataset.snSize.split(',').map(Number);
      H.qsa('[data-sn-size]', el).forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
      paint();
    });
    const q = H.qs('[data-sn-q]', el), hits = H.qs('[data-sn-hits]', el);
    q.addEventListener('input', () => {
      const v = q.value.trim();
      const r = v.length < 1 ? [] : places.filter((s) => s.name.includes(v) || s.area.includes(v)).slice(0, 8);
      hits.innerHTML = r.map((s) => `<button type="button" class="chip sm" data-sn-pick="${H.esc(s.id)}">${H.esc(s.name)} <span class="muted">${H.esc(s.area.split(' ').slice(-1)[0])}</span></button>`).join('');
    });
    hits.addEventListener('click', (e) => {
      const b = e.target.closest('[data-sn-pick]'); if (!b) return;
      cur = places.find((s) => s.id === b.dataset.snPick) || cur; paint();
    });
    H.qs('[data-sn-save]', el).onclick = () => HCard.save(canvas, `honplace-${cur.id}.png`);
    const copy = (text, msg) => navigator.clipboard.writeText(text).then(() => H.toast(msg)).catch(() => H.toast('복사하지 못했습니다. 직접 선택해 복사해 주세요'));
    H.qs('[data-sn-copy]', el).onclick = () => copy(cap.value, '소개 글을 복사했습니다');
    H.qs('[data-sn-link]', el).onclick = () => copy(link(cur), '링크를 복사했습니다');
  }
  window.HPSNS = { mount };
})();
