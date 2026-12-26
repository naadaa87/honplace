/* 혼플 hostcenter.js — 인증된 호스트의 작업 공간
   키는 이 기기의 localStorage 에만 저장합니다. 서버에는 Authorization 헤더로만 보냅니다. */
(async function () {
  const root = H.qs('[data-hc]');
  if (!root) return;
  const KEY = 'hp_host_key';
  const loginEl = H.qs('[data-hc-login]');
  const mainEl = H.qs('[data-hc-main]');
  const form = H.qs('[data-hc-form]');
  const errEl = H.qs('[data-err]', form);

  const CATL = { honsul: '혼술', honbap: '혼밥', cafe: '카페·서점', culture: '영화·전시·공연', play: '혼자 놀기', move: '몸 쓰기', rest: '쉬기', learn: '배우기', social: '가벼운 모임' };
  const PK = { review: '후기', question: '질문', today: '오늘', tip: '팁', place: '추천' };

  let key = '';
  try { key = localStorage.getItem(KEY) || ''; } catch { key = ''; }
  let me = null;      // { host, stats }
  let posts = [];     // 내 공간의 글

  /* ── API ─────────────────────────────── */
  async function call(path, opt = {}) {
    const r = await fetch(path, Object.assign({}, opt, {
      headers: Object.assign({ 'Content-Type': 'application/json', Authorization: 'Bearer ' + key }, opt.headers || {})
    }));
    const j = await r.json().catch(() => ({}));
    if (!r.ok) { const e = new Error(j.error || '요청에 실패했습니다'); e.status = r.status; throw e; }
    return j;
  }

  const showErr = (msg) => { errEl.textContent = msg; errEl.classList.remove('hide'); };
  const hideErr = () => errEl.classList.add('hide');
  const fmtDate = (iso) => iso ? String(iso).slice(0, 10).replace(/-/g, '.') : '';
  const nl2p = (t) => H.esc(t || '').split(/\n{2,}/).map((x) => `<p>${x.replace(/\n/g, '<br>')}</p>`).join('');

  /* ── 로그인 ──────────────────────────── */
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    hideErr();
    const k = form.key.value.trim();
    if (!/^hk-[a-z0-9]{10,}$/i.test(k)) return showErr('키 형식이 맞지 않습니다. hk- 로 시작하는 키를 그대로 붙여 넣어 주세요.');
    key = k;
    const btn = form.querySelector('button[type="submit"]');
    btn.disabled = true;
    try {
      await enter();
      try { localStorage.setItem(KEY, key); } catch { /* 저장이 안 되는 브라우저면 이번만 */ }
    } catch (err) {
      key = '';
      showErr(err.status === 503
        ? '데이터베이스가 아직 연결되어 있지 않습니다. 운영자에게 문의해 주세요.'
        : (err.message || '들어갈 수 없습니다'));
    }
    btn.disabled = false;
  });

  async function enter() {
    me = await call('/api/host/me');
    loginEl.classList.add('hide');
    mainEl.classList.remove('hide');
    render('guide');
  }

  function leave() {
    key = ''; me = null; posts = [];
    try { localStorage.removeItem(KEY); } catch { /* */ }
    mainEl.classList.add('hide'); mainEl.innerHTML = '';
    loginEl.classList.remove('hide');
    form.key.value = '';
    H.toast('이 기기에서 키를 지웠습니다');
  }

  /* ── 화면 ────────────────────────────── */
  let tab = 'guide';
  function render(t) {
    if (t) tab = t;
    const h = me.host, st = me.stats;
    const pub = h.pub || {};
    mainEl.innerHTML = `
      <div class="hc-head">
        <div>
          <div class="cat">${H.esc(CATL[h.cat] || '')}${h.area ? ` · ${H.esc(h.area)}` : ''}</div>
          <h2>${H.esc(h.space_name)}<span class="hb-badge">${H.icon('i-check')}인증 호스트</span></h2>
          <p class="small muted">${h.verified_at ? `${fmtDate(h.verified_at)} 인증` : ''}${h.owner_name ? ` · 담당 ${H.esc(h.owner_name)}` : ''}</p>
        </div>
        <div class="hc-head-b">
          ${h.space_id ? `<a class="btn ghost sm" href="/place/${encodeURIComponent(h.space_id)}" target="_blank" rel="noopener">공간 페이지 보기</a>` : ''}
          <button class="btn ghost sm" data-leave>나가기</button>
        </div>
      </div>

      ${!h.space_id ? `<div class="notice">${H.icon('i-info')}<div>아직 공간 페이지가 만들어지지 않았습니다. 운영자가 등록을 마치면 안내와 후기가 공간 페이지에 연결됩니다. 안내는 지금 미리 써 두셔도 됩니다.</div></div>` : ''}

      <div class="ad-tiles hc-tiles">
        <div class="ad-tile"><small>남겨진 후기</small><b>${st.posts}</b><span>${st.last ? '마지막 ' + H.fmtTime(st.last) : '아직 없음'}</span></div>
        <div class="ad-tile"><small>받은 반응</small><b>${st.reactions}</b><span>나도·고마워·가볼게</span></div>
        <div class="ad-tile"><small>내가 단 답글</small><b>${st.hostReplies}</b><span>전체 답글 ${st.replies}</span></div>
        <div class="ad-tile"><small>호스트 안내</small><b>${pub.note ? '게시 중' : '없음'}</b><span>${pub.updated_at ? fmtDate(pub.updated_at) + ' 수정' : '아직 쓰지 않음'}</span></div>
      </div>

      <div class="chips hc-tabs">
        <button class="chip${tab === 'guide' ? ' on' : ''}" data-tab="guide">호스트 안내</button>
        <button class="chip${tab === 'photos' ? ' on' : ''}" data-tab="photos">사진</button>
        <button class="chip${tab === 'reviews' ? ' on' : ''}" data-tab="reviews">후기와 답글${st.posts ? ` <em>${st.posts}</em>` : ''}</button>
        <button class="chip${tab === 'stats' ? ' on' : ''}" data-tab="stats">페이지 통계</button>
        <button class="chip${tab === 'card' ? ' on' : ''}" data-tab="card">매장 안내 카드</button>
        <button class="chip${tab === 'help' ? ' on' : ''}" data-tab="help">잘 쓰는 법</button>
      </div>

      <div data-hc-body>${tab === 'guide' ? viewGuide() : tab === 'reviews' || tab === 'photos' || tab === 'stats' ? '<p class="muted small">불러오는 중…</p>' : tab === 'card' ? viewCard() : viewHelp()}</div>
    `;
    H.qs('[data-leave]', mainEl).onclick = () => { if (confirm('이 기기에서 호스트 키를 지우고 나갑니다. 다시 들어오려면 키가 필요합니다.')) leave(); };
    H.qsa('[data-tab]', mainEl).forEach((b) => b.onclick = () => render(b.dataset.tab));
    if (tab === 'guide') bindGuide();
    if (tab === 'reviews') loadReviews();
    if (tab === 'photos') loadPhotos();
    if (tab === 'stats') loadStats();
    if (tab === 'card') bindCard();
  }

  /* ── 페이지 통계 ─────────────────────── */
  async function loadStats() {
    const body = H.qs('[data-hc-body]', mainEl);
    let d;
    try { d = await call('/api/host/stats'); }
    catch (ex) { body.innerHTML = `<div class="ad-err">${H.esc(ex.message)}</div>`; return; }
    if (tab !== 'stats') return;
    if (!d.ready) {
      body.innerHTML = `<div class="notice">${H.icon('i-info')}<div>${d.reason === 'no-space'
        ? '공간 페이지가 만들어진 뒤부터 통계가 쌓입니다. 운영자가 등록을 마치면 여기서 보실 수 있습니다.'
        : '통계를 아직 불러올 수 없습니다. 잠시 후 다시 열어 주세요.'}</div></div>`;
      return;
    }
    const n = (v) => Number(v || 0).toLocaleString('ko-KR');
    const md = (iso) => { const [, m, dd] = String(iso).split('-'); return `${+m}.${+dd}`; };
    const diff = d.views - d.prevViews;
    const trend = !d.prevViews ? '앞선 30일 기록 없음' : diff === 0 ? '앞선 30일과 같음' : `앞선 30일보다 ${n(Math.abs(diff))}회 ${diff > 0 ? '많음' : '적음'}`;
    const REF = [['search', '검색'], ['social', 'SNS'], ['campaign', '안내 카드·캠페인 링크'], ['ref', '다른 사이트'], ['direct', '주소 직접 입력·앱']];
    const refTotal = REF.reduce((a, [k]) => a + (d.refs[k] || 0), 0);
    body.innerHTML = `
      <div class="hc-grid">
        <div>
          <h2 class="sec" style="margin-top:0">최근 ${d.days}일</h2>
          <div class="ad-tiles hc-tiles">
            <div class="ad-tile"><small>페이지가 열린 횟수</small><b>${n(d.views)}</b><span>${trend}</span></div>
            <div class="ad-tile"><small>본 사람</small><b>${n(d.visitors)}</b><span>브라우저 기준</span></div>
            <div class="ad-tile"><small>지도를 연 횟수</small><b>${n(d.map)}</b><span>네이버·구글·카카오 지도</span></div>
            <div class="ad-tile"><small>가고 싶어요</small><b>${n(d.likes)}</b><span>최근 ${d.days}일 ${n(d.likesRecent)} · 다녀왔어요 도장 ${n(d.stamps)}</span></div>
          </div>

          <h2 class="sec">주별로 보면</h2>
          <table class="hc-table">
            <thead><tr><th>기간</th><th>열린 횟수</th></tr></thead>
            <tbody>${d.weeks.map((w, i) => `<tr><td>${md(w.from)} ~ ${md(w.to)}${i === 0 ? ' <span class="muted small">이번 주</span>' : ''}</td><td class="num">${n(w.views)}</td></tr>`).join('')}</tbody>
          </table>

          <h2 class="sec">어디서 들어왔나</h2>
          ${refTotal ? `<table class="hc-table">
            <thead><tr><th>들어온 곳</th><th>방문</th></tr></thead>
            <tbody>${REF.filter(([k]) => d.refs[k]).map(([k, l]) => `<tr><td>${l}</td><td class="num">${n(d.refs[k])}</td></tr>`).join('')}</tbody>
          </table>
          <p class="small muted">혼플 안의 다른 페이지를 거쳐 들어온 방문은 빼고, 이 공간 페이지로 바로 들어온 방문만 셉니다.</p>` : '<p class="muted small">아직 이 페이지로 바로 들어온 방문 기록이 없습니다.</p>'}

          ${d.out || d.share || d.photo ? `<h2 class="sec">그 밖의 움직임</h2>
          <table class="hc-table"><tbody>
            ${d.out ? `<tr><td>공식 채널·외부 링크를 누른 횟수</td><td class="num">${n(d.out)}</td></tr>` : ''}
            ${d.share ? `<tr><td>공유 버튼을 누른 횟수</td><td class="num">${n(d.share)}</td></tr>` : ''}
            ${d.photo ? `<tr><td>사진을 크게 본 횟수</td><td class="num">${n(d.photo)}</td></tr>` : ''}
          </tbody></table>` : ''}
        </div>
        <aside class="hc-aside">
          <div class="host-not" style="margin:0">
            <h2 class="sec">숫자 읽는 법</h2>
            <p><b>검색 로봇은 빼고 셉니다.</b> 사람이 연 것만 세지만, 같은 사람이 여러 번 열면 여러 번으로 셉니다.</p>
            <p><b>추적을 꺼 둔 방문자는 빠집니다.</b> 브라우저에서 ‘추적 안 함’을 켠 손님은 세지 않으므로 실제보다 조금 적게 나옵니다.</p>
            <p><b>지도를 연 횟수가 방문에 가장 가깝습니다.</b> 가 볼 마음이 생긴 손님이 누르는 버튼입니다. 사진과 1인 좌석 안내를 채우면 이 숫자가 먼저 움직입니다.</p>
            <p>이름이나 연락처처럼 손님을 알아볼 수 있는 정보는 모으지 않습니다.</p>
          </div>
        </aside>
      </div>`;
  }

  /* ── 매장 안내 카드 ──────────────────── */
  const CARD_LINES = ['혼자 오셔도 좋습니다', '혼자 오신 손님을 환영합니다', '한 분도 편하게 앉으세요'];
  let cardLine = 0;
  const cardUrl = () => `https://honplace.com/place/${encodeURIComponent(me.host.space_id)}?utm_source=qr&utm_medium=store&utm_campaign=hostcard`;
  function qrSvg(text) {
    if (typeof qrcode !== 'function') return '';
    const q = qrcode(0, 'M'); q.addData(text); q.make();
    const c = q.getModuleCount(), m = 2;   // 여백 2칸
    let path = '';
    for (let r = 0; r < c; r++) for (let x = 0; x < c; x++) if (q.isDark(r, x)) path += `M${x + m} ${r + m}h1v1h-1z`;
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${c + m * 2} ${c + m * 2}" shape-rendering="crispEdges" role="img" aria-label="공간 페이지로 가는 QR"><rect width="100%" height="100%" fill="#fff"/><path d="${path}" fill="#1c1c21"/></svg>`;
  }
  function cardHtml() {
    const h = me.host;
    return `<div class="store-card">
      <div class="sc-top"><span class="sc-dot"></span><span>혼자 가기 좋은 플레이스</span></div>
      <p class="sc-line">${H.esc(CARD_LINES[cardLine])}</p>
      <p class="sc-sub">먼저 다녀간 분들의 이야기를 읽고,<br>이름 없이 한 줄 남기실 수 있습니다.</p>
      <div class="sc-qr">${qrSvg(cardUrl())}</div>
      <p class="sc-name">${H.esc(h.space_name)}</p>
      <p class="sc-foot"><b>혼플</b> honplace.com</p>
    </div>`;
  }
  function viewCard() {
    const h = me.host;
    if (!h.space_id) return `<div class="notice">${H.icon('i-info')}<div>공간 페이지가 만들어진 뒤에 안내 카드를 만들 수 있습니다. QR이 그 페이지로 연결되기 때문입니다.</div></div>`;
    return `
      <div class="hc-grid">
        <div>
          <h2 class="sec" style="margin-top:0">문구 고르기</h2>
          <div class="chips wrapchips" data-card-lines>${CARD_LINES.map((t, i) => `<button type="button" class="chip${i === cardLine ? ' on' : ''}" data-line="${i}" aria-pressed="${i === cardLine}">${H.esc(t)}</button>`).join('')}</div>
          <div class="sc-wrap" data-card-preview>${cardHtml()}</div>
          <div class="submit" style="margin-top:18px">
            <button type="button" class="btn lamp" data-card-print>인쇄하기</button>
            <button type="button" class="btn ghost" data-card-qr>QR만 그림으로 저장</button>
          </div>
          <p class="small muted" style="margin-top:12px">인쇄 창에서 용지를 A4로 두면 엽서 크기(A6)로 한 장이 나옵니다. 프린터가 없으면 인쇄 창에서 ‘PDF로 저장’을 골라 출력소에 맡기셔도 됩니다.</p>
        </div>
        <aside class="hc-aside">
          <div class="host-not" style="margin:0">
            <h2 class="sec">어디에 두면 좋은가</h2>
            <p><b>문 앞, 메뉴판 옆.</b> 혼자 온 손님은 들어오기 전에 가장 많이 망설입니다. 밖에서 보이는 자리가 가장 효과가 큽니다.</p>
            <p><b>카운터나 1인석 위.</b> 자리에 앉은 손님이 QR을 찍으면 공간 페이지가 열리고, 다녀간 이야기를 이름 없이 남길 수 있습니다.</p>
            <p><b>QR로 들어온 방문은 따로 셉니다.</b> 페이지 통계의 ‘안내 카드·캠페인 링크’에 잡힙니다.</p>
            <p>이 카드는 광고가 아니라 안내입니다. 혼플은 이 표시에 비용을 받지 않고, 순위나 등급을 뜻하지도 않습니다.</p>
          </div>
        </aside>
      </div>`;
  }
  function bindCard() {
    const body = H.qs('[data-hc-body]', mainEl);
    const prev = H.qs('[data-card-preview]', body);
    if (!prev) return;
    H.qs('[data-card-lines]', body).addEventListener('click', (e) => {
      const b = e.target.closest('[data-line]'); if (!b) return;
      cardLine = Number(b.dataset.line) || 0;
      H.qsa('[data-line]', body).forEach((x) => { const on = x === b; x.classList.toggle('on', on); x.setAttribute('aria-pressed', String(on)); });
      prev.innerHTML = cardHtml();
    });
    H.qs('[data-card-print]', body).onclick = () => {
      let pr = document.getElementById('print-root');
      if (!pr) { pr = document.createElement('div'); pr.id = 'print-root'; document.body.appendChild(pr); }
      pr.innerHTML = cardHtml();
      document.documentElement.classList.add('printing');
      const done = () => { document.documentElement.classList.remove('printing'); pr.innerHTML = ''; window.removeEventListener('afterprint', done); };
      window.addEventListener('afterprint', done);
      H.track('cta', 'host-card-print');
      window.print();
    };
    H.qs('[data-card-qr]', body).onclick = () => {
      const svg = qrSvg(cardUrl());
      if (!svg) return H.toast('QR을 만들지 못했습니다. 새로고침 후 다시 시도해 주세요');
      const img = new Image();
      img.onload = () => {
        const c = document.createElement('canvas'); c.width = c.height = 1024;
        const g = c.getContext('2d'); g.imageSmoothingEnabled = false; g.fillStyle = '#fff'; g.fillRect(0, 0, 1024, 1024); g.drawImage(img, 0, 0, 1024, 1024);
        const a = document.createElement('a'); a.download = `honplace-qr-${me.host.space_id}.png`; a.href = c.toDataURL('image/png'); a.click();
        H.track('cta', 'host-card-qr');
      };
      img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
    };
  }

  /* ── 사진 ────────────────────────────── */
  let photos = [], photoLimit = 8, sns = [], snsLimit = 6, snsReady = true;
  async function loadPhotos() {
    const body = H.qs('[data-hc-body]', mainEl);
    try {
      const [r, s] = await Promise.all([
        call('/api/host/photos'),
        call('/api/host/sns').catch(() => ({ posts: [], ready: false }))
      ]);
      photos = r.photos || []; photoLimit = r.limit || 8;
      sns = s.posts || []; snsLimit = s.limit || 6; snsReady = s.ready !== false;
    } catch (ex) {
      body.innerHTML = `<div class="ad-err">${H.esc(ex.message)}</div>`; return;
    }
    paintPhotos();
  }
  function paintPhotos() {
    const body = H.qs('[data-hc-body]', mainEl);
    const h = me.host;
    const left = Math.max(0, photoLimit - photos.length);
    body.innerHTML = `
      <div class="hc-grid">
        <div>
          ${!h.space_id ? `<div class="notice">${H.icon('i-info')}<div>공간 페이지가 만들어진 뒤에 사진을 올릴 수 있습니다. 운영자가 등록을 마치면 알려 드립니다.</div></div>` : `
          <form class="form hc-form hc-up" data-photo-form>
            <div class="field">
              <label for="ph-files">사진 고르기 <small>${photos.length} / ${photoLimit}장</small></label>
              <input id="ph-files" type="file" name="files" accept="image/jpeg,image/png,image/webp,image/*" multiple ${left ? '' : 'disabled'}>
              <p class="help">한 번에 여러 장을 고를 수 있습니다. 긴 변 1600px 로 줄여서 올리니 원본 그대로 고르셔도 됩니다.</p>
            </div>
            <div class="field">
              <label for="ph-alt">사진 설명 <small>선택</small></label>
              <input id="ph-alt" type="text" name="alt" maxlength="80" placeholder="예: 창가 1인석, 카운터 자리">
            </div>
            <label class="agree"><input type="checkbox" name="rights" required> <span>직접 찍었거나 사용할 권리가 있는 사진이며, 손님 얼굴이 알아볼 수 있게 찍힌 사진이 아닙니다.</span></label>
            <div class="submit">
              <button class="btn lamp" type="submit" ${left ? '' : 'disabled'}>사진 올리기</button>
              <span class="small muted" data-photo-msg>${left ? `${left}장 더 올릴 수 있습니다` : '지우면 새로 올릴 수 있습니다'}</span>
            </div>
          </form>`}

          <h2 class="sec">올린 사진</h2>
          ${photos.length ? `<div class="apx-grid hc-photos">${photos.map((p, i) => `
            <figure class="apx-ph${p.hidden ? ' hid' : ''}" data-ph="${H.esc(p.id)}">
              <img src="${H.esc(p.thumb)}" alt="${H.esc(p.alt || '')}" loading="lazy">
              <figcaption>
                <span class="apx-meta">${i === 0 && !p.hidden ? '<i class="tag kind">대표</i>' : ''}${p.hidden ? '<i class="tag">운영자가 숨김</i>' : ''}</span>
                ${p.alt ? `<span class="apx-cr">${H.esc(p.alt)}</span>` : ''}
                <span class="apx-act">${i === 0 || p.hidden ? '' : '<button type="button" class="linkbtn" data-cover>대표로</button>'}<button type="button" class="linkbtn" data-del>지우기</button></span>
              </figcaption>
            </figure>`).join('')}</div>` : '<p class="muted small">아직 올린 사진이 없습니다. 첫 사진이 공간 페이지와 목록 카드의 대표 사진이 됩니다.</p>'}

          ${h.space_id && snsReady ? `
          <h2 class="sec">인스타그램 게시물 <small>${sns.length} / ${snsLimit}개</small></h2>
          <p class="muted small">가게 인스타그램에 올린 게시물 주소를 넣으면 공간 페이지에 그 게시물을 그대로 보여 줍니다. 사진을 다시 올리지 않아도 됩니다. 주소는 게시물의 … 메뉴 → 링크 복사로 받을 수 있습니다.</p>
          <form class="hc-sns" data-sns-form>
            <input type="url" name="url" placeholder="https://www.instagram.com/p/…" aria-label="인스타그램 게시물 주소" required ${sns.length >= snsLimit ? 'disabled' : ''}>
            <button class="btn sm" type="submit" ${sns.length >= snsLimit ? 'disabled' : ''}>넣기</button>
          </form>
          ${sns.length ? `<ul class="sns-list">${sns.map((p) => `
            <li data-sn="${H.esc(p.id)}"><a href="${H.esc(p.url)}" target="_blank" rel="noopener">${H.esc(p.url.replace('https://www.', ''))}</a>
              ${p.hidden ? '<i class="tag">운영자가 숨김</i>' : ''}
              ${p.mine ? '<button type="button" class="linkbtn" data-sn-del>빼기</button>' : '<span class="muted small">운영자가 넣음</span>'}</li>`).join('')}</ul>` : ''}` : ''}
        </div>

        <aside class="hc-aside">
          <div class="host-not" style="margin:0">
            <h2 class="sec">이런 사진이 도움이 됩니다</h2>
            <p><b>혼자 앉는 자리.</b> 카운터, 창가 1인석, 벽을 보는 자리. 혼자 오는 손님이 가장 먼저 찾는 사진입니다.</p>
            <p><b>들어가는 문과 간판.</b> 2층이나 지하에 있는 곳은 입구 사진 한 장이 헛걸음을 줄입니다.</p>
            <p><b>손님이 없는 시간의 전체 모습.</b> 조명과 자리 간격이 보이면 분위기를 미리 알 수 있습니다.</p>
            <p><b>메뉴판.</b> 가격이 보이는 사진은 처음 오는 손님의 부담을 덜어 줍니다.</p>
            <p>손님 얼굴이 보이는 사진, 다른 곳에서 가져온 사진, 글자를 덧씌운 홍보 그림은 올리지 말아 주세요. 운영자가 숨길 수 있습니다.</p>
          </div>
        </aside>
      </div>`;

    const f = H.qs('[data-photo-form]', body);
    if (f) f.addEventListener('submit', async (e) => {
      e.preventDefault();
      const files = [...f.files.files].slice(0, left);
      const msg = H.qs('[data-photo-msg]', f), btn = f.querySelector('button[type="submit"]');
      if (!files.length) { msg.textContent = '사진을 골라 주세요'; return; }
      btn.disabled = true;
      let ok = 0; const fails = [];
      for (let i = 0; i < files.length; i++) {
        msg.textContent = `${i + 1} / ${files.length} 올리는 중…`;
        try {
          const img = await H.shrinkImage(files[i]);
          const r = await call('/api/host/photos', { method: 'POST', body: JSON.stringify({ ...img, alt: f.alt.value.trim(), rights: true }) });
          photos.push(r.photo); ok++;
        } catch (ex) { fails.push(`${files[i].name}: ${ex.message}`); }
      }
      H.toast(ok ? `${ok}장 올렸습니다. 공간 페이지에 1분 안에 보입니다` : '올리지 못했습니다');
      paintPhotos();
      if (fails.length) { const m = H.qs('[data-photo-msg]', mainEl); if (m) m.textContent = fails.join(' / '); }
    });
    const sf = H.qs('[data-sns-form]', body);
    if (sf) sf.addEventListener('submit', async (e) => {
      e.preventDefault();
      const btn = sf.querySelector('button'); btn.disabled = true;
      try {
        const r = await call('/api/host/sns', { method: 'POST', body: JSON.stringify({ url: sf.url.value.trim() }) });
        sns.push(r.post); H.toast('넣었습니다. 공간 페이지에 1분 안에 보입니다'); paintPhotos();
      } catch (ex) { btn.disabled = false; H.toast(ex.message); }
    });
    body.onclick = async (e) => {
      const sn = e.target.closest('[data-sn-del]');
      if (sn) {
        const id = sn.closest('[data-sn]').dataset.sn;
        try {
          await call('/api/host/sns?id=' + encodeURIComponent(id), { method: 'DELETE' });
          sns = sns.filter((x) => x.id !== id); H.toast('뺐습니다'); paintPhotos();
        } catch (ex) { H.toast(ex.message); }
        return;
      }
      const fig = e.target.closest('[data-ph]'); if (!fig) return;
      const id = fig.dataset.ph;
      try {
        if (e.target.closest('[data-cover]')) {
          await call('/api/host/photos', { method: 'POST', body: JSON.stringify({ action: 'cover', id }) });
          const p = photos.find((x) => x.id === id); photos = [p, ...photos.filter((x) => x.id !== id)];
          H.toast('대표 사진으로 바꿨습니다'); paintPhotos();
        } else if (e.target.closest('[data-del]')) {
          if (!confirm('이 사진을 지웁니다. 되돌릴 수 없습니다.')) return;
          await call('/api/host/photos?id=' + encodeURIComponent(id), { method: 'DELETE' });
          photos = photos.filter((x) => x.id !== id);
          H.toast('지웠습니다'); paintPhotos();
        }
      } catch (ex) { H.toast(ex.message); }
    };
  }

  /* ── 호스트 안내 ─────────────────────── */
  function viewGuide() {
    const pub = me.host.pub || {};
    return `
      <div class="hc-grid">
        <form class="form hc-form" data-pub-form>
          <div class="field">
            <label for="p-title">제목 <small>선택</small></label>
            <input id="p-title" type="text" name="title" maxlength="40" value="${H.esc(pub.title || '')}" placeholder="운영자가 직접 쓴 안내">
          </div>
          <div class="grid2">
            <div class="field">
              <label for="p-seats">1인 좌석</label>
              <input id="p-seats" type="text" name="seats" maxlength="80" value="${H.esc(pub.seats || '')}" placeholder="예: 카운터 6석, 창가 1인석 2자리">
            </div>
            <div class="field">
              <label for="p-hours">운영 시간</label>
              <input id="p-hours" type="text" name="hours" maxlength="120" value="${H.esc(pub.hours || '')}" placeholder="예: 화–일 18:00–01:00, 월 휴무">
            </div>
          </div>
          <div class="field">
            <label for="p-note">혼자 오는 손님을 위한 안내 <span class="req">필수</span></label>
            <textarea id="p-note" name="note" maxlength="1200" rows="9" required placeholder="혼자 온 손님이 문을 열기 전에 알고 싶은 것을 적어 주세요. 빈 줄로 문단을 나눌 수 있습니다.">${H.esc(pub.note || '')}</textarea>
            <p class="help"><span data-count>0</span> / 1200자 · 20자 이상</p>
          </div>
          <div class="field">
            <label for="p-link">공식 채널 <small>선택</small></label>
            <input id="p-link" type="text" name="link" maxlength="300" value="${H.esc(pub.link || '')}" placeholder="https:// 로 시작하는 인스타그램·홈페이지 주소">
            <p class="help">안내 본문과 답글에는 연락처와 링크를 넣을 수 없습니다. 링크는 이 칸에만 넣어 주세요.</p>
          </div>
          <div class="submit">
            <button class="btn lamp" type="submit">저장하고 공간 페이지에 반영</button>
            <button class="btn ghost" type="button" data-preview>미리 보기</button>
          </div>
          <p class="form-err hide" data-pub-err></p>
        </form>

        <aside class="hc-aside">
          <div class="host-not" style="margin:0">
            <h2 class="sec">이렇게 쓰면 손님이 옵니다</h2>
            <p><b>1인 좌석이 어디에 몇 개인지.</b> 카운터인지 창가인지, 벽을 보는 자리인지. 혼자 온 손님이 가장 먼저 보는 문장입니다.</p>
            <p><b>혼자 와도 편한 시간대.</b> “평일 7시 전에는 거의 혼자 오십니다” 같은 한 줄이 “언제든 환영합니다”보다 훨씬 힘이 셉니다.</p>
            <p><b>주문하는 법과 머물 수 있는 시간.</b> QR 주문인지, 자리에서 부르는지, 한 잔으로 얼마나 있어도 되는지.</p>
            <p><b>말을 거는지, 안 거는지.</b> 둘 다 괜찮습니다. 손님이 미리 알고 고를 수 있게만 해 주세요.</p>
            <p>‘최고’ ‘강추’ 같은 말은 저장되지 않습니다. 사실만 적어도 충분히 매력적입니다.</p>
          </div>
        </aside>
      </div>
      <div class="hide" data-preview-box></div>
    `;
  }

  function bindGuide() {
    const f = H.qs('[data-pub-form]', mainEl);
    const err = H.qs('[data-pub-err]', f);
    const cnt = H.qs('[data-count]', f);
    const note = f.note;
    const upd = () => (cnt.textContent = note.value.length);
    note.addEventListener('input', upd); upd();

    H.qs('[data-preview]', f).onclick = () => {
      const box = H.qs('[data-preview-box]', mainEl);
      const v = Object.fromEntries(new FormData(f).entries());
      box.classList.remove('hide');
      box.innerHTML = `
        <p class="small muted" style="margin:26px 0 8px">공간 페이지에는 이렇게 보입니다</p>
        <div class="host-box">
          <div class="hb-head"><span class="hb-badge">${H.icon('i-check')}호스트 안내</span><span class="hb-date">${fmtDate(new Date().toISOString())} 수정</span></div>
          <h2 style="margin:0 0 10px">${H.esc(v.title || '운영자가 직접 쓴 안내')}</h2>
          ${v.seats || v.hours ? `<dl>${v.seats ? `<dt>1인 좌석</dt><dd>${H.esc(v.seats)}</dd>` : ''}${v.hours ? `<dt>운영 시간</dt><dd>${H.esc(v.hours)}</dd>` : ''}</dl>` : ''}
          ${nl2p(v.note)}
          <div class="hb-foot">이 공간을 운영하는 분이 직접 적은 내용입니다. 혼플은 등급이나 순위를 매기지 않으며, 호스트 등록 여부는 혼자 지수·대화 온도에 영향을 주지 않습니다.${v.link ? ' <a>공식 채널</a>' : ''}</div>
        </div>`;
      box.scrollIntoView({ behavior: 'smooth', block: 'start' });
    };

    f.addEventListener('submit', async (e) => {
      e.preventDefault();
      err.classList.add('hide');
      const v = Object.fromEntries(new FormData(f).entries());
      if ((v.note || '').trim().length < 20) { err.textContent = '안내 본문을 20자 이상 적어 주세요.'; err.classList.remove('hide'); return; }
      const btn = f.querySelector('button[type="submit"]'); btn.disabled = true;
      try {
        const r = await call('/api/host/content', { method: 'POST', body: JSON.stringify(v) });
        me.host.pub = Object.assign({}, me.host.pub, r.pub);
        H.toast('저장했습니다. 공간 페이지에 1분 안에 반영됩니다');
        render('guide');
      } catch (ex) {
        err.textContent = ex.message; err.classList.remove('hide');
      }
      btn.disabled = false;
    });
  }

  /* ── 후기와 답글 ─────────────────────── */
  async function loadReviews() {
    const body = H.qs('[data-hc-body]', mainEl);
    try {
      posts = (await call('/api/host/reviews')).posts || [];
    } catch (ex) {
      body.innerHTML = `<div class="ad-err">${H.esc(ex.message)}</div>`; return;
    }
    body.innerHTML = viewReviews();
    bindReviews(body);
  }

  function viewReviews() {
    if (!posts.length) {
      return `<div class="empty"><b>아직 남겨진 후기가 없습니다</b>혼자 다녀간 손님이 공간 페이지에 글을 남기면 여기에 모입니다. 호스트 안내를 잘 써 두면 첫 손님이 더 빨리 옵니다.</div>`;
    }
    const waiting = posts.filter((p) => !(p.replies || []).some((c) => c.is_host)).length;
    return `
      <p class="small muted" style="margin:0 0 14px">${posts.length}개의 글${waiting ? ` · 답글을 기다리는 글 ${waiting}개` : ''}. 답글은 글마다 하나만 달 수 있고, 지우고 다시 쓸 수 있습니다.</p>
      <div class="hc-posts">
        ${posts.map((p) => {
          const mine = (p.replies || []).find((c) => c.is_host);
          const others = (p.replies || []).filter((c) => !c.is_host);
          return `
          <article class="hc-post" data-post="${H.esc(p.id)}">
            <div class="hc-post-h">
              <span class="tag">${PK[p.category] || H.esc(p.category)}</span>
              <b>${H.esc(p.nickname)}</b>
              <span class="muted small">${H.fmtTime(p.created_at)}</span>
              <span class="muted small hc-re">나도 ${p.metoo} · 고마워 ${p.thanks} · 가볼게 ${p.going}</span>
            </div>
            <p class="hc-post-b">${H.esc(p.body)}</p>
            ${others.length ? `<div class="hc-others">${others.map((c) => `<div class="reply"><p>${H.esc(c.body)}</p><div class="sign"><b>— ${H.esc(c.nickname)}</b> ${H.fmtTime(c.created_at)}</div></div>`).join('')}</div>` : ''}
            ${mine ? `
            <div class="reply host" data-reply="${H.esc(mine.id)}">
              <p>${H.esc(mine.body)}</p>
              <div class="sign"><b>— ${H.esc(mine.nickname)}</b> <span class="host-tag">${H.icon('i-check')}인증 호스트</span> ${H.fmtTime(mine.created_at)} <button class="linkbtn" data-del>지우기</button></div>
            </div>` : `
            <form class="reply-form" data-reply-form>
              <textarea name="body" maxlength="400" placeholder="호스트로서 답을 남깁니다. 고마움, 사실 정정, 다음에 오실 때 참고할 것 정도가 좋습니다." required></textarea>
              <div class="bar"><span>— ${H.esc(me.host.space_name)} 호스트 <span class="host-tag">${H.icon('i-check')}인증 호스트</span></span><button class="btn sm" type="submit">답글 남기기</button></div>
            </form>`}
          </article>`;
        }).join('')}
      </div>`;
  }

  function bindReviews(body) {
    body.addEventListener('submit', async (e) => {
      const f = e.target.closest('[data-reply-form]'); if (!f) return;
      e.preventDefault();
      const art = f.closest('[data-post]');
      const text = f.body.value.trim();
      if (!text) return;
      const btn = f.querySelector('button[type="submit"]'); btn.disabled = true;
      try {
        const { comment } = await call('/api/host/reviews', { method: 'POST', body: JSON.stringify({ post_id: art.dataset.post, body: text }) });
        const p = posts.find((x) => x.id === art.dataset.post);
        if (p) { p.replies = p.replies || []; p.replies.push(comment); p.comments = (p.comments || 0) + 1; }
        me.stats.hostReplies += 1; me.stats.replies += 1;
        H.toast('답글을 남겼습니다');
        render('reviews');
      } catch (ex) { H.toast(ex.message); btn.disabled = false; }
    });
    body.addEventListener('click', async (e) => {
      const d = e.target.closest('[data-del]'); if (!d) return;
      const rep = d.closest('[data-reply]'); const art = d.closest('[data-post]');
      if (!confirm('이 답글을 지웁니다. 지운 뒤 다시 쓸 수 있습니다.')) return;
      try {
        await call('/api/host/reviews?id=' + encodeURIComponent(rep.dataset.reply), { method: 'DELETE' });
        const p = posts.find((x) => x.id === art.dataset.post);
        if (p) { p.replies = (p.replies || []).filter((c) => c.id !== rep.dataset.reply); p.comments = Math.max(0, (p.comments || 1) - 1); }
        me.stats.hostReplies = Math.max(0, me.stats.hostReplies - 1); me.stats.replies = Math.max(0, me.stats.replies - 1);
        H.toast('지웠습니다');
        render('reviews');
      } catch (ex) { H.toast(ex.message); }
    });
  }

  /* ── 잘 쓰는 법 ──────────────────────── */
  function viewHelp() {
    return `
      <div class="hc-help">
        <h2 class="sec">답글을 달 때</h2>
        <div class="hw-list">
          <div class="hw"><span class="hw-n">01</span><div><b>고맙다는 말은 짧게, 사실은 정확하게</b>혼자 와 준 손님에게 긴 인사는 부담입니다. “와 주셔서 고맙습니다. 말씀하신 창가 자리는 평일 6시 전이 비어 있습니다” 정도면 충분합니다.</div></div>
          <div class="hw"><span class="hw-n">02</span><div><b>불편했다는 글에는 변명보다 바뀐 점을</b>“그날은 사정이 있었다”보다 “카운터 조명을 바꿨다”가 다음 손님을 데려옵니다. 바꿀 수 없는 것이면 그렇다고 적어 주세요. 손님은 솔직함을 알아봅니다.</div></div>
          <div class="hw"><span class="hw-n">03</span><div><b>논쟁은 하지 않습니다</b>후기는 익명이고, 손님은 답할 수 없는 자리에 있습니다. 반박이 꼭 필요하면 사실만 한 줄 적고 끝내 주세요. 글이 도를 넘었다고 느끼시면 답글 대신 운영자에게 신고해 주세요.</div></div>
          <div class="hw"><span class="hw-n">04</span><div><b>연락처와 링크는 넣을 수 없습니다</b>답글과 안내 본문에서 전화번호·메신저 아이디·주소(URL)는 자동으로 막힙니다. 공식 채널은 호스트 안내의 ‘공식 채널’ 칸에만 넣어 주세요.</div></div>
        </div>

        <h2 class="sec">호스트 안내는 언제 고치나요</h2>
        <div class="hw-list">
          <div class="hw"><span class="hw-n">01</span><div><b>운영 시간이나 휴무가 바뀌었을 때</b>혼자 오는 손님은 헛걸음에 특히 약합니다. 임시 휴무도 안내 첫 줄에 적어 두면 좋습니다.</div></div>
          <div class="hw"><span class="hw-n">02</span><div><b>좌석 배치가 바뀌었을 때</b>1인석이 늘거나 줄었다면 바로 고쳐 주세요. 혼플에서 손님이 가장 먼저 보는 정보입니다.</div></div>
          <div class="hw"><span class="hw-n">03</span><div><b>계절 메뉴나 혼자 먹기 좋은 메뉴가 생겼을 때</b>“1인 세트” “반 병 판매” 같은 정보는 홍보가 아니라 안내입니다. 얼마든지 적으셔도 됩니다.</div></div>
        </div>

        <h2 class="sec">자주 묻는 것</h2>
        <div class="faq">
          <details><summary>안내를 저장했는데 공간 페이지에 안 보입니다</summary><p>저장 뒤 1분 안에 반영됩니다. 브라우저가 이전 화면을 기억하고 있을 수 있으니 새로고침해 보세요. 그래도 안 보이면 아직 공간 페이지가 만들어지지 않은 경우입니다. 운영자가 등록을 마치면 연결됩니다.</p></details>
          <details><summary>가게 이름·주소·분류를 바꾸고 싶습니다</summary><p>이 정보는 검색엔진에 고정으로 실리는 부분이라 호스트센터에서 직접 바꿀 수 없습니다. <a href="mailto:${H.esc(root.dataset.bizEmail || '')}">문의 메일</a>로 알려 주시면 고쳐 드립니다.</p></details>
          <details><summary>혼자 지수나 대화 온도를 바꿀 수 있나요</summary><p>없습니다. 그 둘은 손님 쪽에서 본 표시라 호스트가 정하지 않습니다. 다만 “사실과 다르다”고 생각되면 문의해 주세요. 공개 자료와 후기를 다시 보고 판단합니다.</p></details>
          <details><summary>후기를 지워 달라고 할 수 있나요</summary><p>사실과 다른 비방, 욕설, 개인정보가 담긴 글은 신고해 주시면 운영자가 확인하고 숨깁니다. 단순히 좋지 않은 평가라는 이유로는 지우지 않습니다. 대신 답글로 바뀐 점을 알려 주세요.</p></details>
          <details><summary>키가 다른 사람에게 알려진 것 같습니다</summary><p>바로 문의 메일로 알려 주세요. 새 키를 발급하고 이전 키는 즉시 막습니다. 평소에는 공용 컴퓨터에서 ‘나가기’를 눌러 키를 지워 두세요.</p></details>
          <details><summary>호스트를 그만두고 싶습니다</summary><p>문의 메일로 알려 주시면 호스트 안내와 답글, 수집한 연락처를 지웁니다. 공간 페이지 자체는 공개 정보라 남지만 ‘호스트 확인’ 표시는 사라집니다.</p></details>
        </div>
      </div>`;
  }

  /* ── 시작 ────────────────────────────── */
  if (key) {
    form.key.value = key;
    try { await enter(); }
    catch (err) {
      if (err.status === 401) { try { localStorage.removeItem(KEY); } catch { /* */ } key = ''; form.key.value = ''; showErr('저장된 키가 더 이상 맞지 않습니다. 다시 입력해 주세요.'); }
      else if (err.status === 503) showErr('데이터베이스가 아직 연결되어 있지 않습니다.');
      else showErr(err.message || '들어갈 수 없습니다');
    }
  } else {
    const k = H.param('key');
    if (k) form.key.value = k;
  }
})();
