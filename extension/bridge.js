/* 内容脚本：起始页 ↔ 扩展的信使。
   页面 postMessage（src: 'mqdq-start'）进来，经 chrome.runtime 找后台拿数据，
   再 postMessage（src: 'mqdq-ext'）回给页面。只认自己窗口，消息带签名防串台。 */
(() => {
  const TAG = 'mqdq-start';

  window.addEventListener('message', (ev) => {
    if (ev.source !== window) return;
    const d = ev.data;
    if (!d || d.src !== TAG) return;

    // 握手：页面加载后探一探扩展在不在
    if (d.type === 'hello') {
      window.postMessage({ src: 'mqdq-ext', type: 'ready', v: 1 }, '*');
      return;
    }

    // 取书签 / 历史 → 找后台服务工人
    if (d.type === 'bookmarks' || d.type === 'history') {
      try {
        chrome.runtime.sendMessage({ type: 'mqdq-' + d.type, max: d.max, days: d.days }, (res) => {
          const err = chrome.runtime.lastError;
          if (err || !res || !res.ok) {
            window.postMessage({ src: 'mqdq-ext', type: d.type + '-fail', err: err ? String(err.message) : 'no-res' }, '*');
            return;
          }
          window.postMessage({ src: 'mqdq-ext', type: d.type, items: res.items }, '*');
        });
      } catch (e) {
        // 扩展刚更新导致上下文失效等，按失败处理
        window.postMessage({ src: 'mqdq-ext', type: d.type + '-fail', err: String(e && e.message) }, '*');
      }
    }
  });
})();
