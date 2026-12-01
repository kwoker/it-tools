import { apiBase } from './sync';
import { personalTaps } from './muyu-personal';

const POLL_INTERVAL = 15_000;
const FEEDBACK = ['功德 +1', '烦恼 −1'];

export function setupMuyu(widget: HTMLElement) {
  const button = widget.querySelector<HTMLButtonElement>('#muyu-tap')!;
  const totalEl = widget.querySelector<HTMLElement>('#muyu-total')!;
  const personalEl = widget.querySelector<HTMLElement>('#muyu-personal')!;
  const stateEl = widget.querySelector<HTMLElement>('#muyu-state')!;
  const feedback = widget.querySelector<HTMLElement>('#muyu-feedback')!;
  const popups = widget.querySelector<HTMLElement>('#muyu-popups')!;
  const mallet = button.querySelector<HTMLElement>('.muyu-mallet')!;
  const wood = button.querySelector<HTMLElement>('.muyu-wood')!;
  let endpoint: URL;
  try {
    const localWorker = ['localhost', '127.0.0.1'].includes(location.hostname) && location.port === '8787';
    endpoint = new URL('/api/muyu', (localWorker ? location.origin : apiBase()) || location.origin);
  } catch {
    stateEl.textContent = '共享服务地址不可用';
    button.disabled = true;
    return (_visible: boolean) => {};
  }
  const socketUrl = new URL(endpoint);
  socketUrl.protocol = endpoint.protocol === 'https:' ? 'wss:' : 'ws:';
  const formatter = new Intl.NumberFormat('zh-CN');
  const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');

  let total = -1;
  let savedPersonalTaps = 0;
  let temporaryPersonalTaps = 0;
  let enabled = false;
  let onPage = true;
  let active = false;
  let live = false;
  let socket: WebSocket | undefined;
  let pollTimer: number | undefined;
  let retryTimer: number | undefined;
  let retryDelay = 1_000;
  let refreshing = false;
  let pending = 0;
  let feedbackIndex = 0;
  let feedbackTimer: number | undefined;
  let malletStrike: Animation | undefined;
  let woodBounce: Animation | undefined;

  function paint(payload: { total?: unknown }) {
    const next = payload?.total;
    if (typeof next !== 'number' || !Number.isSafeInteger(next) || next < 0) return false;
    if (next > total) {
      total = next;
      totalEl.textContent = formatter.format(total);
    }
    return true;
  }

  async function updatePersonalTaps(increment = false) {
    try {
      const saved = await personalTaps(increment);
      savedPersonalTaps = Math.max(savedPersonalTaps, saved);
    } catch {
      if (increment) temporaryPersonalTaps++;
    }
    personalEl.textContent = formatter.format(savedPersonalTaps + temporaryPersonalTaps);
  }

  async function refresh() {
    if (!active || live || refreshing) return;
    refreshing = true;
    try {
      const response = await fetch(endpoint, { cache: 'no-store', signal: AbortSignal.timeout(8_000) });
      if (!response.ok || !paint(await response.json())) throw new Error('Invalid count');
      if (active && !live) stateEl.textContent = '定时同步';
    } catch {
      if (active && !live) stateEl.textContent = '连接中断，重试中…';
    } finally {
      refreshing = false;
    }
  }

  function connect() {
    if (!active || socket) return;
    let connection: WebSocket;
    try {
      connection = new WebSocket(socketUrl);
    } catch {
      return; // 受限环境继续用 HTTP 同步。
    }
    socket = connection;
    const watchdog = window.setTimeout(() => connection.close(), 8_000);
    connection.addEventListener('message', (event) => {
      if (socket !== connection) return;
      try {
        if (!paint(JSON.parse(event.data))) return;
      } catch {
        return;
      }
      window.clearTimeout(watchdog);
      live = true;
      retryDelay = 1_000;
      stateEl.textContent = '实时共享';
    });
    connection.addEventListener('close', () => {
      window.clearTimeout(watchdog);
      if (socket !== connection) return;
      socket = undefined;
      live = false;
      if (!active) return;
      stateEl.textContent = '正在重连…';
      void refresh();
      retryTimer = window.setTimeout(connect, retryDelay);
      retryDelay = Math.min(retryDelay * 2, 30_000);
    });
  }

  function updateConnection() {
    const next = enabled && onPage && !document.hidden;
    if (active === next) return;
    active = next;
    if (active) {
      connect();
      void refresh();
      void updatePersonalTaps();
      pollTimer = window.setInterval(refresh, POLL_INTERVAL);
    } else {
      window.clearInterval(pollTimer);
      window.clearTimeout(retryTimer);
      const previous = socket;
      socket = undefined;
      live = false;
      previous?.close();
    }
  }

  // 击中帧前置:0% 即打击瞬间,后面全是回弹,消除「先抬手再落下」的视觉延迟
  function playStrike() {
    if (reduceMotion.matches || !mallet.animate) return;
    malletStrike?.cancel();
    woodBounce?.cancel();
    malletStrike = mallet.animate([
      { transform: 'rotate(-56deg)' },
      { transform: 'rotate(-32deg)', offset: .34, easing: 'ease-out' },
      { transform: 'rotate(-40deg)', offset: .6, easing: 'ease-in-out' },
      { transform: 'rotate(-35deg)' },
    ], { duration: 160 });
    woodBounce = wood.animate([
      { transform: 'scale(1.05, .9)' },
      { transform: 'scale(.98, 1.03)', offset: .45, easing: 'ease-out' },
      { transform: 'scale(1)' },
    ], { duration: 160, easing: 'ease-out' });
  }

  function showFeedback(message: string, floating = false) {
    window.clearTimeout(feedbackTimer);
    feedback.toggleAttribute('data-announcement', floating);
    feedback.textContent = message;
    feedbackTimer = window.setTimeout(() => { feedback.textContent = ''; }, floating ? 900 : 2_000);
  }

  function showReward() {
    const index = feedbackIndex++;
    const message = FEEDBACK[index % FEEDBACK.length]!;
    const floating = !reduceMotion.matches && typeof feedback.animate === 'function';
    showFeedback(message, floating);
    if (!floating) return;

    if (popups.childElementCount >= 6) popups.firstElementChild?.remove();
    const popup = document.createElement('span');
    popup.textContent = message;
    popups.append(popup);
    const shift = [0, -28, -12][index % 3];
    const animation = popup.animate([
      { opacity: 1, transform: `translate(${shift}px, 8px) scale(.9)` },
      { opacity: 1, transform: `translate(${shift}px, -6px) scale(1)`, offset: .3 },
      { opacity: 0, transform: `translate(${shift}px, -25px) scale(1)` },
    ], { duration: 650, easing: 'ease-out', fill: 'forwards' });
    animation.onfinish = () => popup.remove();
  }

  button.addEventListener('keydown', (event) => {
    if (event.key !== ' ' || event.altKey || event.ctrlKey || event.metaKey) return;
    event.preventDefault();
    if (!event.repeat && !event.isComposing) button.click();
  });

  button.addEventListener('keyup', (event) => {
    if (event.key === ' ') event.preventDefault();
  });

  // 按下即响:click 要等抬起,pointerdown 在触点瞬间触发,打击感零延迟
  button.addEventListener('pointerdown', (event) => {
    if (event.button !== 0) return;
    button.click();
  });

  // pointerdown 已处理鼠标敲击,click 仅保留键盘激活与程序化调用(detail === 0),避免一次点击计两次数
  button.addEventListener('click', (event) => {
    if (event.detail > 0) return;
    void tap();
  });

  async function tap() {
    playStrike();
    if (pending >= 8) {
      showFeedback('等一下再敲');
      return;
    }
    pending++;
    try {
      const response = await fetch(endpoint, { method: 'POST', signal: AbortSignal.timeout(8_000) });
      if (response.status === 429) {
        showFeedback('敲得太快啦');
        return;
      }
      if (!response.ok || !paint(await response.json())) throw new Error('Invalid tap');
      void updatePersonalTaps(true);
      showReward();
    } catch {
      showFeedback('暂未确认，请稍后再敲');
    } finally {
      pending--;
    }
  }

  document.addEventListener('visibilitychange', updateConnection);
  window.addEventListener('focus', () => { if (active) void updatePersonalTaps(); });
  window.addEventListener('pagehide', () => { onPage = false; updateConnection(); });
  window.addEventListener('pageshow', () => { onPage = true; updateConnection(); });

  return (visible: boolean) => {
    enabled = visible;
    updateConnection();
  };
}
