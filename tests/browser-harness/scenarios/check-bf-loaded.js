(() => ({
  url: location.href,
  bfLoaded: !!window.__BF_CONTENT_LOADED__,
  host: !!document.getElementById('bili-filter-host'),
  version: document.documentElement.dataset.bfVersion || null,
  tick: document.documentElement.dataset.bfTick || null,
  hydrated: document.documentElement.dataset.bfHydrated || null,
  htmlClass: document.documentElement.className,
  chromeKeys: typeof chrome !== 'undefined' ? Object.keys(chrome).slice(0, 20) : null
}))()
