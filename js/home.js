(() => {
  'use strict';

  const header = document.querySelector('.site-header');

  // 等海景、标题和视频注册完监听器，再按页头以下的实际可视区统一判断播放状态。
  function observeHomeMotion() {
    const targets = document.querySelectorAll('.ocean-scene, #hero-word, #project-demo');
    if (!targets.length || !('IntersectionObserver' in window)) return;
    let observer, inset;

    // 页头换行时原有观察范围会失效。只有高度变化才重建，丢弃旧范围延迟到达的回调。
    function syncViewport() {
      const height = header?.offsetHeight || 0;
      if (height === inset) return;
      inset = height;
      observer?.disconnect();
      observer = new IntersectionObserver((entries, source) => {
        if (source !== observer) return;
        // 直达精选时同一批里可能有初始位置和锚点位置，只处理每个元素的最后状态。
        for (const target of targets) {
          const entry = entries.findLast(item => item.target === target);
          if (entry) target.dispatchEvent(new CustomEvent('home-visibility', { detail: entry.isIntersecting }));
        }
      }, { rootMargin: `-${height}px 0px 0px` });
      targets.forEach(target => observer.observe(target));
    }
    syncViewport();
    if (header && 'ResizeObserver' in window) new ResizeObserver(syncViewport).observe(header);
    else window.addEventListener('resize', syncViewport);
  }
  document.addEventListener('DOMContentLoaded', observeHomeMotion, { once: true });

  const rail = document.querySelector('.year-rail,.archive-years');
  if (!rail?.querySelector('a')) return;
  const archive = rail.closest('.archive-index');
  const narrow = matchMedia(archive ? '(max-width:700px)' : '(max-width:800px)');
  const targets = [...rail.querySelectorAll('a')].map(link => ({
    link, section: document.getElementById(link.hash.slice(1)),
  }));
  let active;
  let frame;

  // 手机横排与桌面矮窗口的年份栏只在自身内部滚动，不移动页面或抢走键盘焦点。
  function revealArchiveYear() {
    if (rail.contains(document.activeElement)) return;
    if (narrow.matches && rail.scrollWidth > rail.clientWidth) {
      const right = active.offsetLeft + active.offsetWidth;
      if (active.offsetLeft < rail.scrollLeft) rail.scrollLeft = active.offsetLeft;
      else if (right > rail.scrollLeft + rail.clientWidth) rail.scrollLeft = right - rail.clientWidth;
    } else if (!narrow.matches && rail.scrollHeight > rail.clientHeight) {
      const bottom = active.offsetTop + active.offsetHeight;
      if (active.offsetTop < rail.scrollTop) rail.scrollTop = active.offsetTop;
      else if (bottom > rail.scrollTop + rail.clientHeight) rail.scrollTop = bottom - rail.clientHeight;
    }
  }

  // 只有横排年份栏会遮住正文，首页和归档各自沿用对应的布局断点。
  function syncYear() {
    frame = null;
    const top = header.offsetHeight + (narrow.matches ? rail.offsetHeight : 0);
    let next = targets[0];
    // 到达页底后，最后几个年份可能共用一个滚动位置，优先保留选中的可见年份。
    if (window.scrollY + window.innerHeight >= document.documentElement.scrollHeight - 2) {
      next = targets.find(({ link, section }) =>
        link.hash === location.hash && section.getBoundingClientRect().top >= top
      ) || targets[targets.length - 1];
    } else {
      for (const target of targets) {
        if (target.section.getBoundingClientRect().top > top + 88) break;
        next = target;
      }
    }
    if (active !== next.link) {
      active?.removeAttribute('aria-current');
      active = next.link;
      active.setAttribute('aria-current', 'location');
    }
    // 页脚进入矮窗口时压缩年份栏的可用高度，避免整栏被顶进页眉下方。
    if (archive && !narrow.matches) {
      const bottom = Math.min(window.innerHeight, archive.getBoundingClientRect().bottom);
      rail.style.setProperty('--archive-bottom', Math.floor(bottom) + 'px');
    }
    if (archive) revealArchiveYear();
  }

  // 合并同一帧的滚动、尺寸变化和历史导航，不打断浏览器的原生锚点滚动。
  function scheduleYear() {
    if (!frame) frame = requestAnimationFrame(syncYear);
  }
  window.addEventListener('scroll', scheduleYear, { passive: true });
  window.addEventListener('resize', scheduleYear);
  window.addEventListener('hashchange', scheduleYear);
  new ResizeObserver(scheduleYear).observe(rail.closest('.home-shell,.archive-index'));
  syncYear();
})();
