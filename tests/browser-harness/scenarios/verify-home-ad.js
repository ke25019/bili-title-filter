(() => {
  const html = document.documentElement;
  const before = html.classList.contains('bf-home-ad');
  const host = document.createElement('div');
  host.id = 'bf-home-ad-fixture';
  host.innerHTML =
    '<div class="adcard" id="fixtureAdcard">' +
      '<div class="fixed-card-inner">' +
        '<div class="palette-button-adcard is-bottom" id="fixtureBottom">' +
          '<picture class="v-img ad-img"><img src="about:blank" alt="card"></picture>' +
          '<svg class="exit-icon"></svg><div class="detail-button">查看详情</div>' +
        '</div>' +
      '</div>' +
    '</div>' +
    '<div class="fixed-card is-bottom">' +
      '<div class="palette-button-adcard pop-ad" id="fixturePop">' +
        '<picture class="v-img ad-img"><img src="about:blank" alt="hovercard"></picture>' +
        '<div class="detail-button">查看详情</div>' +
      '</div>' +
      '<div class="btn-ad" id="fixtureBtn"><picture class="v-img ad-img"><img src="about:blank" alt="icon"></picture></div>' +
      '<div class="line" id="fixtureLine"></div>' +
    '</div>';
  document.body.appendChild(host);

  const state = () => ({
    adcard: getComputedStyle(document.getElementById('fixtureAdcard')).display,
    bottom: getComputedStyle(document.getElementById('fixtureBottom')).display,
    pop: getComputedStyle(document.getElementById('fixturePop')).display,
    btn: getComputedStyle(document.getElementById('fixtureBtn')).display,
    line: getComputedStyle(document.getElementById('fixtureLine')).display
  });

  const on = state();
  html.classList.remove('bf-home-ad');
  const off = state();
  html.classList.toggle('bf-home-ad', before);

  const out = { before, on, off, restored: html.classList.contains('bf-home-ad') };
  host.remove();
  return out;
})()
