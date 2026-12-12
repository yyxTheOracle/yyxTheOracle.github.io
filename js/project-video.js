(() => {
  'use strict';

  const video = document.querySelector('#project-demo');
  if (!video) return;
  if (!('IntersectionObserver' in window)) {
    video.poster = video.dataset.poster;
    return;
  }

  // 只提前一小段准备封面，视频文件仍等到实际播放时才请求。
  const posterObserver = new IntersectionObserver(([entry]) => {
    if (!entry.isIntersecting) return;
    video.poster = video.dataset.poster;
    posterObserver.disconnect();
  }, { rootMargin: '200px 0px' });
  posterObserver.observe(video);

  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  let arrival = document.querySelector('.home-shell')?.getAnimations?.().find(item => item.animationName === 'home-arrive');
  let visible = false;
  let blocked = false;
  let pendingPlay = false;
  let request = 0;

  video.muted = true;

  // 请求序号使较晚完成的播放请求不能推翻离屏、后台或减少动态效果状态。
  function pause() {
    request++;
    pendingPlay = false;
    video.pause();
  }

  // 自动播放被拒后保留原生控件，不随滚动反复重试。
  async function play() {
    if (pendingPlay || !video.paused) return;
    const currentRequest = ++request;
    pendingPlay = true;
    try {
      await video.play();
      if (currentRequest !== request) {
        if (!visible || document.hidden || reducedMotion.matches) video.pause();
        return;
      }
      pendingPlay = false;
    } catch {
      if (currentRequest !== request) return;
      pendingPlay = false;
      blocked = true;
      video.controls = true;
      video.pause();
    }
  }

  // 只在前台可见时自动播放；兜底状态交给原生控件，不干扰用户主动播放。
  function syncPlayback() {
    video.controls = reducedMotion.matches || blocked;
    if (!visible || document.hidden) pause();
    else if (!arrival && !reducedMotion.matches && !blocked) play();
  }

  // 仅自动播放等待揭幕。用户跳过动画时立即按最新可见性决定是否播放。
  function finishArrival() {
    arrival = null;
    syncPlayback();
  }
  arrival?.addEventListener('finish', finishArrival);
  arrival?.addEventListener('cancel', finishArrival);
  video.addEventListener('play', () => {
    if (!visible || document.hidden) pause();
  });
  document.addEventListener('visibilitychange', syncPlayback);
  reducedMotion.addEventListener('change', () => {
    if (reducedMotion.matches) pause();
    syncPlayback();
  });
  const observer = new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    syncPlayback();
  });
  observer.observe(video);
  syncPlayback();
})();
