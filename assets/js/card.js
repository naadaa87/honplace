/* 혼플 card.js — 공유용 이미지 카드 (캔버스에 그려 PNG 로 저장)
   혼자력 테스트 결과 카드와 관리자의 ‘SNS 카드’가 함께 씁니다.
   흰 바탕에 등불 노랑 한 가지만 쓰는 사이트 디자인을 그대로 따릅니다. */
(function () {
  const C = {};
  window.HCard = C;
  const INK = '#1c1c21', INK2 = '#55555c', INK3 = '#8c8c94', LAMP = '#f3b640', LINE = '#dededa';
  const SERIF = '"Gowun Batang", "Noto Serif KR", serif';
  const SANS = '"Pretendard Variable", Pretendard, "Apple SD Gothic Neo", "Noto Sans KR", sans-serif';

  /* 글자 폭에 맞춰 줄을 나눕니다. 띄어쓰기에서 먼저 끊고, 한 단어가 줄보다 길면 글자 단위로 끊습니다. */
  function wrap(g, text, maxW) {
    const out = [];
    for (const para of String(text || '').split('\n')) {
      let line = '';
      for (const word of para.split(' ')) {
        const tryLine = line ? line + ' ' + word : word;
        if (g.measureText(tryLine).width <= maxW) { line = tryLine; continue; }
        if (line) out.push(line);
        line = '';
        let chunk = '';
        for (const ch of word) {
          if (g.measureText(chunk + ch).width > maxW) { out.push(chunk); chunk = ch; } else chunk += ch;
        }
        line = chunk;
      }
      out.push(line);
    }
    return out;
  }
  function clamp(lines, n) {
    if (lines.length <= n) return lines;
    const cut = lines.slice(0, n);
    cut[n - 1] = cut[n - 1].replace(/.{1,2}$/, '') + '…';
    return cut;
  }

  /* spec: { kicker, title, sub, body, solo(1~5), chips[], foot, size:[w,h] } */
  C.draw = async function (canvas, spec) {
    const [W, H_] = spec.size || [1080, 1350];
    canvas.width = W; canvas.height = H_;
    try { await Promise.all([document.fonts.load(`700 80px ${SERIF}`), document.fonts.load(`500 40px ${SANS}`), document.fonts.load(`700 40px ${SANS}`)]); } catch { /* 글꼴을 못 받으면 기본 글꼴로 */ }
    const g = canvas.getContext('2d');
    const P = 96;                       // 좌우 여백
    g.fillStyle = '#fff'; g.fillRect(0, 0, W, H_);
    g.fillStyle = LAMP; g.fillRect(0, 0, W, 28);
    g.textBaseline = 'alphabetic';

    /* 머리말 */
    let y = 150;
    g.beginPath(); g.arc(P + 11, y - 12, 11, 0, Math.PI * 2); g.fillStyle = LAMP; g.fill();
    g.fillStyle = INK2; g.font = `500 32px ${SANS}`;
    g.fillText(spec.kicker || '혼자 가기 좋은 플레이스', P + 36, y);

    /* 제목 */
    y += 120;
    let size = 96;
    g.fillStyle = INK;
    let lines;
    for (;;) {
      g.font = `700 ${size}px ${SERIF}`;
      lines = wrap(g, spec.title, W - P * 2);
      if (lines.length <= 3 || size <= 60) break;
      size -= 8;
    }
    lines = clamp(lines, 3);
    for (const l of lines) { g.fillText(l, P, y); y += Math.round(size * 1.32); }

    /* 부제 */
    if (spec.sub) {
      g.fillStyle = '#9a6512'; g.font = `700 36px ${SANS}`;
      y += 4;
      for (const l of clamp(wrap(g, spec.sub, W - P * 2), 2)) { g.fillText(l, P, y); y += 52; }
    }

    /* 혼자 지수 — 불 켜진 자리 */
    if (spec.solo) {
      y += 30;
      for (let i = 0; i < 5; i++) {
        g.beginPath(); g.arc(P + 22 + i * 62, y, 22, 0, Math.PI * 2);
        if (i < spec.solo) { g.fillStyle = LAMP; g.fill(); } else { g.fillStyle = '#fff'; g.fill(); g.lineWidth = 3; g.strokeStyle = LINE; g.stroke(); }
      }
      g.fillStyle = INK2; g.font = `500 32px ${SANS}`;
      g.fillText(`혼자 지수 ${spec.solo} / 5`, P + 5 * 62 + 16, y + 11);
      y += 70;
    }

    /* 본문 */
    const footTop = H_ - 190;
    if (spec.body) {
      y += 36;
      g.fillStyle = INK2; g.font = `500 40px ${SANS}`;
      const room = Math.max(1, Math.floor((footTop - (spec.chips?.length ? 110 : 30) - y) / 62) + 1);
      for (const l of clamp(wrap(g, spec.body, W - P * 2), room)) { g.fillText(l, P, y); y += 62; }
    }

    /* 꼬리표 */
    if (spec.chips?.length) {
      g.font = `500 30px ${SANS}`;
      let x = P; const cy = footTop - 70;
      for (const c of spec.chips.slice(0, 4)) {
        const w = g.measureText(c).width + 44;
        if (x + w > W - P) break;
        g.beginPath(); g.roundRect(x, cy - 40, w, 58, 29); g.fillStyle = '#f3f3f0'; g.fill();
        g.fillStyle = INK; g.fillText(c, x + 22, cy);
        x += w + 14;
      }
    }

    /* 바닥 */
    g.fillStyle = INK; g.fillRect(P, footTop, W - P * 2, 3);
    g.font = `700 44px ${SERIF}`; g.fillStyle = INK;
    g.fillText('혼플', P, footTop + 84);
    g.font = `500 32px ${SANS}`; g.fillStyle = INK3;
    const foot = spec.foot || 'honplace.com';
    g.fillText(foot, W - P - g.measureText(foot).width, footTop + 80);
    return canvas;
  };

  C.save = function (canvas, name) {
    canvas.toBlob((b) => {
      if (!b) return;
      const a = document.createElement('a');
      a.download = name || 'honplace-card.png';
      a.href = URL.createObjectURL(b);
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    }, 'image/png');
  };

  /* 그려서 바로 저장하거나, 휴대폰이면 공유 창으로 넘깁니다 */
  C.make = async function (spec, name) {
    const c = document.createElement('canvas');
    await C.draw(c, spec);
    const blob = await new Promise((r) => c.toBlob(r, 'image/png'));
    try {
      const file = new File([blob], name, { type: 'image/png' });
      if (navigator.canShare && navigator.canShare({ files: [file] }) && /Android|iPhone|iPad/i.test(navigator.userAgent)) {
        await navigator.share({ files: [file], title: spec.title });
        return;
      }
    } catch (e) { if (e && e.name === 'AbortError') return; }
    C.save(c, name);
  };
})();
