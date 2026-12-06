/* 혼플 회원 — 가입·로그인(/join), 내 혼플(/me), 등급 안내의 명단(/members) */
(function () {
  const post = async (url, data, method = 'POST') => {
    const r = await fetch(url, { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data || {}) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.error || '요청에 실패했습니다');
    return j;
  };
  const nextUrl = () => {
    const n = H.param('next') || '';
    return /^\/[^/]/.test(n) ? n : '/me';
  };

  /* ── /join ── */
  const join = H.qs('[data-join]');
  if (join) {
    const tabs = H.qsa('[data-mode]', join);
    const forms = H.qsa('[data-form]', join);
    const show = (mode) => {
      tabs.forEach((t) => t.setAttribute('aria-selected', String(t.dataset.mode === mode)));
      forms.forEach((f) => f.classList.toggle('hide', f.dataset.form !== mode));
    };
    tabs.forEach((t) => t.addEventListener('click', () => { show(t.dataset.mode); history.replaceState(null, '', '#' + t.dataset.mode); }));
    show(['login', 'reset'].includes(location.hash.slice(1)) ? location.hash.slice(1) : 'join');
    H.member.me().then((m) => { if (m) location.replace(nextUrl()); });

    const rec = H.qs('[data-recovery]', join);
    const showRecovery = (code, gained) => {
      forms.forEach((f) => f.classList.add('hide'));
      H.qs('.seg', join).classList.add('hide');
      rec.classList.remove('hide');
      H.qs('[data-code]', rec).textContent = code;
      H.qs('[data-copy]', rec).onclick = async () => { try { await navigator.clipboard.writeText(code); H.toast('복사했어요'); } catch { H.toast('길게 눌러 직접 복사해 주세요'); } };
      H.qs('[data-done]', rec).onclick = () => { location.href = nextUrl(); };
      if (gained?.length) H.member.celebrate(gained);
    };
    forms.forEach((f) => f.addEventListener('submit', async (e) => {
      e.preventDefault();
      const err = H.qs('[data-err]', f); err.classList.add('hide');
      const btn = H.qs('button[type=submit]', f); btn.disabled = true;
      const fd = Object.fromEntries(new FormData(f));
      try {
        if (f.dataset.form === 'join') {
          const j = await post('/api/member/join', { nick: fd.nick, password: fd.password, agree: !!fd.agree });
          H.member.flag(true); H.member.reset(); H.track('join');
          showRecovery(j.recovery, j.gained);
        } else if (f.dataset.form === 'login') {
          await post('/api/member/login', { nick: fd.nick, password: fd.password });
          H.member.flag(true); H.member.reset(); H.track('login');
          location.href = nextUrl();
        } else {
          const j = await post('/api/member/reset', { nick: fd.nick, recovery: fd.recovery, password: fd.password });
          H.member.flag(true); H.member.reset();
          showRecovery(j.recovery);
          H.qs('h2', rec).textContent = '비밀번호를 바꿨어요. 새 복구 코드를 저장해 주세요';
        }
      } catch (x) {
        err.textContent = x.message; err.classList.remove('hide');
      } finally { btn.disabled = false; }
    }));
  }

  /* ── /me ── */
  const me = H.qs('[data-me]');
  if (me) {
    (async () => {
      let d;
      try {
        const r = await fetch('/api/member/me?full=1', { cache: 'no-store' });
        d = await r.json();
      } catch { d = null; }
      if (!d?.member) {
        H.member.flag(false);
        me.innerHTML = `<section class="ph"><h1>내 혼플</h1><p>로그인하면 내 자리 등급, 도장, 배지를 볼 수 있어요.</p><div class="mem-cta"><a class="btn lamp" href="/join?next=/me">가입하기</a><a class="btn ghost" href="/join?next=/me#login">로그인</a></div></section>`;
        return;
      }
      if (d.gained?.length) H.member.celebrate(d.gained);
      const [rules, sp] = await Promise.all([fetch('/data/members.json').then((r) => r.json()), H.loadSpaces()]);
      const m = d.member;
      const L = rules.levels.find((x) => x.lv === m.level) || rules.levels[0];
      const byId = Object.fromEntries(sp.spaces.map((s) => [s.id, s]));
      const catLabel = Object.fromEntries(sp.categories.map((c) => [c.id, c.label]));
      const bar = (have, want) => `<span class="pbar"><i style="width:${Math.min(100, Math.round((have / want) * 100))}%"></i></span>`;
      const next = d.next;
      const got = d.badges.filter((b) => b.got).length;
      me.innerHTML = `
        <section class="me-card lv${m.level}">
          <div class="me-seat"><span class="seatrow" aria-hidden="true">${rules.levels.map((x) => `<i class="${x.lv <= m.level ? 'on' : ''}"></i>`).join('')}</span><small>${m.level}단계</small></div>
          <h1>${H.esc(L.name)}</h1>
          <p class="me-nick">${H.esc(m.nick)} · 포인트 <b>${m.points.toLocaleString()}</b> · 도장 <b>${m.stamps}</b>곳 · 연속 방문 <b>${m.streak}</b>일</p>
          <p class="me-perk">${H.esc(L.perk)}</p>
        </section>

        ${next ? `<section class="me-next">
          <h2 class="sec">다음 자리, ${H.esc(next.name)}까지</h2>
          ${next.need.length ? `<ul class="need">${next.need.map((n) => `<li><span>${n.label}</span>${bar(n.have, n.want)}<b>${n.have} / ${n.want}</b></li>`).join('')}</ul>` : '<p>조건을 다 채웠어요. 다음 활동 때 올라갑니다.</p>'}
          <p class="muted small">포인트만으로는 오르지 않아요. 다녀온 곳에 도장을 찍어 주세요. <a href="/members#points">포인트 쌓는 법</a></p>
        </section>` : '<section class="me-next"><h2 class="sec">가장 안쪽 자리에 앉았어요</h2><p>명예석은 혼플의 마지막 자리입니다. 다녀온 곳에 한 줄 팁을 남겨 다음 사람을 도와주세요.</p></section>'}

        <section>
          <h2 class="sec">도장 책 <span class="muted small">${d.stamps.length}곳</span></h2>
          ${d.stamps.length ? `<ul class="stampbook">${d.stamps.map((s) => { const p = byId[s.space_id]; return `<li><a href="/place/${encodeURIComponent(s.space_id)}"><span class="st">${H.icon('i-stamp')}</span><b>${H.esc(p?.name || s.space_id)}</b><span>${H.esc(catLabel[s.cat] || '')} · ${H.esc(s.region || '')}</span><time>${s.created_at.slice(0, 10)}</time></a></li>`; }).join('')}</ul>`
            : '<p class="muted">아직 도장이 없어요. 다녀온 플레이스 페이지에서 <b>다녀왔어요</b>를 눌러 첫 도장을 찍어 보세요. <a href="/spaces">플레이스 둘러보기</a></p>'}
          ${Object.keys(d.progress.cats).length ? `<p class="chips me-cats">${Object.entries(d.progress.cats).map(([c, n]) => `<span class="chip">${H.esc(catLabel[c] || c)} ${n}</span>`).join('')}</p>` : ''}
        </section>

        <section>
          <h2 class="sec">배지 <span class="muted small">${got} / ${d.badges.length}</span></h2>
          <ul class="badge-grid">${d.badges.map((b) => `<li class="${b.got ? 'got' : ''}"><span class="bdg">${H.icon('i-stamp')}</span><b>${H.esc(b.name)}</b><span>${H.esc(b.how)}</span></li>`).join('')}</ul>
        </section>

        ${d.tips.length ? `<section><h2 class="sec">내가 남긴 한 줄 팁</h2><ul class="tip-list">${d.tips.map((t) => `<li><p>${H.esc(t.body)}</p><span><a href="/place/${encodeURIComponent(t.space_id)}">${H.esc(byId[t.space_id]?.name || t.space_id)}</a>${t.hidden ? ' · 운영자가 숨김' : ''}</span></li>`).join('')}</ul></section>` : ''}

        <section>
          <h2 class="sec">최근 포인트</h2>
          ${d.log.length ? `<table class="me-log"><tbody>${d.log.map((x) => `<tr><td>${H.esc(x.label)}${x.kind === 'stamp' && byId[x.ref] ? ` · ${H.esc(byId[x.ref].name)}` : ''}</td><td class="num">+${x.pts}</td><td class="muted">${x.created_at.slice(5, 10).replace('-', '.')}</td></tr>`).join('')}</tbody></table>` : '<p class="muted">아직 기록이 없어요.</p>'}
        </section>

        <section class="me-set">
          <h2 class="sec">설정</h2>
          <label class="agree"><input type="checkbox" data-set="show_badge" ${m.show_badge ? 'checked' : ''}><span>이야기 게시판과 답글에 자리 등급 표시하기 <span class="muted">(닉네임은 보이지 않아요)</span></span></label>
          <label class="agree"><input type="checkbox" data-set="show_rank" ${m.show_rank ? 'checked' : ''}><span>이달의 단골·명예석 명단에 닉네임 올리기 <span class="muted">(카운터석부터)</span></span></label>
          <div class="submit"><button class="btn ghost" type="button" data-logout>로그아웃</button></div>
          <details class="me-leave"><summary>탈퇴하기</summary>
            <p class="small muted">계정, 도장, 포인트, 한 줄 팁이 바로 지워지고 되돌릴 수 없어요. 게시판에 쓴 글과 답글은 익명 글로 남습니다.</p>
            <form data-leave><input type="password" name="password" placeholder="비밀번호" autocomplete="current-password" required><button class="btn ghost sm" type="submit">탈퇴</button></form>
          </details>
        </section>`;

      H.qsa('[data-set]', me).forEach((c) => c.addEventListener('change', async () => {
        try { await post('/api/member/me', { [c.dataset.set]: c.checked }); H.toast('저장했어요'); }
        catch (x) { H.toast(x.message); c.checked = !c.checked; }
      }));
      H.qs('[data-logout]', me).onclick = async () => {
        await post('/api/member/logout').catch(() => {});
        H.member.flag(false); location.href = '/';
      };
      H.qs('[data-leave]', me).addEventListener('submit', async (e) => {
        e.preventDefault();
        if (!confirm('정말 탈퇴할까요? 되돌릴 수 없어요.')) return;
        try { await post('/api/member/me', { password: e.target.password.value }, 'DELETE'); H.member.flag(false); alert('탈퇴했어요. 그동안 고마웠습니다.'); location.href = '/'; }
        catch (x) { H.toast(x.message); }
      });
    })();
  }

  /* ── /members : 이달의 단골 · 로그인 상태에 맞춘 버튼 ── */
  const rank = H.qs('[data-rank]');
  if (rank) {
    fetch('/api/member/rank').then((r) => (r.ok ? r.json() : null)).then((j) => {
      if (!j || (!j.month?.length && !j.honor?.length)) return;
      rank.hidden = false;
      H.qs('[data-rank-month]', rank).innerHTML = j.month.map((x) => `<li><b>${H.esc(x.nick)}</b>${H.lvBadge(x.level)}<span class="num">${x.pts}P</span></li>`).join('');
      if (j.honor.length) { H.qs('[data-rank-honor]', rank).hidden = false; H.qs('[data-rank-honor-list]', rank).textContent = j.honor.map((x) => x.nick).join(' · '); }
    }).catch(() => {});
  }
  const cta = H.qs('[data-mem-cta]');
  if (cta) H.member.me().then((m) => { if (m) cta.innerHTML = `<a class="btn lamp" href="/me">내 혼플 · ${H.esc(m.levelName)}</a>`; });
})();
