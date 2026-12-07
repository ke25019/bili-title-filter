/**
 * B站屏蔽助手 - 内容脚本
 * （版本号只写在 manifest.json 里，代码里不再重复，免得哪天忘了同步）
 * ---------------------------------------------------------------
 * 功能：
 *  1. 按用户自定义的「标题屏蔽词」屏蔽视频卡片
 *  2. 两种屏蔽方式：
 *     - mask：把封面 + 标题合成一整块「根据您的屏蔽词已将此视频屏蔽」区域
 *             （鼠标悬停可临时查看该视频）
 *     - hide：直接从页面上移除，就像这个视频没出现过
 *  3. 分区推广屏蔽（卡片级 blockTypes）：屏蔽该分区的每一张推广卡片
 *  4. 首页顶部轮播横幅屏蔽（blockBanner）：独立开关，只作用于首页那一块
 *  5. 标题栏附近的悬浮面板可自由拖动，位置自动记忆
 *  6. 自动适配 B 站 web 端深色模式
 *
 * 分区识别策略（全部结论来自真实浏览器实测，不依赖单一 class）：
 *   a) 先看卡片内链接指向哪个站（live.bilibili.com / bangumi / cheese ...）
 *   b) 已知卡片类名优先；BEM 子元素回推到块根（xxx__el → .xxx）
 *   c) 都不是时，向上找**同时包含标题与封面**的那一层作为卡片
 *   d) 任何一步无法确认就跳过 —— 宁可不屏蔽，也绝不乱遮导致页面空白
 */
