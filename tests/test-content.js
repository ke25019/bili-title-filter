/**
 * B站屏蔽助手 - 内容脚本功能验证（jsdom）
 * 用法：node test-content.js
 *
 * 模拟 DOM 结构全部取自 2025 年 B 站首页的**真实实测结果**（Edge 152 无头实例 CDP 抓取）：
 *  - 视频卡片：.feed-card > .bili-feed-card > .bili-video-card
 *  - 直播推广楼层：.floor-card-inner > (.cover-container 封面 + .pb-16.px-12 > p.title 标题)
 *  - 顶部轮播横幅：.vui_carousel > .vui_carousel__slides > .carousel-area（11 张幻灯片）
 *  - 隐藏的侧边推广：.palette-button-inner 里的 0×0 反馈链接（曾导致整页被遮蔽）
 *  - 顶栏「直播 / 番剧」入口：.channel-link__right（绝不能被屏蔽）
 *
 * 尺寸：jsdom 没有排版引擎，因此用 data-w / data-h 模拟真实尺寸，
 * 用于验证「过大容器绝不遮蔽」这条安全阀。
 */
const fs = require('fs');
const path = require('path');
const { JSDOM } = require('jsdom');

const ROOT = path.join(__dirname, '..');
const DEFAULTS_SRC = fs.readFileSync(path.join(ROOT, 'shared', 'defaults.js'), 'utf8');
const CONTENT_SRC = fs.readFileSync(path.join(ROOT, 'content', 'content.js'), 'utf8');
const CONTENT_CSS = fs.readFileSync(path.join(ROOT, 'content', 'content.css'), 'utf8');

const HTML = `<!DOCTYPE html><html><head><style id="page-style">#swipeSlot{display:grid;grid-column:1/3;grid-row:1/3}</style>
<style id="bf-style">${CONTENT_CSS}</style></head><body>
  <div class="bili-header">
    <div class="channel-items__right">
      <a class="channel-link__right" href="//live.bilibili.com">直播</a>
      <a class="channel-link__right" href="//www.bilibili.com/anime/">番剧</a>
    </div>
    <div class="right-entry"></div>
    <div id="nav-searchform"></div>
  </div>
  <main>
    <!-- 顶部横幅区（层级照抄真实页面）：
         头部横幅图 .bili-header__banner（本扩展不管） + 轮播那块
         .recommended-swipe-body-normal > .recommended-swipe-body > .recommended-swipe-core
           > .recommended-swipe（网格项，grid-column:1/3、grid-row:1/3）
             > .carousel > .carousel-container > .vui_carousel
         轮播三层都是 height:100%、格子高度由 .shim-card 撑着，所以只藏最里面那层
         会留下空白框，格子也还占着 —— 开关必须一路收到 .recommended-swipe 这一层。 -->
    <div class="bili-header__banner" id="headerBanner" data-w="1401" data-h="155">
      <a class="banner-link" href="https://www.bilibili.com/blackboard/activity-banner.html">
        <picture class="v-img banner-img"><img src="header-banner.jpg"></picture>
      </a>
    </div>

    <div class="recommended-container" id="bannerHost">
      <div class="recommended-swipe-body-normal" id="swipeNormal">
        <div class="recommended-swipe-body" id="swipeBody">
          <div class="recommended-swipe-core" id="swipeCore">
            <div class="recommended-swipe" id="swipeSlot" data-w="500" data-h="365">
              <div class="carousel" id="bannerCarousel" data-w="500" data-h="365">
                <div class="carousel-container" id="bannerBox" data-w="500" data-h="365">
                  <div class="vui_carousel vui_carousel--bottom" id="banner" data-w="500" data-h="365">
                    <div class="vui_carousel__slides">
                      <div class="vui_carousel__slide vui_carousel__slide--current">
                        <div class="carousel-area" data-index="0" data-w="500" data-h="281">
                          <div class="carousel-footer">
                            <div class="carousel-footer-title">
                              <a href="https://www.bilibili.com/bangumi/play/ep5137676">新番推广横幅</a>
                            </div>
                          </div>
                        </div>
                      </div>
                      <div class="vui_carousel__slide">
                        <div class="carousel-area" data-index="1" data-w="500" data-h="281"></div>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
      <div class="floor-other" id="bannerSibling">同一层的别的楼层，不该被横幅开关动到</div>
    </div>

    <!-- 隐藏的侧边推广位：实测 0×0，曾被误判成卡片导致整页空白 -->
    <div class="palette-button-outer">
      <div class="palette-button-inner" id="palette" data-w="1401" data-h="808">
        <div class="palette-button-wrap">
          <div class="storage-box hidden">
            <div class="storable-items">
              <a class="primary-btn feedback" href="https://www.bilibili.com/blackboard/activity-xKR6yNjuJ6.html">反馈</a>
            </div>
          </div>
        </div>
      </div>
    </div>

    <!-- 过大的"卡片"：即使里面有分区链接也不能遮蔽 -->
    <div class="huge-promo-card" id="hugebox" data-w="1401" data-h="808">
      <a href="https://game.bilibili.com/blhx/"><img src="game.jpg"></a>
      <p class="title">游戏中心推广</p>
    </div>

    <div class="container is-version8" id="feed-list" style="display:grid">
      <!-- 用户反馈的那张首页「分区推荐」卡片，DOM 原样照抄自 Copy outerHTML：
           封面链接里带着分区徽标 .badge > .floor-title（文案「番剧」），
           卡片背后还垫着 .layer / .layer.tiny 两块灰色层（B 站真实的「叠卡片」效果）。
           这里曾经踩过两个坑：
             ① 徽标文案被当成标题 → 整张卡片识别不出来，只把封面链接当成一张卡片；
             ② 外层带边框 + 阴影的盒子（.floor-card）其实根本没被隐藏 → 残留一块占位白框。 -->
      <div class="floor-single-card" id="badgeHost" data-w="238" data-h="248">
        <div class="single-card floor-card" id="badgeBox" data-w="238" data-h="248"
             style="border:1px solid #e3e5e7;background:#fff;box-shadow:0 0 40px rgba(0,0,0,.03);border-radius:6px">
          <div class="floor-card-inner" id="badgeInner" data-w="238" data-h="224">
            <div class="cover-container" data-w="238" data-h="134">
              <a id="badgeLink" href="//www.bilibili.com/bangumi/play/ep468949"
                 data-mod="partition_recommend.content"><img src="episode.jpg"></a>
              <div class="badge"><svg class="icon-title"></svg><span class="floor-title">番剧</span></div>
            </div>
            <div class="pb-16 px-12 flex flex-col items-start info-container" data-w="238" data-h="90">
              <p class="title indent-initial" title="准备好了？我准备好了！">准备好了？我准备好了！</p>
              <p class="sub-title indent-initial" title="海绵宝宝 登陆B站">海绵宝宝 登陆B站</p>
            </div>
            <div class="layer"></div>
            <div class="layer tiny"></div>
          </div>
        </div>
      </div>

      <!-- 首页「分区推荐」里的直播卡片（DOM 照抄真实页面）：标题里带着「直播中」角标，
           算上 <picture><source><source><img> 一共 8 个后代元素。
           曾经因为"标题元素个数 ≤ 4"这条判据，整张卡片识别不出来 —— 直播开关打开也不屏蔽。 -->
      <div class="floor-single-card" id="liveTagHost" data-w="238" data-h="248">
        <div class="single-card floor-card" id="liveTagBox" data-w="238" data-h="248"
             style="border:1px solid #e3e5e7;background:#fff">
          <div class="floor-card-inner" id="liveTagInner" data-w="238" data-h="224">
            <div class="cover-container" data-w="238" data-h="134">
              <a id="liveTagLink" href="//live.bilibili.com/1888542250"><img src="live3.jpg"></a>
              <div class="badge"><svg class="icon-title"></svg><span class="floor-title">直播</span></div>
            </div>
            <div class="pb-16 px-12 flex flex-col items-start info-container" data-w="238" data-h="90">
              <!-- 标题里的「直播中」角标用 DOM API 拼（见下面的 buildLiveTagTitle）：
                   HTML 解析规则不允许 <p> 里嵌 <div>，而真实页面是 Vue 用 DOM API 建出来的 -->
              <p class="title indent-initial" id="liveTagTitle" title="乖乖女装的好累"></p>
              <span class="bili-video-card__info--author">某主播</span>
              <a class="bili-video-card__info--owner" href="//space.bilibili.com/1888542250">某主播</a>
            </div>
          </div>
        </div>
      </div>

      <!-- 分区推广卡片的分类回归：真实页面上这些卡片的链接**全都是** /bangumi/play/epXXXX，
           光看链接谁也分不出是番剧还是国创/综艺/电影，只有封面左上角的徽标能区分；
           赛事卡片则是「直播预约」，链接落在直播间（所以以前开「赛事」没反应）。 -->
      <div class="floor-single-card" data-w="238" data-h="248">
        <div class="single-card floor-card" data-w="238" data-h="248">
          <div class="floor-card-inner" id="tBangumi" data-w="238" data-h="224">
            <div class="cover-container" data-w="238" data-h="134">
              <a href="//www.bilibili.com/bangumi/play/ep100001"><img src="bg1.jpg"></a>
              <div class="badge"><span class="floor-title">番剧</span></div>
            </div>
            <div class="info-container" data-w="238" data-h="90"><p class="title" title="番剧推广卡片">番剧推广卡片</p></div>
          </div>
        </div>
      </div>
      <div class="floor-single-card" data-w="238" data-h="248">
        <div class="single-card floor-card" data-w="238" data-h="248">
          <div class="floor-card-inner" id="tGuochuang" data-w="238" data-h="224">
            <div class="cover-container" data-w="238" data-h="134">
              <a href="//www.bilibili.com/bangumi/play/ep100002"><img src="bg2.jpg"></a>
              <div class="badge"><span class="floor-title">国创</span></div>
            </div>
            <div class="info-container" data-w="238" data-h="90"><p class="title" title="国创推广卡片">国创推广卡片</p></div>
          </div>
        </div>
      </div>
      <div class="floor-single-card" data-w="238" data-h="248">
        <div class="single-card floor-card" data-w="238" data-h="248">
          <div class="floor-card-inner" id="tVariety" data-w="238" data-h="224">
            <div class="cover-container" data-w="238" data-h="134">
              <a href="//www.bilibili.com/bangumi/play/ep100003"><img src="bg3.jpg"></a>
              <div class="badge"><span class="floor-title">综艺</span></div>
            </div>
            <div class="info-container" data-w="238" data-h="90"><p class="title" title="综艺推广卡片">综艺推广卡片</p></div>
          </div>
        </div>
      </div>
      <div class="floor-single-card" data-w="238" data-h="248">
        <div class="single-card floor-card" data-w="238" data-h="248">
          <div class="floor-card-inner" id="tMovie" data-w="238" data-h="224">
            <div class="cover-container" data-w="238" data-h="134">
              <a href="//www.bilibili.com/bangumi/play/ep100004"><img src="bg4.jpg"></a>
              <div class="badge"><span class="floor-title">电影</span></div>
            </div>
            <div class="info-container" data-w="238" data-h="90"><p class="title" title="电影推广卡片">电影推广卡片</p></div>
          </div>
        </div>
      </div>
      <div class="floor-single-card" data-w="238" data-h="248">
        <div class="single-card floor-card" data-w="238" data-h="248">
          <div class="floor-card-inner" id="tMatch" data-w="238" data-h="224">
            <div class="cover-container" data-w="238" data-h="134">
              <a href="//live.bilibili.com/22637261"><img src="bg5.jpg"></a>
              <div class="badge"><span class="floor-title">赛事</span></div>
            </div>
            <div class="info-container" data-w="238" data-h="90"><p class="title" title="赛事直播预约">赛事直播预约</p></div>
          </div>
        </div>
      </div>

      <!-- 站内搜索结果页的卡片（结构照抄 2026-09 的 search.bilibili.com）：
           .bili-video-card__info--bottom > a.bili-video-card__info--owner
             > span.bili-video-card__info--author（名字在 span 里，没有 title 属性）
             + span.bili-video-card__info--date -->
      <div class="bili-video-card" id="s1" data-w="240" data-h="210">
        <div class="bili-video-card__info">
          <h3 class="bili-video-card__info--tit" title="搜索结果里的视频">搜索结果里的视频</h3>
          <div class="bili-video-card__info--bottom">
            <a class="bili-video-card__info--owner" href="//space.bilibili.com/77777">
              <span class="bili-video-card__info--author">某UP主</span>
              <span class="bili-video-card__info--date"> · 2024年8月22日</span>
            </a>
          </div>
        </div>
      </div>

      <div class="feed-card" id="c1" data-w="240" data-h="210">
        <div class="bili-feed-card">
          <div class="bili-video-card is-rcmd">
            <a class="bili-video-card__image--link" href="//www.bilibili.com/video/BV1aa"><img src="cover1.jpg"></a>
            <h3 class="bili-video-card__info--tit" title="【剧透警告】新番结局深度解析">【剧透警告】新番结局深度解析</h3>
            <span class="bili-video-card__info--author">某UP主</span>
            <a class="bili-video-card__info--owner" href="//space.bilibili.com/12345">某UP主</a>
          </div>
        </div>
      </div>

      <div class="feed-card" id="c2" data-w="240" data-h="210">
        <div class="bili-feed-card">
          <div class="bili-video-card is-rcmd">
            <a class="bili-video-card__image--link" href="//www.bilibili.com/video/BV1bb"><img src="cover2.jpg"></a>
            <h3 class="bili-video-card__info--tit" title="正常的一个视频">正常的一个视频</h3>
            <span class="bili-video-card__info--author">良心UP主</span>
          </div>
        </div>
      </div>

      <!-- 直播推广楼层：真实结构与真实类名（工具类，非 BEM） -->
      <div class="floor-single-card" id="live-floor">
        <div class="floor-card single-card">
          <div class="floor-card-inner" id="c4" data-w="238" data-h="224">
            <div class="cover-container" data-w="238" data-h="134">
              <a href="https://live.bilibili.com/1852636221"><img src="live.jpg"></a>
            </div>
            <div class="pb-16 px-12 flex flex-col" data-w="238" data-h="80">
              <p class="title indent-initial"><a class="font-medium" href="https://live.bilibili.com/1852636221">某主播的直播间</a></p>
            </div>
          </div>
        </div>
      </div>

      <!-- 未分类的客户端下载推广：由「其他推广」兜底 -->
      <div class="feed-card" id="c8" data-w="240" data-h="210">
        <div class="bili-feed-card">
          <div class="bili-video-card">
            <a class="bili-video-card__image--link" href="https://app.bilibili.com/"><img src="app.jpg"></a>
            <h3 class="bili-video-card__info--tit" title="下载哔哩哔哩客户端">下载哔哩哔哩客户端</h3>
          </div>
        </div>
      </div>

      <!-- B 站自己的"空占位项"（实测：排在网格末尾，前面卡片被隐藏后会被顶上来，
           显示成一块灰色空盒）。下面几个分别覆盖不同的真实变体。 -->
      <div class="bili-video-card" id="ph1" data-w="240" data-h="233">
        <div class="bili-video-card__skeleton"></div>
      </div>
      <div class="bili-video-card" id="ph2" data-w="240" data-h="233"></div>
      <div class="load-more-anchor" id="anchor1" data-w="240" data-h="233">
        <div class="bili-video-card__skeleton"></div>
      </div>
      <!-- 变体：带"未加载图片"的骨架（只看 naturalWidth，不能因为有 img 就放过） -->
      <div class="bili-video-card" id="ph3" data-w="240" data-h="233">
        <a href="#"><img src="skeleton.jpg"></a>
      </div>
      <!-- 变体：嵌在 .floor-single-card 里（隐藏的卡片隔了一层，仍要能找到网格） -->
      <div class="floor-single-card" data-w="240" data-h="248">
        <div class="floor-card single-card" data-w="240" data-h="248">
          <div class="bili-video-card" id="ph4" data-w="240" data-h="248">
            <div class="bili-video-card__skeleton"></div>
          </div>
        </div>
      </div>
      <!-- 分区推广卡片（真实结构 + 真实 CSS）：外层 .floor-card 带 边框/背景/阴影，卡片本体在里面。
           只隐藏本体的话，外层会留下一个带淡边线的空框（用户反馈的"阴影占位符还在"）。 -->
      <div class="floor-single-card" id="frameHost" data-w="240" data-h="248">
        <div class="floor-card single-card" id="frameBox" data-w="240" data-h="248"
             style="border:1px solid #e3e5e7;background:#fff;box-shadow:0 0 40px rgba(0,0,0,.03);border-radius:6px;padding:12px">
          <div class="floor-card-inner" id="frameInner" data-w="238" data-h="222">
            <div class="cover-container" data-w="238" data-h="134">
              <a href="https://live.bilibili.com/777"><img src="live2.jpg"></a>
            </div>
            <div class="pb-16 px-12" data-w="238" data-h="88">
              <p class="title">剧透警告的直播丁</p>
            </div>
          </div>
        </div>
      </div>

      <!-- 左上角那种"铺满灰底"的大块（真实 CSS：.recommended-swipe-body{background:var(--graph_bg_regular)}）。
           卡片藏在里面，如果只隐藏卡片，这层灰底就露出来变成一块灰色区块。 -->
      <div class="recommended-swipe" id="swipeHost" data-w="500" data-h="485">
        <div class="recommended-swipe-body" id="swipeBody" data-w="500" data-h="485"
             style="background-color:#f1f2f3">
          <div class="bili-video-card" id="swipeCard" data-w="500" data-h="485">
            <a href="//www.bilibili.com/video/BVswipe"><img src="swipe.jpg"></a>
            <h3 class="bili-video-card__info--tit" title="轮播推荐位的视频">轮播推荐位的视频</h3>
          </div>
        </div>
      </div>

      <!-- 又高又空的"占位容器"：只应隐身保留高度，不能真的隐藏（否则页面高度骤变） -->
      <div class="bili-video-card" id="tallPh" data-w="240" data-h="520"></div>
      <!-- 真实卡片：有标题 + 图片还没加载完，绝不能被当成占位项 -->
      <div class="feed-card" id="realCard" data-w="240" data-h="233">
        <div class="bili-feed-card">
          <div class="bili-video-card">
            <a href="//www.bilibili.com/video/BVreal"><img src="loading.jpg"></a>
            <h3 class="bili-video-card__info--tit" title="正常显示的真实视频">正常显示的真实视频</h3>
          </div>
        </div>
      </div>
    </div>
    <!-- 2026-12 新版首页广告（DOM 照抄真实页面）：
         右下角常驻悬浮卡是 .adcard > .fixed-card-inner > .palette-button-adcard.is-bottom；
         首次打开时的弹窗是另一棵树里的 .palette-button-adcard.pop-ad（在 .fixed-card 内）。
         这两块都只能由「首页广告屏蔽」开关收掉，不能连带顶部轮播 / 分区推广。 -->
    <div class="adcard" id="homeAd" data-w="1401" data-h="808">
      <div class="fixed-card-inner" data-w="1401" data-h="808">
        <div class="palette-button-adcard is-bottom" id="homeAdCard" data-w="360" data-h="180" style="left:981px">
          <picture class="v-img ad-img"><img src="ad.png" alt="card"></picture>
          <svg class="exit-icon" viewBox="0 0 24 24"></svg>
          <div class="detail-button">查看详情</div>
        </div>
      </div>
    </div>
    <div class="fixed-card is-bottom" id="homeAdPopWrap">
      <div class="palette-button-adcard pop-ad" id="homeAdPop" data-w="360" data-h="180">
        <picture class="v-img ad-img"><img src="ad.png" alt="hovercard"></picture>
        <div class="detail-button">查看详情</div>
      </div>
      <div class="btn-ad" id="homeAdBtn" data-w="40" data-h="40">
        <picture class="v-img ad-img"><img src="ad-icon.png" alt="icon"></picture>
      </div>
      <div class="line" id="homeAdLine"></div>
    </div>
  </main>
</body></html>`;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

