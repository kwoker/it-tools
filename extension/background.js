/* 后台服务工人：chrome.bookmarks / chrome.history 只有扩展上下文能调，
   内容脚本（bridge.js）通过 runtime 消息找它拿数据，再转给起始页。 */

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  // 书签树拍平：[{ t: 标题, u: 网址, f: 顶层文件夹名 }]，保持书签栏在前、原有顺序
  if (msg && msg.type === 'mqdq-bookmarks') {
    chrome.bookmarks.getTree((tree) => {
      const out = [];
      const walk = (nodes, folder) => {
        for (const n of nodes || []) {
          if (n.url) out.push({ t: n.title || n.url, u: n.url, f: folder || '书签' });
          if (n.children) walk(n.children, folder || n.title || '书签');
        }
      };
      walk(tree, '');
      sendResponse({ ok: true, items: out });
    });
    return true; // 异步 sendResponse 必须挂起通道
  }

  // 历史记录：[{ t: 标题, u: 网址, v: 最后访问时间戳(ms), c: 访问次数 }]
  if (msg && msg.type === 'mqdq-history') {
    const days = Math.min(90, Math.max(1, Number(msg.days) || 14));
    const max = Math.min(300, Math.max(1, Number(msg.max) || 100));
    chrome.history.search(
      { text: '', startTime: Date.now() - days * 86400000, maxResults: max },
      (items) => {
        sendResponse({
          ok: true,
          items: (items || []).map((h) => ({ t: h.title || '', u: h.url, v: h.lastVisitTime, c: h.visitCount })),
        });
      }
    );
    return true;
  }
});