(function () {
  'use strict';

  if (window.__BF_CONTENT_LOADED__) return;
  window.__BF_CONTENT_LOADED__ = true;

  var DEFAULTS = window.BF_DEFAULTS;
  var TYPES = window.BF_TYPES;
  var normalize = window.bfNormalize;

  /* ------------------------------------------------------------------
   * 页面选择器
   * ------------------------------------------------------------------ */

  /** 视频 / 推广卡片容器（已知类名，实测于 2025 年 B 站首页 / 搜索页 / 播放页） */
  var CARD_SELECTOR = [
    '.bili-video-card',
    '.feed-card',
    '.bili-feed-card',
    '.bili-live-card',
    '.video-card',
    '.video-page-card-small',
    '.video-page-special-card-small',
    '.bili-dyn-card-video',
    '.bili-dyn-card-article',
    '.rank-item',
    '.spread-module',
    '.small-item',
    '.live-card',
    '.bili-bangumi-card',
    '.bili-movie-card',
    '.bili-cheese-card',
    '.bili-manga-card',
    '.bili-note-card',
    '.bili-article-card',
    '.bili-opus-card',
    /* 注意：.floor-card / .floor-card-inner 是"楼层里的卡片"，其真实结构
       （实测）是 .floor-card-inner > 封面 + 标题，由通用识别用
       「命中链接 + 标题 + 封面」定位，因此不写死在这里。 */
    '.anime-list-item'
  ].join(',');

  /** 标题所在元素（按优先级排列） */
  var TITLE_SELECTORS = [
    '.bili-video-card__info--tit',
    '.bili-live-card__info--tit',
    '.video-page-card-small__info__title',
    '.video-page-special-card-small__title',
    '.bili-bangumi-card__info--title',
    '.bili-movie-card__info--title',
    '.bili-cheese-card__info--title',
    '.bili-manga-card__info--title',
    '.bili-article-card__info--title',
    '.anime-list-item-title',
    '.floor-title',
    '.video-name',
    '.title',
    '.r-info .title',
    '.info .title',
    '.content .title',
    '[class*="--tit"]',
    '[class*="__tit"]',
    '[class*="card-title"]',
    '[class*="item-title"]',
    'h3[title]',
    'a[title]'
  ];

  /** UP 主名称所在元素 */
  var UP_SELECTORS = [
    '.bili-video-card__info--author',
    '.bili-video-card__info--owner',
    '.bili-live-card__info--uname',
    '.up-name',
    '.name',
    '.bili-video-card__info--bottom .name'
  ];

  /**
   * 横幅 / 轮播属于"板块推广位"，只由板块级开关负责，卡片级不碰。
   *
   * 注意：这里**不能**再用 `[class*="banner"]` / `[class*="carousel"]` 这种子串匹配。
   * B 站会把分区楼层包在类名带 banner 的容器里（实测 `bfSkip=banner` 的漫画卡就是这样），
   * 子串匹配会把整类分区推广位当成横幅一起跳过 —— 而它们其实只是普通楼层卡片。
   * 只列真正的顶部轮播 / 头部横幅容器。
   */
  var BANNER_EXCLUDE = '.carousel-area, .carousel-container, .carousel, .vui_carousel, ' +
    '.recommended-swipe, .recommended-swipe-core, .recommended-swipe-body, ' +
    '.recommended-swipe-body-normal, .recommended-swipe-body-loading, ' +
    '.recommended-swipe-body-error, .recommended-swipe-body-nothing, ' +
    '.bili-header__banner';

  /**
   * 首页广告（2026-12 新版首页）：
   *   .adcard                              固定全屏层，里面放右下角悬浮广告卡
   *   .palette-button-adcard               广告卡本体（is-bottom = 右下角常驻；pop-ad = 首次打开的弹窗）
   *
   * 实测结构：
   *   <div class="adcard">
   *     <div class="fixed-card-inner">
   *       <div class="palette-button-adcard is-bottom" style="left: 981px">…</div>
   *     </div>
   *   </div>
   * 首次打开时的弹窗是另一棵树里的 .palette-button-adcard.pop-ad（在 .fixed-card 内）；
   * 关闭卡片后右侧还会留下一个 40×40 的 .btn-ad 广告图标（连接线是 .line）。
   * 这几块都只由「首页广告屏蔽」这一个开关负责，和顶部轮播、分区推广卡互不影响。
   */
  var HOME_AD_CLASS = 'bf-home-ad';

  /**
   * 播放器页面上的广告位（全部为实测值）：
   *   #slide_ad / .slide-ad-exp            贴片横幅广告位
   *   .ad-report.left-banner               播放器下方那条横幅（实测 <a class="ad-report strip-ad left-banner">，880×73）
   *   .video-card-ad-small                 右栏广告卡
   *   .video-page-special-card-small       右栏推荐流里的推广卡（实测：普通推荐卡是 .video-page-card-small，
   *                                        推广卡带 special；它同时也在 CARD_SELECTOR 里，
   *                                        所以还要靠 isPlayerAdSlot 拦住"被当卡片盖遮罩"那条路）
   * 只列广告位**本体**的 id / 专属类名，绝不往上收 —— 1.5.1~1.5.8 的事故全出在上收那一步。
   * 与 content.css 里那条规则一一对应。
   */
  var PLAYER_AD_SELECTOR = '#slide_ad, .slide-ad-exp, .ad-report.left-banner, ' +
    '.video-card-ad-small, .video-page-special-card-small';

  /**
   * 播放器活动横幅（实测结构，由用户从真机元素面板提供）：
   *   .inside-wrp
   *     ├ .left  > .l-inside > .hinter-msg > <b>投稿小剧场 瓜分万元奖金~</b>
   *     └ .right > .inside-bg[title] > .b-img > img[src*="/bfs/activity-plat/"]
   * `.inside-wrp` 这个类名太通用，不敢直接写进 CSS 选择器，所以由脚本校验结构之后再打标隐藏。
   */
  var ACTIVITY_BANNER_SELECTOR = '.inside-wrp';
  var PLAYER_AD_BANNER_CLASS = 'bf-ad-hidden';

  /**
   * 广告位里一旦出现这些元素，说明选择器打偏了（B 站换了结构），立即放弃屏蔽。
   * 依据 AGENTS §3「无法确认时宁可不屏蔽」：播放器、弹幕面板、顶栏一个都不能碰。
   */
  var PLAYER_AD_FORBIDDEN = [
    '#danmukuBox', '.danmaku-box', '.bpx-player-container', '.bilibili-player',
    'video', '.bili-header', '#biliMainHeader', 'header'
  ].join(', ');

  /** 顶栏 / 导航区域：分区识别时必须跳过，否则会把「直播」入口当成直播卡片 */
  var NAV_EXCLUDE = [
    'header',
    'nav',
    '#bili-filter-host',
    '#nav-searchform',
    '.bili-header',
    '.mini-header',
    '#biliMainHeader',
    '.international-header',
    '.center-search-container',
    '.channel-icons',
    '.channel-items__left',
    '.channel-items__right',
    '.channel-link',
    '.channel-entry',
    '.channel-panel',
    '.default-entry',
    '.nav-link',
    '.left-entry',
    '.right-entry',
    '.v-popup',
    '.v-popup-wrap',
    '.popover',
    '.bili-dropdown',
    /* 实测补充：这两个区域里藏着 0×0 的隐藏推广链接，曾被误判成卡片 */
    '.header-channel',
    '.palette-button-outer',
    '.palette-button-inner',
    /* 登录相关区域：登录卡片里的链接会命中「其他推广」的域名规则，
       把整块登录面板当成推广屏蔽掉（有人反馈过），这里明确排除 */
    '[class*="login"]',
    '[id*="login"]',
    '.passport',
    '.bili-login'
  ].join(',');

  /** 卡片容器语义提示（仅作为最末位的兜底提示，不再作为主要判据） */
  var CARD_HINT_RE = /card|item|module|entry|video|live|bangumi|pgc|media|floor|short|cover/i;

  var MASK_ICON_SVG =
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" ' +
    'stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
    '<path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94"/>' +
    '<path d="M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19"/>' +
    '<path d="M14.12 14.12a3 3 0 1 1-4.24-4.24"/>' +
    '<line x1="1" y1="1" x2="23" y2="23"/></svg>';

  /* ------------------------------------------------------------------
   * 运行时状态
   * ------------------------------------------------------------------ */

  var settings = normalize(null);
  var matcher = null;
  var isDark = false;
  /** 当前扩展版本（从 manifest 读，写在 <html data-bf-version> 上，方便确认加载的是哪一版） */
  var BF_VERSION = '';
  try {
    if (typeof chrome !== 'undefined' && chrome.runtime && chrome.runtime.getManifest) {
      BF_VERSION = chrome.runtime.getManifest().version || '';
    }
  } catch (e) { BF_VERSION = ''; }

  /** 上一次写进 storage 的 B 站深色状态（避免每轮 tick 都写存储） */
  var savedSiteTheme = null;
  var sessionBlocked = 0;
  var totalBlocked = 0;

  var dirtyCards = new Set();
  var trackedCards = new Set();
  var hoverBound = new WeakSet();
  var flushTimer = null;
  var pendingFullScan = false;
  var lastScanAt = 0;
  var lastSectionScanAt = 0;
  var lastPlaceholderCheck = 0;

  /**
   * 被尺寸安全阀拦下的卡片：等页面排版出来再试。
   *
   * 实测（首页首次加载）：部分卡片在第一次扫描时还是 0×0（图片/网格还没排版），
   * 被 `isPlausibleCardSize` 当成"隐藏元素"跳过；而这条路径原本没有任何重试，
   * 于是它们会一直不屏蔽，直到用户手动开关一次插件触发全量重扫。
   * 这里只记下来、不在 0×0 时硬屏蔽（安全阀仍然有效），由 tick 节流重试，
   * 尺寸正常后才真正打标。上限 8 次，避免隐藏元素被无限重试。
   */
  var sizeRetry = new Map();
  var SIZE_RETRY_MAX = 8;

  /** 上一次首页推广位巡检时间（tick 里节流用） */
  var lastPromoScanAt = 0;

  /**
   * B 站是「服务端渲染 + Vue 水合」的页面，**在它完成第一次水合之前改 DOM 会把它整棵搞崩**。
   *
   * 实测（Edge 153 / 2026-09，播放页 BV1HqaN6NEpE，1440×900）：
   *   - 内容脚本在 DOMContentLoaded（实测 852ms）就开始扫，并往命中的卡片里插 .bf-mask 子节点
   *   - B 站的 Vue 拿 SSR 出来的结构做水合时发现**子节点数量对不上** → 整棵 #app 重渲染
   *   - 结果：#biliMainHeader 永远是空的，顶栏（首页/番剧/直播/搜索/头像）整排消失，
   *     看起来像「页面被重载了一遍、导航栏被删了」
   *
   * 拿独立实验对照过（同一张侧栏卡片、同一时刻）：
   *   - 只插一个子节点  → 顶栏消失（导航链接 7 个变 0 个）
   *   - 只加一个类名    → 顶栏完好
   * 所以危险的是「挂子节点」，不是「改类名」；但保险起见，水合之前一个 DOM 都不动。
   *
   * 水合完成的天然信号：#app 上的 data-server-rendered 被 Vue 摘掉。
   * 实测那一刻是 2423ms，同一时刻 .bili-header 才第一次出现在 DOM 里。
   */
  var hydrationDone = false;
  /** 兜底上限：万一某个页面等不到那个信号，也不能永远不屏蔽 */
  var HYDRATION_MAX_WAIT = 8000;

  var hostEl = null;
  var shadow = null;
  var panelOpen = false;
  var userPositioned = false;

  /* ------------------------------------------------------------------
   * 工具函数
   * ------------------------------------------------------------------ */

  function log() {
    if (!settings.debug) return;
    var args = Array.prototype.slice.call(arguments);
    args.unshift('[B站屏蔽助手]');
    console.log.apply(console, args);
  }

  function storageGet(area, keys) {
    return new Promise(function (resolve) {
      try {
        var maybe = chrome.storage[area].get(keys);
        if (maybe && typeof maybe.then === 'function') {
          maybe.then(function (v) { resolve(v || {}); }, function () { resolve({}); });
        } else {
          chrome.storage[area].get(keys, function (v) { resolve(v || {}); });
        }
      } catch (e) {
        resolve({});
      }
    });
  }

  function storageSet(area, obj) {
    return new Promise(function (resolve) {
      try {
        var maybe = chrome.storage[area].set(obj);
        if (maybe && typeof maybe.then === 'function') {
          maybe.then(function () { resolve(true); }, function () { resolve(false); });
        } else {
          chrome.storage[area].set(obj, function () { resolve(true); });
        }
      } catch (e) {
        resolve(false);
      }
    });
  }

  /** 计算背景色亮度，用于兜底判断深色 / 浅色 */
  function bgLuminance(color) {
    if (!color) return null;
    var m = /rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)(?:[,\s/]+([\d.]+))?\s*\)/i.exec(color);
    if (!m) return null;
    var a = m[4] === undefined ? 1 : parseFloat(m[4]);
    if (a < 0.15) return null;
    var r = parseFloat(m[1]) / 255;
    var g = parseFloat(m[2]) / 255;
    var b = parseFloat(m[3]) / 255;
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  }

  function normalizeHref(href) {
    return String(href || '').replace(/[?#].*$/, '').replace(/\/+$/, '');
  }

  function getType(key) {
    for (var i = 0; i < TYPES.length; i++) {
      if (TYPES[i].key === key) return TYPES[i];
    }
    return null;
  }

  function typeLabel(key) {
    var t = getType(key);
    return t ? t.label : key;
  }

  /* ------------------------------------------------------------------
   * 屏蔽词匹配
   * ------------------------------------------------------------------ */

  function rebuildMatcher() {
    var keywords = (settings.keywords || []).filter(function (k) {
      return k && k.trim();
    });

    var compiled = keywords.map(function (raw) {
      var kw = raw.trim();
      if (settings.useRegex) {
        try {
          return { raw: kw, re: new RegExp(kw, settings.caseSensitive ? '' : 'i') };
        } catch (e) {
          log('正则表达式无效，已按普通文本处理：', kw);
          return { raw: kw, plain: kw };
        }
      }
      return { raw: kw, plain: settings.caseSensitive ? kw : kw.toLowerCase() };
    });

    matcher = function match(text) {
      if (!text) return null;
      var hay = String(text);
      var hayLower = settings.caseSensitive ? hay : hay.toLowerCase();
      for (var i = 0; i < compiled.length; i++) {
        var c = compiled[i];
        if (c.re) {
          if (c.re.test(hay)) return c.raw;
        } else if (hayLower.indexOf(c.plain) !== -1) {
          return c.raw;
        }
      }
      return null;
    };
  }

  /* ------------------------------------------------------------------
   * 卡片解析
   * ------------------------------------------------------------------ */

  function isNestedCard(el) {
    var parent = el.parentElement;
    if (!parent) return false;
    var outer = parent.closest('[data-bf-card]');
    if (!outer) return false;
    // v1.7.3 修：以前只要祖先被我们标记过（data-bf-card）就跳过，
    // 但 clearBlock（放过一张卡时）**也会**打这个标记 —— 于是外层一旦被"放过"，
    // 里面真正的卡片就永远被跳过：不打标记、也没有任何重试，
    // 表现就是「看得见、尺寸正常、却从来没被屏蔽」。
    // 实测首页那些带阴影的推广位（.floor-single-card > .floor-card > .floor-card-inner）
    // 就是这样漏掉的。只有外层卡真的处于屏蔽状态，才该跳过里面的。
    return outer.dataset.bfState === 'blocked';
  }

  function textOf(el) {
    if (!el) return '';
    var t = el.getAttribute && el.getAttribute('title');
    if (t && t.trim()) return t.trim();
    return (el.textContent || '').replace(/\s+/g, ' ').trim();
  }

  /**
   * 分区徽标（封面左上角那个「番剧 / 直播」小标签）绝不能被当成视频标题。
   *
   * 实测证据（用户从首页「分区推荐」卡片 Copy outerHTML）：
   *   <a href="//www.bilibili.com/bangumi/play/ep468949">
   *     <div class="cover-shim">…封面…</div>
   *     <div class="badge"><svg class="icon-title"/><span class="floor-title">番剧</span></div>
   *   </a>
   * 徽标里用的正是 .floor-title —— 与标题选择器同名，而且就在封面链接内部。
   * 不排除它会导致两个真实 bug：
   *   1) resolveCardTarget 会在**封面链接**上就找到"标题 + 封面"，把封面链接当成一整张卡片；
   *   2) getTitle 会拿「番剧」两个字去比对屏蔽词，卡片真正的标题被彻底忽略。
   */
  function isBadgeLabel(el) {
    if (!el || !el.closest) return false;
    return !!el.closest('.badge, [class*="badge"], [class*="tag-label"]');
  }

  function getTitle(card) {
    for (var i = 0; i < TITLE_SELECTORS.length; i++) {
      var el = card.querySelector(TITLE_SELECTORS[i]);
      if (!el) continue;
      var t = textOf(el);
      if (t && !isBadgeLabel(el)) return t;
    }
    var anchor = card.querySelector('a[title]');
    if (anchor) {
      var at = anchor.getAttribute('title');
      if (at && at.trim() && !isBadgeLabel(anchor)) return at.trim();
    }
    var own = card.getAttribute('title');
    if (own && own.trim()) return own.trim();
    return '';
  }

  function getUpName(card) {
    for (var i = 0; i < UP_SELECTORS.length; i++) {
      var el = card.querySelector(UP_SELECTORS[i]);
      if (!el) continue;
      var t = textOf(el);
      if (t) return t;
    }
    return '';
  }

  /** UP 主主页链接里的那串数字 ID（卡片里指向 space.bilibili.com/<id> 的链接） */
  function getUpUid(card) {
    var a = card.querySelector('a[href*="space.bilibili.com/"]');
    if (!a) return '';
    var m = /space\.bilibili\.com\/(\d+)/.exec(a.getAttribute('href') || '');
    return m ? m[1] : '';
  }

  /**
   * 白名单命中判定。
   *
   * 名单项与 UP 名字比对，**按"包含"匹配**（忽略大小写，双向都算）：
   * 屏蔽词本身就是按包含匹配的，如果白名单要求完全一致，就会出现
   * 「关键词填「某UP」、白名单填「某UP主」→ 还是被屏蔽」这种绕不过去的情况
   * （站内搜索结果页尤其容易撞上，因为卡片上的名字写法和首页不一定完全一样）。
   * 纯数字的项仍按主页数字 ID 精确比对。
   * 命中之后关键词和分区开关都不再作用于这张卡片 —— 白名单就是"这个 UP 永远别屏蔽"。
   */
  function isWhitelisted(card) {
    var list = settings.whitelist || [];
    if (!list.length) return false;
    var name = getUpName(card).trim().toLowerCase();
    var uid = getUpUid(card);
    for (var i = 0; i < list.length; i++) {
      var w = String(list[i] == null ? '' : list[i]).trim();
      if (!w) continue;
      if (uid && w === uid) return true;
      if (!name) continue;
      var wl = w.toLowerCase();
      if (wl === name || name.indexOf(wl) !== -1 || wl.indexOf(name) !== -1) return true;
    }
    return false;
  }

  /** 统计元素内「多少个不同的」该类型链接（同一张卡片的封面+标题链接算 1 个） */
  function countDistinctEntries(el, hrefRe) {
    if (!el || !el.querySelectorAll) return 0;
    var list = [];
    // 有些卡片的**根节点本身就是封面链接**（<a class="..."> 里面放封面 + 标题），
    // querySelectorAll 不包含自身，必须把它一起算进来，否则会漏掉这张卡的链接特征。
    if (el.matches && el.matches('a[href]')) list.push(el);
    var anchors = el.querySelectorAll('a[href]');
    for (var a = 0; a < anchors.length; a++) list.push(anchors[a]);
    var seen = Object.create(null);
    var n = 0;
    for (var i = 0; i < list.length; i++) {
      var href = list[i].getAttribute('href') || '';
      if (!hrefRe.test(href)) continue;
      var key = normalizeHref(href);
      if (seen[key]) continue;
      seen[key] = 1;
      n++;
      if (n > 8) break;
    }
    return n;
  }

  /** 元素内部「最外层」的已知卡片数量（> 1 说明它是列表容器而不是卡片） */
  function countTopCards(el) {
    if (!el || !el.querySelectorAll) return 0;
    var all = el.querySelectorAll(CARD_SELECTOR);
    var n = 0;
    for (var i = 0; i < all.length; i++) {
      var parent = all[i].parentElement;
      if (!parent || !parent.closest(CARD_SELECTOR)) n++;
      if (n > 1) return n;
    }
    return n;
  }

  /** 在作用域内找到"标题"元素（含自身）。分区徽标上的文字（「番剧」「直播」）不算标题。 */
  function findTitleEl(scope) {
    if (!scope) return null;
    for (var i = 0; i < TITLE_SELECTORS.length; i++) {
      var sel = TITLE_SELECTORS[i];
      if (scope.matches && scope.matches(sel) && isTitleish(scope) && !isBadgeLabel(scope)) return scope;
      if (!scope.querySelector) continue;
      var el = scope.querySelector(sel);
      if (!el) continue;
      if (isBadgeLabel(el)) {
        // 同一个选择器可能还匹配到真正的标题（.floor-title 既是徽标文案、也是楼层标题的类名）
        var list = scope.querySelectorAll(sel);
        el = null;
        for (var k = 0; k < list.length; k++) {
          if (!isBadgeLabel(list[k])) { el = list[k]; break; }
        }
        if (!el) continue;
      }
      if (isTitleish(el)) return el;
    }
    return null;
  }

  /**
   * 标题一般是叶子节点，且文字不会太长。
   *
   * 元素个数上限不能定得太死：实测首页「分区推荐」里的**直播卡片**，
   * 标题 <p class="title"> 里塞着「直播中」角标 ——
   * <div class="living"><picture><source><source><img></picture><span>直播中</span></div>，
   * 一共 8 个后代元素，旧的上限 4 直接把整个标题判掉，卡片因此完全识别不出来
   * （直播推广卡片开了开关也不屏蔽）。所以放宽到 12：
   * 真正的容器配上 150 字的文字上限依然会被排除。
   */
  function isTitleish(el) {
    if (!el) return false;
    var text = (el.textContent || '').replace(/\s+/g, ' ').trim();
    if (!text || text.length > 150) return false;
    if (el.querySelectorAll && el.querySelectorAll('*').length > 12) return false;
    return true;
  }

  /** 作用域内是否有封面图 */
  function hasCoverInside(el) {
    return !!(el.querySelector && el.querySelector('img, picture, [class*="cover"], [class*="image"]'));
  }

  /**
   * 尺寸是否像"一张卡片"。
   * 真实浏览器里严格执行（这正是防止整页被遮蔽的关键）；
   * jsdom 等拿不到尺寸的环境（rect 全为 0）视为"未知"，交给结构判据兜底。
   */
  /**
   * 当前环境是否有真实排版引擎（能给出非零尺寸）。
   * 注意：这里**不做缓存** —— 首次调用可能发生在 body 还没渲染好时，
   * 一旦缓存为 false，尺寸安全阀就会整场失效。
   * 每次只多一次 getBoundingClientRect，代价可忽略。
   */
  function hasLayoutEngine() {
    var r = document.body ? document.body.getBoundingClientRect() : null;
    return !!(r && r.width > 0 && r.height > 0);
  }

  function isPlausibleCardSize(el) {
    if (!el || !el.getBoundingClientRect) return true;
    var r = el.getBoundingClientRect();
    if (!r || (!r.width && !r.height)) {
      // 真实浏览器里 0 尺寸 = 隐藏元素（display:none 等）→ 不要遮蔽它
      return !hasLayoutEngine();
    }
    var vw = window.innerWidth || 1280;
    var vh = window.innerHeight || 800;
    // 上限放宽到"能挡住 B 站首页左上角那个 2 列大块（实测 580×485，约占视口 25%）"，
    // 同时仍然拦得住真正的灾难：整页容器（实测 1401×808）和全宽容器。
    if (r.width > 1200 || r.height > 800) return false;
    if (r.width * r.height > vw * vh * 0.35) return false;
    return true;
  }

  function commonAncestor(a, b) {
    if (!a || !b) return null;
    if (a.contains(b)) return a;
    if (b.contains(a)) return b;
    var el = b.parentElement;
    while (el) {
      if (el.contains(a)) return el;
      el = el.parentElement;
    }
    return null;
  }

  /** 候选容器是否"安全"：不是列表、不装别的卡片、尺寸像卡片 */
  function isSafeCardTarget(el, hrefRe) {
    if (!el || el === document.body || el === document.documentElement) return false;
    if (countDistinctEntries(el, hrefRe) > 1) return false;   // 内含多个同分区条目 → 是列表
    if (countTopCards(el) > 1) return false;                  // 内含别的卡片 → 是容器
    if (!isPlausibleCardSize(el)) return false;               // 尺寸不像一张卡片
    return true;
  }

  /** B 站用 BEM 命名：bili-live-card__image--link 的块根是 bili-live-card */
  function bemRootOf(el) {
    var cls = typeof el.className === 'string' ? el.className : '';
    var m = /(?:^|\s)([a-z0-9-]+?)__/i.exec(cls);
    return m ? m[1] : null;
  }

  /**
   * 推断"该推广条目"对应的卡片容器。
   *
   * 关键点：向上找到第一层**同时包含标题与封面**的祖先，
   * 这样遮蔽区域天然覆盖「封面 + 标题」，与视频卡片的表现一致；
   * 任何一步无法确认就返回 null —— 宁可不屏蔽，也绝不乱遮一通。
   */
  function resolveCardTarget(a, hrefRe) {
    // 1) 已经在已知卡片结构里：取最外层的那张卡片
    var known = a.closest(CARD_SELECTOR);
    if (known) {
      var outer = known;
      while (outer.parentElement && outer.parentElement.matches &&
             outer.parentElement.matches(CARD_SELECTOR) &&
             isSafeCardTarget(outer.parentElement, hrefRe)) {
        outer = outer.parentElement;
      }
      return isSafeCardTarget(outer, hrefRe) ? outer : null;
    }

    // 1.5) 首页「分区推广位」（带分区徽标的那种）走一条确定路径。
    // 实测结构（用户从真机给的完整 DOM）：
    //   .floor-single-card > .floor-card.single-card > .floor-card-inner
    //       > .cover-container（封面 <a> + .badge > .floor-title（徽标，如「赛事」「直播」「课堂」））
    //       > .pb-16.px-12 > p.title.indent-initial（真标题）
    // 这类卡不在 CARD_SELECTOR 里，只能靠下面第 3 步"往上找带标题的一层"；
    // 而 TITLE_SELECTORS 里恰好有 .floor-title —— 它就是徽标本身：
    //   · 徽标被当成标题 → 解析停在封面 <a> 上（遮错元素）
    //   · 徽标被 isBadgeLabel 排除、而通用逻辑又没找到别的标题 → 一路爬到网格容器，
    //     被"内含别的卡片"拒掉 → 返回 null → 这张卡永远不处理
    //     （表现：分区全开、这张推广位却一直不屏蔽，且身上没有任何 bf 标记）
    // 所以这里直接按已知结构定位卡片本体。
    var floorBox = a.closest('.floor-card-inner');
    if (floorBox && floorBox !== a && hasTitleInside(floorBox) && hasCoverInside(floorBox) &&
        isSafeCardTarget(floorBox, hrefRe)) {
      return floorBox;
    }
    // 2) BEM 块根：bili-live-card__image--link -> .bili-live-card
    var root = bemRootOf(a);
    if (root) {
      var byRoot = a.closest('.' + root);
      if (byRoot && hasTitleInside(byRoot) && isSafeCardTarget(byRoot, hrefRe)) return byRoot;
    }

    // 3) 通用推断：向上找同时含「标题」和「封面」的那一层
    var scope = a;
    for (var i = 0; i < 6 && scope && scope !== document.body; i++) {
      if (!isSafeCardTarget(scope, hrefRe)) return null;
      if (findTitleEl(scope) && hasCoverInside(scope)) return scope;
      scope = scope.parentElement;
    }
    return null;
  }

  function hasTitleInside(el) {
    return !!findTitleEl(el);
  }

  /** 该卡片命中的所有具体分区类型（不含 other 兜底） */
  function matchSpecificTypes(card) {
    var hrefs = '';
    // 卡片根节点可能就是链接本身（漫画这类组件常见：<a> 里直接放封面 + 标题），
    // 只扫后代 <a> 会把这张卡唯一的链接漏掉，类型就永远判不出来。
    if (card.matches && card.matches('a[href]')) {
      hrefs += ' ' + (card.getAttribute('href') || '');
    }
    var anchors = card.querySelectorAll('a[href]');
    for (var i = 0; i < anchors.length && i < 20; i++) {
      hrefs += ' ' + (anchors[i].getAttribute('href') || '');
    }
    var cls = typeof card.className === 'string' ? card.className : '';
    var hits = [];
    for (var j = 0; j < TYPES.length; j++) {
      var t = TYPES[j];
      if (t.key === 'other') continue;
      if ((t.href && hrefs && t.href.test(hrefs)) || (t.cls && cls && t.cls.test(cls))) hits.push(t.key);
    }
    if (card.querySelector('.bili-video-card__stats--ad, .bili-video-card__info--ad, .ad-report, .video-card-ad-small')) {
      if (hits.indexOf('ad') === -1) hits.push('ad');
    }
    return hits;
  }

  function anchorHrefsMatch(card, hrefRe) {
    if (card.matches && card.matches('a[href]') && hrefRe.test(card.getAttribute('href') || '')) return true;
    var anchors = card.querySelectorAll('a[href]');
    for (var i = 0; i < anchors.length && i < 20; i++) {
      if (hrefRe.test(anchors[i].getAttribute('href') || '')) return true;
    }
    return false;
  }

  /**
   * 卡片封面左上角的分区徽标文字。
   *
   * B 站把「这张推广属于哪个分区」直接标在封面上（实测文案：番剧、国创、综艺、电影、
   * 课堂、直播、赛事…），这是最可靠的判据 —— 光看链接分不出来：
   *   - 番剧 / 国创 / 综艺 / 电影的推广卡片，链接全都是 //www.bilibili.com/bangumi/play/epXXXX
   *   - 赛事卡片多半是「直播预约」，链接是 live.bilibili.com 的直播间
   * 按链接判定就会出现「开番剧把国创、综艺、电影一起屏蔽」「赛事开关点了没反应」。
   */
  var BADGE_SELECTOR = '.badge, [class*="badge"]';

  function getBadgeText(card) {
    var box = card.querySelector(BADGE_SELECTOR);
    if (!box) return '';
    var el = box.querySelector('.floor-title') || box;
    return (el.textContent || '').replace(/\s+/g, '').trim();
  }

  /**
   * 判定卡片属于哪个分区 / 类型。
   * 先看封面徽标（最可靠），认不出来再退回「链接 + class」判定；
   * 「其他推广」只在该卡片没有命中任何具体分区时才生效，
   * 这样关掉某个分区开关时不会又被兜底规则抓回来。
   */
  function detectType(card) {
    var badge = getBadgeText(card);
    if (badge) {
      for (var b = 0; b < TYPES.length; b++) {
        var bt = TYPES[b];
        if (bt.badge && badge.indexOf(bt.badge) !== -1) return bt.key;
      }
    }
    var hits = matchSpecificTypes(card);
    if (hits.length) return hits[0];
    var other = getType('other');
    if (other && other.href && anchorHrefsMatch(card, other.href)) return 'other';
    return 'video';
  }

  function isExcludedAnchor(a) {
    if (!a || !a.closest) return false;
    if (a.closest(NAV_EXCLUDE)) return true;
    // 播放器页面的广告位整块交给「播放器页面屏蔽」开关负责（默认开，直接 display:none）。
    // 广告位里的落地链接（实测 //cm.bilibili.com/…）正好命中「广告」分区的 href 规则，
    // 若走"命中链接 → 往上找卡片"这条路，会把 <a class="ad-report-inner"> 自己当成一张卡片
    // 盖遮罩（真机上是行内元素，遮罩会缩成一条细线），甚至继续往上收到装着弹幕面板的父层。
    // 这条路径由 jsdom 回归用例 [18] 复现并锁住。
    return !!a.closest(PLAYER_AD_SELECTOR);
  }

  /** 这个元素（或它的祖先）是不是播放器页面的广告位 */
  function isPlayerAdSlot(el) {
    if (!el || el.nodeType !== 1 || !el.closest) return false;
    if (el.matches && el.matches(PLAYER_AD_SELECTOR)) return true;
    return !!el.closest(PLAYER_AD_SELECTOR);
  }

  /* ------------------------------------------------------------------
   * 首页顶部的大轮播横幅（独立开关）
   * ------------------------------------------------------------------ */

  /**
   * 找到首页顶部的大轮播横幅。
   * 实测（Edge 152 / 2025-09）：轮播由 11 个 .carousel-area 幻灯片组成，
   * 外层包在 .vui_carousel 里，位于页顶（header 265px 之下）。
   * 判定条件：位于页面上部 + 尺寸够大 + 内部有 carousel 结构。
   */
  function findHomeBanner() {
    if (location.pathname !== '/' && location.pathname !== '/index.html') return null;

    var areas = document.querySelectorAll('.carousel-area');
    for (var i = 0; i < areas.length; i++) {
      var root = areas[i].closest('.vui_carousel') || areas[i].parentElement;
      if (!root) continue;
      var r = root.getBoundingClientRect();
      if (!r.width || !r.height) continue;   // 拿不到尺寸（隐藏幻灯片）就跳过
      if (r.width < 300 || r.height < 150) continue;
      if (r.top > 600) continue;             // 必须在页面顶部
      return outermostBannerBox(root);
    }
    return null;
  }

  /** 外层的轮播容器（实测层级：.carousel > .carousel-container > .vui_carousel） */
  function isBannerWrapper(el) {
    var cls = typeof el.className === 'string' ? el.className : '';
    return /(^|\s)(carousel|carousel-container|carousel-wrap|banner|banner-container)(\s|$)/.test(cls);
  }

  /**
   * 往上取到"只装着这个轮播"的最外层容器。
   *
   * 为什么必须这样：实测 B 站这里三层都是 height:100%（.carousel / .carousel-container /
   * .vui_carousel 全是），只把里层 .vui_carousel 隐藏掉的话，外层会留下一个空白框
   * —— 就是「不能被完全隐藏」。往上走到 .carousel 这一层，整块才会真的收起来。
   */
  function outermostBannerBox(root) {
    var el = root;
    for (var i = 0; i < 4; i++) {
      var parent = el.parentElement;
      if (!parent || !isBannerWrapper(parent)) break;
      el = parent;
    }
    return el;
  }

  /**
   * 首页顶部横幅广告（.bili-header__banner）不在本扩展的屏蔽范围内。
   * 1.3.2 曾经把它并进「屏蔽首页顶部轮播横幅」开关，1.3.3 按反馈移除了：
   * 那个开关只管首页顶部的大轮播，不再碰头部横幅图。
   */

  /** 轮播所在的"版块"包装层（实测：.recommended-swipe-body-normal > .recommended-swipe-body > .recommended-swipe-core > .recommended-swipe） */
  var SWIPE_WRAPPER_RE = /(^|\s)(recommended-swipe|recommended-swipe-core|recommended-swipe-body|recommended-swipe-body-normal|recommended-swipe-body-loading|recommended-swipe-body-error|recommended-swipe-body-nothing)(\s|$)/;

  function isSwipeWrapper(el) {
    var cls = typeof el.className === 'string' ? el.className : '';
    return SWIPE_WRAPPER_RE.test(cls);
  }

  /** 这一层除了轮播本身，还有没有别的东西（有就不越过，避免误藏真实内容） */
  function slotHasForeignContent(slot, el) {
    var imgs = slot.querySelectorAll('img');
    for (var i = 0; i < imgs.length; i++) {
      if (imgs[i].naturalWidth > 0 && !el.contains(imgs[i])) return true;
    }
    var all = (slot.textContent || '').replace(/\s+/g, '');
    var own = (el.textContent || '').replace(/\s+/g, '');
    var rest = own ? all.split(own).join('') : all;
    return rest.length > 8;
  }

  /**
   * 完全隐藏时，光把 .carousel 藏掉是不够的（实测 2026-09）：
   *   - .recommended-swipe-body / .recommended-swipe-body-normal 是 position:absolute;inset:0
   *     且 background-color:var(--graph_bg_regular) 的一层灰底，轮播一藏它就露出来；
   *   - .recommended-swipe 是网格项（grid-column:1/3；grid-row:1/3），
   *     高度由里层的 .shim-card（height:0 + padding-top:56.25%）撑着 ——
   *     所以只藏轮播的话，页面上方那个 2×2 的格子还占着，后面的视频顶不上来
   *     （就是反馈里的「还有占位符、后面视频无法补位」）。
   * 因此这里一路往上收到 .recommended-swipe，整块拿掉，格子才会被后面的卡片补上。
   */
  function bannerSlotBox(el) {
    var box = el;
    for (var i = 0; i < 5; i++) {
      var cls = typeof box.className === 'string' ? box.className : '';
      if (/(^|\s)recommended-swipe(\s|$)/.test(cls)) break;   // 已经到网格项了，到此为止
      var parent = box.parentElement;
      if (!parent || !isSwipeWrapper(parent)) break;
      if (slotHasForeignContent(parent, box)) break;
      box = parent;
    }
    return box;
  }

  /**
   * 首页顶部的大轮播横幅：开关一开就整块完全隐藏，**不跟随屏蔽方式**。
   * 原因：横幅不是视频卡片，盖一块"为什么被屏蔽"的说明没有意义 ——
   * 打开的意图就是"这块别出现"，所以无论当前是整体遮蔽还是完全隐藏，都直接收起。
   * 收起时会连外层的灰底空壳和它占着的网格项一起处理，
   * 页面不留空白、后面的内容能补上来。
   */
  function applyBannerTarget(el) {
    el.classList.add('bf-banner-blocked');
    var slot = bannerSlotBox(el);
    el.classList.add('bf-hide');
    if (slot && slot !== el) slot.classList.add('bf-banner-blocked', 'bf-hide');
    // 再挂一个 <html> 级别的开关标记：B 站那套写死的网格行高、以及它给「轮播右侧那几张卡」
    // 写死的 margin-top:40px，都得靠一条 CSS 复位才排得整齐（见 content.css 里 html.bf-banner 那段）。
    // 挂 <html> 上有一个额外好处：B 站重渲染冲不掉它，也不影响水合。
    document.documentElement.classList.add('bf-banner');
    log('已隐藏首页顶部轮播横幅');
  }

  function applyBannerBlock() {
    // 先撤掉上一轮的标记（含"完全隐藏"时一起收起来的那个版块容器，以及 <html> 上的开关标记）
    document.documentElement.classList.remove('bf-banner');
    var marked = document.querySelectorAll('.bf-banner-blocked');
    for (var i = 0; i < marked.length; i++) {
      var old = marked[i];
      old.classList.remove('bf-banner-blocked', 'bf-blocked', 'bf-hide', 'bf-hide-slot');
      var oldMask = old.querySelector(':scope > .bf-mask');
      if (oldMask) oldMask.remove();
    }

    if (!settings.enabled || !settings.blockBanner) return;

    var banner = findHomeBanner();
    if (banner) applyBannerTarget(banner);
  }

  /**
   * 首页广告屏蔽（独立开关，默认开启）：
   * 收掉 2026-12 新版首页右下角的悬浮广告卡，以及首次打开时的广告弹窗。
   *
   * 只给 <html> 挂一个开关类，真正的隐藏交给 content.css 里 `html.bf-home-ad` 那组规则。
   * 这样 B 站后插入 / 重渲染 .adcard 时也会被 CSS 直接挡住，不需要追着节点打标记；
   * 关掉开关只要摘掉 <html> 上的类，页面立刻恢复。
   *
   * 边界（按用户要求）：
   *   - 只在首页生效，不碰搜索页 / 播放页 / UP 主页；
   *   - 不碰顶部轮播横幅（blockBanner）与分区推广卡（blockTypes）。
   */
  function isHomePage() {
    var host = (location.hostname || '').toLowerCase();
    var path = (location.pathname || '').toLowerCase();
    return (host === 'www.bilibili.com' || host === 'bilibili.com') &&
      (path === '/' || path === '/index.html');
  }

  function applyHomeAdBlock() {
    var want = !!settings.enabled &&
      settings.blockHomeAd !== false &&
      isHomePage() &&
      shouldBlockOnThisPage();
    toggleClass(document.documentElement, HOME_AD_CLASS, want);
  }

  /**
   * 播放器页面屏蔽（独立开关，默认开启）：收掉播放器下方的横幅广告位。
   *
   * 与首页轮播横幅同一个思路：**不跟随「整体遮蔽 / 完全隐藏」** —— 广告位不是视频卡片，
   * 盖一块"为什么被屏蔽"的说明没有意义，直接整块收掉。
   * 真正干活的是 content.css 里 `html.bf-player-ad` 那两条规则，这里只负责开关与安全阀。
   *
   * 为什么**不做**「往上收整卡外壳」：1.5.1~1.5.8 那条线的全部事故都出在这一步 ——
   * 广告位与弹幕面板是同一父层下的兄弟节点，只要往上走就会把弹幕面板、右栏甚至顶栏收走。
   * 所以本开关只作用于广告位本体，并且在上膛之前先过三道安全阀。
   */
  function applyPlayerAdBlock() {
    var html = document.documentElement;
    var want = !!settings.enabled && settings.blockPlayerAd !== false && shouldBlockOnThisPage();

    // 先撤掉上一轮的活动横幅标记（它是脚本按结构校验后打的，开关一关要还回去）
    var marked = document.querySelectorAll('.' + PLAYER_AD_BANNER_CLASS);
    for (var m = 0; m < marked.length; m++) marked[m].classList.remove(PLAYER_AD_BANNER_CLASS);

    if (!want) {
      toggleClass(html, 'bf-player-ad', false);
      return;
    }

    var found = document.querySelectorAll(PLAYER_AD_SELECTOR);
    var vw = window.innerWidth || 1280;
    var vh = window.innerHeight || 800;
    var safe = true;

    for (var i = 0; i < found.length && safe; i++) {
      safe = isPlayerAdSafe(found[i], vw, vh);
      if (!safe) log('播放器广告位没过安全阀，放弃屏蔽：', found[i].className);
    }

    // 任一广告位过不了安全阀 → 整个播放器页面的屏蔽放弃（AGENTS §3：宁可不屏蔽）
    toggleClass(html, 'bf-player-ad', safe);
    if (!safe) return;

    var banners = document.querySelectorAll(ACTIVITY_BANNER_SELECTOR);
    for (var j = 0; j < banners.length; j++) {
      if (isPlayerActivityBanner(banners[j])) banners[j].classList.add(PLAYER_AD_BANNER_CLASS);
    }
  }

  /** 这个广告位"可以动"吗：四道安全阀全过才算安全 */
  function isPlayerAdSafe(el, vw, vh) {
    // 1) 落在顶栏 / 导航区域里 → 绝对不碰（1.5.8 顶栏被遮那次就是这个）
    if (el.closest && el.closest(NAV_EXCLUDE)) return false;
    // 2) 里面装着播放器 / 弹幕面板 / 顶栏 → 选择器打偏了
    if (el.querySelector(PLAYER_AD_FORBIDDEN)) return false;
    // 3) 加载哨兵不能动，否则影响 B 站继续加载内容
    if (isLoadSentinel(el)) return false;
    // 4) 尺寸异常（超过 1200×800 或视口面积 35%）
    var r = el.getBoundingClientRect();
    if ((r.width > 1200 && r.height > 800) || r.width * r.height > vw * vh * 0.35) return false;
    return true;
  }

  /**
   * 是不是播放器活动横幅。
   * 主判据：同时有 .inside-bg（带 title 的图片块）与 .hinter-msg（文案行）。
   * 兜底：B 站换过那层容器的类名，所以只要图片走 /bfs/activity-plat/（活动平台图）就认。
   */
  function isPlayerActivityBanner(el) {
    if (!el || el.nodeType !== 1) return false;
    if (el.closest && el.closest(NAV_EXCLUDE)) return false;
    if (el.querySelector('.inside-bg') && el.querySelector('.hinter-msg')) return true;
    var imgs = el.querySelectorAll('img');
    for (var i = 0; i < imgs.length; i++) {
      if ((imgs[i].getAttribute('src') || '').indexOf('/bfs/activity-plat/') !== -1) return true;
    }
    return false;
  }

  /* ------------------------------------------------------------------
   * 完全隐藏模式下：收敛被"顶上来"的空骨架占位项
   * ------------------------------------------------------------------ */

  /** 加载哨兵 / 锚点类元素绝不能动，否则会影响 B 站继续加载内容 */
  function isLoadSentinel(el) {
    var cls = typeof el.className === 'string' ? el.className : '';
    return /load-more|loadmore|anchor|sentinel|observer|spinner|loading/i.test(cls);
  }

  /**
   * 是不是"空占位项"。
   * 判定要点（每一条都是真实页面上踩出来的）：
   *   - 有实际文字（> 4 字）→ 真实内容
   *   - 有已加载完成的图片 / 任何视频画布 → 真实内容
   *     （只看 naturalWidth：图片没加载完时不算内容，这正是 B 站占位骨架的样子）
   *   - 必须"看起来就是占位"：完全空壳，或含骨架屏 / 垫片（shim）元素
   */
  function isEmptyPlaceholder(el) {
    if (!el || el.nodeType !== 1) return false;
    if (el.classList.contains('bf-blocked')) return false;

    var text = (el.textContent || '').replace(/\s+/g, '').trim();
    if (text.length > 4) return false;

    var media = el.querySelectorAll('img, video, canvas, iframe');
    for (var i = 0; i < media.length; i++) {
      if (media[i].tagName === 'IMG') {
        if (media[i].naturalWidth > 0) return false;   // 图片已加载 → 真实内容
      } else {
        return false;                                  // 视频 / 画布 / 内嵌页 → 真实内容
      }
    }

    if (!text) return true;                            // 一个字都没有 → 空占位
    // 有极短文字（例如"加载中"）→ 必须带骨架屏 / 垫片标记才认定是占位
    return !!el.querySelector('[class*="skeleton"], [class*="shim"]');
  }

  /** 只在实际需要时改类名，避免无谓的样式重算与抖动 */
  function toggleClass(el, cls, on) {
    if (on) {
      if (!el.classList.contains(cls)) el.classList.add(cls);
    } else if (el.classList.contains(cls)) {
      el.classList.remove(cls);
    }
  }

  /** 从被隐藏的卡片往上找真正的网格容器（可能隔了几层，例如 .floor-single-card） */
  function findGridAncestor(el) {
    var cur = el ? el.parentElement : null;
    for (var i = 0; cur && i < 6; cur = cur.parentElement, i++) {
      var display = '';
      try { display = getComputedStyle(cur).display; } catch (e) { display = ''; }
      if (display === 'grid' || display === 'inline-grid') return cur;
    }
    return null;
  }

  /** 收集网格里的空占位项：先看直接子元素，再往下看一层（覆盖 .floor-* 这类包裹） */
  function collectPlaceholders(grid, out) {
    var level1 = grid.children;
    for (var i = 0; i < level1.length; i++) {
      var el = level1[i];
      if (el.classList.contains('bf-blocked')) continue;
      if (isEmptyPlaceholder(el)) { out.push(el); continue; }
      var level2 = el.children;
      for (var k = 0; k < level2.length; k++) {
        var inner = level2[k];
        if (inner.classList.contains('bf-blocked')) continue;
        if (isEmptyPlaceholder(inner)) out.push(inner);
      }
    }
    return out;
  }

  /**
   * 「完全隐藏 · 移除位置」专用：
   * 卡片被整个移除后，网格会把排在末尾的空占位项拉到前面填空，
   * 看起来就是内容中间多出一块块灰色空盒。这里把它们收敛掉：
   *   - 普通空占位项 → display:none
   *   - 加载哨兵（.load-more-anchor 等）→ 只 visibility:hidden，
   *     保留布局盒与位置，避免影响 B 站继续加载内容
   *   - 又高又空的"占位容器"（> 400px）→ 同样只隐身，
   *     避免隐藏后页面高度骤变导致滚动跳动
   * 占位项被真实内容填充后会立刻自动恢复；每次只做必要的类名变更。
   */
  function applyPlaceholderCollapse() {
    var wantedCollapsed = [];
    var wantedMuted = [];

    if (settings.enabled && settings.mode === 'hide' && settings.hideKeepSlot === false) {
      var hiddenCards = document.querySelectorAll('.bf-blocked.bf-hide');
      var grids = [];
      for (var j = 0; j < hiddenCards.length; j++) {
        var grid = findGridAncestor(hiddenCards[j]);
        if (grid && grids.indexOf(grid) === -1) grids.push(grid);
      }
      for (var g = 0; g < grids.length; g++) {
        var items = collectPlaceholders(grids[g], []);
        for (var c = 0; c < items.length; c++) {
          var el = items[c];
          var h = 0;
          try { h = el.getBoundingClientRect().height; } catch (e) { h = 0; }
          if (isLoadSentinel(el) || h > 400) wantedMuted.push(el);
          else wantedCollapsed.push(el);
        }
      }
    }

    // 只做必要变更：先撤掉不再需要的，再补上需要的
    var marked = document.querySelectorAll('.bf-ph-collapsed, .bf-ph-muted');
    for (var i = 0; i < marked.length; i++) {
      toggleClass(marked[i], 'bf-ph-collapsed', wantedCollapsed.indexOf(marked[i]) !== -1);
      toggleClass(marked[i], 'bf-ph-muted', wantedMuted.indexOf(marked[i]) !== -1);
    }
    for (var a = 0; a < wantedCollapsed.length; a++) toggleClass(wantedCollapsed[a], 'bf-ph-collapsed', true);
    for (var b = 0; b < wantedMuted.length; b++) toggleClass(wantedMuted[b], 'bf-ph-muted', true);

    if (wantedCollapsed.length || wantedMuted.length) {
      log('收敛空占位项：隐藏 ' + wantedCollapsed.length + ' 个，隐身保留 ' + wantedMuted.length + ' 个');
    }
  }
  /* ------------------------------------------------------------------
   * 屏蔽 / 恢复
   * ------------------------------------------------------------------ */

  function buildMaskText(action) {
    if (action.kind === 'keyword') {
      return {
        main: settings.maskText || DEFAULTS.maskText,
        sub: action.kw ? '屏蔽词：' + action.kw : ''
      };
    }
    var tpl = settings.typeMaskText || DEFAULTS.typeMaskText;
    return {
      main: tpl.replace('{type}', typeLabel(action.type)),
      sub: ''
    };
  }

  function ensureMask(card, action) {
    var mask = card.querySelector(':scope > .bf-mask');
    var text = buildMaskText(action);

    if (!mask) {
      mask = document.createElement('div');
      mask.className = 'bf-mask';
      mask.innerHTML =
        '<span class="bf-mask__icon">' + MASK_ICON_SVG + '</span>' +
        '<span class="bf-mask__text"></span>' +
        '<span class="bf-mask__sub"></span>' +
        '<span class="bf-mask__hint"></span>';
      card.appendChild(mask);
    }
    mask.querySelector('.bf-mask__text').textContent = text.main;
    var sub = mask.querySelector('.bf-mask__sub');
    sub.textContent = text.sub;
    sub.style.display = text.sub ? 'block' : 'none';

    // 现在只有视频卡片会产生遮罩，而卡片都绑定了"悬停查看"，这行提示说的是实话
    var hint = mask.querySelector('.bf-mask__hint');
    if (settings.revealOnHover) {
      hint.textContent = '鼠标悬停可查看';
      hint.style.display = 'block';
    } else {
      hint.textContent = '';
      hint.style.display = 'none';
    }
  }

  /** 悬停自动展示 + 遮蔽状态下拦截误点击 */
  function bindHoverReveal(card) {
    if (hoverBound.has(card)) return;
    hoverBound.add(card);

    card.addEventListener('mouseenter', function () {
      if (settings.revealOnHover && card.classList.contains('bf-blocked')) {
        card.classList.add('bf-revealed');
      }
    });
    card.addEventListener('mouseleave', function () {
      if (card.classList.contains('bf-revealed')) card.classList.remove('bf-revealed');
    });

    // 仍处于遮蔽状态时点击不该跳转（悬停展示后可正常点开）
    card.addEventListener('click', function (e) {
      if (card.classList.contains('bf-blocked') && !card.classList.contains('bf-revealed')) {
        e.preventDefault();
        e.stopPropagation();
      }
    }, true);
  }

  function applyBlock(card, action) {
    var wasBlocked = card.dataset.bfState === 'blocked';
    var already = wasBlocked && card.dataset.bfKey === action.key;

    // 安全阀：尺寸不像一张卡片时，宁可不屏蔽，也绝不制造页面空白。
    // 注意这里必须看"是否已被屏蔽过"而不是"命中原因是否相同"：
    // 完全隐藏模式下卡片是 display:none（尺寸为 0），
    // 若因为命中词变化就拒绝处理，切回遮蔽模式时这些卡片会一直隐藏不恢复。
    if (!wasBlocked && !isPlausibleCardSize(card)) {
      // 首屏还没完成排版时卡片常见 0×0。以前这里直接 return，这张卡就再也没有机会；
      // 现在记入 sizeRetry，由 tick 在尺寸正常后重试（见 sizeRetry 的注释）。
      if (sizeRetry.size < 200) sizeRetry.set(card, sizeRetry.get(card) || 0);
      return;
    }
    sizeRetry.delete(card);

    if (already) {
      // 命中原因没变，但屏蔽方式 / 文案 / 悬停展示等设置可能变了，这里同步刷新
      card.dataset.bfCard = '1';
      applyModeClasses(card);
      ensureMask(card, action);
      updateCompact(card);
      return;
    }

    card.dataset.bfCard = '1';
    card.dataset.bfState = 'blocked';
    card.dataset.bfKey = action.key;
    card.dataset.bfKind = action.kind;

    if (action.kind === 'type') card.dataset.bfType = action.type;
    else delete card.dataset.bfType;

    card.classList.remove('bf-revealed');
    card.classList.add('bf-blocked');
    applyModeClasses(card);

    ensureMask(card, action);
    bindHoverReveal(card);
    updateCompact(card);

    sessionBlocked += 1;
    bumpStat(1);
    log('已屏蔽：', action.key, getTitle(card));
  }

  /**
   * 找出"承载这张卡片外观的最外层容器"。
   *
   * 真实 B 站里，分区推广卡片外面还套着一层带 边框 + 背景 + 阴影 的盒子，例如：
   *   .floor-card { border:1px solid #e3e5e7; background:var(--bg1);
   *                 box-shadow:0 0 40px rgba(0,0,0,.03); border-radius:6px; padding:12px }
   * 而卡片本体（.floor-card-inner）在里面。
   * 如果只隐藏本体，外层那个"空边框 + 阴影"的盒子会留在页面上，
   * 看起来就是一块带淡边线的白色空框（用户反馈的"阴影的占位符还在"）。
   *
   * 规则：从卡片向上走，只要这一层仍然"只装着当前这一张卡片"就继续向上，
   * 直到遇到网格项（再往上就是列表容器）或遇到含其它卡片的容器为止。
   */
  function findCardFrame(card) {
    var frame = card;
    var cur = card.parentElement;
    for (var i = 0; cur && cur !== document.body && cur !== document.documentElement && i < 5; i++) {
      if (!containerFullyHidden(cur)) break;    // 这一层还有没被隐藏的卡片 → 不能越过
      frame = cur;
      var parent = cur.parentElement;
      if (!parent) break;
      var pd = '';
      try { pd = getComputedStyle(parent).display; } catch (e) { pd = ''; }
      if (pd === 'grid' || pd === 'inline-grid') break;   // 已经到网格项了
      cur = parent;
    }
    return frame;
  }

  /**
   * 这一层是不是"里面的卡片全部已经被我们隐藏了"。
   *
   * 用途：外层容器常常带自己的背景（例如 .recommended-swipe-body 铺满灰底、
   * .floor-card 带边框和阴影）。只要容器里还留着一张没被隐藏的卡片，我们就不能动它；
   * 但如果里面的卡片都被隐藏了，把这个空壳一起藏掉才不会留下灰底空框。
   * 注意：完全没有任何卡片的容器也算"可以越过"，但它不能同时含有真实文字内容。
   */
  function containerFullyHidden(el) {
    // 1) 容器里所有卡片都必须已经被我们隐藏
    var cards = el.querySelectorAll(CARD_SELECTOR);
    for (var i = 0; i < cards.length; i++) {
      var c = cards[i];
      var parent = c.parentElement;
      if (parent && parent.closest(CARD_SELECTOR)) continue;   // 嵌套卡片只看最外层
      if (c.dataset.bfState !== 'blocked') return false;
    }
    // 2) 除了这些卡片，容器里不能还有其它真实内容（文字或已加载的图片）
    var kids = el.children;
    for (var k = 0; k < kids.length; k++) {
      var kid = kids[k];
      if (kid.dataset && kid.dataset.bfState === 'blocked') continue;
      if (kid.querySelector && kid.querySelector('[data-bf-state="blocked"]')) continue;
      if ((kid.textContent || '').replace(/\s+/g, '').trim().length > 4) return false;
      var imgs = kid.querySelectorAll ? kid.querySelectorAll('img') : [];
      for (var m = 0; m < imgs.length; m++) {
        if (imgs[m].naturalWidth > 0) return false;
      }
    }
    return true;
  }
  /**
   * 按当前屏蔽方式给卡片打类：
   *   整体遮蔽          → bf-blocked（内容隐藏 + 显示遮罩）
   *   完全隐藏·保留位置 → bf-hide-slot（只隐藏内容，位置留空，页面不重排）
   *   完全隐藏·移除位置 → bf-hide（display:none，后面的内容前移补位）
   */
  function applyModeClasses(card) {
    var hide = settings.mode === 'hide';
    var keepSlot = hide && settings.hideKeepSlot !== false;

    card.classList.toggle('bf-hide', hide && !keepSlot);
    card.classList.toggle('bf-hide-slot', keepSlot);
    card.classList.toggle('bf-hoverable', !hide && !!settings.revealOnHover);

    // 承载卡片外观的外层容器（带边框 / 背景 / 阴影的那种）必须一起处理，
    // 否则会出现"内容没了、边框和阴影的空盒子还在"的残留。
    // 每次重新计算：同一容器里的其它卡片后来也被隐藏时，容器本身也应该跟着藏起来。
    var next = findCardFrame(card);
    var prev = card.__bfFrame;
    if (prev && prev !== card && prev !== next) {
      prev.classList.remove('bf-hide', 'bf-hide-slot');
    }
    card.__bfFrame = next;
    if (next && next !== card) {
      next.classList.toggle('bf-hide', hide && !keepSlot);
      next.classList.toggle('bf-hide-slot', keepSlot);
    }
  }

  function clearBlock(card) {
    card.dataset.bfCard = '1';
    sizeRetry.delete(card);
    if (card.dataset.bfState !== 'blocked') return;

    card.classList.remove('bf-blocked', 'bf-hide', 'bf-hide-slot', 'bf-hoverable', 'bf-revealed', 'bf-compact');
    // 外层容器上的隐藏类也要撤掉
    var frame = card.__bfFrame;
    if (frame && frame !== card) frame.classList.remove('bf-hide', 'bf-hide-slot');
    card.__bfFrame = null;
    delete card.dataset.bfState;
    delete card.dataset.bfKey;
    delete card.dataset.bfKind;
    delete card.dataset.bfType;
    var mask = card.querySelector(':scope > .bf-mask');
    if (mask) mask.remove();
  }

  /** 卡片很矮时压缩提示内容（隐藏状态下无法测量，保持原状） */
  function updateCompact(card) {
    var h = card.getBoundingClientRect().height;
    if (!h) {
      card.classList.remove('bf-compact');
      return;
    }
    if (h < 120) card.classList.add('bf-compact');
    else card.classList.remove('bf-compact');
  }

  /**
   * 当前页面要不要屏蔽。
   *
   * - 登录页一律不屏蔽：B 站的登录在 passport.bilibili.com（也可能挂在路径带 login 的页面上），
   *   那块登录卡片里的链接会命中「其他推广」的域名规则，于是整块登录面板被当成推广屏蔽掉
   *   （有人反馈过这个 bug）。登录页本来也没有视频可筛，直接跳过。
   * - 站内搜索结果页：按开关，默认开。
   * - UP 个人主页：按开关，默认关（主页上大多是 TA 自己的作品，默认不动）。
   */
  function shouldBlockOnThisPage() {
    var host = (location.hostname || '').toLowerCase();
    var path = (location.pathname || '').toLowerCase();

    if (host === 'passport.bilibili.com' || host === 'passport.bilibili.cn') return false;
    if (/(^|\/)login(\/|$|\.)/.test(path) || path.indexOf('/login') !== -1) return false;

    if (host === 'search.bilibili.com') return settings.blockOnSearch !== false;
    if (host === 'space.bilibili.com') return settings.blockOnSpace === true;
    return true;
  }

  function processCard(card) {
    if (isNestedCard(card)) return;

    // 播放器页面的广告位整块交给「播放器页面屏蔽」开关负责（完全屏蔽、不盖遮罩），这里直接放行。
    // 少了这一步，「广告」分区或屏蔽词会给它再盖一层遮罩 —— 实测右栏推广卡
    // .video-page-special-card-small 本来就在 CARD_SELECTOR 里，以前就是这样被盖成 bf-blocked 的。
    if (isPlayerAdSlot(card)) {
      clearBlock(card);
      return;
    }

    if (!settings.enabled) {
      clearBlock(card);
      return;
    }

    // 页面级开关：搜索页 / UP 主页 / 登录页（登录页永远不屏蔽）
    if (!shouldBlockOnThisPage()) {
      clearBlock(card);
      return;
    }

    // 白名单优先：名单里的 UP 直接放行，关键词和分区开关都不再作用于它
    if (isWhitelisted(card)) {
      if (card.dataset.bfState === 'blocked') log('白名单放行：', getUpName(card) || getUpUid(card));
      clearBlock(card);
      return;
    }

    var type = detectType(card);

    if (settings.blockTypes && settings.blockTypes[type]) {
      applyBlock(card, { key: 'type:' + type, kind: 'type', type: type });
      return;
    }

    var hit = matcher ? matcher(getTitle(card)) : null;
    if (!hit && settings.matchUpName) hit = matcher ? matcher(getUpName(card)) : null;

    if (hit) applyBlock(card, { key: 'kw:' + hit, kind: 'keyword', kw: hit });
    else clearBlock(card);
  }

  /* ------------------------------------------------------------------
   * 扫描：已知卡片 / 通用分区卡片 / 整行板块
   * ------------------------------------------------------------------ */

  function fullScan(force) {
    var all = document.querySelectorAll(CARD_SELECTOR);
    for (var i = 0; i < all.length; i++) {
      var card = all[i];
      if (isNestedCard(card)) continue;
      if (!force && card.dataset.bfCard === '1') continue;
      // 单张坏卡不能拖垮整轮扫描
      try {
        processCard(card);
      } catch (err) {
        log('处理卡片失败，跳过：', card.className, err && err.message);
      }
    }
  }

  /**
   * 通用分区卡片扫描：不依赖 class，
   * 只要卡片里存在指向该分区的链接，就向上推断出卡片容器并处理。
   *
   * 注意候选筛选用的是**全部**已知分区链接特征，而不是只用在设置里打开的那几个开关：
   * 屏蔽词要能作用到页面上任意一张推广卡片上（例如只开了「直播」开关时，
   * 番剧推广卡片同样应该被屏蔽词命中）。是否真的屏蔽仍然由 processCard 决定。
   * 一个开关都没开、也没有屏蔽词时直接退出，不做无谓的全页扫描。
   */
  function scanTypedCards() {
    if (!settings.enabled) return;
    var hasType = false;
    for (var t = 0; t < TYPES.length; t++) {
      if (settings.blockTypes[TYPES[t].key]) { hasType = true; break; }
    }
    var hasKeywords = !!(settings.keywords && settings.keywords.length);
    if (!hasType && !hasKeywords) return;

    var anchors = document.querySelectorAll('a[href]');
    var handled = 0;
    for (var i = 0; i < anchors.length && handled < 300; i++) {
      var a = anchors[i];
      if (isExcludedAnchor(a)) continue;
      if (a.closest && a.closest(BANNER_EXCLUDE)) continue;   // 横幅交给板块级开关
      var href = a.getAttribute('href') || '';
      var hit = null;
      for (var j = 0; j < TYPES.length; j++) {
        if (TYPES[j].href && TYPES[j].href.test(href)) { hit = TYPES[j]; break; }
      }
      if (!hit) continue;

      var card = null;
      try { card = resolveCardTarget(a, hit.href); } catch (err) { log('解析卡片失败，跳过：', err && err.message); continue; }
      if (!card) continue;   // 无法确认是一张卡片 → 宁可不屏蔽
      // 记住这类卡片：它们不在 CARD_SELECTOR 里，
      // 关闭分区开关时需要靠这份记录把它们恢复原状
      if (!card.matches || !card.matches(CARD_SELECTOR)) trackedCards.add(card);
      if (card.dataset.bfState === 'blocked') continue;   // 已屏蔽，跳过
      try { processCard(card); } catch (err) { log('处理链接型卡片失败，跳过：', err && err.message); }
      handled++;
    }
  }

  /**
   * 首页「分区推广位」扫描（不依赖链接）。
   *
   * 实测结构（用户从真机给的完整 DOM）：
   *   .floor-single-card > .floor-card.single-card > .floor-card-inner
   *     > .cover-container（封面 <a> + .badge > .floor-title 徽标）
   *     > .pb-16.px-12 > p.title（真标题）
   *
   * 这类卡片的链接并不总是分区域名：番剧/国创/电影等指向 /bangumi/，
   * 赛事/游戏等却可能直接指向普通视频（//www.bilibili.com/video/BV…）。
   * 而 scanTypedCards 只按链接特征发现卡片，所以「徽标是赛事、链接是普通视频」
   * 的推广位永远不会被扫到 —— 表现就是「分区全开，这一类却一直不屏蔽」。
   * 徽标（.floor-title）才是这类卡片唯一可靠的判据，所以这里按结构直接扫，
   * 交给 processCard 用徽标判定类型，再用关键词兜底。
   *
   * 只处理带分区徽标的楼层卡；没有徽标的普通楼层内容一律不碰（§3 宁可不屏蔽）。
   */
  function scanPromoFloors(force) {
    if (!settings.enabled) return;
    var floors = document.querySelectorAll('.floor-card-inner');
    for (var i = 0; i < floors.length && i < 80; i++) {
      var card = floors[i];
      if (isNestedCard(card)) { card.dataset.bfSkip = 'nested'; continue; }
      // 顶栏 / 登录面板绝对不碰。
      // 这里**不按 BANNER_EXCLUDE 跳过**：分区楼层外层可能带 banner 类名，
      // 按横幅排除会把整类分区推广位漏掉（实测漫画卡 bfSkip=banner）。
      if (card.closest && card.closest(NAV_EXCLUDE)) { card.dataset.bfSkip = 'nav'; continue; }
      // 已经是屏蔽状态、又不是设置变更引发的重扫 → 不必每 180ms 再刷一遍。
      // 但类名被 B 站重渲染冲掉时（data-bf-state 还在、bf-blocked 没了）仍要补回来。
      if (!force && card.dataset.bfState === 'blocked' && card.classList.contains('bf-blocked')) {
        delete card.dataset.bfSkip;
        continue;
      }
      // 安全阀：里面还有别的卡片 → 这是列表容器，不是一张推广卡，放弃
      if (countTopCards(card) > 1) { card.dataset.bfSkip = 'list'; continue; }
      if (!hasCoverInside(card)) { card.dataset.bfSkip = 'no-cover'; continue; }
      if (!card.querySelector('.badge .floor-title, [class*="badge"] .floor-title')) {
        card.dataset.bfSkip = 'no-badge';
        continue;
      }
      // 单张卡处理失败不能拖垮整轮巡检：否则前面一张结构奇怪的卡会让后面的漫画等推广位全部漏掉
      try {
        delete card.dataset.bfSkip;
        processCard(card);
      } catch (err) {
        card.dataset.bfSkip = 'error';
        log('推广位处理失败，跳过：', card.className, err && err.message);
      }
    }
  }

  /**
   * 等 B 站自己的第一次水合结束（原因见上面 hydrationDone 那段注释）。
   * 信号优先用「#app 上的 data-server-rendered 被 Vue 摘掉」；页面上没有这个容器时以 load 为准。
   * 拿到信号后立刻全量重扫一次，之后照常按变更增量处理。
   */
  function waitForHydration() {
    if (hydrationDone) return;
    var started = Date.now();
    var check = function () {
      if (hydrationDone) return;
      var app = document.getElementById('app');
      var settled = app ? !app.hasAttribute('data-server-rendered') : document.readyState === 'complete';
      if (settled || Date.now() - started > HYDRATION_MAX_WAIT) {
        if (!settled) log('等水合超过 ' + HYDRATION_MAX_WAIT + 'ms，不再等，开始扫描');
        else log('水合已完成（等了 ' + (Date.now() - started) + 'ms），开始扫描');
        hydrationDone = true;
        try { document.documentElement.setAttribute('data-bf-hydrated', '1'); } catch (e) { /* ignore */ }
        // 首轮扫描里任何一张卡出错都不能把后面的初始化流程带崩
        try { scanAll(true); } catch (err) { log('首轮扫描失败：', err && err.message); }
        return;
      }
      setTimeout(check, 120);
    };
    check();
  }

  function scanAll(force) {
    // 水合完成前一个 DOM 都不改 —— 插子节点会把 B 站的 SSR 水合搞崩（见 hydrationDone 的注释）
    if (!hydrationDone) return;
    // 三块扫描互相独立：前面一块抛异常，后面的分区推广位仍然要扫
    try { fullScan(force); } catch (err) { log('全量卡片扫描失败：', err && err.message); }
    try { scanTypedCards(); } catch (err) { log('链接型卡片扫描失败：', err && err.message); }
    try { scanPromoFloors(force); } catch (err) { log('推广位扫描失败：', err && err.message); }

    // 设置变更时，把通用识别找到过的卡片也重新判定一遍（否则关掉开关后无法恢复）
    if (force && trackedCards.size) {
      trackedCards.forEach(function (card) {
        if (!card.isConnected) { trackedCards.delete(card); return; }
        if (!card.matches || !card.matches(CARD_SELECTOR)) {
          try { processCard(card); } catch (err) { log('恢复卡片失败：', err && err.message); }
        }
      });
    }

    var now = Date.now();
    if (force || now - lastSectionScanAt > 800) {
      lastSectionScanAt = now;
      try { applyBannerBlock(); } catch (err) { log('轮播横幅处理失败：', err && err.message); }
      try { applyHomeAdBlock(); } catch (err) { log('首页广告处理失败：', err && err.message); }
      try { applyPlayerAdBlock(); } catch (err) { log('播放器广告处理失败：', err && err.message); }
      try { applyPlaceholderCollapse(); } catch (err) { log('占位项处理失败：', err && err.message); }
    }
  }

  function flush() {
    flushTimer = null;
    // 水合完成前不改 DOM；这里保留 dirtyCards，水合后那次全量重扫会重新判定
    if (!hydrationDone) return;
    if (dirtyCards.size) {
      var cards = Array.from(dirtyCards);
      dirtyCards.clear();
      for (var i = 0; i < cards.length; i++) {
        if (cards[i].isConnected) {
          try { processCard(cards[i]); } catch (err) { log('增量处理卡片失败：', err && err.message); }
        }
      }
    }
    if (pendingFullScan) {
      pendingFullScan = false;
      scanAll(false);
    }
    // 推广位不靠链接发现，页面重渲染后即使没有触发全量扫描，也要在这里补一遍
    try { scanPromoFloors(); } catch (err) { log('推广位补扫失败：', err && err.message); }
    // 占位项一旦被真实内容填充就要立刻恢复，不能等到下一次轮询
    try { applyPlaceholderCollapse(); } catch (err) { log('占位项补扫失败：', err && err.message); }
  }

  function scheduleFlush() {
    if (flushTimer) return;
    flushTimer = setTimeout(flush, 180);
  }

  /** 节点内是否藏着"分区推广"链接：推广卡片不是 CARD_SELECTOR 那种结构，只能靠链接发现 */
  function containsTypedAnchor(node) {
    if (!node || !node.querySelectorAll) return false;
    var anchors = node.querySelectorAll('a[href]');
    for (var i = 0; i < anchors.length && i < 20; i++) {
      var href = anchors[i].getAttribute('href') || '';
      for (var j = 0; j < TYPES.length; j++) {
        if (TYPES[j].href && TYPES[j].href.test(href)) return true;
      }
    }
    return false;
  }

  function markDirty(node) {
    if (!node || node.nodeType !== 1) return;
    if (node.classList && (node.classList.contains('bf-mask') || node.classList.contains('bf-banner-blocked'))) return;
    if (node.closest && node.closest('.bf-mask')) return;

    // 推广位（.floor-card-inner）不在 CARD_SELECTOR 里。新节点如果就在推广位内部，
    // 要重判推广位本体，而不是它外面那个被 clearBlock 打过标记的容器 ——
    // 否则外层会因为后代里的徽标/标题被误判成一张卡并真的屏蔽，里面的推广位
    // 反而被 isNestedCard 当成"嵌套卡"跳过（这正是首屏推广位漏屏蔽的一条路径）。
    var promo = node.closest ? node.closest('.floor-card-inner') : null;
    if (promo) {
      dirtyCards.add(promo);
      if (dirtyCards.size > 400) dirtyCards.clear();
      return;
    }
    if (node.querySelector && node.querySelector('.floor-card-inner')) {
      pendingFullScan = true;
      return;
    }

    var card = node.closest ? node.closest('[data-bf-card]') : null;
    if (card) {
      dirtyCards.add(card);
      if (dirtyCards.size > 400) dirtyCards.clear();
      return;
    }
    // 新增节点本身就是卡片时也要触发扫描
    if (node.matches && node.matches(CARD_SELECTOR)) {
      pendingFullScan = true;
      return;
    }
    if (node.querySelector && node.querySelector(CARD_SELECTOR)) pendingFullScan = true;
    // 懒加载进来的推广卡片（.floor-card-inner 这类）不在 CARD_SELECTOR 里，
    // 只能靠"里面有没有分区链接"来发现，否则要等到用户滚动才会被扫到
    else if (containsTypedAnchor(node)) pendingFullScan = true;
  }

  function startObservers() {
    var observer = new MutationObserver(function (mutations) {
      for (var i = 0; i < mutations.length; i++) {
        var m = mutations[i];
        if (!m.target || !m.target.isConnected) continue;
        markDirty(m.target);
        for (var j = 0; j < m.addedNodes.length; j++) {
          var n = m.addedNodes[j];
          if (n.nodeType !== 1) continue;
          if (n.classList && (n.classList.contains('bf-mask') || n.classList.contains('bf-mask-chip'))) continue;
          markDirty(n);
        }
      }
      scheduleFlush();
    });

    observer.observe(document.documentElement, { childList: true, subtree: true });

    ['popstate', 'pushstate', 'replacestate', 'pjax:end', 'visibilitychange'].forEach(function (evt) {
      window.addEventListener(evt, function () {
        setTimeout(function () { scanAll(true); }, 300);
      }, true);
    });
    window.addEventListener('scroll', function () {
      var now = Date.now();
      if (pendingFullScan || now - lastScanAt < 1000) return;
      lastScanAt = now;
      pendingFullScan = true;
      scheduleFlush();
    }, { passive: true, capture: true });
  }

  function hookHistory() {
    ['pushState', 'replaceState'].forEach(function (name) {
      var orig = history[name];
      if (!orig || orig.__bfHooked) return;
      var wrapped = function () {
        var r = orig.apply(this, arguments);
        window.dispatchEvent(new Event(name === 'pushState' ? 'pushstate' : 'replacestate'));
        return r;
      };
      wrapped.__bfHooked = true;
      history[name] = wrapped;
    });
  }

  /* ------------------------------------------------------------------
   * 统计
   * ------------------------------------------------------------------ */

  var statTimer = null;
  var pendingStat = 0;

  function bumpStat(delta) {
    pendingStat += delta;
    if (statTimer) return;
    statTimer = setTimeout(function () {
      statTimer = null;
      var d = pendingStat;
      pendingStat = 0;
      try {
        chrome.runtime.sendMessage({ type: 'BF_STATS', delta: d }, function () { void chrome.runtime.lastError; });
      } catch (e) { /* 扩展被重载时忽略 */ }
      updateStatsLabel();
    }, 800);
  }

  function updateStatsLabel() {
    var el = shadow && shadow.getElementById('bf-stats');
    if (el) el.textContent = '本次屏蔽 ' + sessionBlocked + ' 个 · 累计 ' + totalBlocked;
  }

  /* ------------------------------------------------------------------
   * 深色模式检测
   * ------------------------------------------------------------------ */

  function detectDark() {
    var html = document.documentElement;
    if (!html) return false;

    if (html.hasAttribute('dark')) return true;
    var attr = (html.getAttribute('data-theme') || html.getAttribute('theme') || '').toLowerCase();
    if (attr === 'dark') return true;
    if (attr === 'light') return false;
    if (html.classList.contains('dark') || html.classList.contains('dark-theme')) return true;
    if (html.classList.contains('light') || html.classList.contains('light-theme')) return false;

    var body = document.body;
    if (body) {
      var lum = bgLuminance(getComputedStyle(body).backgroundColor);
      if (lum !== null) return lum < 0.45;
    }
    return window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
  }

  function refreshTheme() {
    var dark = detectDark();
    if (dark !== isDark) {
      isDark = dark;
      document.documentElement.classList.toggle('bf-dark', dark);
      updateHostTheme();
      log('深色模式：', dark);
    }
    // 把 B 站的深色状态同步给「完整设置页」和弹窗：它们是独立页面，看不到 B 站的
    // <html data-theme>，以前只能看系统偏好 —— 于是「B 站深色 + 系统浅色」时设置页还是白的，
    // 明明写着「跟随 B 站深色模式」却不跟随。只在实际变化时写，避免每 1.2 秒一次存储写入。
    if (savedSiteTheme !== dark) {
      savedSiteTheme = dark;
      storageSet('local', { bfSiteTheme: dark ? 'dark' : 'light' });
    }
  }

  function effectiveTheme() {
    if (settings.theme === 'dark') return 'dark';
    if (settings.theme === 'light') return 'light';
    return isDark ? 'dark' : 'light';
  }

  function updateHostTheme() {
    if (hostEl) hostEl.setAttribute('data-theme', effectiveTheme());
  }

  /* ------------------------------------------------------------------
   * 页面内悬浮面板（Shadow DOM 隔离样式，可拖动）
   * ------------------------------------------------------------------ */

  var PANEL_CSS = [
    ':host { all: initial; }',
    '* { box-sizing: border-box; }',
    ':host {',
    '  position: fixed; z-index: 2147483000;',
    '  font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", "Microsoft YaHei", "PingFang SC", sans-serif;',
    '  font-size: 13px; line-height: 1.5; color: #18191c;',
    '}',
    ':host([data-theme="dark"]) { color: #e8eaed; }',
    '.bf-root { position: relative; }',
    '.bf-btn {',
    '  display: inline-flex; align-items: center; gap: 6px;',
    '  height: 34px; padding: 0 12px;',
    '  border: 1px solid rgba(0,0,0,.08); border-radius: 17px;',
    '  background: #fff; color: inherit; font-size: 13px; font-family: inherit;',
    '  box-shadow: 0 2px 8px rgba(0,0,0,.08);',
    '  transition: background-color .15s ease, border-color .15s ease;',
    '  white-space: nowrap; cursor: grab; touch-action: none; user-select: none;',
    '}',
    '.bf-btn:hover { background: #f1f3f5; }',
    '.bf-btn.bf-dragging { cursor: grabbing; opacity: .92; }',
    ':host([data-theme="dark"]) .bf-btn { background: #2b2c2f; border-color: rgba(255,255,255,.12); box-shadow: 0 2px 8px rgba(0,0,0,.4); }',
    ':host([data-theme="dark"]) .bf-btn:hover { background: #35373b; }',
    '.bf-btn__icon { width: 16px; height: 16px; display: block; flex: none; }',
    '.bf-btn__count {',
    '  min-width: 18px; height: 18px; padding: 0 5px; border-radius: 9px;',
    '  background: #00aeec; color: #fff; font-size: 11px; line-height: 18px; text-align: center;',
    '}',
    '.bf-btn__count[hidden] { display: none; }',
    '.bf-btn.is-off { opacity: .62; }',

    '.bf-panel {',
    '  position: fixed; width: 320px; max-width: calc(100vw - 24px);',
    '  background: #fff; color: #18191c;',
    '  border: 1px solid rgba(0,0,0,.08); border-radius: 12px;',
    '  box-shadow: 0 8px 32px rgba(0,0,0,.16);',
    '  overflow: hidden;',
    '}',
    ':host([data-theme="dark"]) .bf-panel { background: #232427; color: #e8eaed; border-color: rgba(255,255,255,.1); box-shadow: 0 8px 32px rgba(0,0,0,.6); }',
    '.bf-panel[hidden] { display: none; }',
    '.bf-head { display: flex; align-items: center; gap: 8px; padding: 12px 14px; border-bottom: 1px solid rgba(0,0,0,.06); }',
    ':host([data-theme="dark"]) .bf-head { border-bottom-color: rgba(255,255,255,.08); }',
    '.bf-head__title { font-weight: 600; font-size: 14px; flex: 1; }',
    '.bf-body { padding: 4px 14px 12px; max-height: min(70vh, 560px); overflow-y: auto; }',
    '.bf-row { padding: 10px 0; border-bottom: 1px solid rgba(0,0,0,.05); }',
    ':host([data-theme="dark"]) .bf-row { border-bottom-color: rgba(255,255,255,.06); }',
    '.bf-row:last-child { border-bottom: none; }',
    '.bf-label { font-size: 12px; color: #9499a0; margin-bottom: 8px; display: flex; align-items: center; justify-content: space-between; }',
    '.bf-seg { display: flex; background: #f1f2f3; border-radius: 8px; padding: 3px; gap: 3px; }',
    ':host([data-theme="dark"]) .bf-seg { background: #17181a; }',
    '.bf-seg button {',
    '  flex: 1; height: 30px; border: 0; border-radius: 6px; background: transparent;',
    '  cursor: pointer; font-size: 12px; color: #61666d; font-family: inherit;',
    '}',
    '.bf-seg button:hover { color: #18191c; }',
    ':host([data-theme="dark"]) .bf-seg button { color: #a2a7ae; }',
    ':host([data-theme="dark"]) .bf-seg button:hover { color: #fff; }',
    '.bf-seg button.is-active { background: #fff; color: #00aeec; font-weight: 600; box-shadow: 0 1px 4px rgba(0,0,0,.1); }',
    ':host([data-theme="dark"]) .bf-seg button.is-active { background: #34363a; color: #24b3f0; }',
    '.bf-input-row { display: flex; gap: 6px; }',
    '.bf-input {',
    '  flex: 1; min-width: 0; height: 32px; padding: 0 10px; border-radius: 8px;',
    '  border: 1px solid #dcdfe6; background: #fff; color: inherit; font-size: 12px; font-family: inherit; outline: none;',
    '}',
    '.bf-input:focus { border-color: #00aeec; }',
    ':host([data-theme="dark"]) .bf-input { background: #17181a; border-color: #3a3c3f; color: #e8eaed; }',
    '.bf-btn-primary {',
    '  height: 32px; padding: 0 12px; border: 0; border-radius: 8px; cursor: pointer;',
    '  background: #00aeec; color: #fff; font-size: 12px; font-family: inherit; flex: none;',
    '}',
    '.bf-btn-primary:hover { background: #0a9fd6; }',
    '.bf-chips { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 8px; }',
    '.bf-chip {',
    '  display: inline-flex; align-items: center; gap: 4px; max-width: 100%;',
    '  padding: 3px 6px 3px 8px; border-radius: 6px; font-size: 12px;',
    '  background: #f1f2f3; color: #18191c;',
    '}',
    ':host([data-theme="dark"]) .bf-chip { background: #34363a; color: #e8eaed; }',
    '.bf-chip__text { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; max-width: 180px; }',
    '.bf-chip__del {',
    '  border: 0; background: transparent; cursor: pointer; color: #9499a0;',
    '  font-size: 13px; line-height: 1; padding: 0 2px; font-family: inherit;',
    '}',
    '.bf-chip__del:hover { color: #f25d8e; }',
    '.bf-empty { font-size: 12px; color: #9499a0; margin-top: 8px; }',
    '.bf-types { display: grid; grid-template-columns: repeat(3, 1fr); gap: 6px; }',
    '.bf-type {',
    '  display: flex; align-items: center; justify-content: center; gap: 4px;',
    '  height: 30px; border-radius: 8px; cursor: pointer; user-select: none;',
    '  background: #f1f2f3; color: #61666d; font-size: 12px; border: 1px solid transparent;',
    '  padding: 0 6px; min-width: 0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;',
    '}',
    ':host([data-theme="dark"]) .bf-type { background: #2b2c2f; color: #a2a7ae; }',
    '.bf-type.is-active { background: rgba(0,174,236,.12); border-color: #00aeec; color: #00aeec; font-weight: 600; }',
    ':host([data-theme="dark"]) .bf-type.is-active { color: #24b3f0; }',
    '.bf-subrow {',
    '  display: flex; align-items: center; justify-content: space-between; gap: 8px;',
    '  margin-top: 10px; padding-top: 10px; border-top: 1px dashed rgba(0,0,0,.08);',
    '  font-size: 12px; color: #61666d;',
    '}',
    ':host([data-theme="dark"]) .bf-subrow { border-top-color: rgba(255,255,255,.1); color: #a2a7ae; }',
    '.bf-switch { position: relative; width: 40px; height: 22px; border-radius: 11px; border: 0; cursor: pointer; background: #c9ccd0; transition: background-color .15s ease; flex: none; padding: 0; }',
    '.bf-switch::after { content: ""; position: absolute; top: 2px; left: 2px; width: 18px; height: 18px; border-radius: 50%; background: #fff; transition: transform .15s ease; }',
    '.bf-switch.is-on { background: #00aeec; }',
    '.bf-switch.is-on::after { transform: translateX(18px); }',
    '.bf-switch--sm { width: 34px; height: 19px; }',
    '.bf-switch--sm::after { width: 15px; height: 15px; }',
    '.bf-switch--sm.is-on::after { transform: translateX(15px); }',
    '.bf-foot {',
    '  display: flex; align-items: center; justify-content: space-between; gap: 8px;',
    '  padding: 10px 14px; background: #fafafa; border-top: 1px solid rgba(0,0,0,.06);',
    '  font-size: 12px; color: #9499a0;',
    '}',
    ':host([data-theme="dark"]) .bf-foot { background: #1d1e20; border-top-color: rgba(255,255,255,.08); }',
    '.bf-foot__actions { display: flex; align-items: center; gap: 10px; }',
    '.bf-link { border: 0; background: transparent; color: #00aeec; cursor: pointer; font-size: 12px; font-family: inherit; padding: 0; }',
    '.bf-link:hover { text-decoration: underline; }',
    '.bf-hint { font-size: 11px; color: #9499a0; margin-top: 6px; }',
    '.bf-hint.is-warn { color: #f25d8e; font-weight: 600; }'
  ].join('\n');

  var PANEL_HTML = [
    '<div class="bf-root">',
    '  <button class="bf-btn" id="bf-toggle" type="button" title="B站屏蔽助手（按住可拖动）">',
    '    <span class="bf-btn__icon">' + MASK_ICON_SVG + '</span>',
    '    <span>屏蔽助手</span>',
    '    <span class="bf-btn__count" id="bf-btn-count" hidden>0</span>',
    '  </button>',
    '  <div class="bf-panel" id="bf-panel" hidden>',
    '    <div class="bf-head">',
    '      <span class="bf-head__title">B站屏蔽助手</span>',
    '      <button class="bf-switch" id="bf-enabled" type="button" role="switch" title="启用/停用"></button>',
    '    </div>',
    '    <div class="bf-body">',
    '      <div class="bf-row">',
    '        <div class="bf-label"><span>屏蔽方式</span></div>',
    '        <div class="bf-seg" id="bf-mode">',
    '          <button type="button" data-value="mask">整体遮蔽</button>',
    '          <button type="button" data-value="hide">完全隐藏</button>',
    '        </div>',
    '        <div class="bf-hint" id="bf-mode-hint"></div>',
    '        <div class="bf-subrow" id="bf-keepslot-row">',
    '          <span>隐藏时保留原位置</span>',
    '          <button class="bf-switch bf-switch--sm" id="bf-keepslot" type="button" role="switch"></button>',
    '        </div>',
    '      </div>',
    '      <div class="bf-row">',
    '        <div class="bf-label"><span>标题屏蔽词</span></div>',
    '        <div class="bf-input-row">',
    '          <input class="bf-input" id="bf-kw-input" type="text" placeholder="输入后回车，支持逗号分隔多个" />',
    '          <button class="bf-btn-primary" id="bf-kw-add" type="button">添加</button>',
    '        </div>',
    '        <div class="bf-chips" id="bf-chips"></div>',
    '      </div>',
    '      <div class="bf-row">',
    '        <div class="bf-label"><span>UP 白名单</span></div>',
    '        <div class="bf-input-row">',
    '          <input class="bf-input" id="bf-wl-input" type="text" placeholder="UP 名（要和卡片上显示的完全一致），回车添加" />',
    '          <button class="bf-btn-primary" id="bf-wl-add" type="button">添加</button>',
    '        </div>',
    '        <div class="bf-chips" id="bf-wl-chips"></div>',
    '        <div class="bf-hint">名单里的 UP 不会被屏蔽，关键词和分区开关都对它无效</div>',
    '      </div>',
    '      <div class="bf-row">',
    '        <div class="bf-label"><span>屏蔽分区推广（卡片）</span></div>',
    '        <div class="bf-types" id="bf-types"></div>',
    '        <div class="bf-subrow">',
    '          <span>屏蔽首页顶部轮播横幅</span>',
    '          <button class="bf-switch bf-switch--sm" id="bf-banner" type="button" role="switch"></button>',
    '        </div>',
    '        <div class="bf-subrow">',
    '          <span>首页广告屏蔽（不包含横幅和推广）</span>',
    '          <button class="bf-switch bf-switch--sm" id="bf-home-ad" type="button" role="switch"></button>',
    '        </div>',
    '        <div class="bf-hint">首页右下角的悬浮广告卡与首次打开时的广告弹窗；不碰顶部轮播横幅，也不碰分区推广卡</div>',
    '        <div class="bf-subrow">',
    '          <span>屏蔽播放器页面的广告</span>',
    '          <button class="bf-switch bf-switch--sm" id="bf-player-ad" type="button" role="switch"></button>',
    '        </div>',
    '        <div class="bf-hint">播放器页面：把广告位整块收掉（不盖遮罩），不碰播放器、弹幕与顶栏</div>',
    '      </div>',
    '      <div class="bf-row">',
    '        <div class="bf-label"><span>界面外观</span></div>',
    '        <div class="bf-seg" id="bf-theme">',
    '          <button type="button" data-value="auto">跟随B站</button>',
    '          <button type="button" data-value="light">浅色</button>',
    '          <button type="button" data-value="dark">深色</button>',
    '        </div>',
    '      </div>',
    '    </div>',
    '    <div class="bf-foot">',
    '      <span id="bf-stats">本次屏蔽 0 个</span>',
    '      <span class="bf-foot__actions">',
    '        <button class="bf-link" id="bf-reset-pos" type="button">重置位置</button>',
    '        <button class="bf-link" id="bf-open-options" type="button">完整设置</button>',
    '      </span>',
    '    </div>',
    '  </div>',
    '</div>'
  ].join('\n');

  function mountUI() {
    if (hostEl && hostEl.isConnected) return;
    if (!document.body) return;

    hostEl = document.createElement('div');
    hostEl.id = 'bili-filter-host';
    shadow = hostEl.attachShadow({ mode: 'open' });
    shadow.innerHTML = '<style>' + PANEL_CSS + '</style>' + PANEL_HTML;

    document.body.appendChild(hostEl);

    bindUI();
    positionHost();
    updateHostTheme();
    renderUI();
  }

  function unmountUI() {
    if (hostEl && hostEl.parentNode) hostEl.parentNode.removeChild(hostEl);
    hostEl = null;
    shadow = null;
    panelOpen = false;
  }

  function clampHostPos(left, top) {
    var w = hostEl.offsetWidth || 130;
    var h = hostEl.offsetHeight || 34;
    var vw = window.innerWidth || 1280;
    var vh = window.innerHeight || 800;
    var out = {
      left: Math.min(Math.max(8, left), Math.max(8, vw - w - 8)),
      top: Math.min(Math.max(8, top), Math.max(8, vh - h - 8))
    };
    return out;
  }

  function setHostPos(left, top) {
    if (!hostEl) return;
    var p = clampHostPos(left, top);
    hostEl.style.left = Math.round(p.left) + 'px';
    hostEl.style.top = Math.round(p.top) + 'px';
    hostEl.style.right = 'auto';
  }

  /** 默认停靠：标题栏右侧、搜索框左边；空间不足时退到标题栏下方 */
  function autoPositionHost() {
    var btnW = 130;
    var left = null;
    var top = 15;

    var rightEntry = document.querySelector('.right-entry');
    var searchBox = document.querySelector('#nav-searchform, .center-search-container, .nav-search-content');

    if (rightEntry) {
      var r = rightEntry.getBoundingClientRect();
      if (r.width > 0 && r.top < 200) left = r.left - btnW - 10;
    }
    if (searchBox) {
      var s = searchBox.getBoundingClientRect();
      if (s.width > 0 && left !== null && left < s.right + 12) left = null;
    }
    if (left === null) {
      left = window.innerWidth - btnW - 16;
      top = 74;
    }
    setHostPos(left, top);
  }

  function positionHost() {
    if (!hostEl) return;
    if (userPositioned && settings.buttonPos) {
      setHostPos(settings.buttonPos.left, settings.buttonPos.top);
      return;
    }
    autoPositionHost();
  }

  function positionPanel() {
    if (!hostEl || !shadow) return;
    var panel = shadow.getElementById('bf-panel');
    if (!panel || panel.hidden) return;

    var r = hostEl.getBoundingClientRect();
    var pw = panel.offsetWidth || 320;
    var ph = panel.offsetHeight || 420;

    var left = r.right - pw;
    if (left < 8) left = 8;
    if (left + pw > window.innerWidth - 8) left = window.innerWidth - pw - 8;

    var top = r.bottom + 8;
    if (top + ph > window.innerHeight - 8) top = Math.max(8, r.top - ph - 8);

    panel.style.left = Math.round(left) + 'px';
    panel.style.top = Math.round(top) + 'px';
  }

  function togglePanel(open) {
    if (!shadow) return;
    var panel = shadow.getElementById('bf-panel');
    if (!panel) return;
    panelOpen = typeof open === 'boolean' ? open : panel.hidden;
    panel.hidden = !panelOpen;
    if (panelOpen) {
      renderUI();
      positionPanel();
    }
  }

  /** 拖动 + 单击切换面板（移动超过阈值视为拖动，不触发开关） */
  function bindDrag(btn) {
    var dragging = false;
    var moved = false;
    var startX = 0;
    var startY = 0;
    var startLeft = 0;
    var startTop = 0;

    btn.addEventListener('pointerdown', function (e) {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      dragging = true;
      moved = false;
      var r = hostEl.getBoundingClientRect();
      startX = e.clientX;
      startY = e.clientY;
      startLeft = r.left;
      startTop = r.top;
      btn.classList.add('bf-dragging');
      try { if (btn.setPointerCapture && e.pointerId != null) btn.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
    });

    function onMove(e) {
      if (!dragging) return;
      var dx = e.clientX - startX;
      var dy = e.clientY - startY;
      if (!moved && Math.abs(dx) + Math.abs(dy) < 4) return;
      moved = true;
      userPositioned = true;
      setHostPos(startLeft + dx, startTop + dy);
      if (panelOpen) positionPanel();
      if (e.cancelable) e.preventDefault();
    }

    function onUp() {
      if (!dragging) return;
      dragging = false;
      btn.classList.remove('bf-dragging');
      if (moved) {
        var r = hostEl.getBoundingClientRect();
        saveButtonPos(r.left, r.top);
      } else {
        togglePanel();
      }
    }

    window.addEventListener('pointermove', onMove, { passive: false });
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  }

  function saveButtonPos(left, top) {
    var pos = { left: Math.round(left), top: Math.round(top) };
    settings.buttonPos = pos;
    userPositioned = true;
    storageSet('local', { bfButtonPos: pos });
    log('悬浮按钮位置已保存：', pos);
  }

  function resetButtonPos() {
    settings.buttonPos = null;
    userPositioned = false;
    storageSet('local', { bfButtonPos: null });
    autoPositionHost();
    if (panelOpen) positionPanel();
    renderUI();
  }

  function bindUI() {
    var toggle = shadow.getElementById('bf-toggle');
    var panel = shadow.getElementById('bf-panel');

    bindDrag(toggle);

    panel.addEventListener('click', function (e) { e.stopPropagation(); });

    // 点击面板 / 按钮以外的区域时收起面板
    document.addEventListener('click', function (e) {
      if (!panelOpen || !hostEl) return;
      var path = typeof e.composedPath === 'function' ? e.composedPath() : [];
      if (path.indexOf(hostEl) !== -1) return;
      togglePanel(false);
    }, true);

    window.addEventListener('resize', function () {
      positionHost();
      if (panelOpen) positionPanel();
    });
    window.addEventListener('scroll', function () {
      if (panelOpen) positionPanel();
    }, { passive: true, capture: true });

    shadow.getElementById('bf-enabled').addEventListener('click', function () {
      updateSettings({ enabled: !settings.enabled });
    });

    shadow.getElementById('bf-mode').addEventListener('click', function (e) {
      var b = e.target.closest('button[data-value]');
      if (b) updateSettings({ mode: b.dataset.value });
    });

    shadow.getElementById('bf-theme').addEventListener('click', function (e) {
      var b = e.target.closest('button[data-value]');
      if (b) updateSettings({ theme: b.dataset.value });
    });

    // 完全隐藏：保留原位置（v1.0.0 行为） / 移除位置
    shadow.getElementById('bf-keepslot').addEventListener('click', function () {
      updateSettings({ hideKeepSlot: !settings.hideKeepSlot });
    });

    var input = shadow.getElementById('bf-kw-input');
    shadow.getElementById('bf-kw-add').addEventListener('click', addKeywordFromInput);
    input.addEventListener('keydown', function (e) {
      if (e.key === 'Enter') { e.preventDefault(); addKeywordFromInput(); }
    });

    shadow.getElementById('bf-chips').addEventListener('click', function (e) {
      var del = e.target.closest('.bf-chip__del');
      if (!del) return;
      var idx = parseInt(del.dataset.index, 10);
      var list = settings.keywords.slice();
      list.splice(idx, 1);
      updateSettings({ keywords: list });
    });

    // UP 白名单：和屏蔽词一样是"词条 + 回车添加"
    var wlInput = shadow.getElementById('bf-wl-input');
    shadow.getElementById('bf-wl-add').addEventListener('click', addWhitelistFromInput);
    wlInput.addEventListener('keydown', function (e) {
      if (e.key === 'Enter') { e.preventDefault(); addWhitelistFromInput(); }
    });

    shadow.getElementById('bf-wl-chips').addEventListener('click', function (e) {
      var del = e.target.closest('.bf-chip__del');
      if (!del) return;
      var idx = parseInt(del.dataset.index, 10);
      var list = (settings.whitelist || []).slice();
      list.splice(idx, 1);
      updateSettings({ whitelist: list });
    });

    shadow.getElementById('bf-types').addEventListener('click', function (e) {
      var el = e.target.closest('.bf-type');
      if (!el) return;
      var key = el.dataset.key;
      var next = Object.assign({}, settings.blockTypes);
      next[key] = !next[key];
      updateSettings({ blockTypes: next });
    });

    // 首页顶部轮播横幅：独立开关，只作用于首页那一块
    shadow.getElementById('bf-banner').addEventListener('click', function () {
      updateSettings({ blockBanner: !settings.blockBanner });
    });

    // 首页广告：独立开关（默认开），只收右下角悬浮广告卡与首次打开的广告弹窗
    shadow.getElementById('bf-home-ad').addEventListener('click', function () {
      updateSettings({ blockHomeAd: settings.blockHomeAd === false });
    });

    // 播放器页面广告位：独立开关（默认开），整块收掉、不盖遮罩
    shadow.getElementById('bf-player-ad').addEventListener('click', function () {
      updateSettings({ blockPlayerAd: settings.blockPlayerAd === false });
    });

    shadow.getElementById('bf-reset-pos').addEventListener('click', resetButtonPos);

    shadow.getElementById('bf-open-options').addEventListener('click', function () {
      try {
        chrome.runtime.sendMessage({ type: 'BF_OPEN_OPTIONS' }, function () { void chrome.runtime.lastError; });
      } catch (err) { /* ignore */ }
      togglePanel(false);
    });
  }

  function addKeywordFromInput() {
    var input = shadow.getElementById('bf-kw-input');
    var raw = (input.value || '').trim();
    if (!raw) return;
    var parts = settings.useRegex ? [raw] : raw.split(/[,，、;；\n\r\t ]+/);
    var list = settings.keywords.slice();
    parts.forEach(function (p) {
      var v = p.trim();
      if (v && list.indexOf(v) === -1) list.push(v);
    });
    input.value = '';
    updateSettings({ keywords: list });
  }

  /** 白名单添加：逗号 / 空格 / 换行都能分隔，重复项自动跳过 */
  function addWhitelistFromInput() {
    var input = shadow.getElementById('bf-wl-input');
    var raw = (input.value || '').trim();
    if (!raw) return;
    var list = (settings.whitelist || []).slice();
    raw.split(/[,，、;；\n\r\t]+/).forEach(function (p) {
      var v = p.trim();
      if (v && list.indexOf(v) === -1) list.push(v);
    });
    input.value = '';
    updateSettings({ whitelist: list });
  }

  /** 渲染一组词条（屏蔽词与 UP 白名单共用同样的外观） */
  function renderChips(box, list, emptyText) {
    if (!box) return;
    box.innerHTML = '';
    if (!list.length) {
      var empty = document.createElement('div');
      empty.className = 'bf-empty';
      empty.textContent = emptyText;
      box.appendChild(empty);
      return;
    }
    list.forEach(function (text, i) {
      var chip = document.createElement('span');
      chip.className = 'bf-chip';
      var t = document.createElement('span');
      t.className = 'bf-chip__text';
      t.textContent = text;
      t.title = text;
      var del = document.createElement('button');
      del.className = 'bf-chip__del';
      del.type = 'button';
      del.dataset.index = String(i);
      del.textContent = '✕';
      del.title = '删除';
      chip.appendChild(t);
      chip.appendChild(del);
      box.appendChild(chip);
    });
  }

  function renderUI() {
    if (!shadow) return;

    var enabledBtn = shadow.getElementById('bf-enabled');
    enabledBtn.classList.toggle('is-on', !!settings.enabled);
    enabledBtn.setAttribute('aria-checked', settings.enabled ? 'true' : 'false');
    shadow.getElementById('bf-toggle').classList.toggle('is-off', !settings.enabled);

    var count = shadow.getElementById('bf-btn-count');
    if (sessionBlocked > 0) {
      count.hidden = false;
      count.textContent = sessionBlocked > 999 ? '999+' : String(sessionBlocked);
    } else {
      count.hidden = true;
    }

    shadow.querySelectorAll('#bf-mode button').forEach(function (b) {
      b.classList.toggle('is-active', b.dataset.value === settings.mode);
    });
    shadow.getElementById('bf-mode-hint').textContent =
      settings.mode === 'mask'
        ? (settings.revealOnHover ? '封面与标题合并为一整块，鼠标悬停可查看' : '封面与标题合并为一整块提示区域')
        : (settings.hideKeepSlot !== false ? '卡片不再显示，但原来的位置留空（页面不重排）' : '卡片整个移除，后面的内容前移补位');

    var keepSlotRow = shadow.getElementById('bf-keepslot-row');
    var keepSlotBtn = shadow.getElementById('bf-keepslot');
    // 该开关只对"完全隐藏"有意义
    keepSlotRow.style.display = settings.mode === 'hide' ? 'flex' : 'none';
    keepSlotBtn.classList.toggle('is-on', settings.hideKeepSlot !== false);
    keepSlotBtn.setAttribute('aria-checked', settings.hideKeepSlot !== false ? 'true' : 'false');

    shadow.querySelectorAll('#bf-theme button').forEach(function (b) {
      b.classList.toggle('is-active', b.dataset.value === settings.theme);
    });

    renderChips(shadow.getElementById('bf-chips'), settings.keywords,
      '还没有屏蔽词，添加后立即生效');
    renderChips(shadow.getElementById('bf-wl-chips'), settings.whitelist || [],
      '还没有白名单，添加后这些 UP 就不会被屏蔽');

    var typesBox = shadow.getElementById('bf-types');
    if (!typesBox.dataset.built) {
      TYPES.forEach(function (t) {
        var el = document.createElement('div');
        el.className = 'bf-type';
        el.dataset.key = t.key;
        el.title = t.desc;
        el.textContent = t.label;
        typesBox.appendChild(el);
      });
      typesBox.dataset.built = '1';
    }
    typesBox.querySelectorAll('.bf-type').forEach(function (el) {
      el.classList.toggle('is-active', !!settings.blockTypes[el.dataset.key]);
    });

    var bannerBtn = shadow.getElementById('bf-banner');
    bannerBtn.classList.toggle('is-on', !!settings.blockBanner);
    bannerBtn.setAttribute('aria-checked', settings.blockBanner ? 'true' : 'false');

    // 首页广告：默认开启，所以判据是 !== false
    var homeAdBtn = shadow.getElementById('bf-home-ad');
    var homeAdOn = settings.blockHomeAd !== false;
    homeAdBtn.classList.toggle('is-on', homeAdOn);
    homeAdBtn.setAttribute('aria-checked', homeAdOn ? 'true' : 'false');

    // 播放器页面广告位：默认开启，所以判据是 !== false
    var playerAdBtn = shadow.getElementById('bf-player-ad');
    var playerAdOn = settings.blockPlayerAd !== false;
    playerAdBtn.classList.toggle('is-on', playerAdOn);
    playerAdBtn.setAttribute('aria-checked', playerAdOn ? 'true' : 'false');

    updateStatsLabel();
  }

  /* ------------------------------------------------------------------
   * 设置读写
   * ------------------------------------------------------------------ */

  var writeQueue = Promise.resolve();

  function updateSettings(patch) {
    settings = normalize(Object.assign({}, settings, patch));
    rebuildMatcher();
    renderUI();
    updateHostTheme();
    scanAll(true);

    writeQueue = writeQueue.then(function () {
      return storageSet('sync', { bfSettings: settings });
    });
  }

  async function initSettings() {
    var stored = await storageGet('sync', 'bfSettings');
    settings = normalize(stored.bfSettings);
    rebuildMatcher();
    // 首页广告是纯 CSS 开关，不插 DOM 子节点，水合前挂上也不会影响 B 站 SSR。
    // 提前挂可以少闪一下：广告节点一出现就被 display:none 挡住。
    try { applyHomeAdBlock(); } catch (e) { /* ignore */ }

    var pos = await storageGet('local', 'bfButtonPos');
    if (pos && pos.bfButtonPos && isFinite(pos.bfButtonPos.left) && isFinite(pos.bfButtonPos.top)) {
      settings.buttonPos = { left: Number(pos.bfButtonPos.left), top: Number(pos.bfButtonPos.top) };
      userPositioned = true;
    } else if (settings.buttonPos) {
      userPositioned = true;
    }

    var stats = await storageGet('local', 'bfStats');
    totalBlocked = (stats.bfStats && stats.bfStats.total) || 0;
  }

  function watchStorage() {
    chrome.storage.onChanged.addListener(function (changes, area) {
      if (area === 'sync' && changes.bfSettings) {
        var next = normalize(changes.bfSettings.newValue);
        if (JSON.stringify(next) === JSON.stringify(settings)) return;
        settings = next;
        rebuildMatcher();
        renderUI();
        updateHostTheme();
        scanAll(true);
        return;
      }
      if (area === 'local' && changes.bfButtonPos) {
        var v = changes.bfButtonPos.newValue;
        if (v && isFinite(v.left) && isFinite(v.top)) {
          settings.buttonPos = { left: Number(v.left), top: Number(v.top) };
          userPositioned = true;
          positionHost();
        }
        return;
      }
      if (area === 'local' && changes.bfStats) {
        totalBlocked = (changes.bfStats.newValue && changes.bfStats.newValue.total) || 0;
        updateStatsLabel();
      }
    });

    try {
      chrome.runtime.onMessage.addListener(function (msg) {
        if (msg && msg.type === 'BF_RESCAN') scanAll(true);
      });
    } catch (e) { /* ignore */ }
  }

  /* ------------------------------------------------------------------
   * 启动
   * ------------------------------------------------------------------ */

  function tick() {
    refreshTheme();

    // 诊断标记：用来确认定时巡检真的在跑（排查「卡在首轮扫描」时很有用）
    try { document.documentElement.setAttribute('data-bf-tick', String(Date.now())); } catch (e) { /* ignore */ }

    // 首屏扫描时还是 0×0 的卡片：等页面排版出来后补屏蔽。
    // 每次最多处理 20 张、每张最多 8 次，避免隐藏元素被无限重试。
    if (sizeRetry.size) {
      var retryCards = [];
      sizeRetry.forEach(function (n, card) {
        if (!card.isConnected || n >= SIZE_RETRY_MAX) {
          sizeRetry.delete(card);
          return;
        }
        retryCards.push(card);
      });
      for (var ri = 0; ri < retryCards.length && ri < 20; ri++) {
        var retryCard = retryCards[ri];
        sizeRetry.set(retryCard, (sizeRetry.get(retryCard) || 0) + 1);
        try { processCard(retryCard); } catch (err) { log('重试卡片失败：', err && err.message); }
      }
    }

    // 首页推广位可能是 SSR 骨架、数据回来后才填内容（Vue 有时只改属性 / 文本，
    // 不产生 childList mutation，MutationObserver 看不到）。所以 hydration 完成后
    // 每隔一段时间巡检一次，保证首次加载的推广位不会一直漏到用户手动开关插件。
    if (hydrationDone) {
      var nowPromo = Date.now();
      if (nowPromo - lastPromoScanAt > 800) {
        lastPromoScanAt = nowPromo;
        scanPromoFloors();
      }
    }

    // 首页广告开关：只切 <html> 上的类，成本极低；放进 tick 是为了兜住
    // B 站整块重渲染 / SPA 切页后没有任何 mutation 可依赖的情况。
    try { applyHomeAdBlock(); } catch (e) { /* ignore */ }

    // 完全隐藏模式下定期复核：占位项被真实内容填充后要能自动恢复。
    // 节流到 ~2.5s，避免每次轮询都重新计算（变更防抖回调里已经会即时复核）
    // 只有"移除位置"模式才会把空占位块顶上来，这时才需要定期复核
    if (settings.enabled && settings.mode === 'hide' && settings.hideKeepSlot === false) {
      var now = Date.now();
      if (now - lastPlaceholderCheck > 1500) {
        lastPlaceholderCheck = now;
        applyPlaceholderCollapse();
      }
    }

    if (settings.showHeaderButton && document.body) {
      if (!hostEl || !hostEl.isConnected) mountUI();
      else if (!userPositioned) autoPositionHost();
    } else if (hostEl && hostEl.isConnected) {
      unmountUI();
    }
  }

  async function init() {
    hookHistory();
    await initSettings();
    watchStorage();
    startObservers();

    refreshTheme();

    // 给页面留一个可读的版本标记：用户排查「是不是还在跑旧版」时，
    // 在控制台执行 document.documentElement.dataset.bfVersion 就能看到。
    if (BF_VERSION) {
      try { document.documentElement.setAttribute('data-bf-version', BF_VERSION); } catch (e) { /* ignore */ }
    }

    var ready = function () {
      mountUI();
      // 先把定时器挂上：即使首轮扫描里某张卡抛异常，后面的巡检也必须继续跑。
      // 以前 setInterval 在 waitForHydration() 之后，首轮 scanAll 一抛异常就再没有 tick 了。
      setInterval(tick, 1200);
      // 水合之前不改 DOM（见 hydrationDone 的注释）。拿到信号后 waitForHydration 会自己全量扫一次。
      try {
        waitForHydration();
      } catch (err) {
        log('等待水合/首轮扫描失败：', err && err.message);
        hydrationDone = true;
        try { document.documentElement.setAttribute('data-bf-hydrated', '1'); } catch (e) { /* ignore */ }
        try { scanAll(true); } catch (e2) { log('首轮重试扫描失败：', e2 && e2.message); }
      }
      if (window.matchMedia) {
        try {
          window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', refreshTheme);
        } catch (e) { /* 老版本 Edge 忽略 */ }
      }
      log('已启动，屏蔽词数量：', settings.keywords.length);
    };

    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', ready, { once: true });
    } else {
      ready();
    }
  }

  init();
})();