let pass = 0;
let fail = 0;
function check(name, cond, extra) {
  if (cond) { pass++; console.log('  \u2713 ' + name); }
  else { fail++; console.log('  \u2717 ' + name + (extra !== undefined ? '  -> ' + extra : '')); }
}

/** 轮询等待条件成立，避免机器负载导致的时序抖动 */
async function waitFor(fn, timeout = 3000) {
  const t0 = Date.now();
  while (Date.now() - t0 < timeout) {
    if (fn()) return true;
    await sleep(50);
  }
  return fn();
}

async function main() {
  const store = { sync: {}, local: {} };
  const onChangedListeners = [];

  function pick(s, keys) {
    const out = {};
    if (typeof keys === 'string') { if (keys in s) out[keys] = s[keys]; return out; }
    if (Array.isArray(keys)) { keys.forEach((k) => { if (k in s) out[k] = s[k]; }); return out; }
    return Object.assign({}, s);
  }
  function area(name) {
    return {
      get(keys, cb) {
        const s = store[name] || (store[name] = {});
        const res = keys ? pick(s, keys) : Object.assign({}, s);
        if (cb) setTimeout(() => cb(res), 0);
        return undefined;
      },
      set(obj, cb) {
        const s = store[name] || (store[name] = {});
        Object.assign(s, obj);
        if (cb) setTimeout(cb, 0);
        return undefined;
      }
    };
  }

  const dom = new JSDOM(HTML, { runScripts: 'outside-only', pretendToBeVisual: true, url: 'https://www.bilibili.com/' });
  const win = dom.window;

  // 用 data-w / data-h 模拟真实尺寸（jsdom 本身没有排版引擎，rect 恒为 0）
  win.Element.prototype.getBoundingClientRect = function () {
    const w = Number((this.getAttribute && this.getAttribute('data-w')) || 0);
    const h = Number((this.getAttribute && this.getAttribute('data-h')) || 0);
    return { width: w, height: h, top: 0, left: 0, right: w, bottom: h, x: 0, y: 0 };
  };

  win.chrome = {
    storage: {
      sync: area('sync'),
      local: area('local'),
      onChanged: { addListener: (fn) => onChangedListeners.push(fn) }
    },
    runtime: {
      lastError: null,
      onMessage: { addListener() {} },
      getManifest() { return { version: '9.9.9-test' }; },
      sendMessage(_msg, cb) { if (cb) setTimeout(() => cb({ today: 0, total: 0 }), 0); },
      openOptionsPage() {}
    }
  };

  win.eval(DEFAULTS_SRC);
  win.eval(CONTENT_SRC);

  const doc = win.document;
  const $ = (id) => doc.getElementById(id);
  const maskText = (el) => {
    const m = el.querySelector(':scope > .bf-mask');
    return m ? m.querySelector('.bf-mask__text').textContent : '(无)';
  };
  const blocked = (id) => $(id).classList.contains('bf-blocked');
  const maskCount = () => doc.querySelectorAll('.bf-mask').length;

  /**
   * 直播推广卡片的标题 <p class="title"> 里带着「直播中」角标：
   *   <a class="font-medium"><div class="living"><picture><source><source><img></picture><span>直播中</span></div>标题文字</a>
   * 真实页面是 Vue 用 DOM API 建出来的（HTML 解析规则不允许 <p> 里直接嵌 <div>），
   * 所以这里同样用 DOM API 拼，保证结构与实测一致：标题元素一共 8 个后代。
   */
  function buildLiveTagTitle() {
    const titleEl = $('liveTagTitle');
    const a = doc.createElement('a');
    a.className = 'font-medium';
    a.setAttribute('href', '//live.bilibili.com/1888542250');
    a.setAttribute('data-mod', 'partition_recommend.content');
    const living = doc.createElement('div');
    living.className = 'living';
    living.innerHTML = '<picture class="v-img gif"><source srcset="live.avif">' +
      '<source srcset="live.webp"><img src="live.gif"></picture><span>直播中</span>';
    a.appendChild(living);
    a.appendChild(doc.createTextNode('乖乖女装的好累'));
    titleEl.appendChild(a);
  }
  buildLiveTagTitle();

  async function pushSettings(patch) {
    const next = Object.assign({}, store.sync.bfSettings || {}, patch);
    store.sync.bfSettings = next;
    onChangedListeners.forEach((f) => f({ bfSettings: { newValue: next } }, 'sync'));
    await sleep(100);
  }

  await sleep(300);

  console.log('\n[1] 初始化与页面内面板');
  check('内容脚本已加载', !!win.__BF_CONTENT_LOADED__);
  check('页面 <html> 上带 data-bf-version，便于确认实际运行的扩展版本',
    doc.documentElement.dataset.bfVersion === '9.9.9-test', doc.documentElement.dataset.bfVersion);
  const host = $('bili-filter-host');
  const shadow = host && host.shadowRoot;
  check('悬浮面板已挂载到页面', !!host);
  check('面板使用 Shadow DOM 隔离', !!shadow);
  check('面板包含 18 种分区选项', !!(shadow && shadow.querySelectorAll('.bf-type').length === 18),
    shadow ? shadow.querySelectorAll('.bf-type').length : 'n/a');
  check('面板包含「屏蔽首页顶部轮播横幅」开关', !!(shadow && shadow.getElementById('bf-banner')));
  check('面板包含「首页广告屏蔽（不包含横幅和推广）」开关', !!(shadow && shadow.getElementById('bf-home-ad')));
  check('面板里首页广告开关默认是打开的',
    !!(shadow && shadow.getElementById('bf-home-ad').classList.contains('is-on')));
  shadow.getElementById('bf-home-ad').click();
  await sleep(140);
  check('面板里点一下能关掉首页广告屏蔽', (store.sync.bfSettings || {}).blockHomeAd === false,
    JSON.stringify((store.sync.bfSettings || {}).blockHomeAd));
  check('关掉后首页广告开关不再是选中态', !shadow.getElementById('bf-home-ad').classList.contains('is-on'));
  shadow.getElementById('bf-home-ad').click();
  await sleep(140);
  check('再点一下开回来', (store.sync.bfSettings || {}).blockHomeAd === true);
  check('面板包含「屏蔽播放器页面的广告」开关', !!(shadow && shadow.getElementById('bf-player-ad')));
  check('悬浮面板只保留开关标题，两条说明文案已移除',
    shadow.textContent.indexOf('首页右下角的悬浮广告卡') === -1 &&
    shadow.textContent.indexOf('播放器页面：把广告位整块收掉') === -1 &&
    shadow.textContent.indexOf('首页广告屏蔽（不包含横幅和推广）') !== -1 &&
    shadow.textContent.indexOf('屏蔽播放器页面的广告') !== -1);
  check('面板里播放器页面广告开关默认是打开的',
    !!(shadow && shadow.getElementById('bf-player-ad').classList.contains('is-on')));
  shadow.getElementById('bf-player-ad').click();
  await sleep(140);
  check('面板里点一下能关掉播放器页面广告屏蔽', (store.sync.bfSettings || {}).blockPlayerAd === false,
    JSON.stringify((store.sync.bfSettings || {}).blockPlayerAd));
  check('关掉后面板开关不再是选中态', !shadow.getElementById('bf-player-ad').classList.contains('is-on'));
  shadow.getElementById('bf-player-ad').click();
  await sleep(140);
  check('再点一下开回来', (store.sync.bfSettings || {}).blockPlayerAd === true);
  check('面板不再包含「整行板块」开关', !(shadow && shadow.getElementById('bf-sections')));
  check('面板包含「重置位置」入口', !!(shadow && shadow.getElementById('bf-reset-pos')));

  console.log('\n[2] 默认状态下不误伤');
  check('普通视频未被屏蔽', !blocked('c2'));
  check('直播推广卡片未被屏蔽', !blocked('c4'));
  check('顶栏「直播」入口未被屏蔽', !doc.querySelector('.channel-link__right').classList.contains('bf-blocked'));
  check('隐藏的侧边推广位未被遮蔽', !blocked('palette'));
  check('超大容器未被遮蔽', !blocked('hugebox'));

  console.log('\n[3] 关键词 + 整体遮蔽');
  await pushSettings({ enabled: true, mode: 'mask', keywords: ['剧透'] });
  check('命中屏蔽词的视频被标记 bf-blocked', blocked('c1'));
  check('未命中的视频不受影响', !blocked('c2'));
  const mask1 = $('c1').querySelector(':scope > .bf-mask');
  check('生成了遮蔽区域 .bf-mask', !!mask1);
  check('遮蔽文案正确', mask1 && mask1.querySelector('.bf-mask__text').textContent === '根据您的屏蔽词已将此视频屏蔽', maskText($('c1')));
  check('显示命中屏蔽词', mask1 && mask1.querySelector('.bf-mask__sub').textContent.indexOf('剧透') !== -1);
  check('提示文案为「鼠标悬停可查看」', mask1 && mask1.querySelector('.bf-mask__hint').textContent === '鼠标悬停可查看');

  console.log('\n[4] 悬停自动展示视频');
  check('初始不是展示状态', !$('c1').classList.contains('bf-revealed'));
  $('c1').dispatchEvent(new win.MouseEvent('mouseenter'));
  check('鼠标移入后自动展示（bf-revealed）', $('c1').classList.contains('bf-revealed'));
  $('c1').dispatchEvent(new win.MouseEvent('mouseleave'));
  check('鼠标移出后自动恢复屏蔽', !$('c1').classList.contains('bf-revealed'));
  await pushSettings({ revealOnHover: false });
  $('c1').dispatchEvent(new win.MouseEvent('mouseenter'));
  check('关闭悬停展示后移入不再展示', !$('c1').classList.contains('bf-revealed'));
  await pushSettings({ revealOnHover: true });

  console.log('\n[5] 完全隐藏模式的两种行为');
  // 默认：保留原位置（v1.0.0-beta 的行为）
  await pushSettings({ mode: 'hide', hideKeepSlot: true });
  check('默认保留原位置：卡片标记为 bf-hide-slot', $('c1').classList.contains('bf-hide-slot'), $('c1').className);
  check('保留位置时不做 display:none（页面不重排）', !$('c1').classList.contains('bf-hide'));
  check('保留位置时仍带 bf-blocked（内容由 CSS 隐藏）', $('c1').classList.contains('bf-blocked'));
  const cssText = CONTENT_CSS.replace(/\/\*[\s\S]*?\*\//g, '');   // 先去掉注释，只看真正的规则
  check('CSS 定义了保留位置时隐藏遮罩的规则',
    /\.bf-hide-slot\s+\.bf-mask\s*\{[^}]*display:\s*none/.test(cssText));
  check('【关键】保留位置时隐藏的是元素自身（含背景边框与外层盒子），避免留下白色空盒',
    /(^|\})\s*\.bf-hide-slot\s*\{[^}]*visibility:\s*hidden/.test(cssText));
  check('【关键】移除位置的 display:none 不能写成 .bf-blocked 复合选择器（外层容器没有 bf-blocked）',
    /(^|\})\s*\.bf-hide\s*\{[^}]*display:\s*none/.test(cssText) && !/\.bf-blocked\.bf-hide\s*\{/.test(cssText));

  // 关闭保留位置：整卡移除
  await pushSettings({ hideKeepSlot: false });
  check('关闭保留位置后整卡隐藏 bf-hide', $('c1').classList.contains('bf-hide'));
  check('此时不再带 bf-hide-slot', !$('c1').classList.contains('bf-hide-slot'));

  await pushSettings({ mode: 'mask', hideKeepSlot: true });
  check('切回遮蔽后两种隐藏类都被移除',
    !$('c1').classList.contains('bf-hide') && !$('c1').classList.contains('bf-hide-slot'));
  check('切回遮蔽后遮罩恢复显示', $('c1').classList.contains('bf-blocked') && !$('c1').classList.contains('bf-hide-slot'));
  await pushSettings({ keywords: [] });

  console.log('\n[6] 分区屏蔽 · 卡片级（真实直播楼层结构）');
  await pushSettings({ blockTypes: { live: true } });
  check('直播推广卡片被识别并遮蔽（.floor-card-inner）', blocked('c4'), 'c4 未屏蔽');
  check('分区类型标记为 live', $('c4').dataset.bfType === 'live', $('c4').dataset.bfType);
  check('分区文案包含分区名「直播」', maskText($('c4')).indexOf('直播') !== -1, maskText($('c4')));
  check('【关键】封面与标题只生成一个遮罩（不再分开屏蔽）',
    $('c4').querySelectorAll(':scope > .bf-mask').length === 1 &&
    !$('c4').querySelector('.cover-container > .bf-mask') &&
    !$('c4').querySelector('.pb-16 > .bf-mask'),
    'c4 内遮罩数=' + $('c4').querySelectorAll(':scope > .bf-mask').length);
  check('【关键】遮罩挂在同时含封面与标题的卡片本体上',
    !!$('c4').querySelector(':scope > .bf-mask') &&
    !!$('c4').querySelector('.cover-container') &&
    !!$('c4').querySelector('p.title'));
  check('封面容器自身没有被单独遮蔽', !$('c4').querySelector('.cover-container').classList.contains('bf-blocked'));
  check('标题区自身没有被单独遮蔽', !$('c4').querySelector('.pb-16').classList.contains('bf-blocked'));

  console.log('\n[7] 安全阀：绝不遮蔽过大的容器（v1.1.3 页面空白回归点）');
  check('隐藏的 0×0 侧边推广位没有被遮蔽（导航区排除）', !blocked('palette'));
  check('1401×808 的超大容器没有被遮蔽', !blocked('hugebox'));
  check('推荐流容器没有被遮蔽', !blocked('feed-list'));
  check('main 没有被遮蔽', !doc.querySelector('main').classList.contains('bf-blocked'));
  check('body 没有被遮蔽', !doc.body.classList.contains('bf-blocked'));
  const allBlocked = Array.from(doc.querySelectorAll('.bf-blocked')).map((el) => el.id || el.className);
  check('被遮蔽的只有直播推广卡片本身（c4、带阴影的 frameInner、带「直播中」角标的 liveTagInner）',
    allBlocked.length === 3 && allBlocked.indexOf('c4') !== -1 &&
    allBlocked.indexOf('frameInner') !== -1 && allBlocked.indexOf('liveTagInner') !== -1,
    allBlocked.join(' | '));

  console.log('\n[8] 「其他推广」兜底开关');
  await pushSettings({ blockTypes: { live: false, other: true } });
  check('未分类的客户端下载推广被兜底识别并屏蔽', blocked('c8'), 'c8 未屏蔽');
  check('兜底类型标记为 other', $('c8').dataset.bfType === 'other', $('c8').dataset.bfType);
  check('关掉直播后直播卡片不会被兜底抓回来', !blocked('c4'));
  check('普通视频卡片不会被兜底规则误伤', !blocked('c1') && !blocked('c2'));
  await pushSettings({ blockTypes: { other: false } });
  check('关闭兜底后恢复', !blocked('c8'));

  console.log('\n[9] 首页顶部轮播横幅（独立开关，跟随屏蔽方式）');
  check('默认不屏蔽横幅', doc.querySelectorAll('.bf-banner-blocked').length === 0);

  // 遮蔽模式下也必须是"整块直接隐藏"，不跟随屏蔽方式
  await pushSettings({ mode: 'mask', blockBanner: true });
  check('遮蔽模式：开关一开，轮播整块被标记并隐藏（不因为当前是遮蔽模式就改成盖说明）',
    $('bannerCarousel').classList.contains('bf-banner-blocked') &&
    $('bannerCarousel').classList.contains('bf-hide') &&
    win.getComputedStyle($('bannerCarousel')).display === 'none',
    $('bannerCarousel').className + ' / display=' + win.getComputedStyle($('bannerCarousel')).display);
  check('【关键】遮蔽模式下也不生成遮罩（横幅不是视频卡片，盖说明没有意义）',
    !$('bannerCarousel').querySelector('.bf-mask') && doc.querySelectorAll('.bf-banner-blocked .bf-mask').length === 0);
  check('【关键】连它占着的网格项一起收起（否则格子还占着、后面的内容顶不上来）',
    $('swipeSlot').classList.contains('bf-hide') && win.getComputedStyle($('swipeSlot')).display === 'none',
    $('swipeSlot').className + ' / display=' + win.getComputedStyle($('swipeSlot')).display);
  check('轮播内层（.carousel-container / .vui_carousel）由祖先的 display:none 一起带走',
    $('bannerCarousel').contains($('bannerBox')) && $('bannerCarousel').contains($('banner')) &&
    win.getComputedStyle($('bannerCarousel')).display === 'none');
  // v1.7.3：光藏轮播不够 —— 容器写死的网格行高、以及 B 站给「轮播右侧那几张卡」写死的
  // margin-top:40px，都得靠挂在 <html> 上的 .bf-banner 触发 CSS 复位，否则卡片重新流到
  // 左边之后同一行会有一张比别的低 40px（1.7.0/1.7.1 的首页排版 bug，这里重新加回修复）。
  check('【关键】开关打开时给 <html> 挂上 .bf-banner（网格复位靠它；挂 <html> 才扛得住 B 站重渲染）',
    doc.documentElement.classList.contains('bf-banner'), doc.documentElement.className);

  check('【关键】头部横幅图（.bili-header__banner）不在屏蔽范围内',
    !$('headerBanner').classList.contains('bf-banner-blocked') &&
    !$('headerBanner').classList.contains('bf-hide') &&
    win.getComputedStyle($('headerBanner')).display !== 'none',
    $('headerBanner').className);
  check('头部横幅图里的链接也保持原样', !!$('headerBanner').querySelector('.banner-link'));

  await pushSettings({ mode: 'hide' });
  check('完全隐藏模式下行为一致（开关一开就整块移除）',
    $('bannerCarousel').classList.contains('bf-hide') &&
    win.getComputedStyle($('bannerCarousel')).display === 'none' &&
    win.getComputedStyle($('swipeSlot')).display === 'none');
  check('完全隐藏：不会把同层的其它楼层一起藏掉',
    win.getComputedStyle($('bannerSibling')).display !== 'none', win.getComputedStyle($('bannerSibling')).display);

  await pushSettings({ blockBanner: false });
  check('关闭开关后横幅恢复显示',
    !$('bannerCarousel').classList.contains('bf-banner-blocked') &&
    win.getComputedStyle($('bannerCarousel')).display !== 'none' &&
    win.getComputedStyle($('swipeSlot')).display !== 'none' &&
    !$('bannerCarousel').querySelector('.bf-mask'));  check('关掉开关后 <html> 上的 .bf-banner 也一起撤掉（网格复位不该留着）',
    !doc.documentElement.classList.contains('bf-banner'), doc.documentElement.className);

  // 安全阀：那个网格项里除了轮播还有别的内容时，只能藏轮播，不能连格子一起藏
  const swipeExtra = doc.createElement('div');
  swipeExtra.id = 'swipeExtra';
  swipeExtra.textContent = '这块网格里还有别的内容，不能被一起藏掉';
  $('swipeSlot').appendChild(swipeExtra);
  await pushSettings({ blockBanner: true });
  check('【安全阀】网格项里还有别的文字时，只藏轮播、不越过这层',
    $('bannerCarousel').classList.contains('bf-hide') &&
    !$('swipeSlot').classList.contains('bf-hide') &&
    win.getComputedStyle($('swipeSlot')).display !== 'none',
    $('swipeSlot').className);
  swipeExtra.remove();
  await pushSettings({ blockBanner: false });
  await pushSettings({ mode: 'mask' });
  check('横幅开关与分区开关互不影响', !blocked('c4') && !blocked('c8'));

  console.log('\n[9c] 首页广告屏蔽（独立开关，默认开启；不包含横幅和推广）');
  const homeAdDisplay = () => win.getComputedStyle($('homeAd')).display;
  const homeAdCardDisplay = () => win.getComputedStyle($('homeAdCard')).display;
  const homeAdPopDisplay = () => win.getComputedStyle($('homeAdPop')).display;
  const homeAdBtnDisplay = () => win.getComputedStyle($('homeAdBtn')).display;
  const homeAdLineDisplay = () => win.getComputedStyle($('homeAdLine')).display;
  check('默认开启：<html> 上带 .bf-home-ad', doc.documentElement.classList.contains('bf-home-ad'),
    doc.documentElement.className);
  check('右下角悬浮广告卡被完全隐藏', homeAdDisplay() === 'none' && homeAdCardDisplay() === 'none',
    homeAdDisplay() + ' / ' + homeAdCardDisplay());
  check('首次打开的广告弹窗也被完全隐藏', homeAdPopDisplay() === 'none', homeAdPopDisplay());
  check('关闭卡片后右侧的小广告按钮（.btn-ad）和分隔线一起收掉',
    homeAdBtnDisplay() === 'none' && homeAdLineDisplay() === 'none',
    homeAdBtnDisplay() + ' / ' + homeAdLineDisplay());
  check('广告是 display:none 直接收掉，不是盖遮罩',
    !$('homeAd').querySelector('.bf-mask') && !$('homeAdCard').querySelector('.bf-mask'));
  check('顶部轮播横幅没有被首页广告开关连带隐藏',
    win.getComputedStyle($('bannerCarousel')).display !== 'none' &&
    !$('bannerCarousel').classList.contains('bf-hide'),
    $('bannerCarousel').className);
  check('分区推广卡没有被首页广告开关连带隐藏', !blocked('c4'), $('c4').className);
  check('CSS 规则限定在 html.bf-home-ad 下，且用 display:none',
    /html\.bf-home-ad\s+\.adcard[^{]*\{[^}]*display:\s*none/.test(cssText) &&
    /html\.bf-home-ad\s+\.palette-button-adcard[^{]*\{[^}]*display:\s*none/.test(cssText) &&
    /html\.bf-home-ad\s+\.fixed-card\s+\.btn-ad[^{]*\{[^}]*display:\s*none/.test(cssText));

  await pushSettings({ blockHomeAd: false });
  check('关闭后 <html> 上的 .bf-home-ad 被摘掉', !doc.documentElement.classList.contains('bf-home-ad'),
    doc.documentElement.className);
  check('关闭后悬浮广告卡恢复显示', homeAdDisplay() !== 'none' && homeAdCardDisplay() !== 'none',
    homeAdDisplay() + ' / ' + homeAdCardDisplay());
  check('关闭后广告弹窗恢复显示', homeAdPopDisplay() !== 'none', homeAdPopDisplay());
  check('关闭后右侧小广告按钮恢复显示', homeAdBtnDisplay() !== 'none', homeAdBtnDisplay());

  await pushSettings({ blockHomeAd: true });
  check('重新开启后再次隐藏', doc.documentElement.classList.contains('bf-home-ad') &&
    homeAdDisplay() === 'none' && homeAdPopDisplay() === 'none' && homeAdBtnDisplay() === 'none');

  await pushSettings({ enabled: false });
  check('总开关关闭时首页广告也恢复显示',
    !doc.documentElement.classList.contains('bf-home-ad') && homeAdDisplay() !== 'none');
  await pushSettings({ enabled: true, blockHomeAd: true });
  check('总开关恢复后首页广告重新隐藏',
    doc.documentElement.classList.contains('bf-home-ad') && homeAdDisplay() === 'none');

  dom.reconfigure({ url: 'https://search.bilibili.com/all?keyword=x' });
  await pushSettings({ blockOnSearch: true, debug: true });
  check('非首页（搜索结果页）不生效',
    !doc.documentElement.classList.contains('bf-home-ad') && homeAdDisplay() !== 'none',
    doc.documentElement.className + ' / ' + homeAdDisplay());
  dom.reconfigure({ url: 'https://www.bilibili.com/' });
  await pushSettings({ blockOnSearch: true, blockHomeAd: true, debug: false });
  check('回到首页后恢复生效',
    doc.documentElement.classList.contains('bf-home-ad') && homeAdDisplay() === 'none');

  console.log('\n[9b] 页面级开关：搜索结果页 / UP 个人主页 / 登录页');
  await pushSettings({ mode: 'mask', keywords: ['剧透'], whitelist: [], blockTypes: {}, blockOnSearch: true, blockOnSpace: false });
  check('首页照常屏蔽', blocked('c1'), $('c1').className);

  dom.reconfigure({ url: 'https://search.bilibili.com/all?keyword=x' });
  await pushSettings({ keywords: ['剧透'] });
  check('搜索结果页：默认开着，照常屏蔽', blocked('c1'), $('c1').className);
  await pushSettings({ blockOnSearch: false });
  check('关掉「站内搜索结果页」后，搜索页不再屏蔽', !blocked('c1') && !$('c1').querySelector('.bf-mask'), $('c1').className);
  await pushSettings({ blockOnSearch: true });

  dom.reconfigure({ url: 'https://space.bilibili.com/12345' });
  // 先显式打开再关掉：内容脚本对"值没变"的设置变更会跳过重扫，
  // 只改 URL 不会触发它，所以这里必须制造一次真实变化，才能验证默认关。
  await pushSettings({ keywords: ['剧透'], blockOnSpace: true });
  await pushSettings({ blockOnSpace: false });
  check('UP 个人主页：默认关，不屏蔽', !blocked('c1'), $('c1').className);
  await pushSettings({ blockOnSpace: true });
  check('打开「UP 个人主页」后照常屏蔽', blocked('c1'), $('c1').className);
  await pushSettings({ blockOnSpace: false });

  dom.reconfigure({ url: 'https://passport.bilibili.com/login' });
  await pushSettings({ keywords: ['剧透'], blockOnSearch: true, blockOnSpace: true });
  check('【回归】登录页一律不屏蔽（反馈：登录页被「其他推广」整块挡住）', !blocked('c1'), $('c1').className);
  const otherType = win.BF_TYPES.filter((t) => t.key === 'other')[0];
  check('登录页链接不再被「其他推广」当成推广链接',
    !otherType.href.test('//passport.bilibili.com/login') && otherType.href.test('//live.bilibili.com/1'),
    'passport=' + otherType.href.test('//passport.bilibili.com/login'));

  dom.reconfigure({ url: 'https://www.bilibili.com/' });
  // 顺带把 blockOnSpace 改回默认值，保证这次设置变更一定触发重扫
  // （内容脚本对"值没变"的设置变更会跳过重扫，测试里不能依赖它）
  await pushSettings({ keywords: ['剧透'], blockOnSpace: false });
  check('切回首页后恢复屏蔽', blocked('c1'), $('c1').className);
  await pushSettings({ keywords: [], blockOnSearch: true, blockOnSpace: false });

  console.log('\n[10] 完全隐藏模式：收敛被顶上来填空的"空占位项"');
  // 遮蔽模式下不应动任何占位项（遮蔽保留占位，不会有东西被顶上来）
  await pushSettings({ mode: 'mask', keywords: ['剧透'] });
  check('遮蔽模式不动占位项', doc.querySelectorAll('.bf-ph-collapsed, .bf-ph-muted').length === 0,
    doc.querySelectorAll('.bf-ph-collapsed, .bf-ph-muted').length);

  await pushSettings({ mode: 'hide', hideKeepSlot: false, keywords: ['剧透'] });
  check('完全隐藏（移除位置）下收敛空占位项（含骨架屏）', $('ph1').classList.contains('bf-ph-collapsed'),
    $('ph1').className);
  check('完全隐藏（移除位置）下收敛完全空白的占位项', $('ph2').classList.contains('bf-ph-collapsed'), $('ph2').className);
  check('加载哨兵只做隐身、保留布局盒（不影响继续加载）',
    $('anchor1').classList.contains('bf-ph-muted') && !$('anchor1').classList.contains('bf-ph-collapsed'),
    $('anchor1').className);
  check('真实卡片不会被当成占位项收敛', !$('c2').classList.contains('bf-ph-collapsed')
    && !$('c1').classList.contains('bf-ph-collapsed') && !$('c4').classList.contains('bf-ph-collapsed'));
  check('有图有文的卡片即使被屏蔽也不进占位收敛', !$('c1').classList.contains('bf-ph-collapsed'));

  // 占位项被真实内容填充后要自动恢复
  $('ph1').innerHTML = '<a href="//www.bilibili.com/video/BVnew"><img src="new.jpg"></a>' +
    '<h3 class="bili-video-card__info--tit" title="新加载的真实卡片">新加载的真实卡片</h3>';
  check('占位项被真实内容填充后自动恢复显示',
    await waitFor(() => !$('ph1').classList.contains('bf-ph-collapsed')), $('ph1').className);

  console.log('\n[10b] 空占位识别的边界（对照真实页面上踩过的坑）');
  await pushSettings({ mode: 'hide', hideKeepSlot: false, keywords: ['剧透'] });
  // 收敛可能发生在自身，也可能发生在它的祖先上（例如整个空楼层被收敛）
  const collapsedWithin = (id) => {
    let cur = $(id);
    while (cur && cur !== doc.body) {
      if (cur.classList.contains('bf-ph-collapsed')) return true;
      cur = cur.parentElement;
    }
    return false;
  };
  check('带"未加载图片"的骨架也被收敛（不能因为有 img 就放过）',
    collapsedWithin('ph3'), $('ph3').className);
  check('嵌在 .floor-single-card 里的空卡片也能收敛（往上找网格，不只看直接父元素）',
    collapsedWithin('ph4'), $('ph4').className);
  check('又高又空的容器只隐身、保留高度（避免页面高度骤变）',
    $('tallPh').classList.contains('bf-ph-muted') && !$('tallPh').classList.contains('bf-ph-collapsed'),
    $('tallPh').className);
  check('真实卡片不会被误判成占位项（即使图片尚未加载）',
    !$('realCard').classList.contains('bf-ph-collapsed') && !$('realCard').classList.contains('bf-ph-muted'),
    $('realCard').className);

  // 图片加载完成后的占位项不应再被收敛
  // （改 naturalWidth 不会触发 DOM 变更，因此要等一次定时复核：tick 为 1.2s）
  const imgInPh3 = $('ph3').querySelector('img');
  Object.defineProperty(imgInPh3, 'naturalWidth', { value: 320, configurable: true });
  check('占位项里的图片加载完成后不再被收敛',
    await waitFor(() => !collapsedWithin('ph3'), 4500), $('ph3').className);

  await pushSettings({ mode: 'mask', keywords: [], hideKeepSlot: false });
  check('切回遮蔽模式后占位项标记被清除', doc.querySelectorAll('.bf-ph-collapsed, .bf-ph-muted').length === 0);
  // 保留位置模式不应该去动占位项（页面不重排，没有被顶上来的东西）
  await pushSettings({ mode: 'hide', hideKeepSlot: true, keywords: ['剧透'] });
  check('保留位置模式下不触碰占位项', doc.querySelectorAll('.bf-ph-collapsed, .bf-ph-muted').length === 0);
  await pushSettings({ mode: 'mask', keywords: [], hideKeepSlot: true });

  console.log('\n[10c] 外层"边框 + 阴影"容器必须一起隐藏（用户反馈的阴影占位符残留）');
  await pushSettings({ mode: 'mask', keywords: ['剧透警告的直播丁'], hideKeepSlot: true });
  check('分区推广卡片本体被遮蔽', $('frameInner').classList.contains('bf-blocked'), $('frameInner').className);

  await pushSettings({ mode: 'hide', hideKeepSlot: true, keywords: ['剧透警告的直播丁'] });
  check('保留位置模式下：外层容器被标记 bf-hide-slot（连同边框与阴影一起消失）',
    $('frameHost').classList.contains('bf-hide-slot'), $('frameHost').className);
  check('保留位置模式下：卡片本体不再需要单独隐藏', $('frameInner').classList.contains('bf-blocked'));

  await pushSettings({ hideKeepSlot: false });
  check('前移补位模式下：外层容器被标记 bf-hide（整个网格项移除，不留空框）',
    $('frameHost').classList.contains('bf-hide') && !$('frameHost').classList.contains('bf-hide-slot'),
    $('frameHost').className);
  check('前移补位模式下：外层容器不会残留 bf-hide-slot', !$('frameBox').classList.contains('bf-hide-slot'));

  // 带灰底的大块：只隐藏里面的卡片的话，灰底会露出来
  await pushSettings({ mode: 'hide', hideKeepSlot: true, keywords: ['轮播推荐位的视频'] });
  check('带灰底的大块里卡片被隐藏', $('swipeCard').classList.contains('bf-blocked'), $('swipeCard').className);
  check('【关键】灰底容器本身也被一起隐藏（否则露出一块灰色区块）',
    $('swipeHost').classList.contains('bf-hide-slot'), $('swipeHost').className);
  await pushSettings({ hideKeepSlot: false });
  check('前移补位模式下灰底容器同样被移除', $('swipeHost').classList.contains('bf-hide'), $('swipeHost').className);

  await pushSettings({ mode: 'mask', hideKeepSlot: true, keywords: [] });
  check('解除屏蔽后外层容器上的类被清除',
    !$('frameHost').classList.contains('bf-hide') && !$('frameHost').classList.contains('bf-hide-slot'),
    $('frameHost').className);

  console.log('\n[10d] 外层容器必须「真的」被隐藏（按浏览器算出来的样式判定，不看类名）');
  console.log('      —— 回归：卡片没了、带边框的白色盒子还留在页面上（占位符没删干净）');
  const cs = (el) => win.getComputedStyle(el);

  // 1) 分区徽标 .badge > .floor-title（文案「番剧」）绝不能被当成视频标题
  //    开启番剧分区开关 → 这张卡片会被通用识别扫到（真实页面同理），命中原因必须是「分区」而不是「关键词」
  await pushSettings({ mode: 'mask', hideKeepSlot: true, keywords: ['番剧'], blockTypes: { bangumi: true } });
  check('徽标文案「番剧」不会作为关键词命中（命中原因是分区而不是屏蔽词）',
    blocked('badgeInner') && $('badgeInner').dataset.bfKind === 'type', $('badgeInner').dataset.bfKind);

  // 2) 关掉分区开关后，靠真实标题（而不是徽标文案）命中整张卡片
  await pushSettings({ keywords: ['我准备好了'], blockTypes: {} });
  check('【关键】分区推荐卡片按真实标题命中，被屏蔽的是卡片本体 .floor-card-inner',
    blocked('badgeInner') && $('badgeInner').dataset.bfKind === 'keyword',
    $('badgeInner').className + ' / kind=' + $('badgeInner').dataset.bfKind);
  check('封面链接不会被单独当成一张卡片（不带 data-bf-card、不带 bf-blocked）',
    !$('badgeLink').dataset.bfCard && !$('badgeLink').classList.contains('bf-blocked'),
    ($('badgeLink').getAttribute('class') || '(无 class)') + ' / bfCard=' + $('badgeLink').dataset.bfCard);
  check('整卡只生成一个遮罩，且挂在卡片本体上',
    $('badgeInner').querySelectorAll(':scope > .bf-mask').length === 1 &&
    !$('badgeLink').querySelector('.bf-mask'));

  // 3) 保留位置：外层盒子（边框 + 阴影）与背后的灰色垫层一起隐身，但布局盒留着
  await pushSettings({ mode: 'hide', hideKeepSlot: true });
  check('保留位置：卡片本体算出来是 visibility:hidden',
    cs($('badgeInner')).visibility === 'hidden', cs($('badgeInner')).visibility);
  check('【关键】保留位置：外层带边框 + 阴影的盒子 visibility:hidden（不再残留白色空框）',
    cs($('badgeBox')).visibility === 'hidden', cs($('badgeBox')).visibility);
  check('【关键】保留位置：网格项 visibility:hidden（.layer / .layer.tiny 两块灰条一起消失）',
    cs($('badgeHost')).visibility === 'hidden', cs($('badgeHost')).visibility);
  check('保留位置：布局盒仍然占位（display 不是 none，页面不重排）',
    cs($('badgeHost')).display !== 'none', cs($('badgeHost')).display);

  // 4) 移除位置：整个网格项 display:none，后面的内容前移补位
  await pushSettings({ hideKeepSlot: false });
  check('移除位置：卡片本体算出来是 display:none',
    cs($('badgeInner')).display === 'none', cs($('badgeInner')).display);
  check('【关键】移除位置：外层盒子不再占位（display:none，前移补位才成立）',
    cs($('badgeHost')).display === 'none', cs($('badgeHost')).display);

  // 5) 老 fixture（直播楼层）同样按算出来的样式复核一遍
  await pushSettings({ mode: 'hide', hideKeepSlot: true, keywords: ['剧透警告的直播丁'], blockTypes: {} });
  check('保留位置：直播楼层的外层 .floor-card 真的隐身',
    cs($('frameHost')).visibility === 'hidden' && cs($('frameBox')).visibility === 'hidden',
    cs($('frameHost')).visibility + ' / ' + cs($('frameBox')).visibility);
  await pushSettings({ hideKeepSlot: false });
  check('移除位置：直播楼层的外层 .floor-card 不再占位',
    cs($('frameHost')).display === 'none', cs($('frameHost')).display);

  // 6) 解除屏蔽后必须恢复可见
  await pushSettings({ mode: 'mask', hideKeepSlot: true, keywords: [], blockTypes: {} });
  check('解除屏蔽后外层盒子恢复可见',
    cs($('badgeHost')).visibility === 'visible' && cs($('frameHost')).visibility === 'visible',
    cs($('badgeHost')).visibility + ' / ' + cs($('frameHost')).visibility);

  // [10e] 直播推广卡片的标题里带「直播中」角标（实测 8 个后代元素），不能因此识别不出来
  await pushSettings({ mode: 'mask', hideKeepSlot: true, keywords: [], blockTypes: { live: true } });
  check('【关键】带「直播中」角标的直播卡片能被识别并屏蔽（标题元素多也不影响）',
    blocked('liveTagInner') && $('liveTagInner').dataset.bfType === 'live',
    $('liveTagInner').className + ' / type=' + $('liveTagInner').dataset.bfType);
  check('直播卡片的封面链接没有被当成一张卡片',
    !$('liveTagLink').dataset.bfCard && !$('liveTagLink').classList.contains('bf-blocked'));

  console.log('\n[10f] UP 白名单：名单里的 UP 不会被屏蔽');
  await pushSettings({ mode: 'mask', hideKeepSlot: true, keywords: ['剧透'], blockTypes: {}, whitelist: [] });
  check('没加白名单时，命中屏蔽词的卡片被屏蔽', blocked('c1'), $('c1').className);

  await pushSettings({ whitelist: ['某UP主'] });
  check('按 UP 名加白名单后，该 UP 的卡片不再被屏蔽',
    !blocked('c1') && !$('c1').querySelector(':scope > .bf-mask'), $('c1').className);
  check('白名单会解除已经打上的屏蔽（状态被清掉）', $('c1').dataset.bfState === undefined, String($('c1').dataset.bfState));
  check('白名单只作用于名单里的 UP，别的卡片照旧', !blocked('c2'));

  await pushSettings({ whitelist: ['12345'] });
  check('按 UID 加白名单也生效（space.bilibili.com/12345）', !blocked('c1'), $('c1').className);
  await pushSettings({ whitelist: ['99999'] });
  check('UID 对不上时不生效', blocked('c1'), $('c1').className);

  await pushSettings({ whitelist: ['某up主'] });
  check('UP 名忽略大小写', !blocked('c1'), $('c1').className);
  await pushSettings({ whitelist: ['某UP'] });
  check('名单项只写了名字的一部分也算命中（关键词就是按包含匹配的）', !blocked('c1'), $('c1').className);

  // 回归：关键词只写了 UP 名的一部分 + 开了「同时匹配 UP 主名称」时，白名单必须照样生效
  await pushSettings({ keywords: ['某UP'], matchUpName: true, whitelist: ['某UP主'], blockTypes: {} });
  check('【回归】关键词只写一半 UP 名时，白名单仍然放行',
    !blocked('c1') && !blocked('s1'), 'c1=' + $('c1').className + ' s1=' + $('s1').className);
  await pushSettings({ whitelist: [] });
  check('【对照】没有白名单时，UP 名部分匹配确实会屏蔽（首页卡片与搜索页卡片都会）',
    blocked('c1') && blocked('s1'), 'c1=' + blocked('c1') + ' s1=' + blocked('s1'));
  await pushSettings({ whitelist: ['某UP主'], keywords: ['剧透'], matchUpName: true });
  check('搜索页卡片（真实结构）在白名单里时不被屏蔽', !blocked('s1'), $('s1').className);
  await pushSettings({ keywords: ['搜索结果'], matchUpName: false, whitelist: [] });
  check('没加白名单的搜索页卡片照常按标题屏蔽', blocked('s1'), $('s1').className);
  await pushSettings({ keywords: [], whitelist: [] });

  // 白名单优先于分区开关
  await pushSettings({ whitelist: [], keywords: [], blockTypes: { live: true } });
  check('开着直播分区开关时，直播推广卡片被屏蔽', blocked('liveTagInner'), $('liveTagInner').className);
  await pushSettings({ whitelist: ['某主播'] });
  check('白名单优先于分区开关：名单里的 UP 不被分区屏蔽', !blocked('liveTagInner'), $('liveTagInner').className);
  check('同一分区里其它卡片照旧屏蔽', blocked('c4'), $('c4').className);
  await pushSettings({ whitelist: ['1888542250'] });
  check('白名单里填直播卡片的 UID 同样生效', !blocked('liveTagInner'), $('liveTagInner').className);

  // 面板里的白名单界面
  const wlChips = shadow.getElementById('bf-wl-chips');
  check('面板里有 UP 白名单区域', !!shadow.getElementById('bf-wl-input') && !!wlChips);
  await pushSettings({ whitelist: [] });
  check('白名单为空时给出提示', !!wlChips.querySelector('.bf-empty'), wlChips.textContent.trim());
  await pushSettings({ whitelist: ['某UP主', '12345'] });
  check('面板渲染出白名单词条', wlChips.querySelectorAll('.bf-chip').length === 2,
    String(wlChips.querySelectorAll('.bf-chip').length));
  wlChips.querySelector('.bf-chip__del').click();
  check('面板里点 ✕ 能删除白名单项',
    await waitFor(() => (store.sync.bfSettings.whitelist || []).length === 1),
    JSON.stringify(store.sync.bfSettings.whitelist));
  const wlInput = shadow.getElementById('bf-wl-input');
  wlInput.value = '某某UP, 67890';
  shadow.getElementById('bf-wl-add').click();
  check('面板里能添加白名单项（逗号分隔多个）',
    await waitFor(() => (store.sync.bfSettings.whitelist || []).indexOf('67890') !== -1),
    JSON.stringify(store.sync.bfSettings.whitelist));

  await pushSettings({ whitelist: [], keywords: [], blockTypes: {} });
  check('复位后没有残留屏蔽', doc.querySelectorAll('.bf-blocked').length === 0,
    String(doc.querySelectorAll('.bf-blocked').length));

  // 配置规范化
  const normWl = win.bfNormalize({ whitelist: [' 甲 ', '', '甲', '乙', '乙'] }).whitelist;
  check('白名单规范化：去空项、去重、去首尾空格',
    JSON.stringify(normWl) === JSON.stringify(['甲', '乙']), JSON.stringify(normWl));
  check('老配置里没有 whitelist 时补成空数组',
    JSON.stringify(win.bfNormalize({ keywords: ['剧透'] }).whitelist) === '[]',
    JSON.stringify(win.bfNormalize({ keywords: ['剧透'] }).whitelist));

  // [10g] 分区推广按封面徽标分类：番剧 / 国创 / 综艺 / 电影 各自独立，赛事开关真的有效
  console.log('\n[10g] 分区推广按封面徽标分类（回归：番剧连带屏蔽、赛事点了没反应）');
  const promoIds = ['tBangumi', 'tGuochuang', 'tVariety', 'tMovie', 'tMatch'];
  const blockedList = () => promoIds.filter((id) => blocked(id)).join(',') || '(无)';

  await pushSettings({ mode: 'mask', hideKeepSlot: true, keywords: [], blockTypes: { bangumi: true } });
  check('开「番剧」只屏蔽番剧卡片（链接同样是 /bangumi/ 的国创/综艺/电影不受影响）',
    blocked('tBangumi') && !blocked('tGuochuang') && !blocked('tVariety') && !blocked('tMovie') && !blocked('tMatch'),
    blockedList());
  check('番剧卡片的类型标记为 bangumi', $('tBangumi').dataset.bfType === 'bangumi', $('tBangumi').dataset.bfType);
  check('番剧卡片的遮蔽文案带上分区名「番剧」', maskText($('tBangumi')).indexOf('番剧') !== -1, maskText($('tBangumi')));

  await pushSettings({ blockTypes: { bangumi: false, guochuang: true } });
  check('开「国创」只屏蔽国创卡片', blocked('tGuochuang') && blockedList() === 'tGuochuang', blockedList());
  check('国创卡片的类型标记为 guochuang', $('tGuochuang').dataset.bfType === 'guochuang', $('tGuochuang').dataset.bfType);

  await pushSettings({ blockTypes: { guochuang: false, variety: true } });
  check('开「综艺」只屏蔽综艺卡片', blocked('tVariety') && blockedList() === 'tVariety', blockedList());

  await pushSettings({ blockTypes: { variety: false, movie: true } });
  check('开「电影」只屏蔽电影卡片', blocked('tMovie') && blockedList() === 'tMovie', blockedList());

  await pushSettings({ blockTypes: { movie: false, live: true } });
  check('开「直播」不会连带屏蔽带赛事徽标的卡片（按徽标分类，不看链接）',
    !blocked('tMatch') && blockedList() === '(无)', blockedList());

  await pushSettings({ blockTypes: { live: false, match: true } });
  check('【回归】开「赛事」能屏蔽赛事卡片（它的链接是直播间）',
    blocked('tMatch') && blockedList() === 'tMatch', blockedList());
  check('赛事卡片的类型标记为 match（不是 live）', $('tMatch').dataset.bfType === 'match', $('tMatch').dataset.bfType);
  check('赛事卡片的遮蔽文案带上分区名「赛事」', maskText($('tMatch')).indexOf('赛事') !== -1, maskText($('tMatch')));

  await pushSettings({ blockTypes: {} });
  check('全部关掉后都恢复显示', blockedList() === '(无)', blockedList());

  // [10h] 懒加载插入的推广卡片：只配置屏蔽词、分区开关全关，也应该被自动扫到并屏蔽
  await pushSettings({ mode: 'mask', hideKeepSlot: true, keywords: ['我准备好了'], blockTypes: {} });
  const promo = doc.createElement('div');
  promo.className = 'floor-single-card';
  promo.setAttribute('data-w', '238');
  promo.setAttribute('data-h', '248');
  promo.innerHTML = '<div class="single-card floor-card" style="border:1px solid #e3e5e7;background:#fff">' +
    '<div class="floor-card-inner" id="promoInner" data-w="238" data-h="224">' +
    '<div class="cover-container" data-w="238" data-h="134">' +
    '<a href="//www.bilibili.com/bangumi/play/ep999"><img src="p.jpg"></a>' +
    '<div class="badge"><span class="floor-title">番剧</span></div>' +
    '</div>' +
    '<div class="info-container" data-w="238" data-h="90">' +
    '<p class="title" title="我准备好了，随时可以出发">我准备好了，随时可以出发</p></div>' +
    '</div></div>';
  doc.querySelector('main').appendChild(promo);
  check('懒加载插入的推广卡片能自动扫到并按标题屏蔽（分区开关全关也一样）',
    await waitFor(() => !!$('promoInner') && $('promoInner').classList.contains('bf-blocked')),
    $('promoInner') ? $('promoInner').className : '(未找到)');
  check('该卡片被屏蔽的是卡片本体，徽标文案依然没被当成标题',
    !!$('promoInner').querySelector(':scope > .bf-mask') &&
    !$('promoInner').querySelector('.badge').classList.contains('bf-blocked'));

  // [10i] 首页「分区推广位」：必须靠徽标发现，不能依赖链接
  console.log('\n[10i] 首页「分区推广位」：徽标发现 + 首屏尺寸重试');
  const makeFloorCard = (badge, title, href, innerW, innerH) => {
    const host = doc.createElement('div');
    host.className = 'floor-single-card';
    host.innerHTML = '<div class="floor-card single-card"><div class="floor-card-inner" data-w="' +
      (innerW === undefined ? 238 : innerW) + '" data-h="' + (innerH === undefined ? 224 : innerH) + '">' +
      '<div class="cover-container" data-w="238" data-h="134"><a href="' + href + '">' +
      '<div class="cover-shim"><picture class="v-img cover"><img src="a.png"></picture></div>' +
      (badge ? '<div class="badge"><span class="floor-title">' + badge + '</span></div>' : '') +
      '</a></div><div class="pb-16 px-12 info-container" data-w="238" data-h="90">' +
      '<p class="title indent-initial" title="' + title + '"></p></div></div></div>';
    // 真实页面是 Vue 用 DOM API 建标题（HTML 解析器不允许 <p> 里嵌 <div>），
    // 这里同样用 DOM API 拼，保证 p.title 不是空壳。
    const p = host.querySelector('.title');
    const a = doc.createElement('a');
    a.setAttribute('href', href);
    a.className = 'font-medium';
    a.appendChild(doc.createTextNode(title));
    p.appendChild(a);
    return host;
  };

  await pushSettings({ mode: 'mask', hideKeepSlot: true, keywords: [], blockTypes: { match: true } });

  // 实测回归：首页赛事推广位的链接常常是普通视频（不是 /live/），
  // 只有封面徽标「赛事」能说明它属于哪个分区。以前只按链接发现卡片 → 这一类永远不屏蔽。
  const matchFloor = makeFloorCard('赛事', '赛事直播预约：某某对决', '//www.bilibili.com/video/BV1xx411c7mD');
  doc.querySelector('main').appendChild(matchFloor);
  const matchInner = matchFloor.querySelector('.floor-card-inner');
  check('【关键】徽标是「赛事」、链接是普通视频的推广位也能被屏蔽（v1.7.3 回归点）',
    await waitFor(() => matchInner.classList.contains('bf-blocked')), matchInner.className);
  check('推广位按徽标判定为赛事类型', matchInner.dataset.bfType === 'match', matchInner.dataset.bfType);

  // 回归：分区楼层外层可能带 banner 类名（实测漫画卡 bfSkip=banner），
  // 不能把整类分区推广位当成顶部横幅跳过。
  const bannerWrap = doc.createElement('div');
  bannerWrap.className = 'banner-zone';
  const bannerFloor = makeFloorCard('赛事', 'banner 包装里的赛事推广位', '//www.bilibili.com/video/BV1banner');
  bannerWrap.appendChild(bannerFloor);
  doc.querySelector('main').appendChild(bannerWrap);
  const bannerInner = bannerFloor.querySelector('.floor-card-inner');
  check('【关键】外层类名带 banner 的分区推广位仍然会被屏蔽（v1.7.4 回归点）',
    await waitFor(() => bannerInner.classList.contains('bf-blocked')), bannerInner.className);
  bannerWrap.remove();

  // 用户从真机给的「赛事」推广位：链接是直播间，封面 <a> 里带徽标
  const liveFloor = makeFloorCard('赛事', '【直播】LOUD vs VIT 上海全球冠军赛总决赛',
    'https://live.bilibili.com/22908869?live_from=81003');
  doc.querySelector('main').appendChild(liveFloor);
  const liveFloorInner = liveFloor.querySelector('.floor-card-inner');
  check('【关键】用户实机那张「赛事」推广位在首次扫描就被屏蔽',
    await waitFor(() => liveFloorInner.classList.contains('bf-blocked')), liveFloorInner.className);

  // 安全阀：没有分区徽标的楼层卡不是「分区推广位」，一律不碰
  const plainFloor = makeFloorCard('', '普通楼层里的内容', '//www.bilibili.com/video/BV1plain');
  doc.querySelector('main').appendChild(plainFloor);
  await sleep(300);
  check('没有分区徽标的楼层卡不碰', !plainFloor.querySelector('.floor-card-inner').classList.contains('bf-blocked'),
    plainFloor.querySelector('.floor-card-inner').className);

  // v1.7.3 回归：外层容器只是被 clearBlock 打过 data-bf-card 标记（并没有真的屏蔽）时，
  // 里面的推广位不能被 isNestedCard 永久跳过 —— 否则这张卡会「可见、尺寸正常、却零标记」。
  const outerCleared = doc.createElement('div');
  outerCleared.className = 'promo-outer';
  outerCleared.setAttribute('data-w', '280');
  outerCleared.setAttribute('data-h', '246');
  outerCleared.dataset.bfCard = '1';   // 模拟 clearBlock 留下的标记
  doc.querySelector('main').appendChild(outerCleared);
  const nestedFloor = makeFloorCard('赛事', '被外层标记带住的赛事推广位', '//www.bilibili.com/video/BV1nested');
  outerCleared.appendChild(nestedFloor);
  const nestedInner = nestedFloor.querySelector('.floor-card-inner');
  check('【关键】外层只是被「放过」时，里面的推广位仍然会被处理（isNestedCard 回归点）',
    await waitFor(() => nestedInner.classList.contains('bf-blocked')), nestedInner.className);

  // 首屏 0×0（还没排版）→ 尺寸正常后由 tick 自动补屏蔽，不需要手动开关插件
  doc.body.setAttribute('data-w', '1200');
  doc.body.setAttribute('data-h', '800');
  const lateFloor = makeFloorCard('赛事', '赛事直播预约：慢排版', '//www.bilibili.com/video/BV1late', 0, 0);
  doc.querySelector('main').appendChild(lateFloor);
  const lateInner = lateFloor.querySelector('.floor-card-inner');
  await sleep(400);
  check('首屏 0×0 的推广位先不硬屏蔽（安全阀仍然有效）',
    !lateInner.classList.contains('bf-blocked'), lateInner.className);
  lateInner.setAttribute('data-w', '238');
  lateInner.setAttribute('data-h', '224');
  check('尺寸正常后自动补屏蔽（不再需要手动开关插件）',
    await waitFor(() => lateInner.classList.contains('bf-blocked'), 5000), lateInner.className);
  doc.body.removeAttribute('data-w');
  doc.body.removeAttribute('data-h');

  matchFloor.remove();
  liveFloor.remove();
  plainFloor.remove();
  outerCleared.remove();
  lateFloor.remove();
  await pushSettings({ keywords: [], blockTypes: {} });

  // [10j] 漫画分区：卡片根节点本身就是 <a>（没有包裹类名）
  console.log('\n[10j] 漫画分区：根节点是链接的卡片也要按链接判类型');
  await pushSettings({ mode: 'mask', hideKeepSlot: true, keywords: [], blockTypes: { manga: true } });
  const mangaRoot = doc.createElement('a');
  mangaRoot.id = 'mangaRoot';
  mangaRoot.setAttribute('href', '//manga.bilibili.com/detail/mc12345');
  mangaRoot.setAttribute('data-w', '200');
  mangaRoot.setAttribute('data-h', '260');
  mangaRoot.innerHTML = '<img src="manga.jpg"><p class="title">某漫画标题</p>';
  doc.querySelector('main').appendChild(mangaRoot);
  check('【关键】漫画卡片根节点是链接本身时也能被判为 manga（v1.7.4 回归点）',
    await waitFor(() => $('mangaRoot').classList.contains('bf-blocked')), $('mangaRoot').className);
  check('漫画卡片的类型标记为 manga', $('mangaRoot').dataset.bfType === 'manga', $('mangaRoot').dataset.bfType);
  check('漫画卡片的遮蔽文案带上分区名「漫画」', maskText($('mangaRoot')).indexOf('漫画') !== -1, maskText($('mangaRoot')));
  $('mangaRoot').remove();

  // 用户从真机给的完整漫画推广位：.floor-single-card > .floor-card > .floor-card-inner
  const mangaFloor = makeFloorCard('漫画', '好徒儿你就饶了为师伐 | 这一世，只想找个单纯软萌易推的女徒儿！',
    '//manga.bilibili.com/detail/mc29040');
  doc.querySelector('main').appendChild(mangaFloor);
  const mangaFloorInner = mangaFloor.querySelector('.floor-card-inner');
  check('【关键】用户实机那张 .floor-card-inner 漫画推广位在首次扫描就屏蔽',
    await waitFor(() => mangaFloorInner.classList.contains('bf-blocked')) &&
    mangaFloorInner.dataset.bfType === 'manga',
    mangaFloorInner.className + ' / type=' + mangaFloorInner.dataset.bfType);
  mangaFloor.remove();
  await pushSettings({ keywords: [], blockTypes: {} });

  // [10k] 推广位内容是后填的：Vue 只改属性、不产生 childList，tick 巡检也要补上
  console.log('\n[10k] 推广位后填内容：只改属性不产生 childList 时也能补屏蔽');
  await pushSettings({ mode: 'mask', hideKeepSlot: true, keywords: [], blockTypes: { manga: true } });
  const postFillFloor = makeFloorCard('视频', '稍后才会变成漫画', '//www.bilibili.com/video/BV1post');
  doc.querySelector('main').appendChild(postFillFloor);
  const postFillInner = postFillFloor.querySelector('.floor-card-inner');
  await sleep(400);
  check('后填内容的推广位初始不是漫画，先不屏蔽',
    !postFillInner.classList.contains('bf-blocked'), postFillInner.className);
  // 只改 href（attribute mutation），不触发 childList；以前 MutationObserver 看不到
  postFillFloor.querySelector('.cover-container a').setAttribute('href', '//manga.bilibili.com/detail/mc29040');
  postFillFloor.querySelector('.info-container p.title a').setAttribute('href', '//manga.bilibili.com/detail/mc29040');
  check('只改 href 后，tick 巡检补上漫画屏蔽（v1.7.4 回归点）',
    await waitFor(() => postFillInner.classList.contains('bf-blocked'), 4000), postFillInner.className);
  postFillFloor.remove();
  await pushSettings({ keywords: [], blockTypes: {} });

  console.log('\n[11] 顶栏与横幅不被误伤');
  check('顶栏「直播」入口未被屏蔽', !doc.querySelector('.channel-link__right').classList.contains('bf-blocked'));
  check('顶栏「番剧」入口未被屏蔽', !doc.querySelectorAll('.channel-link__right')[1].classList.contains('bf-blocked'));
  check('横幅不受分区卡片级开关影响', !$('banner').classList.contains('bf-blocked') && !$('banner').querySelector('.bf-mask'));

  console.log('\n[11] 解除屏蔽');
  await pushSettings({ keywords: [], blockTypes: {}, blockBanner: false });
  check('直播推广卡片恢复显示', !blocked('c4'));
  check('遮蔽区域被移除', maskCount() === 0, '残留遮罩=' + maskCount());
  check('兜底卡片恢复', !blocked('c8'));

  console.log('\n[12] 正则 / 大小写 / UP主匹配');
  await pushSettings({ keywords: ['^【.*?】'], useRegex: true });
  check('正则屏蔽词生效', blocked('c1'));
  await pushSettings({ keywords: ['【剧透'], useRegex: false, caseSensitive: true });
  check('区分大小写模式下中文关键词仍生效', blocked('c1'));
  await pushSettings({ keywords: [], caseSensitive: false, matchUpName: true });
  await pushSettings({ keywords: ['良心UP主'] });
  check('可选匹配 UP 主名称', blocked('c2'));
  await pushSettings({ keywords: [], matchUpName: false });
  check('关闭 UP 主匹配后恢复', !blocked('c2'));

  console.log('\n[13] 动态新增卡片（滚动懒加载，不触发设置变更）');
  await pushSettings({ keywords: ['营销号'] });
  const extra = doc.createElement('div');
  extra.className = 'feed-card';
  extra.id = 'c9';
  extra.setAttribute('data-w', '240');
  extra.setAttribute('data-h', '210');
  extra.innerHTML = '<div class="bili-feed-card"><div class="bili-video-card is-rcmd">' +
    '<a class="bili-video-card__image--link" href="//www.bilibili.com/video/BV9zz"><img src="x.jpg"></a>' +
    '<h3 class="bili-video-card__info--tit" title="营销号又来了">营销号又来了</h3></div></div>';
  doc.querySelector('main').appendChild(extra);
  check('新卡片被 MutationObserver 自动扫描并屏蔽',
    await waitFor(() => $('c9').classList.contains('bf-blocked')), '未被屏蔽');

  console.log('\n[14] 总开关');
  await pushSettings({ enabled: false });
  check('停用后不再屏蔽', !$('c9').classList.contains('bf-blocked'));
  await pushSettings({ enabled: true });
  check('重新启用后恢复屏蔽', $('c9').classList.contains('bf-blocked'));

  console.log('\n[15] 悬浮按钮可自由拖动');
  const btn = shadow.getElementById('bf-toggle');
  const beforeLeft = host.style.left;
  btn.dispatchEvent(new win.MouseEvent('pointerdown', { bubbles: true, clientX: 100, clientY: 20 }));
  win.dispatchEvent(new win.MouseEvent('pointermove', { bubbles: true, clientX: 300, clientY: 220 }));
  check('拖动后位置跟随鼠标变化', host.style.left !== beforeLeft, host.style.left + ' vs ' + beforeLeft);
  win.dispatchEvent(new win.MouseEvent('pointerup', { bubbles: true, clientX: 300, clientY: 220 }));
  check('拖动结束后写入 storage.local.bfButtonPos',
    !!store.local.bfButtonPos && typeof store.local.bfButtonPos.left === 'number',
    JSON.stringify(store.local.bfButtonPos));
  const panel = shadow.getElementById('bf-panel');
  check('拖动不会误触面板', panel.hidden === true);
  btn.dispatchEvent(new win.MouseEvent('pointerdown', { bubbles: true, clientX: 300, clientY: 220 }));
  win.dispatchEvent(new win.MouseEvent('pointerup', { bubbles: true, clientX: 300, clientY: 220 }));
  check('原地点击（未移动）可以打开面板', panel.hidden === false);
  shadow.getElementById('bf-reset-pos').dispatchEvent(new win.MouseEvent('click', { bubbles: true }));
  check('「重置位置」清空保存的位置', store.local.bfButtonPos === null || store.local.bfButtonPos === undefined);

  console.log('\n[16] 完全隐藏 → 遮蔽 切换时不能被尺寸安全阀卡住（回归）');
  // 模拟"有真实排版引擎"的环境：body 有非零尺寸
  doc.body.setAttribute('data-w', '1400');
  doc.body.setAttribute('data-h', '900');
  await pushSettings({ mode: 'hide', hideKeepSlot: false, keywords: ['正常的一个视频'] });
  check('完全隐藏（移除位置）下该卡片被隐藏', $('c2').classList.contains('bf-hide'), $('c2').className);
  // 模拟 display:none 之后尺寸变为 0
  $('c2').removeAttribute('data-w');
  $('c2').removeAttribute('data-h');
  // 换成另一个同样命中的关键词 → 命中原因（key）发生变化
  await pushSettings({ keywords: ['正常'] });
  check('命中词变化后仍处于隐藏状态', $('c2').classList.contains('bf-hide'));
  await pushSettings({ mode: 'mask' });
  check('【回归】切回遮蔽模式后卡片恢复（不再一直隐藏）',
    !$('c2').classList.contains('bf-hide') && $('c2').classList.contains('bf-blocked'),
    $('c2').className);
  check('恢复后遮罩重新出现', !!$('c2').querySelector(':scope > .bf-mask'));
  // 还原
  $('c2').setAttribute('data-w', '240');
  $('c2').setAttribute('data-h', '210');
  doc.body.removeAttribute('data-w');
  doc.body.removeAttribute('data-h');
  await pushSettings({ mode: 'mask', keywords: [] });
  check('还原后卡片正常显示', !$('c2').classList.contains('bf-blocked'));

  console.log('\n[17] 深色模式适配');
  doc.documentElement.setAttribute('data-theme', 'dark');
  await sleep(1600);
  check('识别 B 站深色模式并标记 html.bf-dark', doc.documentElement.classList.contains('bf-dark'));
  check('面板同步切换为深色主题', host.getAttribute('data-theme') === 'dark', host.getAttribute('data-theme'));
  check('【回归】把探测到的 B 站深色状态写进 storage，供完整设置页跟随',
    store.local.bfSiteTheme === 'dark', String(store.local.bfSiteTheme));
  doc.documentElement.setAttribute('data-theme', 'light');
  await sleep(1600);
  check('切回浅色后取消深色标记', !doc.documentElement.classList.contains('bf-dark'));
  check('【回归】切回浅色后同步更新存储值', store.local.bfSiteTheme === 'light', String(store.local.bfSiteTheme));

  console.log('\n[18] 播放器页面屏蔽：播放器下方的横幅广告位（独立开关，默认开启）');
  // 默认值：从没设置过这个开关时必须是「开」
  check('默认开启（BF_DEFAULTS.blockPlayerAd === true）', win.BF_DEFAULTS.blockPlayerAd === true,
    String(win.BF_DEFAULTS.blockPlayerAd));
  check('老配置（配置里没有这个键）规范化后仍然是开', win.bfNormalize({ enabled: true }).blockPlayerAd === true);

  // 实测结构（真机元素面板抓的）：
  //   广告位 #slide_ad.slide-ad-exp 与弹幕面板 #danmukuBox 是同一父层下的**兄弟节点** ——
  //   1.5.1~1.5.8 全部事故的根因就是"从广告位往上收整卡外壳"时撞上了弹幕面板。
  // 尺寸按实测填（贴片 888×74、弹幕面板 350×44、整个区域 888×900、下方横幅 880×73）。
  const pod = doc.createElement('div');
  pod.innerHTML =
    '<div class="video-pod-above-modules__inner" id="podInner" data-w="888" data-h="900">' +
      '<div id="danmukuBox" class="danmaku-box" data-w="350" data-h="44">弹幕列表</div>' +
      '<div id="slide_ad" class="slide-ad-exp" data-w="888" data-h="74">' +
        '<div class="slide-gg"><div class="van-slide item-box"><div class="item">' +
          '<div class="ad-report link">' +
            '<a class="ad-report-inner" href="//cm.bilibili.com/c?x=1">' +
              '<img class="gg-pic" src="ad.jpg"><span class="ad-report-inner__title">广告标题文字</span>' +
            '</a>' +
          '</div>' +
        '</div></div></div>' +
      '</div>' +
      '<div class="video-card-ad-small" id="rightAdCard" data-w="350" data-h="215">右栏广告卡</div>' +
      // 右栏推荐流里的推广卡：实测类名带 special（普通推荐卡是 .video-page-card-small）。
      // 它同时也在 CARD_SELECTOR 里，所以光加 CSS 不够 —— 还得在 processCard 里放行，
      // 否则「广告」分区或屏蔽词会给它盖一层遮罩（实测就是这个 bf-blocked）。
      '<div class="video-page-special-card-small" id="rightPromoCard" data-w="350" data-h="215">' +
        '<a href="//www.bilibili.com/bubble/home/act?specialRecommendByOp=1">' +
          '<div class="cover"><img src="promo.jpg"></div>' +
          '<h3 class="bili-video-card__info--tit" title="推广卡独有的描述文案">推广卡独有的描述文案</h3>' +
        '</a>' +
      '</div>' +
    '</div>' +
    // 播放器下方那条横幅：实测 <a class="ad-report strip-ad left-banner">，880×73
    '<a class="ad-report strip-ad left-banner" id="leftBanner" href="//cm.bilibili.com/c?y=2" data-w="880" data-h="73">' +
      '<img class="banner-img" src="banner.jpg"></a>' +
    // 播放器活动横幅：结构与尺寸照抄真机（用户从元素面板给的原始 HTML，只把图片域名后的路径截短）
    '<div class="inside-wrp" id="activityBanner" data-w="880" data-h="200">' +
      '<div class="left"><div class="l-inside"><div class="hinter-msg"><b>投稿小剧场 瓜分万元奖金~</b></div> <!----> <!----></div> <!----></div>' +
      '<div class="right"><div title="投稿小剧场 瓜分万元奖金~" class="inside-bg clickable">' +
        '<div class="b-img"><img src="//i2.hdslb.com/bfs/activity-plat/static/12102/12104/d41d8cd98f00b204e9800998ecf8427e/k9frEZkVA9.jpg@640w_200h_!web-video-activity-cover.avif" class="b-img__inner" alt="投稿小剧场 瓜分万元奖金~" loading="lazy"></div>' +
      '</div></div>' +
    '</div>' +
    // 反例：类名也叫 inside-wrp，但没有 .inside-bg / .hinter-msg，图片也不走活动平台 → 绝不能动
    '<div class="inside-wrp" id="fakeInside" data-w="880" data-h="200"><div class="other">这不是活动横幅</div></div>';
  doc.body.appendChild(pod);

  // 先关掉：确认关闭时什么都不做（顺便借这次设置变更强制全量重扫，把新插入的 DOM 纳入）
  await pushSettings({ mode: 'mask', keywords: [], whitelist: [], blockTypes: {},
    enabled: true, blockBanner: false, blockPlayerAd: false });
  check('关闭开关：不标记 html.bf-player-ad', !doc.documentElement.classList.contains('bf-player-ad'));
  check('关闭开关：广告位保持可见', win.getComputedStyle($('slide_ad')).display !== 'none',
    win.getComputedStyle($('slide_ad')).display);

  await pushSettings({ blockPlayerAd: true });
  check('开启开关：标记 html.bf-player-ad', doc.documentElement.classList.contains('bf-player-ad'));
  check('【关键】广告位整块 display:none', win.getComputedStyle($('slide_ad')).display === 'none',
    win.getComputedStyle($('slide_ad')).display);
  check('【关键】不生成遮罩、也不打 bf-blocked（广告位不是视频卡片，盖说明没有意义）',
    !$('slide_ad').querySelector('.bf-mask') && !$('slide_ad').classList.contains('bf-blocked'),
    $('slide_ad').className);
  check('【关键】弹幕面板绝不被碰（它正是广告位的兄弟节点，1.5.8 事故的位置）',
    !$('danmukuBox').classList.contains('bf-hide') &&
    !$('danmukuBox').classList.contains('bf-blocked') &&
    win.getComputedStyle($('danmukuBox')).display !== 'none',
    $('danmukuBox').className + ' / display=' + win.getComputedStyle($('danmukuBox')).display);
  check('【关键】顶栏绝不被碰',
    win.getComputedStyle(doc.querySelector('.bili-header')).display !== 'none');
  check('装着弹幕面板与广告位的共同父层没被收走',
    !$('podInner').classList.contains('bf-hide') &&
    win.getComputedStyle($('podInner')).display !== 'none');
  check('【关键】右栏广告卡也整块收掉（完全屏蔽，不盖遮罩、不打 bf-blocked）',
    win.getComputedStyle($('rightAdCard')).display === 'none' &&
    !$('rightAdCard').querySelector('.bf-mask') &&
    !$('rightAdCard').classList.contains('bf-blocked'),
    win.getComputedStyle($('rightAdCard')).display + ' / ' + $('rightAdCard').className);
  check('【关键】播放器下方那条横幅（实测 .ad-report.left-banner，880×73）整块收掉',
    win.getComputedStyle($('leftBanner')).display === 'none',
    win.getComputedStyle($('leftBanner')).display);
  check('【关键】播放器活动横幅（.inside-wrp：.inside-bg + .hinter-msg + 活动平台图）整块收掉',
    $('activityBanner').classList.contains('bf-ad-hidden') &&
    win.getComputedStyle($('activityBanner')).display === 'none',
    $('activityBanner').className + ' / display=' + win.getComputedStyle($('activityBanner')).display);
  check('【关键】右栏推荐流里的推广卡（实测 .video-page-special-card-small）整块收掉',
    win.getComputedStyle($('rightPromoCard')).display === 'none',
    win.getComputedStyle($('rightPromoCard')).display);
  check('【安全阀】类名也叫 inside-wrp、但没有活动横幅结构 → 绝不能动',
    !$('fakeInside').classList.contains('bf-ad-hidden') &&
    win.getComputedStyle($('fakeInside')).display !== 'none');

  // 「广告」分区开启时，广告位里的落地链接（//cm.bilibili.com/…）会命中「广告」的 href 规则；
  // 这里守住不变量：整块播放器区域里绝不能因此冒出遮罩或被屏蔽的元素。
  await pushSettings({ blockTypes: { ad: true } });
  check('【回归】开启「广告」分区后，弹幕面板仍未被屏蔽/遮蔽',
    !$('danmukuBox').classList.contains('bf-blocked') &&
    win.getComputedStyle($('danmukuBox')).display !== 'none', $('danmukuBox').className);
  check('【回归】播放器区域里不会冒出遮罩', !pod.querySelector('.bf-mask'),
    Array.prototype.map.call(pod.querySelectorAll('.bf-mask'), function (m) {
      return (m.parentElement.className || m.parentElement.id || m.parentElement.tagName);
    }).join(' | '));
  check('【回归】右栏广告卡不会被「广告」分区改成遮罩（播放器页面一律完全屏蔽）',
    !$('rightAdCard').querySelector('.bf-mask') && !$('rightAdCard').classList.contains('bf-blocked'),
    $('rightAdCard').className);

  // 屏蔽词命中推广卡的标题时同样不能盖遮罩 —— 它在 CARD_SELECTOR 里，
  // 必须走 processCard 里那条「播放器广告位放行」的路
  await pushSettings({ keywords: ['推广卡独有的描述文案'] });
  check('【回归】屏蔽词命中右栏推广卡时也不盖遮罩，仍是整块收掉',
    !$('rightPromoCard').classList.contains('bf-blocked') &&
    !$('rightPromoCard').querySelector('.bf-mask') &&
    win.getComputedStyle($('rightPromoCard')).display === 'none',
    $('rightPromoCard').className);
  await pushSettings({ keywords: [] });
  await pushSettings({ blockTypes: {} });

  // 总开关关闭 → 播放器页面屏蔽一并失效
  await pushSettings({ enabled: false });
  check('总开关关闭时播放器页面屏蔽不生效（标记被摘掉、广告位恢复可见）',
    !doc.documentElement.classList.contains('bf-player-ad') &&
    win.getComputedStyle($('slide_ad')).display !== 'none');
  await pushSettings({ enabled: true });
  check('总开关恢复后重新生效', doc.documentElement.classList.contains('bf-player-ad'));

  // 安全阀 1：广告位里装着播放器 → 宁可不屏蔽（AGENTS §3）
  const fakeVideo = doc.createElement('video');
  fakeVideo.id = 'fakeVideo';
  $('slide_ad').appendChild(fakeVideo);
  await pushSettings({ debug: true });   // 借设置变更强制重扫
  check('【安全阀】广告位里装着播放器（<video>）时放弃屏蔽',
    !doc.documentElement.classList.contains('bf-player-ad') &&
    win.getComputedStyle($('slide_ad')).display !== 'none');
  fakeVideo.remove();

  // 安全阀 2：尺寸异常（实测整页容器就是 1401×808）→ 放弃
  $('slide_ad').setAttribute('data-w', '1401');
  $('slide_ad').setAttribute('data-h', '808');
  await pushSettings({ debug: false });
  check('【安全阀】广告位尺寸异常（1401×808）时放弃屏蔽',
    !doc.documentElement.classList.contains('bf-player-ad'),
    win.getComputedStyle($('slide_ad')).display);
  $('slide_ad').setAttribute('data-w', '888');
  $('slide_ad').setAttribute('data-h', '74');
  await pushSettings({ debug: true });
  check('尺寸恢复正常后重新生效', doc.documentElement.classList.contains('bf-player-ad'));

  // 关掉开关后必须整页还原（四处广告位都要回来，活动横幅的标记要摘掉）
  await pushSettings({ blockPlayerAd: false });
  check('关闭开关后四处广告位全部恢复、活动横幅标记被摘掉',
    win.getComputedStyle($('slide_ad')).display !== 'none' &&
    win.getComputedStyle($('leftBanner')).display !== 'none' &&
    win.getComputedStyle($('rightAdCard')).display !== 'none' &&
    win.getComputedStyle($('activityBanner')).display !== 'none' &&
    !$('activityBanner').classList.contains('bf-ad-hidden'));
  await pushSettings({ blockPlayerAd: true });

  // 收尾：别把状态留给后面
  await pushSettings({ debug: false, blockPlayerAd: false });
  pod.remove();

  /* ------------------------------------------------------------------
   * [19] 水合闸门（v1.7.0-beta 回归点）
   *
   * 真实事故（Edge 153 / 2026-09，播放页 BV1HqaN6NEpE 实测）：
   *   内容脚本在 DOMContentLoaded 就往卡片里插 .bf-mask 子节点，而 B 站这时正拿
   *   服务端渲染出来的结构做 Vue 水合 —— 子节点数量对不上，整棵 #app 重渲染，
   *   顶栏（#biliMainHeader 里的 .bili-header）被换掉，导航整排消失，
   *   看起来像「页面被重载了一遍、导航栏被删了」。
   *   对照实验：同一时刻只给卡片加类名 → 顶栏完好；插一个子节点 → 顶栏消失。
   *
   * 闸门信号：#app 上的 data-server-rendered 被 Vue 摘掉（实测 2423ms，
   * 同一时刻 .bili-header 才第一次出现）。拿到它之前一个 DOM 都不改。
   * ------------------------------------------------------------------ */
  console.log('\n[19] 水合闸门：B 站 SSR 水合完成前不插遮罩（v1.7.0-beta 回归点）');
  {
    const store2 = { sync: {}, local: {} };
    const area2 = (name) => ({
      get(keys, cb) {
        const s = store2[name] || (store2[name] = {});
        if (cb) setTimeout(() => cb(keys ? pick(s, keys) : Object.assign({}, s)), 0);
        return undefined;
      },
      set(obj, cb) {
        Object.assign(store2[name] || (store2[name] = {}), obj);
        if (cb) setTimeout(cb, 0);
        return undefined;
      }
    });
    // #app 带着 data-server-rendered，模拟「B 站还没水合完」
    const HTML2 = '<!DOCTYPE html><html><body>' +
      '<div id="app" data-server-rendered="true">' +
        '<div class="bili-video-card" id="ssrCard" data-w="240" data-h="234">' +
          '<a href="//www.bilibili.com/video/BV1ssr">' +
            '<h3 class="bili-video-card__info--tit" title="琵琶曲 测试卡">琵琶曲 测试卡</h3>' +
          '</a>' +
        '</div>' +
      '</div></body></html>';
    const dom2 = new JSDOM(HTML2, { runScripts: 'outside-only', pretendToBeVisual: true, url: 'https://www.bilibili.com/' });
    const win2 = dom2.window;
    win2.Element.prototype.getBoundingClientRect = function () {
      const w = Number((this.getAttribute && this.getAttribute('data-w')) || 0);
      const h = Number((this.getAttribute && this.getAttribute('data-h')) || 0);
      return { width: w, height: h, top: 0, left: 0, right: w, bottom: h, x: 0, y: 0 };
    };
    win2.chrome = {
      storage: { sync: area2('sync'), local: area2('local'), onChanged: { addListener() {} } },
      runtime: {
        lastError: null,
        onMessage: { addListener() {} },
        sendMessage(_msg, cb) { if (cb) setTimeout(() => cb({ today: 0, total: 0 }), 0); },
        openOptionsPage() {}
      }
    };
    store2.sync.bfSettings = { enabled: true, mode: 'mask', keywords: ['琵琶曲'] };
    win2.eval(DEFAULTS_SRC);
    win2.eval(CONTENT_SRC);

    await sleep(400);
    const doc2 = win2.document;
    const card2 = doc2.getElementById('ssrCard');
    check('内容脚本已加载，但水合信号还没出现', !!win2.__BF_CONTENT_LOADED__, String(!!win2.__BF_CONTENT_LOADED__));
    check('【关键】水合完成前绝不插遮罩子节点（就是它把 B 站顶栏搞没的）',
      doc2.querySelectorAll('.bf-mask').length === 0,
      '遮罩数=' + doc2.querySelectorAll('.bf-mask').length);
    check('水合完成前也不打 bf-blocked 类', !card2.classList.contains('bf-blocked'), card2.className);

    // B 站的 Vue 水合完成 → 摘掉 data-server-rendered
    doc2.getElementById('app').removeAttribute('data-server-rendered');
    const appeared = await waitFor(() => doc2.querySelectorAll('.bf-mask').length === 1);
    check('摘掉 data-server-rendered 之后，遮罩才出现', appeared,
      '遮罩数=' + doc2.querySelectorAll('.bf-mask').length);
    check('这时卡片才带上 bf-blocked', card2.classList.contains('bf-blocked'), card2.className);
    check('遮罩文案正确', maskText(card2) === '根据您的屏蔽词已将此视频屏蔽', maskText(card2));
    win2.close();
  }

  console.log('\n========================================');
  console.log('通过 ' + pass + ' 项，失败 ' + fail + ' 项');
  dom.window.close();
  process.exit(fail ? 1 : 0);
}

main().catch((e) => { console.error(e); process.exit(2); });
