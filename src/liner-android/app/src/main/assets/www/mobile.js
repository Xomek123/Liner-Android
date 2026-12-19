(function () {
  if (window.__linerMobile) return;
  window.__linerMobile = true;

  try {
    Object.defineProperty(document, 'hidden', { configurable: true, get: function () { return false; } });
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: function () { return 'visible'; } });
    Object.defineProperty(document, 'hasFocus', { configurable: true, value: function () { return true; } });
  } catch (e) {}

  // Gestures only paint while visible; retain the native display clock for them.
  var requestGestureFrame = window.requestAnimationFrame && window.requestAnimationFrame.bind(window);
  var cancelGestureFrame = window.cancelAnimationFrame && window.cancelAnimationFrame.bind(window);
  var reducedPlayerMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

  // Chromium pauses requestAnimationFrame when the WebView is hidden, which stalls
  // the player in the background (Now Bar next/previous only applied on resume).
  // A timer-based shim keeps the player processing while the app is in the background.
  try {
    window.requestAnimationFrame = function (callback) {
      return setTimeout(function () {
        try { callback(Date.now()); } catch (e) {}
      }, 16);
    };
    window.cancelAnimationFrame = function (id) { clearTimeout(id); };
  } catch (e) {}

  // the page runs from the local server: youtube rejects InnerTube calls made
  // from another origin (search, artist pages and radio came back empty), and
  // soundcloud blocks its api and script reads the same way. the native server
  // relays those calls as a plain browser tab.
  try {
    var YOUTUBE_RELAY_HOSTS = {
      'music.youtube.com': 'music',
      'www.youtube.com': 'www',
      'youtube.com': 'www'
    };

    function soundCloudRelayHost(host) {
      return host === 'soundcloud.com'
        || host === 'www.soundcloud.com'
        || host === 'api.soundcloud.com'
        || host === 'api-v2.soundcloud.com'
        || /(^|\.)sndcdn\.com$/.test(host)
        || /(^|\.)soundcloud\.cloud$/.test(host);
    }

    function relayTarget(value) {
      if (!value) return null;
      var text = String(value);
      if (text.indexOf('http') !== 0) return null;
      var url;
      try { url = new URL(text, location.href); } catch (e) { return null; }
      if (url.protocol !== 'https:') return null;
      var key = YOUTUBE_RELAY_HOSTS[url.hostname];
      if (key) {
        if (url.pathname.indexOf('/youtubei/v1/') !== 0 && url.pathname !== '/sw.js_data') return null;
        return location.origin + '/__yt/' + key + url.pathname + url.search;
      }
      if (!soundCloudRelayHost(url.hostname)) return null;
      return location.origin + '/__sc/' + url.hostname + url.pathname + url.search;
    }

    var nativeFetch = window.fetch;
    if (nativeFetch) {
      window.fetch = function (input, init) {
        try {
          var target = null;
          if (typeof input === 'string') target = input;
          else if (input && input.url) target = input.url;
          else if (input && typeof input.href === 'string') target = input.href;
          var relayed = relayTarget(target);
          if (relayed) {
            if (typeof input === 'string' || (input && typeof input.href === 'string' && !input.url)) input = relayed;
            else input = new Request(relayed, input);
          }
        } catch (e) {}
        return nativeFetch.call(this, input, init);
      };
    }
  } catch (e) {}

  var viewport = document.querySelector('meta[name=viewport]');
  if (viewport) {
    viewport.setAttribute('content', 'width=device-width, initial-scale=1, viewport-fit=cover');
  }

  var root = document.documentElement;
  root.setAttribute('data-liner-mobile', '');

  var css = [
    'html[data-liner-mobile],html[data-liner-mobile] body{height:100%;overflow:hidden;background:#000;}',
    'html[data-liner-mobile] *{-webkit-tap-highlight-color:transparent;}',
    'html[data-liner-mobile] span[role="button"][class*="hover:text-text-primary"]{-webkit-touch-callout:none!important;-webkit-user-select:none!important;user-select:none!important;}',
    'html[data-liner-mobile] .app-shell-enter{padding:0!important;padding-bottom:56px!important;gap:0!important;border-radius:0!important;clip-path:none!important;}',
    'html[data-liner-mobile] .app-shell-enter>div{gap:0!important;}',
    'html[data-liner-mobile] [data-window-drag]{display:none!important;}',
    'html[data-liner-mobile] [class*="rounded-[inherit]"]{border-radius:0!important;}',
    'html[data-liner-mobile] [role="tooltip"],html[data-liner-mobile] [data-radix-popper-content-wrapper]{display:none!important;opacity:0!important;pointer-events:none!important;}',

    'html[data-liner-mobile] [data-liner-bar]{position:fixed!important;left:0!important;right:0!important;bottom:0!important;top:auto!important;width:100%!important;height:56px!important;flex-direction:row!important;background:#0b0b0d!important;border-top:1px solid rgba(255,255,255,0.08)!important;z-index:65!important;margin:0!important;padding:0!important;}',
    'html[data-liner-mobile] [data-liner-bar]>div{display:contents!important;}',
    'html[data-liner-mobile] [data-liner-panel]{display:contents!important;}',
    'html[data-liner-mobile] [data-liner-panel]>:not([data-liner-nav]){display:none!important;}',
    'html[data-liner-mobile] [data-liner-nav]{flex:1 1 auto!important;width:auto!important;min-width:0!important;height:100%!important;flex-direction:row!important;align-items:stretch!important;justify-content:space-between!important;gap:0!important;padding:0!important;margin:0!important;}',
    'html[data-liner-mobile] [data-liner-nav]>*{flex:1 1 0!important;width:auto!important;min-width:0!important;height:100%!important;max-width:none!important;}',
    'html[data-liner-mobile] [data-liner-nav]>a[aria-label="Liner"]{display:none!important;}',
    'html[data-liner-mobile] [data-liner-nav] a,html[data-liner-mobile] [data-liner-nav] button{display:flex!important;flex-direction:column!important;align-items:center!important;justify-content:center!important;gap:4px!important;width:100%!important;height:100%!important;border-radius:0!important;background:transparent!important;padding:0!important;}',
    'html[data-liner-mobile] [data-liner-nav] svg{width:22px!important;height:22px!important;}',
    'html[data-liner-mobile] .liner-tab-label{font-size:10px!important;line-height:1!important;font-weight:500!important;letter-spacing:0.01em;color:#8d8d95!important;font-family:inherit;}',
    'html[data-liner-mobile] [data-liner-nav] [aria-current="page"] svg,html[data-liner-mobile] [data-liner-nav] [aria-pressed="true"] svg{opacity:1!important;}',
    'html[data-liner-mobile] [data-liner-nav] [aria-current="page"] .liner-tab-label,html[data-liner-mobile] [data-liner-nav] [aria-pressed="true"] .liner-tab-label{color:#ffffff!important;}',
    'html[data-liner-mobile] [data-liner-avatar]{flex:0 0 60px!important;width:60px!important;height:100%!important;margin:0!important;padding:0!important;align-items:center!important;justify-content:center!important;}',
    'html[data-liner-mobile] [data-liner-avatar]>:not(button){display:none!important;}',
    'html[data-liner-mobile] [data-liner-avatar] button{display:flex!important;align-items:center!important;justify-content:center!important;width:100%!important;height:100%!important;border-radius:0!important;background:transparent!important;}',
    'html[data-liner-mobile] [data-liner-avatar] button>*{width:26px!important;height:26px!important;border-radius:50%!important;}',

    'html[data-liner-mobile] :is([class*="text-[48px]"],[class*="text-[46px]"],[class*="text-[44px]"]){font-size:22px!important;line-height:1.12!important;}',
    'html[data-liner-mobile] :is([class*="text-[38px]"],[class*="text-[36px]"],[class*="text-[34px]"]){font-size:21px!important;line-height:1.15!important;}',
    'html[data-liner-mobile] :is([class*="text-[30px]"],[class*="text-[28px]"]){font-size:20px!important;line-height:1.15!important;}',
    'html[data-liner-mobile] :is([class*="text-[26px]"],[class*="text-[24px]"]){font-size:18px!important;}',
    'html[data-liner-mobile] [class*="text-[22px]"]{font-size:16px!important;}',
    'html[data-liner-mobile] [class*="px-[24px]"]{padding-left:14px!important;padding-right:14px!important;}',
    'html[data-liner-mobile] [class*="auto-fill"]{grid-template-columns:repeat(2,minmax(0,1fr))!important;width:100%!important;}',
    'html[data-liner-mobile] [class*="mt-[22px]"]{margin-top:18px!important;}',
    'html[data-liner-mobile] h1{font-size:22px!important;line-height:1.15!important;}',

    'html[data-liner-mobile] [data-dialog-container]{padding:0!important;}',
    'html[data-liner-mobile] [data-dialog-container]>div{max-width:calc(100vw - 12px)!important;max-height:calc(100vh - 12px)!important;width:100%!important;border-radius:14px!important;}',
    'html[data-liner-mobile] [data-dialog-container] *{max-width:100%!important;}',
    'html[data-liner-mobile] [data-dialog-container] .grid.grid-cols-2{grid-template-columns:minmax(0,1fr)!important;}',
    'html[data-liner-mobile] [data-dialog-container] :is([class*="text-[48px]"],[class*="text-[46px]"],[class*="text-[44px]"],[class*="text-[38px]"],[class*="text-[36px]"],[class*="text-[34px]"]){font-size:21px!important;line-height:1.15!important;}',
    'html[data-liner-mobile] [data-dialog-container] :is([class*="text-[30px]"],[class*="text-[28px]"],[class*="text-[26px]"],[class*="text-[24px]"]){font-size:18px!important;}',
    'html[data-liner-mobile] [data-dialog-container] [class*="text-[22px]"]{font-size:16px!important;}',

    'html[data-liner-mobile] [data-liner-search]{left:0!important;right:0!important;top:0!important;bottom:56px!important;height:auto!important;padding:8px 6px 0 6px!important;background:#0b0b0d!important;pointer-events:auto!important;}',
    'html[data-liner-mobile] [data-liner-search-bar]{width:100%!important;}',
    'html[data-liner-mobile] [data-liner-search-island]{width:100%!important;max-height:none!important;height:auto!important;min-height:0!important;margin-top:8px!important;flex:1 1 auto!important;}',
    'html[data-liner-mobile] [class*="w-[min(660px"]{width:100%!important;}',
    // Keep the same player instance under the results, above the navigation bar.
    'html[data-liner-mobile] [data-liner-search-panel-docked]{bottom:128px!important;}',
    'html[data-liner-mobile] [data-liner-search-dock] [data-liner-search-dim]{display:none!important;}',
    'html[data-liner-mobile] [data-liner-mini-dock]{width:auto!important;margin:0 8px 8px;}',
    'html[data-liner-mobile] [data-liner-mini-dock] div[class*="h-[66px]"]{height:64px!important;}',
    'html[data-liner-mobile] [data-liner-mini-dock] div[class*="h-[66px]"].overflow-hidden{background:var(--color-bg-panel,#232326)!important;backdrop-filter:none!important;border-radius:12px!important;box-shadow:inset 0 0 0 1px rgba(127,127,127,.24);}',
    'html[data-liner-mobile] [data-liner-mini-dock] [data-liner-mini-grid]{padding-bottom:14px!important;}',
    'html[data-liner-mobile] [data-liner-mini-dock] [data-liner-mini-left]{gap:9px!important;padding-right:4px!important;min-width:0;}',
    'html[data-liner-mobile] [data-liner-mini-cover]{width:40px!important;height:40px!important;}',
    'html[data-liner-mobile] [data-liner-mini-dock] [data-liner-mini-center]{padding-right:2px!important;}',
    'html[data-liner-mobile] [data-liner-mini-dock] [data-liner-mini-buttons]{gap:0!important;}',
    'html[data-liner-mobile] [data-liner-mini-dock] [data-liner-mini-buttons]>button{width:42px!important;height:42px!important;}',
    'html[data-liner-mobile] [data-liner-mini-dock] [data-liner-mini-center]>div:last-child{position:absolute!important;left:8px;right:8px;bottom:0;width:auto!important;max-width:none!important;}',
    'html[data-liner-mobile] [data-liner-mini-dock] [data-liner-mini-center] [role="slider"]~span,html[data-liner-mobile] [data-liner-mini-dock] [data-liner-mini-center] span:has(+[role="slider"]){display:none!important;}',

    // The desktop likes banner puts fixed-width metadata and actions on one row.
    'html[data-liner-mobile] [data-liner-likes-banner]>section>div:last-child{padding:12px 14px 14px!important;}',
    'html[data-liner-mobile] [data-liner-likes-banner] [class*="h-[140px]"]{height:88px!important;width:88px!important;}',
    'html[data-liner-mobile] [data-liner-likes-banner] [class*="items-end"][class*="gap-[20px]"]{align-items:center!important;gap:12px!important;}',
    'html[data-liner-mobile] [data-liner-likes-banner] [class*="gap-x-[6px]"]{flex-wrap:wrap!important;row-gap:4px!important;}',
    'html[data-liner-mobile] [data-liner-likes-banner] [class*="gap-x-[6px]"]>div{min-width:0;max-width:100%;}',
    'html[data-liner-mobile] [data-liner-likes-banner] [class*="gap-x-[6px]"] p{font-size:13px!important;font-weight:500!important;color:var(--color-text-primary)!important;}',
    'html[data-liner-mobile] [data-liner-likes-banner] [class*="justify-between"][class*="gap-[12px]"]{justify-content:flex-start!important;gap:8px!important;margin-top:12px!important;}',
    'html[data-liner-mobile] [data-liner-likes-banner] [class*="justify-between"][class*="gap-[12px]"]>div{flex-wrap:wrap!important;gap:8px!important;max-width:100%;}',
    'html[data-liner-mobile] [data-liner-likes-banner] button:not(:disabled){color:var(--color-text-primary)!important;font-weight:550!important;}',
    'html[data-liner-mobile] [data-liner-likes-banner] button[class*="bg-btn-primary"]:not(:disabled){color:var(--color-btn-primary-text)!important;}',

    'html[data-liner-mobile] [data-liner-settings]{width:100%!important;height:auto!important;max-height:none!important;flex-direction:column!important;min-height:0!important;}',
    'html[data-liner-mobile] [data-liner-settings]>div:first-child{display:none!important;}',
    'html[data-liner-mobile] [data-liner-settings]>div:last-child{display:none!important;}',
    'html[data-liner-mobile] [data-liner-settings] nav[role="tablist"]{flex:0 0 auto!important;flex-direction:row!important;flex-wrap:nowrap!important;overflow-x:auto!important;overflow-y:hidden!important;gap:4px!important;padding:8px 10px!important;min-height:0!important;}',
    'html[data-liner-mobile] [data-liner-settings] nav>div{display:contents!important;}',
    'html[data-liner-mobile] [data-liner-settings] nav p{display:none!important;}',
    'html[data-liner-mobile] [data-liner-settings] nav button{width:auto!important;flex:0 0 auto!important;white-space:nowrap!important;padding:0 10px!important;}',
    'html[data-liner-mobile] [data-liner-settings]+div{margin:0 8px 8px 8px!important;height:60vh!important;min-height:320px!important;flex:0 0 auto!important;}',
    'html[data-liner-mobile] [data-dialog-container]>div{flex-direction:column!important;}',
    'html[data-liner-mobile] [data-dialog-container]>div:has([data-liner-settings]){height:auto!important;max-height:calc(100vh - 12px)!important;padding:0!important;}',
    'html[data-liner-mobile] [data-settings-card] div[class*="justify-between"][class*="gap-[14px]"]{flex-wrap:wrap!important;align-items:flex-start!important;}',
    'html[data-liner-mobile] [data-settings-card] div[class*="justify-between"][class*="gap-[14px]"]>div:last-child{flex:0 0 auto!important;width:100%!important;display:flex!important;justify-content:flex-end!important;margin-top:2px!important;}',
    'html[data-liner-mobile] [data-dialog-container] div[role="group"]{max-width:100%!important;width:100%!important;height:auto!important;min-height:32px!important;flex-wrap:wrap!important;justify-content:flex-start!important;}',
    'html[data-liner-mobile] [data-dialog-container] div[role="group"]>button{font-size:12px!important;padding-left:8px!important;padding-right:8px!important;height:28px!important;}',

    'html[data-liner-mobile] div[class*="z-[150]"][class*="top-[12px]"]{display:none!important;}',
    'html[data-liner-mobile] div[class*="top-1.5"][class*="right-1.5"][class*="z-[80]"]{display:none!important;}',
    'html[data-liner-mobile] button[aria-label="Previous provider"],html[data-liner-mobile] button[aria-label="Next provider"]{display:none!important;}',
    'html[data-liner-mobile] [class*="h-[54px]"]{height:46px!important;}',
    'html[data-liner-mobile] [class*="h-[66px]"]{height:60px!important;}',
    'html[data-liner-mobile] [data-liner-mini-grid]{grid-template-columns:minmax(0,1fr) auto!important;}',
    'html[data-liner-mobile] [data-liner-mini-center]{padding-left:2px!important;padding-right:2px!important;}',
    'html[data-liner-mobile] [data-liner-mini-extra]{display:none!important;}',
    'html[data-liner-mobile] [data-liner-mini-buttons]{gap:6px!important;}',
    'html[data-liner-mobile] [data-liner-mini-buttons]>button:first-child,html[data-liner-mobile] [data-liner-mini-buttons]>button:last-child{display:none!important;}',
    'html[data-liner-mobile] [data-liner-mini-buttons]>button{height:32px!important;width:32px!important;}',
    'html[data-liner-mobile] [data-liner-mini-buttons]>button[aria-label="Play"],html[data-liner-mobile] [data-liner-mini-buttons]>button[aria-label="Pause"]{height:34px!important;width:34px!important;}',

    'html[data-liner-mobile] [data-liner-fs]{backface-visibility:hidden;}',
    'html[data-liner-mobile] [data-liner-fs][data-liner-closing] *{backdrop-filter:none!important;-webkit-backdrop-filter:none!important;}',
    'html[data-liner-mobile] [data-liner-fs][data-liner-closing] [data-liner-fs-block]{transition:opacity 0.14s ease-out!important;opacity:0.45!important;}',
    // while a finger drags, glass blur re-samples the moving content every
    // frame; a flat tint looks the same in motion and costs a fraction
    'html[data-liner-mobile] [data-liner-fs][data-liner-dragging] *{backdrop-filter:none!important;-webkit-backdrop-filter:none!important;}',
    // a scrolling title is a compositor animation that fights the finger for
    // the same frame slot; freeze it for the gesture and it resumes after
    'html[data-liner-mobile] [data-liner-fs][data-liner-dragging] [data-liner-marquee]{animation-play-state:paused!important;}',

    // sideways drag layer: two tiny pre-blurred sleeves that crossfade with
    // the finger. The blur is baked into a 48 px canvas, so the phone only
    // scales a small texture instead of filtering a full-screen image
    'html[data-liner-mobile] [data-liner-drag-bg]{position:absolute!important;inset:0!important;z-index:2!important;pointer-events:none!important;opacity:0;transition:opacity 0.18s ease-out;contain:layout paint style;}',
    'html[data-liner-mobile] [data-liner-drag-bg][data-liner-drag-bg-on]{opacity:1;}',
    'html[data-liner-mobile] [data-liner-drag-bg-layer]{position:absolute!important;inset:0!important;width:100%!important;height:100%!important;display:block!important;opacity:0;transform:scale(1.06);will-change:opacity;}',
    'html[data-liner-mobile] [data-liner-drag-bg-layer]:not([data-liner-cover-ready]){visibility:hidden;}',
    'html[data-liner-mobile] [data-liner-drag-bg-shade]{position:absolute!important;inset:0!important;background:rgba(0,0,0,0.45)!important;}',

    'html[data-liner-mobile] [data-liner-listen] [class*="grid-flow-col"]{display:flex!important;flex-direction:column!important;gap:2px!important;grid-template-columns:none!important;grid-template-rows:none!important;grid-auto-flow:row!important;}',
    'html[data-liner-mobile] [data-liner-listen] [class*="grid-flow-col"]>*{width:100%!important;}',
    'html[data-liner-mobile] [data-liner-listen] [class*="grid-flow-col"]>*:nth-child(n+4){display:none!important;}',
    'html[data-liner-mobile] [data-liner-listen] button{display:none!important;}',
    'html[data-liner-mobile] [data-liner-listen] [class*="ml-[16px]"]{display:none!important;}',

    'html[data-liner-mobile] [data-liner-unsupported]{display:none!important;}',

    'html[data-liner-mobile] [data-dialog-container]:has([data-liner-edit-row]){padding:0!important;align-items:stretch!important;justify-content:stretch!important;}',
    'html[data-liner-mobile] [data-dialog-container]:has([data-liner-edit-row])>div{width:100%!important;max-width:100%!important;height:100dvh!important;max-height:100dvh!important;border-radius:0!important;padding:0!important;background:#0b0b0d!important;box-shadow:none!important;}',
    'html[data-liner-mobile] [data-liner-edit-row]{width:100%!important;height:100%!important;flex-direction:column!important;align-items:stretch!important;gap:0!important;}',
    'html[data-liner-mobile] [data-liner-edit-row]>div:not([data-liner-editor]){display:none!important;}',
    'html[data-liner-mobile] [data-liner-editor]{width:100%!important;height:100%!important;flex:1 1 auto!important;padding-left:0!important;justify-content:stretch!important;}',
    'html[data-liner-mobile] [data-liner-editor]>div{width:100%!important;min-width:0!important;height:100%!important;max-height:none!important;border-radius:0!important;background:#0b0b0d!important;overflow:hidden!important;display:flex!important;flex-direction:column!important;}',
    'html[data-liner-mobile] [data-liner-edit-header]{display:flex!important;align-items:center!important;gap:8px!important;height:58px!important;flex:0 0 58px!important;padding:0 12px!important;border-bottom:1px solid rgba(255,255,255,0.07)!important;background:#0b0b0d!important;}',
    'html[data-liner-mobile] [data-liner-edit-header]>span{flex:1 1 auto!important;text-align:center!important;font-size:16px!important;font-weight:650!important;letter-spacing:-0.01em!important;color:#fff!important;}',
    'html[data-liner-mobile] [data-liner-edit-header] button{display:flex!important;align-items:center!important;justify-content:center!important;width:36px!important;height:36px!important;flex:0 0 36px!important;border:0!important;border-radius:50%!important;background:transparent!important;color:#fff!important;padding:0!important;}',
    'html[data-liner-mobile] [data-liner-edit-header] button:active{background:rgba(255,255,255,0.1)!important;}',
    'html[data-liner-mobile] [data-liner-editor] form{display:flex!important;flex-direction:column!important;flex:1 1 auto!important;min-height:0!important;height:calc(100% - 58px)!important;background:#0b0b0d!important;}',
    'html[data-liner-mobile] [data-liner-editor] form>div:first-child{flex:1 1 auto!important;min-height:0!important;overflow-y:auto!important;padding:6px 16px 24px!important;gap:14px!important;}',
    'html[data-liner-mobile] [data-liner-editor] section{background:#151517!important;border-radius:18px!important;padding:14px!important;box-shadow:none!important;border:1px solid rgba(255,255,255,0.055)!important;}',
    'html[data-liner-mobile] [data-liner-editor] section h3{margin:0 0 2px!important;font-size:12px!important;line-height:1.4!important;font-weight:650!important;letter-spacing:0.09em!important;text-transform:uppercase!important;color:#8f8f98!important;}',
    'html[data-liner-mobile] [data-liner-editor] section>div{gap:8px!important;}',
    'html[data-liner-mobile] [data-liner-edit-media]{background:transparent!important;border:0!important;padding:10px 0 4px!important;}',
    'html[data-liner-mobile] [data-liner-edit-media]>div{display:flex!important;flex-direction:column!important;align-items:center!important;gap:12px!important;padding:0!important;}',
    'html[data-liner-mobile] [data-liner-edit-media]>div>button:first-child{width:98px!important;height:98px!important;border-radius:50%!important;box-shadow:0 8px 30px rgba(0,0,0,0.45)!important;}',
    'html[data-liner-mobile] [data-liner-edit-media]>div>button:first-child>*{width:98px!important;height:98px!important;border-radius:50%!important;font-size:34px!important;background:#202024!important;}',
    'html[data-liner-mobile] [data-liner-edit-media]>div>div{width:100%!important;align-items:center!important;gap:6px!important;padding:0!important;text-align:center!important;}',
    'html[data-liner-mobile] [data-liner-edit-media]>div>div>div{justify-content:center!important;}',
    'html[data-liner-mobile] [data-liner-edit-media] button{height:36px!important;border-radius:999px!important;padding:0 16px!important;background:#fff!important;color:#0b0b0d!important;font-weight:650!important;border:0!important;}',
    'html[data-liner-mobile] [data-liner-edit-media] button[aria-label]{width:36px!important;height:36px!important;padding:0!important;background:#fff!important;color:#0b0b0d!important;}',
    'html[data-liner-mobile] [data-liner-edit-media] span{font-size:12px!important;color:#77777f!important;text-align:center!important;}',
    'html[data-liner-mobile] [data-liner-editor] label{display:flex!important;flex-direction:column!important;gap:2px!important;width:100%!important;border:1px solid rgba(255,255,255,0.075)!important;border-radius:12px!important;background:#1b1b1e!important;padding:9px 12px!important;}',
    'html[data-liner-mobile] [data-liner-editor] label:hover,html[data-liner-mobile] [data-liner-editor] label:focus-within{background:#202024!important;}',
    'html[data-liner-mobile] [data-liner-editor] label span:first-child{font-size:11px!important;line-height:1.4!important;font-weight:550!important;letter-spacing:0.02em!important;color:#8f8f98!important;}',
    'html[data-liner-mobile] [data-liner-editor] input,html[data-liner-mobile] [data-liner-editor] textarea{font-size:16px!important;line-height:1.35!important;font-weight:550!important;color:#fff!important;background:transparent!important;}',
    'html[data-liner-mobile] [data-liner-editor] textarea{min-height:84px!important;resize:none!important;}',
    'html[data-liner-mobile] [data-liner-edit-footer]{display:flex!important;align-items:center!important;gap:10px!important;width:100%!important;padding:14px 16px calc(16px + env(safe-area-inset-bottom,0px))!important;background:#0b0b0d!important;border-top:1px solid rgba(255,255,255,0.07)!important;flex:0 0 auto!important;}',
    'html[data-liner-mobile] [data-liner-edit-footer]>button:first-child{flex:0 0 112px!important;height:48px!important;border-radius:999px!important;background:transparent!important;border:1px solid rgba(255,255,255,0.18)!important;color:#fff!important;font-weight:600!important;}',
    'html[data-liner-mobile] [data-liner-edit-footer]>button:last-child{flex:1 1 auto!important;height:48px!important;border-radius:999px!important;background:#fff!important;border:0!important;color:#0b0b0d!important;font-weight:700!important;opacity:1!important;}',
    'html[data-liner-mobile] [data-liner-edit-footer]>button:last-child:disabled,html[data-liner-mobile] [data-liner-edit-footer]>button:last-child[aria-disabled="true"]{opacity:0.32!important;}',

    'html[data-liner-mobile] [data-liner-library-header]{padding:10px 12px 4px!important;} ',
    'html[data-liner-mobile] [data-liner-library-header]>div,html[data-liner-mobile] [data-liner-library-header] [role="tablist"]{gap:6px!important;flex-wrap:wrap!important;} ',
    'html[data-liner-mobile] [data-liner-library-header]>div>div{min-width:0;max-width:100%;flex-wrap:wrap;} ',
    'html[data-liner-mobile] [data-liner-library-header] [role="tab"]{padding-inline:10px!important;} ',
    'html[data-liner-mobile] [data-liner-library-header] :is(button,input){font-size:13px!important;font-weight:600!important;} ',
    'html[data-liner-mobile] [data-liner-library-header] button[class*="bg-btn-primary"]{color:var(--color-btn-primary-text)!important;} ',
    'html[data-liner-mobile] [data-liner-library-header] button:not([class*="bg-btn-primary"]),html[data-liner-mobile] [data-liner-library-header] input::placeholder{color:var(--color-text-primary)!important;} ',
    'html[data-liner-mobile] [data-liner-library-content]{padding:10px 12px 0!important;} ',
    'html[data-liner-mobile] [data-liner-library-content] :is(.text-text-secondary,.text-text-tertiary){color:var(--color-text-primary)!important;} ',
    'html[data-liner-mobile] [data-liner-cached-header]{padding:10px 12px 0!important;} ',
    'html[data-liner-mobile] [data-liner-cached-header]>section{display:grid!important;grid-template-columns:76px minmax(0,1fr);gap:10px!important;} ',
    'html[data-liner-mobile] [data-liner-cached-header]>section>div:first-child{width:76px!important;height:76px!important;} ',
    'html[data-liner-mobile] [data-liner-cached-header]>section>div:nth-child(2){display:contents!important;} ',
    'html[data-liner-mobile] [data-liner-cached-header]>section>div:nth-child(2)>div{grid-column:2;margin:0!important;} ',
    'html[data-liner-mobile] [data-liner-cached-header]>section>div:nth-child(2)>div:first-child{grid-row:1;align-self:start;} ',
    'html[data-liner-mobile] [data-liner-cached-header]>section>div:first-child{grid-row:1 / span 3;} ',
    'html[data-liner-mobile] [data-liner-cached-header] h1{font-size:23px!important;line-clamp:2;-webkit-line-clamp:2;} ',
    'html[data-liner-mobile] [data-liner-cached-header] :is(p,.text-text-secondary){font-size:13px!important;color:var(--color-text-primary)!important;}',
    'html[data-liner-mobile] [data-liner-cached-header] .text-text-secondary{mask-image:none!important;-webkit-mask-image:none!important;}',
    'html[data-liner-mobile] [data-liner-cached-header] .text-text-secondary>span{white-space:normal!important;transform:none!important;}',
    'html[data-liner-mobile] [data-liner-cached-header]>section>div:nth-child(2)>div:last-child{grid-column:1 / -1;padding:0!important;justify-content:flex-start!important;gap:8px!important;} ',
    'html[data-liner-mobile] [data-liner-cached-header]>section>div:nth-child(2)>div:last-child>div{flex-wrap:wrap;max-width:100%;gap:8px!important;} ',

    '@keyframes liner-marquee{0%,12%{transform:translateX(0)}42%,55%{transform:translateX(var(--liner-marquee-x,0px))}87%,100%{transform:translateX(0)}}',
    'html[data-liner-mobile] [data-liner-marquee]{animation:liner-marquee 11s ease-in-out 1.2s infinite!important;transition:none!important;will-change:transform;}',

    // a skip slides the new track in from the side the finger asked for: next
    // comes from the right (so the row travels left), previous the other way
    '@keyframes liner-slide-next{from{transform:translate3d(44px,0,0);opacity:0}to{transform:translate3d(0,0,0);opacity:1}}',
    '@keyframes liner-slide-prev{from{transform:translate3d(-44px,0,0);opacity:0}to{transform:translate3d(0,0,0);opacity:1}}',
    'html[data-liner-mobile] [data-liner-fs-titles][data-liner-slide="next"],html[data-liner-mobile] [data-liner-fs-cover][data-liner-slide="next"],html[data-liner-mobile] [data-liner-mini-left][data-liner-slide="next"]{animation:liner-slide-next 0.26s cubic-bezier(0.22,1,0.36,1) both!important;will-change:transform,opacity;}',
    'html[data-liner-mobile] [data-liner-fs-titles][data-liner-slide="prev"],html[data-liner-mobile] [data-liner-fs-cover][data-liner-slide="prev"],html[data-liner-mobile] [data-liner-mini-left][data-liner-slide="prev"]{animation:liner-slide-prev 0.26s cubic-bezier(0.22,1,0.36,1) both!important;will-change:transform,opacity;}',
    'html[data-liner-mobile][data-liner-popup] [class*="z-[55]"]{z-index:90!important;}',
    'html[data-liner-mobile][data-liner-popup] [class*="z-[92]"]{visibility:visible!important;}',
    'html[data-liner-mobile][data-liner-popup] [class*="z-[92]"]{z-index:96!important;}',

    // player popovers (equalizer, speed and pitch) are anchored to hidden desktop
    // controls, so the app positions them off-screen; center them over the phone
    'html[data-liner-mobile] [class*="z-[92]"]{left:50%!important;right:auto!important;transform:translateX(-50%)!important;max-width:calc(100vw - 20px)!important;}',
    'html[data-liner-mobile][data-liner-popup] [class*="z-[92]"]{position:fixed!important;top:50%!important;bottom:auto!important;transform:translate(-50%,-50%)!important;max-height:calc(100dvh - 96px)!important;overflow-y:auto!important;overflow-x:hidden!important;pointer-events:auto!important;}',
    'html[data-liner-mobile] [data-liner-popup-close]{position:absolute!important;top:8px!important;right:8px!important;z-index:3!important;display:flex!important;align-items:center!important;justify-content:center!important;width:32px!important;height:32px!important;border:0!important;border-radius:50%!important;background:rgba(255,255,255,0.1)!important;color:#fff!important;padding:0!important;}',
    'html[data-liner-mobile] [data-liner-popup-close]:active{background:rgba(255,255,255,0.2)!important;}',
    'html[data-liner-mobile] [data-liner-popup-close-host]{padding-top:44px!important;}',

    // queue drawer is a desktop-width side panel; make it a full-width sheet above the bar
    'html[data-liner-mobile] [data-liner-queue]{inset:0!important;width:100%!important;max-width:100vw!important;}',
    'html[data-liner-mobile] [data-liner-queue]>div{border-radius:0!important;}',
    'html[data-liner-mobile] [data-liner-queue-close]{display:flex!important;align-items:center!important;justify-content:center!important;width:38px!important;height:38px!important;flex:0 0 38px!important;border:0!important;border-radius:50%!important;background:rgba(255,255,255,0.08)!important;color:#fff!important;padding:0!important;}',
    'html[data-liner-mobile] [data-liner-queue-close]:active{background:rgba(255,255,255,0.16)!important;}',

    'html[data-liner-mobile] [data-liner-fs-shade]{background:linear-gradient(180deg,rgba(7,9,13,.32),rgba(7,9,13,.38) 35%,rgba(7,9,13,.88))!important;}',
    'html[data-liner-mobile] [data-liner-fs-close]{display:none!important;}',
    'html[data-liner-mobile] [data-liner-fs-row]{display:block!important;inset:0!important;}',
    'html[data-liner-mobile] :is([data-liner-fs-player],[data-liner-mini-grid]){touch-action:pan-y pinch-zoom;}',
    'html[data-liner-mobile] [data-liner-fs-player]{display:flex!important;flex:1 1 auto!important;width:100%!important;height:100%!important;justify-content:flex-start!important;align-items:stretch!important;gap:0!important;padding:0!important;overflow-y:auto!important;overflow-x:hidden!important;overscroll-behavior-y:contain;scrollbar-width:none;}',
    'html[data-liner-mobile] [data-liner-fs-player]::-webkit-scrollbar{display:none;}',
    'html[data-liner-mobile] [data-liner-fs-block]{display:flex!important;flex-direction:column!important;align-items:center!important;justify-content:safe center!important;width:100%!important;max-width:440px!important;min-width:0!important;min-height:100%!important;flex:1 0 auto!important;margin:0 auto!important;padding:max(12px,env(safe-area-inset-top)) max(20px,env(safe-area-inset-right)) calc(24px + env(safe-area-inset-bottom,0px)) max(20px,env(safe-area-inset-left))!important;gap:0!important;}',
    'html[data-liner-mobile] [data-liner-fs-cover]{flex:0 0 auto!important;aspect-ratio:1;width:min(100%,400px,max(148px,calc(100dvh - 326px)))!important;min-width:0!important;margin:0 auto!important;}',
    'html[data-liner-mobile] [data-liner-fs-cover]>div{border-radius:16px!important;box-shadow:0 18px 42px rgba(0,0,0,.42)!important;}',
    'html[data-liner-mobile] [data-liner-fs-col]{display:contents!important;}',
    'html[data-liner-mobile] [data-liner-fs-info-wrap]{width:100%!important;margin:22px 0 0!important;min-width:0!important;}',
    'html[data-liner-mobile] [data-liner-fs-info]{align-items:center!important;gap:10px!important;}',
    'html[data-liner-mobile] [data-liner-fs-titles]{flex:1 1 auto!important;gap:3px!important;min-width:0!important;}',
    'html[data-liner-mobile] [data-liner-fs-titles]>:first-child{font-size:clamp(21px,6.4vw,28px)!important;line-height:1.18!important;font-weight:750!important;letter-spacing:-0.025em!important;}',
    'html[data-liner-mobile] [data-liner-fs-titles]>:last-child{font-size:15px!important;line-height:1.35!important;font-weight:500!important;color:rgba(255,255,255,.80)!important;gap:5px!important;}',
    'html[data-liner-mobile] [data-liner-fs-like]{width:44px!important;height:44px!important;border-radius:50%!important;background:rgba(255,255,255,0.08)!important;pointer-events:auto!important;position:relative!important;z-index:2!important;}',
    'html[data-liner-mobile] [data-liner-fs-like]:active{transform:scale(0.92)!important;background:rgba(255,255,255,0.18)!important;}',
    'html[data-liner-mobile] [data-liner-fs-like] svg{width:21px!important;height:21px!important;}',
    'html[data-liner-mobile] [data-liner-fs-timeline-wrap]{width:100%!important;margin:20px 0 0!important;min-width:0!important;}',
    'html[data-liner-mobile] [data-liner-fs-timeline]{gap:3px!important;}',
    'html[data-liner-mobile] [data-liner-fs-timeline] .tabular-nums{font-size:11px!important;line-height:1.2!important;font-weight:500!important;color:rgba(255,255,255,0.58)!important;}',
    'html[data-liner-mobile] [data-liner-fs-controls-wrap]{width:100%!important;margin:10px 0 0!important;min-width:0!important;}',
    'html[data-liner-mobile] [data-liner-fs-controls]{display:flex!important;align-items:center!important;justify-content:space-between!important;width:100%!important;gap:2px!important;}',
    'html[data-liner-mobile] [data-liner-fs-controls]>button{flex:0 0 auto!important;width:44px!important;height:44px!important;}',
    'html[data-liner-mobile] [data-liner-fs-controls]>button svg{width:24px!important;height:24px!important;}',
    'html[data-liner-mobile] [data-liner-fs-controls]>button:is([aria-label="Previous track"],[aria-label="Next track"]) svg{width:30px!important;height:30px!important;}',
    'html[data-liner-mobile] [data-liner-fs-controls]>button:is([aria-label="Play"],[aria-label="Pause"]){width:clamp(60px,18vw,74px)!important;height:clamp(60px,18vw,74px)!important;margin:0!important;border-radius:50%!important;background:#f7f7f8!important;color:#0b0d12!important;opacity:1!important;box-shadow:0 8px 26px rgba(0,0,0,.32)!important;}',
    'html[data-liner-mobile] [data-liner-fs-controls]>button:is([aria-label="Play"],[aria-label="Pause"]) svg{width:34px!important;height:34px!important;}',
    'html[data-liner-mobile] [data-liner-fs-volume-wrap]{display:none!important;}',
    'html[data-liner-mobile] [data-liner-fs-tools]{display:flex!important;align-items:center!important;justify-content:center!important;gap:24px!important;width:100%!important;margin-top:18px!important;}',
    'html[data-liner-mobile] [data-liner-fs-tools] button{display:flex!important;align-items:center!important;justify-content:center!important;width:44px!important;height:44px!important;border:0!important;border-radius:999px!important;background:rgba(255,255,255,.08)!important;color:#fff!important;padding:0!important;}',
    'html[data-liner-mobile] [data-liner-fs-tools] button:active{background:rgba(255,255,255,.1)!important;color:#fff!important;}',
    'html[data-liner-mobile] [data-liner-fs-tools] svg{width:22px!important;height:22px!important;}',
    'html[data-liner-mobile] [data-liner-fs-tools] button[data-liner-tool="speed"] span{font-size:14px!important;font-weight:700!important;letter-spacing:-0.02em;}',
    'html[data-liner-mobile] [data-liner-fs-topnotch]{display:none!important;}',
    'html[data-liner-mobile] [data-liner-fs-lyrics-col]{display:none!important;}',
    'html[data-liner-mobile] [data-liner-fs][data-liner-lyrics-on] [data-liner-fs-player]{display:none!important;}',
    'html[data-liner-mobile] [data-liner-fs]:is([data-liner-lyrics-on],[data-liner-lyrics-closing]) [data-liner-fs-lyrics-col]{position:absolute!important;inset:0!important;display:flex!important;flex-direction:column!important;width:100%!important;height:100%!important;padding:8px 6px 72px!important;}',
    'html[data-liner-mobile] [data-liner-fs][data-liner-lyrics-closing] [data-liner-fs-lyrics-col]{pointer-events:none!important;animation:liner-lyrics-out 180ms ease-out both!important;}',
    'html[data-liner-mobile] [data-liner-fs][data-liner-lyrics-closing] [data-liner-fs-player]{animation:liner-player-in 180ms ease-out both!important;}',
    '@keyframes liner-lyrics-out{to{opacity:0;transform:translate3d(0,10px,0);}}',
    '@keyframes liner-player-in{from{opacity:0;}}',
    'html[data-liner-mobile] [data-liner-fs][data-liner-lyrics-on] [data-liner-fs-topnotch]{display:flex!important;}',
    'html[data-liner-mobile] [data-liner-fs-lyrics]{flex:1 1 auto!important;width:100%!important;padding:0!important;min-height:0!important;}',
    'html[data-liner-mobile] [data-liner-fs-lyrics] canvas{touch-action:pinch-zoom;}',
    'html[data-liner-mobile] [data-liner-lyrics-toggle]{display:inline-flex!important;align-items:center!important;justify-content:center!important;gap:6px!important;height:38px!important;flex:0 0 auto!important;padding:0 14px!important;border:1px solid rgba(255,255,255,.14)!important;border-radius:999px!important;background:rgba(255,255,255,.08)!important;color:#fff!important;font-size:12px!important;font-weight:650!important;}',
    'html[data-liner-mobile] [data-liner-lyrics-toggle]:active{background:rgba(255,255,255,.18)!important;}',
    'html[data-liner-mobile] [data-liner-lyrics-toggle] svg{width:15px!important;height:15px!important;flex:none;}',
    'html[data-liner-mobile] [data-liner-fs] button:focus-visible{outline:2px solid white!important;outline-offset:2px;}',
    '@media (prefers-reduced-motion:reduce){',
    'html[data-liner-mobile] :is([data-liner-fs],[data-liner-fs] *,[data-liner-mini-left],[data-liner-mini-grid] [data-liner-marquee]),html[data-liner-mobile] [data-liner-fs][data-liner-closing] [data-liner-fs-block]{animation:none!important;transition:none!important;scroll-behavior:auto!important;}',
    'html[data-liner-mobile] :is([data-liner-fs],[data-liner-fs-block],[data-liner-fs-cover],[data-liner-fs-cover]>div,[data-liner-fs-titles] [data-liner-marquee]){transform:none!important;}',
    'html[data-liner-mobile] [data-liner-fs-bg] canvas{visibility:hidden!important;}',
    'html[data-liner-mobile] [data-liner-fs-bg]::after{content:"";position:absolute;inset:0;background:var(--liner-static-art,none) center/cover no-repeat;filter:blur(44px);transform:scale(1.18);}',
    '}'
  ].join('');
  var style = document.createElement('style');
  style.id = 'liner-mobile-style';
  style.textContent = css;
  document.head.appendChild(style);

  function hideDesktopBanner() {
    try {
      sessionStorage.setItem('liner:env-warning-skipped', '1');
    } catch (e) {}
  }
  hideDesktopBanner();

  function tabLabel(node) {
    if (node.querySelector('[data-search-trigger]')) return 'Szukaj';
    var link = node.querySelector('a');
    if (link) {
      var href = (link.getAttribute('href') || '').replace(/^#/, '');
      if (href === '/' || href === '/home') return 'Start';
      if (href.indexOf('/library') === 0) return 'Biblioteka';
    }
    return 'Ustawienia';
  }

  function markSidebar() {
    var trigger = document.querySelector('[data-search-trigger]');
    if (!trigger) return;
    var nav = trigger.closest('nav');
    if (!nav) return;
    var bar = nav.closest('aside');
    if (!bar) return;
    bar.setAttribute('data-liner-bar', '');
    nav.setAttribute('data-liner-nav', '');
    var side = nav.parentElement;
    if (side && side !== bar) side.setAttribute('data-liner-panel', '');
    var root = bar.firstElementChild;
    var last = root && root.lastElementChild;
    if (last && last !== side) last.setAttribute('data-liner-avatar', '');

    var slots = nav.querySelectorAll(':scope>div');
    for (var i = 0; i < slots.length; i++) {
      var slot = slots[i];
      var label = slot.querySelector('.liner-tab-label');
      if (!label) {
        label = document.createElement('span');
        label.className = 'liner-tab-label';
        slot.querySelector('a,button').appendChild(label);
      }
      var text = tabLabel(slot);
      if (label.textContent !== text) label.textContent = text;
    }
  }

  function markSettings() {
    var tabs = document.querySelector('[data-dialog-container] nav[role="tablist"]');
    if (!tabs) return;
    var side = tabs.closest('aside');
    if (!side) return;
    side.setAttribute('data-liner-settings', '');
    var dialog = side.parentElement;
    if (dialog) {
      dialog.style.setProperty('flex-direction', 'column', 'important');
      dialog.style.setProperty('height', 'auto', 'important');
      dialog.style.setProperty('max-height', 'calc(100dvh - 12px)', 'important');
      dialog.style.setProperty('padding', '0', 'important');
    }
    var content = side.nextElementSibling;
    if (content && content.tagName === 'DIV') {
      content.style.setProperty('height', '60vh', 'important');
      content.style.setProperty('flex', '0 0 auto', 'important');
      content.style.setProperty('margin', '0 8px 8px 8px', 'important');
    }
  }

  function findFullscreen() {
    var candidates = document.querySelectorAll('[class*="z-[70]"]');
    var overlay = null;
    for (var i = 0; i < candidates.length; i++) {
      var rect = candidates[i].getBoundingClientRect();
      if (rect.width > window.innerWidth * 0.9 && rect.height > window.innerHeight * 0.9) {
        overlay = candidates[i];
      }
    }
    return overlay;
  }

  // which way the last skip went: the slide follows the finger, not the store,
  // because a previous press on the first track changes nothing at all
  var lastSkip = { dir: '', at: 0, playing: false };

  function noteSkip(dir) {
    lastSkip.dir = dir;
    lastSkip.at = Date.now();
    lastSkip.playing = Boolean(readPlayer().playing);
  }

  var slideClearTimer = 0;

  function slideTrack(dir) {
    if (reducedPlayerMotion.matches) return;
    var targets = [
      document.querySelector('[data-liner-fs-titles]'),
      document.querySelector('[data-liner-fs-cover]'),
      document.querySelector('[data-liner-mini-left]')
    ];
    for (var i = 0; i < targets.length; i++) {
      var el = targets[i];
      if (!el) continue;
      el.removeAttribute('data-liner-slide');
      void el.offsetWidth;
      el.setAttribute('data-liner-slide', dir);
    }
    if (slideClearTimer) clearTimeout(slideClearTimer);
    slideClearTimer = setTimeout(function () {
      slideClearTimer = 0;
      var marked = document.querySelectorAll('[data-liner-slide]');
      for (var j = 0; j < marked.length; j++) marked[j].removeAttribute('data-liner-slide');
    }, 540);
  }

  var trackWatchKey = '';
  var lastSlideAt = 0;

  function watchTrackChange() {
    var store = storedTrack() || { id: '', title: '' };
    // the slide belongs to what the eye sees, not to the persisted row that
    // lands a moment later; keying on that row too made the animation replay
    // once the store caught up
    var title = domTrackTitle() || currentTitle() || store.title || '';
    var artist = domTrackArtist() || store.artist || '';
    var identity = title ? title + '\u0001' + artist : (store.id ? 'id:' + store.id : '');
    if (!identity) return;
    if (!trackWatchKey) { trackWatchKey = identity; return; }
    if (identity === trackWatchKey) return;
    trackWatchKey = identity;
    if (reducedPlayerMotion.matches) return;
    if (Date.now() - lastSlideAt < 900) return;
    var fresh = Date.now() - lastSkip.at < 5000 && lastSkip.dir;
    // a pause keeps the plain swap it always had; only a skip made while music
    // was playing earns the slide
    if (fresh && !lastSkip.playing) return;
    slideTrack(fresh ? lastSkip.dir : 'next');
    lastSlideAt = Date.now();
  }

  function prepareClosing(overlay) {
    if (!overlay) return;
    overlay.setAttribute('data-liner-closing', '');
    overlay.style.backgroundColor = '#000';
  }

  var LYRICS_ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M4 7h16M4 12h16M4 17h10"/></svg>';

  var LIKE_LABEL = /^(polub|odlub|cofnij|ulubion|like|unlike|usuń|usun|remove|heart|serce|вподоб|подоб|лайк|beğen|begen|gefällt|gefallt|j'aime|jaime|curtir|curtida|mi piace|αρέσει|suka|favorit|любим|прибрати|убрать)/i;

  function findLikeButton(scope) {
    if (!scope) return null;
    var marked = scope.querySelector('[data-liner-fs-like]');
    if (marked) return marked;
    var buttons = scope.querySelectorAll('button[aria-label]');
    for (var i = 0; i < buttons.length; i++) {
      if (LIKE_LABEL.test(buttons[i].getAttribute('aria-label') || '')) return buttons[i];
    }
    // last resort: the heart is the only app button in the title row, so pick
    // the last direct button that is not our own "Tekst" toggle. Without this
    // the marker fell off on liked tracks, whose label is a translated
    // "unlike" string, and the round heart turned back into a square.
    var direct = scope.querySelectorAll(':scope > button');
    for (var d = direct.length - 1; d >= 0; d--) {
      if (direct[d].hasAttribute('data-liner-lyrics-toggle')) continue;
      if (direct[d].hasAttribute('data-liner-popup-close')) continue;
      return direct[d];
    }
    return null;
  }

  function ensureLyricsToggle(overlay, info, likeButton) {
    var button = info.querySelector('[data-liner-lyrics-toggle]');
    if (!button) {
      button = document.createElement('button');
      button.type = 'button';
      button.setAttribute('data-liner-lyrics-toggle', '');
      button.setAttribute('aria-label', 'Tekst piosenki');
      button.innerHTML = LYRICS_ICON + '<span>Tekst</span>';
      button.addEventListener('click', function (event) {
        event.preventDefault();
        event.stopPropagation();
        clearTimeout(lyricsClosingTimers.get(overlay));
        lyricsClosingTimers.delete(overlay);
        overlay.removeAttribute('data-liner-lyrics-closing');
        overlay.setAttribute('data-liner-lyrics-on', '');
        syncLyricsToggle(overlay);
      });
    }
    // Keep Tekst immediately before the heart, and inside the player when lyrics open.
    var anchor = likeButton && likeButton.parentElement === info ? likeButton : null;
    if (button.parentElement !== info || (anchor && button.nextElementSibling !== anchor)) {
      info.insertBefore(button, anchor);
    }
    syncLyricsToggle(overlay);
  }

  var lyricsClosingTimers = new WeakMap();

  function closeLyrics(overlay) {
    overlay.removeAttribute('data-liner-lyrics-on');
    if (!reducedPlayerMotion.matches) {
      overlay.setAttribute('data-liner-lyrics-closing', '');
      lyricsClosingTimers.set(overlay, setTimeout(function () {
        lyricsClosingTimers.delete(overlay);
        overlay.removeAttribute('data-liner-lyrics-closing');
      }, 190));
    }
    syncLyricsToggle(overlay);
  }

  function syncLyricsToggle(overlay) {
    var button = overlay.querySelector('[data-liner-lyrics-toggle]');
    if (button) button.setAttribute('aria-expanded', String(overlay.hasAttribute('data-liner-lyrics-on')));
  }

  var TOOLS_ICONS = {
    eq: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M4 7h16M4 12h16M4 17h16"/><circle cx="7" cy="7" r="2" fill="currentColor" stroke="none"/><circle cx="13" cy="12" r="2" fill="currentColor" stroke="none"/><circle cx="17" cy="17" r="2" fill="currentColor" stroke="none"/></svg>',
    speed: '<span>1x</span>',
    queue: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M4 6h16M4 11h16M4 16h9M17 14v6M14 17h6"/></svg>'
  };

  var EQ_PATTERN = /equaliz|ekwaliz|korektor/i;
  var SPEED_PATTERN = /speed|tempo|pitch|wysoko|prędko|predko|szybko/i;
  var QUEUE_PATTERN = /kolejk|queue/i;

  function findMiniControl(pattern) {
    var scope = document.querySelector('[data-liner-mini-extra]') || document;
    var buttons = scope.querySelectorAll('button[aria-label]:not([data-liner-tool])');
    for (var i = 0; i < buttons.length; i++) {
      if (pattern.test(buttons[i].getAttribute('aria-label') || '')) return buttons[i];
    }
    return null;
  }

  // a real finger produces pointer + mouse events, not just a bare click, so the
  // app's own controls (which open on press) react exactly like a manual tap
  function simulateTap(el) {
    if (!el) return false;
    var rect = el.getBoundingClientRect();
    var x = Math.round(rect.left + rect.width / 2);
    var y = Math.round(rect.top + rect.height / 2);
    var base = { bubbles: true, cancelable: true, composed: true, view: window, clientX: x, clientY: y, button: 0 };
    try { el.dispatchEvent(new PointerEvent('pointerdown', Object.assign({ pointerId: 1, pointerType: 'touch', isPrimary: true, buttons: 1 }, base))); } catch (e) {}
    try { el.dispatchEvent(new MouseEvent('mousedown', Object.assign({ buttons: 1 }, base))); } catch (e) {}
    try { el.dispatchEvent(new PointerEvent('pointerup', Object.assign({ pointerId: 1, pointerType: 'touch', isPrimary: true, buttons: 0 }, base))); } catch (e) {}
    try { el.dispatchEvent(new MouseEvent('mouseup', Object.assign({ buttons: 0 }, base))); } catch (e) {}
    try { el.click(); } catch (e) {}
    return true;
  }

  function triggerMiniControl(pattern) {
    return simulateTap(findMiniControl(pattern));
  }

  function closeQueue() {
    triggerMiniControl(QUEUE_PATTERN);
  }

  function removePlayerTools(block) {
    var stale = (block || document).querySelector('[data-liner-fs-tools]');
    if (stale && stale.parentElement) stale.parentElement.removeChild(stale);
  }

  function visiblePopup() {
    var list = document.querySelectorAll('[class*="z-[92]"]');
    for (var i = 0; i < list.length; i++) {
      var el = list[i];
      var rect = el.getBoundingClientRect();
      if (rect.width < 40 || rect.height < 20) continue;
      var cx = rect.left + rect.width / 2;
      var cy = rect.top + rect.height / 2;
      if (cx >= 0 && cx <= window.innerWidth && cy >= 0 && cy <= window.innerHeight) return el;
    }
    return null;
  }

  function closePlayerThen(callback) {
    var overlay = findFullscreen();
    if (overlay) {
      prepareClosing(overlay);
      window.__linerBack();
      setTimeout(callback, 560);
    } else {
      callback();
    }
  }

  // The shell re-anchors these panels over fullscreen. No delayed fallback:
  // dismissing a panel must never close or dim the underlying player.
  var openPanelPattern = null;

  function openPanel(pattern) {
    openPanelPattern = pattern;
    triggerMiniControl(pattern);
  }

  function syncToolLabels(overlay) {
    var speed = overlay.querySelector('[data-liner-tool="speed"] span');
    if (!speed) return;
    var mini = findMiniControl(SPEED_PATTERN);
    var match = mini && /x([0-9.]+)/.exec(mini.getAttribute('title') || '');
    var value = match ? parseFloat(match[1]) : 1;
    if (!isFinite(value) || value <= 0) value = 1;
    var text = value + 'x';
    if (speed.textContent !== text) speed.textContent = text;
  }

  function closeOpenPopup() {
    if (openPanelPattern && findMiniControl(openPanelPattern)) {
      triggerMiniControl(openPanelPattern);
    } else {
      pressEscape();
    }
  }

  function ensurePopupClose(popup) {
    if (!popup || popup.querySelector('[data-liner-popup-close]')) return;
    var close = document.createElement('button');
    close.type = 'button';
    close.setAttribute('data-liner-popup-close', '');
    close.setAttribute('aria-label', 'Zamknij panel');
    close.innerHTML = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>';
    close.addEventListener('click', function (event) {
      event.preventDefault();
      event.stopPropagation();
      closeOpenPopup();
    });
    popup.setAttribute('data-liner-popup-close-host', '');
    popup.appendChild(close);
  }

  function ensurePlayerTools(overlay, block) {
    var tools = block.querySelector('[data-liner-fs-tools]');
    if (!tools) {
      tools = document.createElement('div');
      tools.setAttribute('data-liner-fs-tools', '');
      tools.innerHTML =
        '<button type="button" data-liner-tool="eq" aria-label="Equalizer">' + TOOLS_ICONS.eq + '</button>' +
        '<button type="button" data-liner-tool="speed" aria-label="Tempo i wysokość">' + TOOLS_ICONS.speed + '</button>' +
        '<button type="button" data-liner-tool="queue" aria-label="Kolejka">' + TOOLS_ICONS.queue + '</button>';
      tools.addEventListener('click', function (event) {
        var button = event.target && event.target.closest ? event.target.closest('button[data-liner-tool]') : null;
        if (!button) return;
        var tool = button.getAttribute('data-liner-tool');
        if (tool === 'queue') {
          event.preventDefault();
          event.stopPropagation();
          closePlayerThen(function () { triggerMiniControl(QUEUE_PATTERN); });
          return;
        }
        var pattern = tool === 'eq' ? EQ_PATTERN : SPEED_PATTERN;
        if (visiblePopup() && openPanelPattern === pattern) {
          event.preventDefault();
          event.stopPropagation();
          closeOpenPopup();
          return;
        }
        event.preventDefault();
        event.stopPropagation();
        openPanel(pattern);
      });
      block.appendChild(tools);
    }
    syncToolLabels(overlay);
  }

  // tapping the app's own "Kolejka" button while the player is open leaves the
  // player and opens the queue sheet (the app only renders the queue outside it)
  var queueTapLock = false;
  document.addEventListener('click', function (event) {
    if (queueTapLock) return;
    var target = event.target;
    if (!target || !target.closest) return;
    var button = target.closest('[data-liner-mini-extra] button[aria-label]');
    if (!button || !QUEUE_PATTERN.test(button.getAttribute('aria-label') || '')) return;
    var overlay = findFullscreen();
    if (!overlay) return;
    event.preventDefault();
    event.stopPropagation();
    queueTapLock = true;
    setTimeout(function () { queueTapLock = false; }, 1400);
    prepareClosing(overlay);
    window.__linerBack();
    setTimeout(function () { triggerMiniControl(QUEUE_PATTERN); }, 520);
  }, true);

  function markPlayerFlag() {
    var html = document.documentElement;
    if (document.querySelector('[data-liner-fs]')) html.setAttribute('data-liner-player', '');
    else html.removeAttribute('data-liner-player');
  }

  var popupLowered = [];

  function clearPopupLowered() {
    for (var i = 0; i < popupLowered.length; i++) {
      var item = popupLowered[i];
      if (item.z) item.el.style.setProperty('z-index', item.z, item.priority);
      else item.el.style.removeProperty('z-index');
    }
    popupLowered = [];
  }

  function markPopupState() {
    var html = document.documentElement;
    var overlay = findFullscreen();
    var popup = null;
    var list = document.querySelectorAll('[class*="z-[92]"]');
    for (var i = 0; i < list.length; i++) {
      var rect = list[i].getBoundingClientRect();
      if (rect.width >= 40 && rect.height >= 20) { popup = list[i]; break; }
    }
    if (overlay && popup) {
      html.setAttribute('data-liner-popup', '');
      ensurePopupClose(popup);
      if (popupLowered.length && popupLowered[0].popup !== popup) clearPopupLowered();
      if (!popupLowered.length) {
        var overlayZ = parseInt(getComputedStyle(overlay).zIndex, 10);
        if (!isFinite(overlayZ) || overlayZ <= 0) overlayZ = 70;
        var node = popup.parentElement;
        var guard = 0;
        while (node && node !== document.body && guard++ < 12) {
          var style = getComputedStyle(node);
          var z = parseInt(style.zIndex, 10);
          // a stacking context below the fullscreen traps the popup behind it,
          // no matter how high the popup's own z-index is
          if (isFinite(z) && z > 0 && z < overlayZ) {
            popupLowered.push({
              el: node,
              popup: popup,
              z: node.style.zIndex,
              priority: node.style.getPropertyPriority('z-index')
            });
            node.style.setProperty('z-index', 'auto', 'important');
          }
          if (node.classList && node.classList.contains('app-shell-enter')) break;
          node = node.parentElement;
        }
      }
    } else {
      html.removeAttribute('data-liner-popup');
      clearPopupLowered();
      var staleHosts = document.querySelectorAll('[data-liner-popup-close-host]');
      for (var s = 0; s < staleHosts.length; s++) {
        staleHosts[s].removeAttribute('data-liner-popup-close-host');
        var staleClose = staleHosts[s].querySelector('[data-liner-popup-close]');
        if (staleClose) staleClose.parentNode.removeChild(staleClose);
      }
    }
  }

  function markFullscreen() {
    var overlay = findFullscreen();
    if (!overlay) return;
    overlay.setAttribute('data-liner-fs', '');
    var closeWrap = overlay.querySelector('[class*="top-1.5"][class*="left-1.5"]');
    if (closeWrap) closeWrap.setAttribute('data-liner-fs-close', '');
    var topNotch = overlay.querySelector('[class*="top-1.5"][class*="left-1/2"]');
    if (topNotch) topNotch.setAttribute('data-liner-fs-topnotch', '');
    var lyrics = overlay.querySelector('[class*="grow"][class*="basis-0"]');
    if (!lyrics) return;
    var row = lyrics.parentElement;
    if (!row || row.children.length < 2) return;
    row.setAttribute('data-liner-fs-row', '');
    var background = row.parentElement.firstElementChild;
    if (background && background !== row) {
      background.setAttribute('data-liner-fs-bg', '');
      var shade = background.nextElementSibling;
      if (shade && shade.classList.contains('bg-black/40')) shade.setAttribute('data-liner-fs-shade', '');
    }
    lyrics.setAttribute('data-liner-fs-lyrics', '');
    if (row.children[1]) row.children[1].setAttribute('data-liner-fs-lyrics-col', '');
    var player = row.firstElementChild;
    if (!player || player === lyrics) return;
    player.setAttribute('data-liner-fs-player', '');
    var block = player.firstElementChild;
    if (!block) return;
    block.setAttribute('data-liner-fs-block', '');
    var cover = block.children[0];
    var col = block.children[1];
    if (cover) cover.setAttribute('data-liner-fs-cover', '');
    if (background && reducedPlayerMotion.matches) {
      var art = domCoverSrc();
      var image = art ? 'url(' + JSON.stringify(art) + ')' : 'none';
      if (background.style.getPropertyValue('--liner-static-art') !== image) {
        background.style.setProperty('--liner-static-art', image);
      }
    }
    if (!col) return;
    col.setAttribute('data-liner-fs-col', '');
    var info = col.children[0];
    var timeline = col.children[1];
    var controls = col.children[2];
    var volume = col.children[3];
    if (info) {
      info.setAttribute('data-liner-fs-info-wrap', '');
      var infoRoot = info.firstElementChild;
      if (infoRoot) {
        infoRoot.setAttribute('data-liner-fs-info', '');
        var previousMarks = infoRoot.querySelectorAll('[data-liner-fs-titles],[data-liner-fs-like]');
        for (var pm = 0; pm < previousMarks.length; pm++) {
          previousMarks[pm].removeAttribute('data-liner-fs-titles');
          previousMarks[pm].removeAttribute('data-liner-fs-like');
        }
        var titleHost = null;
        for (var tc = 0; tc < infoRoot.children.length; tc++) {
          var candidate = infoRoot.children[tc];
          if (candidate.tagName === 'BUTTON') continue;
          if (candidate.querySelector && candidate.querySelector('span.whitespace-nowrap')) { titleHost = candidate; break; }
        }
        if (!titleHost) titleHost = infoRoot.children[0];
        if (titleHost) titleHost.setAttribute('data-liner-fs-titles', '');
        var likeButton = findLikeButton(infoRoot);
        if (likeButton) likeButton.setAttribute('data-liner-fs-like', '');
        ensureLyricsToggle(overlay, infoRoot, likeButton);
      }
    }
    if (timeline) {
      timeline.setAttribute('data-liner-fs-timeline-wrap', '');
      if (timeline.firstElementChild) timeline.firstElementChild.setAttribute('data-liner-fs-timeline', '');
    }
    if (controls) {
      controls.setAttribute('data-liner-fs-controls-wrap', '');
      if (controls.firstElementChild) controls.firstElementChild.setAttribute('data-liner-fs-controls', '');
    }
    if (volume) volume.setAttribute('data-liner-fs-volume-wrap', '');
    ensurePlayerTools(overlay, block);
  }

  function markListeningNow() {
    var grid = document.querySelector('[class*="grid-flow-col"][class*="grid-rows-3"]');
    if (!grid) return;
    var section = grid.closest('section');
    if (section) section.setAttribute('data-liner-listen', '');
  }

  function ensureEditHeader(card) {
    if (!card || card.querySelector('[data-liner-edit-header]')) return;
    var header = document.createElement('div');
    header.setAttribute('data-liner-edit-header', '');
    header.innerHTML = '<button type="button" aria-label="Zamknij"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg></button><span>Edytuj profil</span><span aria-hidden="true" style="width:36px;flex:0 0 36px"></span>';
    header.querySelector('button').addEventListener('click', function () {
      var cancel = document.querySelector('[data-liner-edit-cancel]');
      if (cancel) cancel.click();
    });
    card.insertBefore(header, card.firstChild);
  }

  function markProfileEdit() {
    var dialog = document.querySelector('[data-dialog-container]');
    if (!dialog) return;
    var field = dialog.querySelector('textarea');
    if (!field) return;
    var aside = field.closest('aside');
    if (!aside) return;
    aside.setAttribute('data-liner-editor', '');
    var row = aside.parentElement;
    if (row) row.setAttribute('data-liner-edit-row', '');
    var card = aside.firstElementChild;
    var form = card && card.querySelector('form');
    if (!form) return;
    var scroll = form.firstElementChild;
    var footer = form.lastElementChild;
    if (scroll && scroll !== footer) {
      var firstSection = scroll.querySelector('section');
      if (firstSection) firstSection.setAttribute('data-liner-edit-media', '');
      var sections = scroll.querySelectorAll('section');
      for (var i = 1; i < sections.length; i++) sections[i].setAttribute('data-liner-edit-section', '');
    }
    if (footer && footer !== scroll) {
      footer.setAttribute('data-liner-edit-footer', '');
      var buttons = footer.querySelectorAll('button');
      if (buttons[0]) buttons[0].setAttribute('data-liner-edit-cancel', '');
      if (buttons[buttons.length - 1]) buttons[buttons.length - 1].setAttribute('data-liner-edit-save', '');
    }
    ensureEditHeader(card);
  }

  var UNSUPPORTED_TABS = ['Skróty', 'Shortcuts', 'Nakładka', 'Overlay', 'Discord RPC'];
  var UNSUPPORTED_ROWS = [
    'Audio output device',
    'Urządzenie wyjściowe audio',
    'Pauza przy zmianie urządzenia',
    'Pause on device change'
  ];
  var UNSUPPORTED_SECTIONS = ['Sidebar'];

  function rowText(node) {
    return node && node.textContent ? node.textContent.trim() : '';
  }

  function hideSettingRow(label) {
    var dialog = document.querySelector('[data-dialog-container]');
    if (!dialog) return;
    var spans = dialog.querySelectorAll('span');
    for (var i = 0; i < spans.length; i++) {
      var span = spans[i];
      if (rowText(span) !== label) continue;
      var row = span.closest('[class*="min-h-[52px]"]') || span.closest('[class*="py-[10px]"][class*="gap-[12px]"]');
      if (row) row.setAttribute('data-liner-unsupported', '');
    }
  }

  var lastHiddenTab = '';
  function pruneSettings() {
    var side = document.querySelector('[data-liner-settings]');
    if (!side) { lastHiddenTab = ''; return; }
    var tabs = side.querySelectorAll('nav[role="tablist"] button');
    var hiddenActive = null;
    for (var i = 0; i < tabs.length; i++) {
      var button = tabs[i];
      var label = rowText(button);
      if (UNSUPPORTED_TABS.indexOf(label) < 0) continue;
      button.setAttribute('data-liner-unsupported', '');
      if (button.getAttribute('aria-selected') === 'true') hiddenActive = button;
    }
    if (hiddenActive) {
      var activeLabel = rowText(hiddenActive);
      if (lastHiddenTab !== activeLabel) {
        lastHiddenTab = activeLabel;
        for (var j = 0; j < tabs.length; j++) {
          if (!tabs[j].hasAttribute('data-liner-unsupported')) {
            tabs[j].click();
            break;
          }
        }
      }
    } else {
      lastHiddenTab = '';
    }
    for (var k = 0; k < UNSUPPORTED_ROWS.length; k++) hideSettingRow(UNSUPPORTED_ROWS[k]);
    var dialog = side.closest('[data-dialog-container]');
    if (dialog) {
      var headers = dialog.querySelectorAll('h4');
      for (var m = 0; m < headers.length; m++) {
        if (UNSUPPORTED_SECTIONS.indexOf(rowText(headers[m])) >= 0) {
          var section = headers[m].closest('section');
          if (section) section.setAttribute('data-liner-unsupported', '');
        }
      }
    }
  }

  function markMini() {
    var bars = document.querySelectorAll('[class*="h-[66px]"]');
    for (var i = 0; i < bars.length; i++) {
      var grid = bars[i].querySelector('[class*="grid-cols-[280px"],[class*="grid-cols-[286px"]');
      if (!grid) continue;
      grid.setAttribute('data-liner-mini-grid', '');
      var left = grid.children[0];
      var center = grid.children[1];
      var extra = grid.children[2];
      if (left) {
        left.setAttribute('data-liner-mini-left', '');
        var artistSpans = left.querySelectorAll('span[role="button"]');
        for (var s = 0; s < artistSpans.length; s++) {
          if ((artistSpans[s].className || '').indexOf('hover:text-text-primary') >= 0) {
            artistSpans[s].setAttribute('data-liner-mini-artist', '');
          }
        }
      }
      if (center) {
        center.setAttribute('data-liner-mini-center', '');
        var buttons = center.querySelector(':scope>div');
        if (buttons) buttons.setAttribute('data-liner-mini-buttons', '');
      }
      if (extra) extra.setAttribute('data-liner-mini-extra', '');
    }
  }

  function markSearch() {
    var wrapper = document.querySelector('[class*="z-[60]"][class*="pt-[54px]"]');
    if (!wrapper) return;
    wrapper.setAttribute('data-liner-search', '');
    var bar = wrapper.querySelector('[class*="w-[min(660px"]');
    if (bar) bar.setAttribute('data-liner-search-bar', '');
    var island = wrapper.querySelector('[class*="max-h-[500px]"],[class*="max-h-[480px]"]');
    if (island) island.setAttribute('data-liner-search-island', '');
  }

  function openSearchFor(name) {
    if (!name) return;
    var trigger = document.querySelector('[data-search-trigger]');
    if (!trigger) return;
    var searchSelector = '[data-liner-search]:not([inert])';
    if (!document.querySelector('[data-liner-search-open="true"]')) trigger.click();
    var tries = 0;
    var waitInput = setInterval(function () {
      var scope = document.querySelector(searchSelector);
      var input = scope && scope.querySelector('input:not([type="hidden"])');
      if (!input) {
        if (++tries > 30) clearInterval(waitInput);
        return;
      }
      clearInterval(waitInput);
      try {
        var proto = input.tagName === 'TEXTAREA' ? window.HTMLTextAreaElement.prototype : window.HTMLInputElement.prototype;
        var setter = Object.getOwnPropertyDescriptor(proto, 'value').set;
        setter.call(input, name);
      } catch (e) {
        input.value = name;
      }
      input.dispatchEvent(new Event('input', { bubbles: true }));
      input.dispatchEvent(new Event('change', { bubbles: true }));
      input.focus();
      var filterButtons = scope.querySelectorAll('button');
      for (var f = 0; f < filterButtons.length; f++) {
        if (/^(wykonawcy|artists)$/i.test((filterButtons[f].textContent || '').trim())) {
          filterButtons[f].click();
          break;
        }
      }
      var found = 0;
      var waitArtist = setInterval(function () {
        var active = document.querySelector(searchSelector);
        if (!active) {
          if (++found > 40) clearInterval(waitArtist);
          return;
        }
        var nodes = active.querySelectorAll('span,div,p');
        for (var i = 0; i < nodes.length; i++) {
          var node = nodes[i];
          if (node.children.length || (node.textContent || '').trim().toLowerCase() !== name.toLowerCase()) continue;
          var row = node.closest('[data-index],button,[role="button"],a');
          if (row && row.querySelector('[class*="rounded-full"]')) {
            clearInterval(waitArtist);
            row.click();
            return;
          }
        }
        if (++found > 40) clearInterval(waitArtist);
      }, 150);
    }, 100);
  }

  var ARTIST_MISSING = /Nie znaleziono wykonawcy|Artist not found|Artiste introuvable|Artista no encontrado|Artista non trovato|Künstler nicht gefunden|Artista não encontrado|Виконавець не знайдений|Исполнитель не найден|Sanatçı bulunamadı|Artis tidak ditemukan/i;

  function armArtistFallback(target) {
    var artist = target && target.closest ? target.closest('[data-liner-mini-artist]') : null;
    if (!artist) return;
    var name = (artist.textContent || '').trim();
    if (!name) return;
    var before = location.hash || '';
    var navigated = false;
    var ticks = 0;
    var watcher = setInterval(function () {
      var hash = location.hash || '';
      var text = document.body.innerText || '';
      if (ARTIST_MISSING.test(text)) {
        clearInterval(watcher);
        history.back();
        setTimeout(function () {
          // never throw a search over an open player; that is what made the
          // window appear on its own a few seconds after coming back
          if (document.querySelector('[data-liner-fs]') || document.querySelector('[data-liner-search]')) return;
          openSearchFor(name);
        }, 450);
        return;
      }
      if (!navigated) {
        if (hash !== before) {
          navigated = true;
          ticks = 0;
          if (hash.indexOf('#/artist') !== 0) {
            clearInterval(watcher);
            return;
          }
        } else if (++ticks > 24) {
          // no navigation happened and nothing is missing; drop the watcher
          // instead of opening search by itself
          clearInterval(watcher);
        }
        return;
      }
      if (++ticks > 20) clearInterval(watcher);
    }, 250);
  }

  function stripTitles() {
    var titled = document.querySelectorAll('[title]');
    for (var i = 0; i < titled.length; i++) titled[i].removeAttribute('title');
  }

  var marqueeSeen = new WeakMap();

  function marqueeHosts() {
    var hosts = [];
    var mini = document.querySelector('[data-liner-mini-left]');
    if (mini) {
      var inner = mini.querySelector('span.whitespace-nowrap');
      if (inner && inner.parentElement) hosts.push(inner.parentElement);
    }
    var titles = document.querySelector('[data-liner-fs-titles]');
    if (titles && titles.children[0]) hosts.push(titles.children[0]);
    var artists = document.querySelectorAll('[data-liner-artist-marquee]');
    for (var i = 0; i < artists.length; i++) hosts.push(artists[i]);
    return hosts;
  }

  function markMarquee() {
    var hosts = marqueeHosts();
    for (var i = 0; i < hosts.length; i++) {
      var host = hosts[i];
      var inner = null;
      var children = host.children;
      for (var j = 0; j < children.length; j++) {
        if ((children[j].className || '').indexOf('whitespace-nowrap') >= 0) {
          inner = children[j];
          break;
        }
      }
      if (!inner && host.querySelector) inner = host.querySelector('span.whitespace-nowrap');
      if (!inner || !host.clientWidth) continue;
      var text = inner.textContent || '';
      var overflow = inner.scrollWidth - host.clientWidth;
      var previous = marqueeSeen.get(inner);
      if (overflow > 4) {
        if (!previous || previous.text !== text || Math.abs(previous.overflow - overflow) > 2) {
          inner.style.setProperty('--liner-marquee-x', (-Math.round(overflow + 6)) + 'px');
          inner.setAttribute('data-liner-marquee', '');
          marqueeSeen.set(inner, { text: text, overflow: overflow });
        }
      } else if (previous || inner.hasAttribute('data-liner-marquee')) {
        inner.removeAttribute('data-liner-marquee');
        marqueeSeen.delete(inner);
      }
    }
  }

  function ensureQueueClose(aside) {
    if (aside.querySelector('[data-liner-queue-close]')) return;
    var heading = aside.querySelector('h2');
    if (!heading) return;
    var header = heading.closest('div').parentElement;
    if (!header) return;
    var close = document.createElement('button');
    close.type = 'button';
    close.setAttribute('data-liner-queue-close', '');
    close.setAttribute('aria-label', 'Zamknij kolejkę');
    close.innerHTML = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>';
    close.addEventListener('click', function (event) {
      event.preventDefault();
      event.stopPropagation();
      closeQueue();
    });
    header.appendChild(close);
  }

  function markQueue() {
    var asides = document.querySelectorAll('[data-liner-queue-drawer]');
    for (var i = 0; i < asides.length; i++) {
      var aside = asides[i];
      aside.setAttribute('data-liner-queue', '');
      ensureQueueClose(aside);
    }
  }

  var lastNowBarTitle = '';

  // the player keeps the old title, performer and cover in the DOM while the
  // swap animation runs; in a hidden WebView that animation never finishes, so
  // reading the first match would pin the Now Bar to the previous track forever.
  // Take the texts out of the newest block instead.
  function miniTrackTexts() {
    var left = document.querySelector('[data-liner-mini-left]');
    if (!left) return null;
    var out = { title: '', artist: '' };
    var ps = left.querySelectorAll('p');
    for (var i = ps.length - 1; i >= 0; i--) {
      var value = textOf(ps[i]);
      if (!value) continue;
      var classes = ps[i].className || '';
      if (!out.artist && classes.indexOf('text-body') >= 0) out.artist = value;
      else if (!out.title && classes.indexOf('text-[15px]') >= 0) out.title = value;
      if (out.title && out.artist) break;
    }
    if (!out.title && ps.length) out.title = textOf(ps[0]);
    if (!out.title && !out.artist) return null;
    return out;
  }

  function fullscreenTrackTexts() {
    var overlay = findFullscreen();
    if (!overlay) return null;
    var out = { title: '', artist: '' };
    var host = overlay.querySelector('[data-liner-fs-titles]');
    if (host && host.children[0]) {
      var inner = host.children[0].querySelector('span.whitespace-nowrap') || host.children[0];
      out.title = textOf(inner);
    }
    var info = overlay.querySelector('[data-liner-fs-info]');
    if (info) {
      var line = info.querySelector('p');
      if (line) out.artist = textOf(line);
    }
    return out;
  }

  function domTrackTitle() {
    var fs = fullscreenTrackTexts();
    if (fs && fs.title) return fs.title;
    var mini = miniTrackTexts();
    return mini && mini.title ? mini.title : '';
  }

  // the Now Bar must follow the track that is actually on screen, not wait for
  // the next throttled interval tick from a background WebView
  function syncNowBarTitle() {
    var title = domTrackTitle();
    if (!title) return;
    var key = title + '\u0001' + domTrackArtist();
    if (key === lastNowBarTitle) return;
    lastNowBarTitle = key;
    if (window.__linerReportMedia) setTimeout(window.__linerReportMedia, 120);
  }

  var marking = false;
  function markAll() {
    if (marking) return;
    // during a finger drag the markers are already applied; re-scanning the
    // page here would read layout mid-gesture and cost frames for nothing
    if (touchState || miniTouch) return;
    marking = true;
    try {
      markSidebar();
      markSettings();
      pruneSettings();
      markSearch();
      markMini();
      markListeningNow();
      markProfileEdit();
      markFullscreen();
      markPlayerFlag();
      markQueue();
      markPopupState();
      markMarquee();
      stripTitles();
      watchTrackChange();
      syncNowBarTitle();
    } catch (e) {}
    marking = false;
  }

  var markQueued = false;
  function queueMark() {
    if (markQueued) return;
    markQueued = true;
    var run = function () {
      markQueued = false;
      markAll();
    };
    if (requestGestureFrame) requestGestureFrame(run);
    else setTimeout(run, 16);
  }

  try {
    new MutationObserver(queueMark).observe(document.documentElement, {
      childList: true,
      subtree: true
    });
  } catch (e) {}

  document.addEventListener('DOMContentLoaded', markAll);
  window.addEventListener('load', markAll);
  setInterval(markAll, 900);
  setInterval(watchTrackChange, 320);

  function textOf(node) {
    return node && node.textContent ? node.textContent.trim() : '';
  }

  function findButton(label) {
    var buttons = document.querySelectorAll('button');
    var fallback = null;
    for (var i = 0; i < buttons.length; i++) {
      if (buttons[i].getAttribute('aria-label') !== label) continue;
      if (buttons[i].offsetParent !== null) return buttons[i];
      if (!fallback) fallback = buttons[i];
    }
    return fallback;
  }

  var userPaused = false;
  var playerStore = null;
  var playerActions = null;
  // Use the live track ID, even if resume history is disabled.
  if (location.hostname === '127.0.0.1') window.__linerBindPlayer = function (store, actions) {
      if (playerStore || !store || !store.getState || !store.subscribe || !actions
          || !actions.skipPrevious || !actions.skipNext || !actions.pause
          || !actions.resume || !actions.playTrack) return;
      playerStore = store;
      playerActions = actions;
      // Explicit app actions differ from an audio-element pause on underrun.
      function watchAction(name, intent) {
        var original = playerActions[name];
        playerActions[name] = function () {
          // The app can see `ended` during the pause fade, or reenter Next
          // after waiting for its radio queue. Neither is a fresh user action.
          if (name === 'skipNext' && arguments[0] !== undefined && userPaused) return Promise.resolve();
          var paused = intent(arguments);
          if (paused !== null) userPaused = paused;
          queueMediaReport();
          return original.apply(this, arguments);
        };
      }
      watchAction('pause', function () { return true; });
      watchAction('resume', function () { return false; });
      watchAction('playTrack', function () { return false; });
      // The internal automatic / queue-extension reentry supplies a boolean.
      watchAction('skipNext', function (args) { return args[0] === undefined ? false : null; });
      watchAction('skipPrevious', function () {
        return playerStore.getState().positionMs > 3000 ? null : false;
      });
      playerStore.subscribe(function (state, previous) {
        var id = state.currentTrack && state.currentTrack.id;
        var oldId = previous.currentTrack && previous.currentTrack.id;
        if (userPaused && state.status === 'loading' && previous.status === 'paused') {
          // A pending queue extension can finish after pause. Cancel its load
          // once the app has applied the synchronous transition.
          Promise.resolve().then(function () {
            if (userPaused && playerStore.getState().status === 'loading') playerActions.pause();
          });
        }
        if (id !== oldId || state.status !== previous.status) queueMediaReport();
      });
      bindMediaSession();
      queueMediaReport();
  };

  // Cover a trusted Play/Pause tap before the module is available without
  // treating unrelated touches or synthetic transport taps as explicit pauses.
  document.addEventListener('click', function (event) {
    var button = event.isTrusted && event.target && event.target.closest
      && event.target.closest('button[aria-label]');
    if (!button || playerStore) return;
    var label = button.getAttribute('aria-label');
    if (label === 'Pause') userPaused = true;
    else if (label === 'Play') userPaused = false;
    else return;
    queueMediaReport();
  }, true);

  function currentTitle() {
    try {
      var metadata = navigator.mediaSession && navigator.mediaSession.metadata;
      return (metadata && metadata.title) || '';
    } catch (e) {
      return '';
    }
  }

  // the <audio> the app is actually playing; keeps a hidden WebView controllable
  // even when the React state on screen no longer matches the audio element
  function linerAudio() {
    var primary = document.getElementById('liner-audio');
    if (primary) return primary;
    var list = document.querySelectorAll('audio');
    var known = window.__linerAudio;
    var ready = null;
    for (var i = 0; i < list.length; i++) {
      var item = list[i];
      if (!item.paused && !item.ended) {
        window.__linerAudio = item;
        return item;
      }
      // a finished element stays connected after a swap; it must not win over
      // the freshly loaded one, or every "play" lands on a dead song
      if (!item.ended && item.isConnected) ready = item;
    }
    if (ready) {
      window.__linerAudio = ready;
      return ready;
    }
    if (known && known.isConnected) return known;
    return list.length ? list[0] : null;
  }

  function playAudio(on) {
    var audio = linerAudio();
    if (!audio) return false;
    // the ended element would restart the previous song from its first second
    if (on && audio.ended) return false;
    try {
      if (on) {
        var playing = audio.play();
        if (playing && playing.catch) playing.catch(function () {});
      } else {
        audio.pause();
      }
      return true;
    } catch (e) {
      return false;
    }
  }

  // Native polling owns recovery. Page actions never start an additional retry
  // timer, and both sides honor the page latch before replaying or advancing.
  window.__linerNativeMedia = function (action, attempt, recovery) {
    if (attempt > 1) return 'ignored';
    var state = readPlayer();
    var nearEnd = state.dur > 1200 && state.pos >= state.dur - 1200;
    if ((recovery || action === 'autoNext') && userPaused) return 'paused';
    if (action === 'play') {
      if (recovery && (state.playing || state.loading || state.ended || nearEnd || state.idle)) return 'ignored';
      userPaused = false;
      if (playerActions && !state.playing && !state.loading) playerActions.resume();
      else if (!playerActions && !state.playing && !state.loading) {
        if (!playAudio(true)) simulateTap(findButton('Play'));
      }
    } else if (action === 'pause') {
      userPaused = true;
      if (playerActions) playerActions.pause();
      else {
        var pauseButton = findButton('Pause');
        if (pauseButton) simulateTap(pauseButton);
        playAudio(false);
      }
    } else if (action === 'next' || action === 'previous' || action === 'autoNext') {
      if (action === 'autoNext' && (state.playing || state.loading || !(state.ended || nearEnd))) return 'ignored';
      noteSkip(action === 'previous' ? 'prev' : 'next');
      if (playerActions) {
        var skip = action === 'previous' ? playerActions.skipPrevious()
          : action === 'autoNext' ? playerActions.skipNext(true) : playerActions.skipNext();
        Promise.resolve(skip).catch(function () {});
      } else {
        if (action !== 'autoNext' && (action !== 'previous' || state.pos <= 3000)) userPaused = false;
        simulateTap(findButton(action === 'previous' ? 'Previous track' : 'Next track'));
      }
    }
    queueMediaReport();
    return action;
  };

  window.__linerMediaAction = function (action) {
    return window.__linerNativeMedia(action, 1, false);
  };

  function pressEscape() {
    var event = new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true });
    document.dispatchEvent(event);
    if (document.activeElement && document.activeElement.dispatchEvent) {
      document.activeElement.dispatchEvent(event);
    }
  }

  function isCloseLabel(label) {
    return /^(zamknij|close)/i.test(label) && !/track|utwor|utwór/i.test(label);
  }

  var lastBackAt = 0;

  window.__linerBack = function () {
    var now = Date.now();
    if (now - lastBackAt < 350) return true;
    lastBackAt = now;

    // 1) the queue sheet closes back into the app instead of leaving it
    var queue = document.querySelector('[data-liner-queue-open="true"]');
    if (queue) {
      closeQueue();
      return true;
    }

    var overlay = findFullscreen();
    var dialog = document.querySelector('[data-dialog-container]');
    var search = document.querySelector('[data-liner-search-open="true"]');

    // 2) equalizer / speed popover open over the player
    var popup = document.querySelector('[class*="z-[92]"]');
    var popupOpen = false;
    if (popup) {
      var popupRect = popup.getBoundingClientRect();
      popupOpen = popupRect.width >= 40 && popupRect.height >= 20;
    }
    if (popupOpen && (overlay || dialog)) {
      // clicking the mini toggle again folds the panel without touching the player
      if (openPanelPattern && findMiniControl(openPanelPattern)) triggerMiniControl(openPanelPattern);
      else pressEscape();
      return true;
    }

    // 3) back inside the lyrics view returns to the player, not out of it
    if (overlay && overlay.hasAttribute('data-liner-lyrics-on')) {
      closeLyrics(overlay);
      return true;
    }

    if (!overlay && !dialog && !search) {
      var hash = location.hash || '';
      if (/^#\/library(?:[/?]|$)/.test(hash)) {
        location.replace('#/');
        return true;
      }
      if (/^#\/artist(?:[/?]|$)/.test(hash)) {
        var index = history.state && history.state.idx;
        if (index > 0 || (index == null && history.length > 1)) history.back();
        else location.replace('#/');
        return true;
      }
      if (hash && hash !== '#/' && hash !== '#/home' && hash.indexOf('#/player') !== 0 && history.length > 1) {
        history.back();
        return true;
      }
      return false;
    }

    if (search && !dialog) {
      pressEscape();
      return true;
    }

    if (dialog) {
      pressEscape();
      return true;
    }

    if (overlay) {
      var fullscreenClose = overlay.querySelector('button[data-liner-fs-close], [data-liner-fs-close] button');
      if (fullscreenClose) {
        fullscreenClose.click();
        return true;
      }
      var closeButtons = overlay.querySelectorAll('button[aria-label]');
      for (var j = 0; j < closeButtons.length; j++) {
        var closeLabel = closeButtons[j].getAttribute('aria-label') || '';
        if (isCloseLabel(closeLabel) && (closeButtons[j].offsetWidth || closeButtons[j].offsetHeight)) {
          closeButtons[j].click();
          return true;
        }
      }
    }

    pressEscape();
    return true;
  };

  var navClickLock = false;

  function navIndex(nav, item) {
    if (!nav || !item) return -1;
    var slot = item;
    while (slot && slot.parentElement && slot.parentElement !== nav) slot = slot.parentElement;
    if (!slot || slot.parentElement !== nav) return -1;
    return Array.prototype.indexOf.call(nav.children, slot);
  }

  document.addEventListener('click', function (event) {
    if (navClickLock) return;
    var target = event.target;
    if (!target || !target.closest) return;
    var item = target.closest('[data-liner-nav] a,[data-liner-nav] button');
    if (!item) return;
    var overlay = findFullscreen();
    var dialog = document.querySelector('[data-dialog-container]');
    var search = document.querySelector('[data-liner-search]');
    // React closes search in the same update as the new tab, preserving direction.
    if (!overlay && !dialog) return;
    event.preventDefault();
    event.stopPropagation();

    var nav = document.querySelector('[data-liner-nav]');
    var index = navIndex(nav, item);
    var labelNode = item.querySelector('.liner-tab-label') || (item.closest('.liner-tab-label') || item);
    var label = (labelNode && labelNode.textContent || '').trim();

    // tapping the search tab while search is open should just close it
    if (search && item.closest('[data-search-trigger]')) {
      pressEscape();
      return;
    }

    if (search) {
      pressEscape();
    } else if (dialog) {
      pressEscape();
    } else if (overlay) {
      prepareClosing(overlay);
      window.__linerBack();
    }

    navClickLock = true;
    setTimeout(function () {
      // the app may have re-rendered the bar while the overlay closed, so re-query
      var freshNav = document.querySelector('[data-liner-nav]');
      var freshItem = freshNav && index >= 0 ? freshNav.children[index] : null;
      freshItem = freshItem ? freshItem.querySelector('a,button') : null;
      if (!freshItem && label) {
        var labels = document.querySelectorAll('.liner-tab-label');
        for (var i = 0; i < labels.length; i++) {
          if ((labels[i].textContent || '').trim() === label) {
            var candidate = labels[i].closest('a,button') || labels[i].parentElement;
            if (candidate) { freshItem = candidate; break; }
          }
        }
      }
      if (freshItem) freshItem.click();
      setTimeout(function () { navClickLock = false; }, 80);
    }, 240);
  }, true);

  // ---- drag layers -------------------------------------------------------
  // a sideways drag has to show where it is going: the sleeve follows the
  // finger and a blurred copy of the neighbour's sleeve fades in behind it,
  // then the real background swaps underneath and this layer fades away
  var dragBgTimer = 0;

  function resolveCoverUrl(url) {
    if (!url) return '';
    try { return new URL(url, location.href).href; } catch (e) { return url; }
  }

  function sessionState() {
    try {
      var raw = localStorage.getItem('liner_player_session_v2');
      if (!raw) return null;
      var state = (JSON.parse(raw) || {}).state || {};
      if (!state.queue || !state.queue.length) return null;
      return state;
    } catch (e) {
      return null;
    }
  }

  function neighbourTrack(step) {
    var state = sessionState();
    if (!state) return null;
    var queue = state.queue || [];
    var index = typeof state.currentIndex === 'number' ? state.currentIndex : -1;
    if (index < 0) return null;
    var track = queue[index + step];
    if (!track) return null;
    return { cover: resolveCoverUrl(track.coverUrl || ''), title: track.title || '' };
  }

  function dragBgLayer(overlay) {
    var layer = overlay.querySelector('[data-liner-drag-bg]');
    var height = Math.max(48, Math.round(48 * (window.innerHeight || 844) / (window.innerWidth || 390)));
    if (layer) {
      var halves = layer.querySelectorAll('canvas[data-liner-drag-bg-layer]');
      for (var h = 0; h < halves.length; h++) {
        if (halves[h].height !== height) {
          halves[h].height = height;
          halves[h].removeAttribute('data-liner-cover-src');
          halves[h].removeAttribute('data-liner-cover-ready');
        }
      }
      return layer;
    }
    layer = document.createElement('div');
    layer.setAttribute('data-liner-drag-bg', '');
    var from = document.createElement('canvas');
    from.setAttribute('data-liner-drag-bg-layer', '');
    from.setAttribute('data-liner-drag-bg-a', '');
    from.width = 48;
    from.height = height;
    var to = document.createElement('canvas');
    to.setAttribute('data-liner-drag-bg-layer', '');
    to.setAttribute('data-liner-drag-bg-b', '');
    to.width = 48;
    to.height = height;
    var shade = document.createElement('div');
    shade.setAttribute('data-liner-drag-bg-shade', '');
    layer.appendChild(from);
    layer.appendChild(to);
    layer.appendChild(shade);
    var row = overlay.querySelector('[data-liner-fs-row]');
    if (row) row.parentElement.insertBefore(layer, row);
    else overlay.appendChild(layer);
    return layer;
  }

  // the cover is painted once into a 48 px canvas with its blur already
  // inside; scaling that tiny texture is nearly free next to a full-screen
  // CSS blur, which repaints the whole panel on every finger move
  function paintDragCanvas(canvas, url) {
    if (!canvas || !url) return;
    if (canvas.getAttribute('data-liner-cover-src') === url) return;
    canvas.setAttribute('data-liner-cover-src', url);
    canvas.removeAttribute('data-liner-cover-ready');
    var img = new Image();
    img.onerror = function () {
      if (canvas.getAttribute('data-liner-cover-src') === url) canvas.removeAttribute('data-liner-cover-src');
    };
    img.onload = function () {
      if (canvas.getAttribute('data-liner-cover-src') !== url) return;
      var ctx = null;
      try { ctx = canvas.getContext('2d'); } catch (e) {}
      if (!ctx) return;
      var w = canvas.width;
      var h = canvas.height;
      var iw = img.naturalWidth || 1;
      var ih = img.naturalHeight || 1;
      var scale = Math.max(w / iw, h / ih) * 1.18;
      var dw = iw * scale;
      var dh = ih * scale;
      ctx.clearRect(0, 0, w, h);
      try { ctx.filter = 'blur(4px) saturate(1.15)'; } catch (e) {}
      ctx.drawImage(img, (w - dw) / 2, (h - dh) / 2, dw, dh);
      canvas.setAttribute('data-liner-cover-ready', '');
      try { ctx.filter = 'none'; } catch (e) {}
    };
    img.src = url;
  }

  function beginDragBackground(overlay, dir) {
    if (dragBgTimer) { clearTimeout(dragBgTimer); dragBgTimer = 0; }
    var layer = dragBgLayer(overlay);
    var from = layer.querySelector('[data-liner-drag-bg-a]');
    var to = layer.querySelector('[data-liner-drag-bg-b]');
    var session = sessionState();
    // shuffle picks its own next track, so the queue order cannot be shown
    if (!session || session.shuffle) {
      layer.removeAttribute('data-liner-drag-bg-on');
      return null;
    }
    var current = resolveCoverUrl((storedTrack() || {}).cover) || domCoverSrc();
    var target = dir === 'next' ? neighbourTrack(1) : neighbourTrack(-1);
    var targetCover = target ? target.cover : '';
    if (!targetCover) {
      layer.removeAttribute('data-liner-drag-bg-on');
      return null;
    }
    paintDragCanvas(from, current);
    paintDragCanvas(to, targetCover);
    from.style.removeProperty('transition');
    to.style.removeProperty('transition');
    from.style.opacity = '1';
    to.style.opacity = '0';
    layer.setAttribute('data-liner-drag-bg-on', '');
    return { to: to };
  }

  function setDragging(overlay, on) {
    if (!overlay) return;
    if (on) overlay.setAttribute('data-liner-dragging', '');
    else overlay.removeAttribute('data-liner-dragging');
  }

  function endDragBackground(overlay, delay) {
    if (dragBgTimer) { clearTimeout(dragBgTimer); dragBgTimer = 0; }
    var layer = overlay && overlay.querySelector('[data-liner-drag-bg]');
    if (!layer) return;
    dragBgTimer = setTimeout(function () {
      dragBgTimer = 0;
      layer.removeAttribute('data-liner-drag-bg-on');
      dragBgTimer = setTimeout(function () {
        dragBgTimer = 0;
        if (layer.parentElement) layer.parentElement.removeChild(layer);
      }, 220);
    }, delay || 0);
  }

  function floatTransform(el, y) {
    // the top notch is centred with a class transform, so its inline version
    // has to keep the -50% or it jumps sideways while the panel is pulled
    var centered = ((el && el.className) || '').indexOf('left-1/2') >= 0;
    return centered
      ? 'translate3d(-50%,' + Math.round(y) + 'px,0)'
      : 'translate3d(0,' + Math.round(y) + 'px,0)';
  }

  var dragProperties = ['transition', 'transform', 'opacity', 'will-change'];

  function captureDragStyles(state, nodes) {
    state.styles = nodes.filter(Boolean).map(function (el) {
      return { el: el, props: dragProperties.map(function (name) {
        return [name, el.style.getPropertyValue(name), el.style.getPropertyPriority(name)];
      }) };
    });
  }

  function clearDragStyles(state) {
    (state.styles || []).forEach(function (saved) {
      saved.props.forEach(function (prop) {
        if (prop[1]) saved.el.style.setProperty(prop[0], prop[1], prop[2]);
        else saved.el.style.removeProperty(prop[0]);
      });
    });
    state.styles = null;
  }

  // promote only what actually moves, and only for the length of the gesture
  function promoteDragNodes(state) {
    if (state.axis === 'x') {
      state.cover && state.cover.style.setProperty('will-change', 'transform,opacity', 'important');
      state.titles && state.titles.style.setProperty('will-change', 'opacity', 'important');
      return;
    }
    state.row && state.row.style.setProperty('will-change', 'transform', 'important');
    var floats = state.floats || [];
    for (var i = 0; i < floats.length; i++) {
      if (floats[i]) floats[i].style.setProperty('will-change', 'transform,opacity', 'important');
    }
  }

  // one write per display frame instead of one per touch event, and no
  // layout reads here: the phone keeps its frame budget even on a 120 Hz panel
  function queueDragFrame(state, paint) {
    if (!state.styles || state.frame) return;
    if (!requestGestureFrame || !cancelGestureFrame) { paint(state); return; }
    state.frame = requestGestureFrame(function () {
      state.frame = 0;
      paint(state);
    });
  }

  function stopDragFrame(state) {
    if (!state.frame) return;
    cancelGestureFrame(state.frame);
    state.frame = 0;
  }

  function paintDragFrame(state) {
    if (state.axis === 'x') {
      var dx = state.dragX;
      var width = state.width || (window.innerWidth || 360);
      var progress = Math.min(1, Math.abs(dx) / (width * 0.62));
      var cover = state.cover;
      if (cover) {
        cover.style.setProperty('transform', 'translate3d(' + Math.round(dx) + 'px,0,0)', 'important');
        cover.style.setProperty('opacity', String(1 - progress * 0.22), 'important');
      }
      var titles = state.titles;
      if (titles) {
        titles.style.setProperty('opacity', String(1 - progress * 0.6), 'important');
      }
      if (state.dragTo) state.dragTo.style.opacity = String(progress);
      return;
    }
    if (state.axis === 'y') {
      var shift = state.dragY;
      var row = state.row;
      if (row) {
        row.style.setProperty('transform', 'translate3d(0,' + Math.round(shift) + 'px,0)', 'important');
      }
      var floats = state.floats || [];
      for (var f = 0; f < floats.length; f++) {
        var el = floats[f];
        if (!el) continue;
        el.style.setProperty('transform', floatTransform(el, shift * 0.55), 'important');
        el.style.setProperty('opacity', String(Math.max(0, 1 - shift / 240)), 'important');
      }
    }
  }

  var fullscreenSettling = null;
  var miniSettling = null;

  function finishDrag(state) {
    if (!state) return;
    stopDragFrame(state);
    clearTimeout(state.settleTimer);
    clearDragStyles(state);
    setDragging(state.overlay, false);
    if (fullscreenSettling === state) fullscreenSettling = null;
    if (miniSettling === state) miniSettling = null;
  }

  function beginAxisDrag(state) {
    finishDrag(fullscreenSettling);
    if (reducedPlayerMotion.matches) return;
    setDragging(state.overlay, true);
    var nodes = state.axis === 'x' ? [state.cover, state.titles] : [state.row].concat(state.floats);
    captureDragStyles(state, nodes);
    promoteDragNodes(state);
    nodes.forEach(function (el) {
      if (el) el.style.setProperty('transition', 'none', 'important');
    });
  }

  function springDragBack(state) {
    if (!state.styles || reducedPlayerMotion.matches) { finishDrag(state); return; }
    if (state.overlay) fullscreenSettling = state;
    else miniSettling = state;
    state.styles.forEach(function (saved) {
      var el = saved.el;
      el.style.setProperty('transition', 'transform 0.24s cubic-bezier(.22,1,.36,1),opacity 0.2s ease-out', 'important');
      el.style.setProperty('transform', floatTransform(el, 0), 'important');
      el.style.setProperty('opacity', '1', 'important');
    });
    state.settleTimer = setTimeout(function () { finishDrag(state); }, 260);
  }

  function commitCoverSwipe(state) {
    finishDrag(state);
    if (state.dragTo) {
      state.dragTo.style.setProperty('transition', 'opacity 0.18s ease-out');
      state.dragTo.style.opacity = '1';
    }
    // Let the track watcher animate the incoming cover when its title changes.
    endDragBackground(state.overlay, state.dragTo ? 400 : 0);
    skipBySwipe(state.dir);
  }

  var touchState = null;
  var gestureControl = 'button,a[href],input,textarea,select,[contenteditable],[role="button"],[role="slider"],[role="dialog"],[role="listbox"],[role="menu"],[data-dropdown-menu]';

  function touchById(touches, id) {
    for (var i = 0; i < touches.length; i++) {
      if (touches[i].identifier === id) return touches[i];
    }
    return null;
  }

  function cancelFullscreenGesture() {
    var state = touchState;
    touchState = null;
    if (!state) return;
    finishDrag(state);
    if (state.axis === 'x') endDragBackground(state.overlay, 0);
  }

  document.addEventListener('touchstart', function (event) {
    if (event.touches.length !== 1) { cancelFullscreenGesture(); return; }
    var touch = event.touches[0];
    var target = touch.target;
    if (!target || !target.closest || target.closest(gestureControl +
      ',[data-liner-fs-timeline-wrap],[data-liner-fs-volume-wrap],[data-liner-popup-close-host]')) return;
    var overlay = target.closest('[data-liner-fs]');
    if (!overlay || overlay.hasAttribute('data-liner-closing')) return;
    var row = overlay.querySelector('[data-liner-fs-row]');
    if (!row) return;
    var lyrics = target.closest('[data-liner-fs-lyrics]');
    if (overlay.hasAttribute('data-liner-lyrics-on') && (!lyrics || !lyrics.querySelector('canvas'))) return;
    touchState = {
      id: touch.identifier,
      startX: touch.clientX,
      startY: touch.clientY,
      lastY: touch.clientY,
      axis: '',
      canvas: lyrics ? lyrics.querySelector('canvas') : null,
      scrollHost: overlay.querySelector('[data-liner-fs-player]'),
      row: row,
      cover: overlay.querySelector('[data-liner-fs-cover]'),
      titles: overlay.querySelector('[data-liner-fs-titles]'),
      floats: [overlay.querySelector('[data-liner-fs-close]')],
      overlay: overlay,
      width: window.innerWidth || 360,
      dir: '',
      dragTo: null,
      dragX: 0,
      dragY: 0,
      frame: 0
    };
  }, { passive: true, capture: true });

  document.addEventListener('touchmove', function (event) {
    if (!touchState) return;
    var state = touchState;
    var touch = event.touches.length === 1 && touchById(event.touches, state.id);
    if (!touch || !state.overlay.isConnected) { cancelFullscreenGesture(); return; }
    var stepY = touch.clientY - state.lastY;
    state.lastY = touch.clientY;
    var dy = touch.clientY - state.startY;
    var dx = touch.clientX - state.startX;

    if (!state.axis) {
      if (Math.max(Math.abs(dx), Math.abs(dy)) < 7) return;
      var horizontal = Math.abs(dx) > Math.abs(dy) * 1.08;
      // Leave upward starts and scrolled content to the native scroll view.
      if (!event.cancelable || visiblePopup() || (!horizontal && !state.canvas &&
          (dy <= 0 || (state.scrollHost && state.scrollHost.scrollTop > 0)))) {
        state.axis = 'native';
      } else if (state.canvas) {
        state.axis = horizontal ? 'native' : 'lyrics';
      } else {
        state.axis = horizontal ? 'x' : 'y';
        if (horizontal) {
          state.hasNext = !!neighbourTrack(1);
          state.hasPrev = !!neighbourTrack(-1);
        }
        beginAxisDrag(state);
      }
    }
    if (state.axis === 'native') return;
    if (!event.cancelable) { cancelFullscreenGesture(); return; }
    event.preventDefault();
    if (state.axis === 'lyrics') {
      if (stepY) state.canvas.dispatchEvent(new WheelEvent('wheel', {
        deltaY: -stepY, deltaMode: 0, bubbles: true, cancelable: true
      }));
      return;
    }
    updateFullscreenDrag(state, dx, dy);
    queueDragFrame(state, paintDragFrame);
  }, { passive: false, capture: true });

  function updateFullscreenDrag(state, dx, dy) {
    if (state.axis === 'y') {
      // A reversal through the start returns the panel to rest, not a stale offset.
      state.dragY = Math.max(0, Math.min(dy * 0.72, window.innerHeight * 0.58));
      return;
    }
    var dir = dx < 0 ? 'next' : dx > 0 ? 'previous' : '';
    var allowed = dir === 'next' ? state.hasNext : dir === 'previous' && state.hasPrev;
    if (dir !== state.dir) {
      state.dir = dir;
      var started = state.styles && dir && allowed && beginDragBackground(state.overlay, dir);
      state.dragTo = started ? started.to : null;
      if (!started) endDragBackground(state.overlay, 0);
    }
    state.dragX = allowed ? dx : dx * 0.16;
  }

  document.addEventListener('touchend', function (event) {
    if (!touchState) return;
    var state = touchState;
    var touch = touchById(event.changedTouches, state.id);
    if (!touch) return;
    touchState = null;
    stopDragFrame(state);
    if (!state.axis || state.axis === 'native') return;
    if (event.cancelable) event.preventDefault();
    if (state.axis === 'lyrics') return;
    if (!state.overlay.isConnected) { finishDrag(state); return; }

    var dx = touch.clientX - state.startX;
    var dy = touch.clientY - state.startY;
    updateFullscreenDrag(state, dx, dy);
    if (state.axis === 'x') {
      var canSkip = state.dir && (state.dir === 'next' ? state.hasNext : state.hasPrev);
      if (canSkip && Math.abs(state.dragX) > Math.max(64, state.width * 0.19) &&
          Math.abs(dx) > Math.abs(dy) * 1.08) {
        commitCoverSwipe(state);
        return;
      }
      endDragBackground(state.overlay, 0);
    } else if (dy > 119 && Math.abs(dx) < dy * 0.8) {
      finishDrag(state);
      prepareClosing(state.overlay);
      window.__linerBack();
      return;
    }
    springDragBack(state);
  }, { passive: false, capture: true });

  document.addEventListener('touchcancel', cancelFullscreenGesture, { passive: true, capture: true });

  function skipBySwipe(dir) {
    noteSkip(dir === 'previous' ? 'prev' : 'next');
    var label = dir === 'next' ? 'Next track' : 'Previous track';
    var overlay = findFullscreen();
    var root = overlay || document.querySelector('[data-liner-mini-grid]');
    var button = root && root.querySelector ? root.querySelector('button[aria-label="' + label + '"]') : null;
    if (!button) button = findButton(label);
    // the transport restarts a track older than 3 s instead of going back; a
    // swipe asks for the previous track, so press again once the restart has
    // put the position back to zero. Read the position before the first press,
    // because that press is what resets it.
    var restarts = dir === 'previous' && readPlayer().pos > 3000;
    simulateTap(button);
    if (restarts) {
      setTimeout(function () {
        var again = findButton(label);
        if (again) simulateTap(again);
      }, 90);
    }
  }

  var miniTouch = null;

  function cancelMiniGesture() {
    var state = miniTouch;
    miniTouch = null;
    finishDrag(state);
  }

  function paintMiniDrag(state) {
    var shift = Math.max(-54, Math.min(54, state.dragX * 0.45));
    state.left.style.setProperty('transform', 'translate3d(' + Math.round(shift) + 'px,0,0)', 'important');
  }

  document.addEventListener('touchstart', function (event) {
    if (event.touches.length !== 1) { cancelMiniGesture(); return; }
    var touch = event.touches[0];
    var target = touch.target;
    if (!target || !target.closest) return;
    var control = target.closest(gestureControl);
    // The clickable cover and title are the mini player's swipe surface too.
    if (control && control.getAttribute('aria-label') !== 'Open player') return;
    var grid = target.closest('[data-liner-mini-grid]');
    if (!grid) return;
    miniTouch = {
      id: touch.identifier,
      startX: touch.clientX,
      startY: touch.clientY,
      axis: '',
      left: grid.querySelector('[data-liner-mini-left]')
    };
  }, { passive: true, capture: true });

  document.addEventListener('touchmove', function (event) {
    if (!miniTouch) return;
    var state = miniTouch;
    var touch = event.touches.length === 1 && touchById(event.touches, state.id);
    if (!touch) { cancelMiniGesture(); return; }
    var dx = touch.clientX - state.startX;
    var dy = touch.clientY - state.startY;
    if (!state.axis) {
      if (Math.max(Math.abs(dx), Math.abs(dy)) < 7) return;
      state.axis = event.cancelable && Math.abs(dx) > Math.abs(dy) * 1.15 ? 'x' : 'native';
      if (state.axis === 'x') {
        finishDrag(miniSettling);
        if (state.left && !reducedPlayerMotion.matches) {
          captureDragStyles(state, [state.left]);
          state.left.style.setProperty('transition', 'none', 'important');
        }
      }
    }
    if (state.axis !== 'x') return;
    if (!event.cancelable) { cancelMiniGesture(); return; }
    event.preventDefault();
    state.dragX = dx;
    queueDragFrame(state, paintMiniDrag);
  }, { passive: false, capture: true });

  document.addEventListener('touchend', function (event) {
    if (!miniTouch) return;
    var state = miniTouch;
    var touch = touchById(event.changedTouches, state.id);
    if (!touch) return;
    miniTouch = null;
    if (state.axis !== 'x') return;
    stopDragFrame(state);
    if (event.cancelable) event.preventDefault();
    springDragBack(state);
    var dx = touch.clientX - state.startX;
    var dy = touch.clientY - state.startY;
    if (Math.abs(dx) >= 56 && Math.abs(dx) > Math.abs(dy) * 1.3) skipBySwipe(dx < 0 ? 'next' : 'previous');
  }, { passive: false, capture: true });

  document.addEventListener('touchcancel', cancelMiniGesture, { passive: true, capture: true });
  window.addEventListener('pagehide', function () {
    cancelFullscreenGesture();
    cancelMiniGesture();
    finishDrag(fullscreenSettling);
    finishDrag(miniSettling);
  });

  document.addEventListener('click', function (event) {
    var target = event.target;
    if (target && target.closest) {
      var control = target.closest('button[aria-label]');
      var controlLabel = control ? control.getAttribute('aria-label') || '' : '';
      if (/^(next track|następny utwór|następna piosenka)$/i.test(controlLabel)) noteSkip('next');
      else if (/^(previous track|poprzedni utwór|poprzednia piosenka)$/i.test(controlLabel)) noteSkip('prev');
    }
    if (target) armArtistFallback(target);
    if (target && target.closest) {
      var close = target.closest('button[aria-label]');
      if (close && close.closest('[data-liner-fs-close]')) {
        prepareClosing(findFullscreen());
        return;
      }
    }
  }, true);

  function domTrackArtist() {
    var fs = fullscreenTrackTexts();
    if (fs && fs.artist) return fs.artist;
    var mini = miniTrackTexts();
    return mini && mini.artist ? mini.artist : '';
  }

  // the cover crossfades exactly like the texts: the incoming image is the last
  // layer, the outgoing one lingers until its animation ends (which a hidden
  // page never reaches)
  function domCoverSrc() {
    var full = document.querySelectorAll('[data-liner-fs-cover] img');
    if (full.length) {
      var fsImg = full[full.length - 1];
      return fsImg.currentSrc || fsImg.src || '';
    }
    var mini = document.querySelectorAll('[data-liner-mini-grid] img');
    if (mini.length) {
      var miniImg = mini[mini.length - 1];
      return miniImg.currentSrc || miniImg.src || '';
    }
    return '';
  }

  // the persisted player state names the track that is really loaded; it is the
  // only source that stays correct when the crossfade layers are stuck
  var storedTrackCache = { raw: null, value: null };

  function storedTrack() {
    try {
      var raw = localStorage.getItem('liner_player_session_v2');
      if (!raw) return null;
      if (raw === storedTrackCache.raw) return storedTrackCache.value;
      var data = JSON.parse(raw);
      var track = data && data.state && data.state.currentTrack;
      var value = track
        ? {
            id: track.id || '',
            title: track.title || '',
            artist: track.artists || '',
            cover: track.coverUrl || ''
          }
        : null;
      storedTrackCache = { raw: raw, value: value };
      return value;
    } catch (e) {
      return null;
    }
  }

  function readPlayer() {
    var state = playerStore && playerStore.getState();
    var track = state ? state.currentTrack : storedTrack();
    var result = {
      id: '', title: '', artist: '', cover: '', playing: false, loading: false,
      pos: 0, dur: 0, ended: false, userPause: userPaused, idle: Boolean(state && !track)
    };
    if (track) {
      // Never combine metadata from different sources when an ID is known.
      result.id = String(track.id || '');
      result.title = track.title || '';
      result.artist = track.artists || track.artist || '';
      result.cover = track.coverUrl || track.cover || '';
      var liked = state && window.__linerTrackLikes ? window.__linerTrackLikes.read(result.id) : null;
      result.canLike = typeof liked === 'boolean';
      result.liked = liked === true;
    } else if (!state) {
      var metadata = navigator.mediaSession && navigator.mediaSession.metadata;
      if (metadata && metadata.title) {
        result.title = metadata.title;
        result.artist = metadata.artist || '';
        var artwork = metadata.artwork || [];
        result.cover = artwork.length ? artwork[artwork.length - 1].src || '' : '';
      } else {
        var text = fullscreenTrackTexts() || miniTrackTexts();
        if (text) {
          result.title = text.title;
          result.artist = text.artist;
          result.cover = domCoverSrc();
        }
      }
    }
    if (result.artist === 'Nieznany' || result.artist === 'Unknown') result.artist = '';
    if (result.idle) return result;

    var audio = linerAudio();
    var loadingSource = state && state.status === 'loading';
    if (audio && !loadingSource && audio.readyState > 0) {
      result.pos = Math.round((audio.currentTime || 0) * 1000);
      result.dur = isFinite(audio.duration) && audio.duration > 0 ? Math.round(audio.duration * 1000) : 0;
    } else if (state) {
      result.pos = state.positionMs || 0;
      result.dur = track && track.durationMs || 0;
    }
    if (audio) {
      var signal = bindMediaAudio(audio);
      var active = !audio.paused && !audio.ended;
      var ready = active && !audio.seeking && audio.readyState >= 3;
      // In a hidden WebView `paused` can flip before any sound starts. Require
      // either `playing` or actual clock movement in a ready, non-seeking element.
      if (ready && audio.currentTime > signal.pos) signal.playing = true;
      signal.pos = audio.currentTime;
      result.playing = !userPaused && !loadingSource && ready && signal.playing;
      result.ended = !loadingSource && Boolean(audio.ended);
      result.loading = !userPaused && (loadingSource || (active && !result.playing));
    } else {
      result.loading = !userPaused && Boolean(loadingSource);
    }
    return result;
  }

  var mediaSequence = 0;
  var mediaEpoch = performance.timeOrigin || Date.now();
  var reportQueued = false;
  function serializeMedia() {
    var snapshot = readPlayer();
    snapshot.epoch = mediaEpoch;
    snapshot.sequence = ++mediaSequence;
    return JSON.stringify(snapshot);
  }

  window.__linerReportMedia = function () {
    try {
      LinerAndroid.media(serializeMedia());
    } catch (e) {}
  };

  function queueMediaReport() {
    if (reportQueued) return;
    reportQueued = true;
    Promise.resolve().then(function () {
      reportQueued = false;
      window.__linerReportMedia();
    });
  }

  // Android owns the regular poll; the page only pushes media changes.
  window.__linerMediaSnapshot = function () {
    try {
      return serializeMedia();
    } catch (e) {
      return '';
    }
  };

  // The ID supplied by Android guards against controls on a stale media card.
  window.__linerNativeTrackAction = function (action, id, positionMs) {
    var state = playerStore && playerStore.getState();
    var track = state && state.currentTrack;
    if (!track || !id || String(track.id) !== id) return false;
    if (action === 'seek') {
      var duration = state.durationMs || track.durationMs;
      if (!playerActions.seek || !Number.isFinite(positionMs) || !(duration > 0)) return false;
      playerActions.seek(Math.max(0, Math.min(duration, positionMs)));
    } else if (action === 'like') {
      var likes = window.__linerTrackLikes;
      if (!likes || typeof likes.read(id) !== 'boolean') return false;
      likes.toggle(id);
    } else return false;
    queueMediaReport();
    return true;
  };

  function bindMediaSession() {
    try {
      if (navigator.mediaSession && navigator.mediaSession.setActionHandler) {
        navigator.mediaSession.setActionHandler('play', function () { window.__linerMediaAction('play'); });
        navigator.mediaSession.setActionHandler('pause', function () { window.__linerMediaAction('pause'); });
        navigator.mediaSession.setActionHandler('stop', function () { window.__linerMediaAction('pause'); });
        navigator.mediaSession.setActionHandler('nexttrack', function () { window.__linerMediaAction('next'); });
        navigator.mediaSession.setActionHandler('previoustrack', function () { window.__linerMediaAction('previous'); });
      }
    } catch (e) {}
  }
  bindMediaSession();

  var audioSignals = new WeakMap();
  function bindMediaAudio(audio) {
    var signal = audioSignals.get(audio);
    if (signal) return signal;
    signal = { playing: false, pos: audio.currentTime };
    audioSignals.set(audio, signal);
    function onAudioState(event) {
      if (event.type === 'playing') signal.playing = true;
      else if (/^(play|waiting|seeking|pause|ended|emptied)$/.test(event.type)) signal.playing = false;
      signal.pos = audio.currentTime;
      queueMediaReport();
    }
    var events = ['play', 'playing', 'waiting', 'seeking', 'seeked', 'pause', 'ended', 'emptied', 'loadedmetadata', 'durationchange'];
    for (var i = 0; i < events.length; i++) audio.addEventListener(events[i], onAudioState);
    return signal;
  }
  document.addEventListener('visibilitychange', queueMediaReport);

  try {
    var audioProto = window.HTMLMediaElement && window.HTMLMediaElement.prototype;
    if (audioProto && audioProto.play) {
      var originalPlay = audioProto.play;
      audioProto.play = function () {
        var result = originalPlay.apply(this, arguments);
        if (result && result.catch) result.catch(function () {});
        return result;
      };
    }
  } catch (e) {}

  // the desktop build opens the song's menu on right click, which is where
  // "don't recommend this artist" lives; a long press on a performer opens the
  // very same menu here instead of doing nothing
  // guardUntil marks the short window in which the release of the long press
  // (and the compatibility mouse events Chromium derives from it) must not
  // reach the artist link
  var press = { timer: 0, x: 0, y: 0, target: null, guardUntil: 0 };

  function artistPressTarget(node) {
    if (!node || !node.closest) return null;
    var span = node.closest('span[role="button"]');
    if (!span) return null;
    if ((span.className || '').indexOf('hover:text-text-primary') < 0) return null;
    if (!span.parentElement) return null;
    // only rows that own a context menu: song rows and the mini player
    var host = span.parentElement.closest('[data-liner-mini-left],[role="button"],button,a');
    if (!host || host === span) return null;
    if (host.closest('[data-liner-fs-info]')) return null;
    return span;
  }

  // the fullscreen player has no menu of its own; the same menu the desktop
  // opens on right click lives on the mini player, which stays mounted under
  // the overlay, so a long press there borrows it
  function fullscreenPressTarget(node) {
    if (!node || !node.closest) return null;
    var overlay = findFullscreen();
    if (!overlay) return null;
    if (document.querySelector('[data-dropdown-menu]') || visiblePopup()) return null;
    var zone = node.closest('[data-liner-fs-info],[data-liner-fs-cover]');
    if (!zone || !overlay.contains(zone)) return null;
    if (node.closest('button,a,input,textarea,[role="slider"],[data-liner-fs-timeline-wrap],[data-liner-fs-controls-wrap],[data-liner-fs-volume-wrap],[data-liner-lyrics-toggle]')) return null;
    return document.querySelector('[data-liner-mini-left]');
  }

  function cancelArtistPress() {
    if (press.timer) {
      clearTimeout(press.timer);
      press.timer = 0;
    }
  }

  document.addEventListener('touchstart', function (event) {
    // every new touch owns its own release, so an earlier long press cannot
    // swallow a tap on the menu it opened
    press.guardUntil = 0;
    if (event.touches.length !== 1) return;
    var span = artistPressTarget(event.target) || fullscreenPressTarget(event.target);
    if (!span) return;
    cancelArtistPress();
    press.x = event.touches[0].clientX;
    press.y = event.touches[0].clientY;
    press.target = span;
    press.timer = setTimeout(function () {
      press.timer = 0;
      press.guardUntil = Date.now() + 1200;
      try {
        press.target.dispatchEvent(new MouseEvent('contextmenu', {
          bubbles: true,
          cancelable: true,
          composed: true,
          clientX: press.x,
          clientY: press.y,
          button: 2,
          buttons: 2
        }));
      } catch (e) {}
      try {
        if (navigator.vibrate) navigator.vibrate(10);
      } catch (e) {}
    }, 480);
  }, { capture: true, passive: true });

  document.addEventListener('touchmove', function (event) {
    if (!press.timer || !event.touches[0]) return;
    if (Math.abs(event.touches[0].clientX - press.x) > 10
        || Math.abs(event.touches[0].clientY - press.y) > 10) {
      cancelArtistPress();
    }
  }, { capture: true, passive: true });

  function insideOpenMenu(node) {
    return !!(node && node.closest && node.closest('[data-dropdown-menu]'));
  }

  // cancelling the release also cancels the click Chromium would synthesize,
  // which is what used to navigate to the artist page right after the menu
  document.addEventListener('touchend', function (event) {
    cancelArtistPress();
    if (Date.now() > press.guardUntil) return;
    if (insideOpenMenu(event.target)) return;
    event.preventDefault();
    event.stopPropagation();
    press.guardUntil = Date.now() + 500;
  }, { capture: true, passive: false });

  document.addEventListener('touchcancel', function () {
    cancelArtistPress();
    press.guardUntil = 0;
  }, { capture: true, passive: true });

  // the tap released after a long press must not open the artist page, and the
  // compatibility mouse events that follow must not close the menu that just
  // appeared (DropdownMenu hides itself on any outside mousedown)
  function swallowAfterPress(event) {
    if (Date.now() > press.guardUntil) return;
    if (insideOpenMenu(event.target)) {
      press.guardUntil = 0;
      return;
    }
    event.preventDefault();
    event.stopPropagation();
  }

  document.addEventListener('mousedown', swallowAfterPress, true);
  document.addEventListener('mouseup', swallowAfterPress, true);
  document.addEventListener('click', swallowAfterPress, true);
})();
