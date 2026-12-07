(() => {
  const card = document.querySelector('.adcard');
  const cardInner = document.querySelector('.palette-button-adcard.is-bottom');
  const pop = document.querySelector('.palette-button-adcard.pop-ad');
  const cs = (el) => el ? { display: getComputedStyle(el).display, visibility: getComputedStyle(el).visibility, rect: (() => { const r = el.getBoundingClientRect(); return [r.x, r.y, r.width, r.height].map(Math.round); })() } : null;
  return {
    url: location.href,
    version: document.documentElement.dataset.bfVersion,
    homeAdClass: document.documentElement.classList.contains('bf-home-ad'),
    htmlClass: document.documentElement.className,
    adcard: cs(card),
    adcardInner: cs(cardInner),
    popAd: cs(pop),
    adcardCount: document.querySelectorAll('.adcard').length,
    paletteAdCount: document.querySelectorAll('.palette-button-adcard').length,
    bannerHidden: !!document.querySelector('.bf-banner-blocked'),
    masks: document.querySelectorAll('.bf-mask').length
  };
})()
