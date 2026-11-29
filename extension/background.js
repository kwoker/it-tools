/* 后台服务工人：chrome.bookmarks / chrome.history 只有扩展上下文能调，
   内容脚本（bridge.js）通过 runtime 消息找它拿数据，再转给起始页。 */

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  // 书签树：嵌套结构 [{ t: 标题, u?: 网址, c?: 子节点 }]，前端渲染成可折叠树
  if (msg && msg.type === 'mqdq-bookmarks') {
    chrome.bookmarks.getTree((tree) => {
      const conv = (nodes) => (nodes || [])
        .map((n) => n.url
          ? { t: n.title || n.url, u: n.url }
          : { t: n.title || '书签', c: conv(n.children) })
        .filter((x) => x.u || (x.c && x.c.length));
      // 根节点只是容器，取其孩子（书签栏 / 其他书签…）作为顶层
      sendResponse({ ok: true, items: conv(tree && tree[0] ? tree[0].children : tree) });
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
