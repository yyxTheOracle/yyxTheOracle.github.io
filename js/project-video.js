(() => {
  'use strict';

  const video = document.querySelector('#project-demo');
  // 封面由 HTML 直接提供。可见性无法判断时保留静态封面。
  if (!video || !('IntersectionObserver' in window)) return;

  const control = document.querySelector('#home-motion');
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  let arrival = document.querySelector('.home-shell')?.getAnimations?.().find(item => item.animationName === 'home-arrive');
  let visible = false;
  let blocked = false;
  let request = 0;
  video.muted = true;

  // 只有画面可见、揭幕结束且读者允许动效时才播放。
  function shouldPlay() {
    return visible && !arrival && !document.hidden && !reducedMotion.matches && control?.checked !== false && !blocked;
  }

  // 离屏或切换偏好会中断播放请求。忽略过期结果，浏览器拒播时留在静态封面。
  async function syncPlayback() {
    if (!shouldPlay()) {
      request++;
      video.pause();
      return;
    }
    if (!video.paused) return;
    const current = ++request;
    try {
      await video.play();
      if (!shouldPlay()) video.pause();
    } catch {
      if (current !== request) return;
      blocked = true;
      video.pause();
    }
  }

  // 点击跳过揭幕和自然结束都按此刻的可见性决定是否播放。
  function finishArrival() {
    arrival = null;
    syncPlayback();
  }
  arrival?.addEventListener('finish', finishArrival);
  arrival?.addEventListener('cancel', finishArrival);
  control?.addEventListener('change', syncPlayback);
  document.addEventListener('visibilitychange', syncPlayback);
  reducedMotion.addEventListener('change', syncPlayback);

  video.addEventListener('home-visibility', event => {
    visible = event.detail;
    syncPlayback();
  });
})();
