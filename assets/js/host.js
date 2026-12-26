/* 혼플 host.js — 호스트 등록 신청 폼 */
(async function () {
  const form = H.qs('[data-host-form]');
  const pickedMoods = H.moodPick(form);
  if (!form) return;

  const done = H.qs('[data-host-done]');
  const errEl = H.qs('[data-err]');
  const matchEl = H.qs('[data-match]');
  const nameInput = form.querySelector('[name=space_name]');
  const idInput = form.querySelector('[name=space_id]');
  const bizInput = form.querySelector('[name=biz_no]');

  /* ── 사업자등록번호 입력 보조 ── */
  bizInput.addEventListener('input', () => {
    const n = bizInput.value.replace(/\D/g, '').slice(0, 10);
    bizInput.value = n.length > 5 ? `${n.slice(0, 3)}-${n.slice(3, 5)}-${n.slice(5)}`
      : n.length > 3 ? `${n.slice(0, 3)}-${n.slice(3)}` : n;
  });

  /* ── 이미 등록된 플레이스인지 찾아 주기 ── */
  let spaces = [];
  try { spaces = (await H.loadSpaces()).spaces; } catch { /* 목록을 못 불러와도 신청은 됩니다 */ }

  let tm;
  nameInput.addEventListener('input', () => {
    clearTimeout(tm);
    tm = setTimeout(() => {
      idInput.value = '';
      const q = nameInput.value.trim();
      if (q.length < 2 || !spaces.length) { matchEl.textContent = ''; return; }
      const hit = spaces.filter((s) => s.kind === 'place' && s.name.includes(q)).slice(0, 3);
      if (!hit.length) { matchEl.innerHTML = '<span class="muted">혼플에 아직 없는 곳 같습니다. 신청해 주시면 확인 후 새로 등록해 드립니다.</span>'; return; }
      matchEl.innerHTML = '이 곳인가요? ' + hit.map((s) =>
        `<button type="button" class="chip sm" data-pick="${H.esc(s.id)}">${H.esc(s.name)} <span class="muted">${H.esc(s.area)}</span></button>`
      ).join(' ');
    }, 250);
  });

  matchEl.addEventListener('click', (e) => {
    const b = e.target.closest('[data-pick]');
    if (!b) return;
    const s = spaces.find((x) => x.id === b.dataset.pick);
    if (!s) return;
    idInput.value = s.id;
    nameInput.value = s.name;
    const cat = form.querySelector('[name=cat]');
    const area = form.querySelector('[name=area]');
    const addr = form.querySelector('[name=addr]');
    if (cat && s.cat) cat.value = s.cat;
    if (area && !area.value) area.value = s.area || '';
    if (addr && !addr.value) addr.value = s.addr || '';
    matchEl.innerHTML = `<span class="ok-line">‘${H.esc(s.name)}’ 페이지와 연결해서 접수합니다.</span> <button type="button" class="link-btn" data-clear>해제</button>`;
  });

  matchEl.addEventListener('click', (e) => {
    if (!e.target.closest('[data-clear]')) return;
    idInput.value = '';
    matchEl.textContent = '';
  });

  /* ── 플레이스 페이지에서 넘어왔으면(/host?space=id) 그 공간으로 미리 맞춰 둡니다 ── */
  function pick(s, scroll) {
    idInput.value = s.id;
    nameInput.value = s.name;
    const cat = form.querySelector('[name=cat]');
    const area = form.querySelector('[name=area]');
    const addr = form.querySelector('[name=addr]');
    if (cat && s.cat) cat.value = s.cat;
    if (area) area.value = s.area || '';
    if (addr) addr.value = s.addr || '';
    matchEl.innerHTML = `<span class="ok-line">‘${H.esc(s.name)}’ 페이지와 연결해서 접수합니다.</span> <button type="button" class="link-btn" data-clear>해제</button>`;
    if (scroll) { H.qs('#form')?.scrollIntoView({ behavior: 'smooth', block: 'start' }); setTimeout(() => form.querySelector('[name=email]')?.focus({ preventScroll: true }), 500); }
  }
  const pre = spaces.find((x) => x.id === H.param('space') && x.kind === 'place');
  if (pre) pick(pre, false);

  /* ── 내 공간 찾기 ── */
  const findBox = H.qs('[data-host-find]');
  if (findBox) {
    const q = H.qs('[data-hf-q]', findBox);
    const res = H.qs('[data-hf-res]', findBox);
    const norm = (t) => String(t || '').toLowerCase().replace(/\s+/g, '');
    let ft, lastLog = '';
    const run = () => {
      const v = norm(q.value);
      if (v.length < 2) { res.innerHTML = ''; return; }
      const hit = spaces.filter((s) => s.kind === 'place' && norm(s.name).includes(v)).slice(0, 5);
      if (v !== lastLog) { lastLog = v; H.track('cta', hit.length ? 'host-find-hit' : 'host-find-miss'); }
      res.innerHTML = hit.length
        ? `<ul>${hit.map((s) => `<li><div><b>${H.esc(s.name)}</b><span>${H.esc(s.area)}</span></div><div class="hf-b"><a class="btn ghost sm" href="/place/${encodeURIComponent(s.id)}" target="_blank" rel="noopener">페이지 보기</a><button type="button" class="btn sm" data-hf-pick="${H.esc(s.id)}">이 공간으로 신청</button></div></li>`).join('')}</ul>`
        : `<p class="hf-none">아직 혼플에 없는 곳입니다. 신청해 주시면 확인한 뒤 새로 등록해 드립니다. <button type="button" class="link-btn" data-hf-new>새 공간으로 신청하기</button></p>`;
    };
    q.addEventListener('input', () => { clearTimeout(ft); ft = setTimeout(run, 200); });
    res.addEventListener('click', (e) => {
      const b = e.target.closest('[data-hf-pick]');
      if (b) { const s = spaces.find((x) => x.id === b.dataset.hfPick); if (s) pick(s, true); return; }
      if (e.target.closest('[data-hf-new]')) {
        idInput.value = ''; matchEl.textContent = '';
        nameInput.value = q.value.trim();
        H.qs('#form')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        setTimeout(() => form.querySelector('[name=email]')?.focus({ preventScroll: true }), 500);
      }
    });
  }

  /* ── 제출 ── */
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    errEl.classList.add('hide');

    const agree = form.querySelector('[data-agree]');
    if (!agree.checked) {
      errEl.textContent = '개인정보 수집·이용 동의가 필요합니다.';
      errEl.classList.remove('hide');
      return;
    }

    const btn = form.querySelector('button[type=submit]');
    btn.disabled = true;
    btn.textContent = '보내는 중';

    const data = Object.fromEntries(new FormData(form).entries());
    delete data.space_q;
    const md = pickedMoods();
    if (md) data.message = `[맞는 마음] ${md}${data.message ? '\n' + data.message : ''}`;
    /* 사업자등록번호는 선택이지만, 적었다면 열 자리인지 먼저 봅니다 (접힌 칸에 있어 서버 오류만으로는 찾기 어렵습니다) */
    const bizDigits = String(data.biz_no || '').replace(/\D/g, '');
    if (bizDigits && bizDigits.length !== 10) {
      const more = form.querySelector('details.more'); if (more) more.open = true;
      errEl.textContent = '사업자등록번호는 열 자리입니다. 잘 모르시면 비워 두셔도 됩니다.';
      errEl.classList.remove('hide');
      btn.disabled = false; btn.textContent = '신청 보내기';
      bizInput.focus();
      return;
    }

    try {
      const live = await H.api.mustSend();
      if (live) {
        const r = await fetch('/api/host', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(data)
        });
        const j = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(j.error || '신청을 보내지 못했습니다');
      } else {
        const q = JSON.parse(localStorage.getItem('hp_hosts') || '[]');
        q.push(Object.assign({ created_at: new Date().toISOString() }, data));
        localStorage.setItem('hp_hosts', JSON.stringify(q));
        H.qs('[data-done-demo]')?.classList.remove('hide');
      }
      H.track('host_apply', data.cat || '');
      form.classList.add('hide');
      done.classList.remove('hide');
      done.scrollIntoView({ behavior: 'smooth', block: 'center' });
    } catch (err) {
      errEl.textContent = err.message;
      errEl.classList.remove('hide');
      if (/사업자/.test(err.message)) { const more = form.querySelector('details.more'); if (more) more.open = true; }
      btn.disabled = false;
      btn.textContent = '신청 보내기';
    }
  });
})();
