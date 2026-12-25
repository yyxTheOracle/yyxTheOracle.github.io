(() => {
  'use strict';

  // 先恢复首页共用的偏好，后续标题和视频脚本直接读取开关的选中状态。
  const control = document.querySelector('#home-motion');
  if (control) {
    try { control.checked = localStorage.getItem('victor-home-motion') !== 'off'; } catch {}
    control.addEventListener('change', () => {
      try { localStorage.setItem('victor-home-motion', control.checked ? 'on' : 'off'); } catch {}
    });
  }
  const canvas = document.querySelector('.ocean-scene');
  const ctx = canvas.getContext('2d');
  if (!ctx || !('IntersectionObserver' in window)) return;

  const motion = matchMedia('(prefers-reduced-motion: no-preference)');
  // 轮廓朝左。身体与尾鳍在尾柄处连接，摆尾只改变尾鳍的投影长度。
  const body = new Path2D('M-12 0 Q-8 -4 -3 -4 L1 -6 L3 -3 Q6 -2 9 -1 L9 1 Q5 2 3 3 L0 5 L0 3 Q-7 5 -12 0Z');
  const tail = new Path2D('M0 -1 L7 -5 Q4 0 7 5 L0 1Z');
  // 按前后两层编队，远处的鱼更小、游速更慢。固定初始位置，刷新或切换主题不重排。
  const school = [
    [0, 0], [36, -17], [48, 12], [86, -30], [82, 4], [97, 31],
    [130, -14], [138, 20], [165, 3], [196, -23], [209, 16], [244, 4],
  ];
  let width, height;
  let visible = false;
  let frame, lastTime, seconds = 0;

  // 两组鱼沿缓弧穿过画面，进入正文一侧前淡出，避免压到大标题。
  function drawSchool(depth, start) {
    const size = Math.min(1, width / 650) * depth;
    const span = width + 260 * size;
    const lead = width - (seconds * 19 * depth + width * start) % span;
    ctx.fillStyle = '#001b32';
    school.forEach(([dx, dy], i) => {
      const x = lead + dx * size;
      if (x < -20 || x > width + 20) return;
      const phase = i * 3.7 + seconds * 1.2;
      const y = height * (depth === 1 ? .35 : .67) + dy * size + Math.sin(x / 110) * 14 + Math.cos(phase) * 3;
      const scale = size * (.66 + (i * 7 % 5) * .09);
      ctx.save();
      ctx.globalAlpha = depth * Math.min(.76, Math.max(0, x / width * 4 - .35));
      ctx.translate(x, y);
      ctx.rotate(.13 * Math.cos(x / 110) + .06 * Math.sin(phase));
      ctx.scale(scale, scale);
      ctx.fill(body);
      ctx.translate(9, 0);
      ctx.scale(.78 + .22 * Math.sin(phase * 5), 1);
      ctx.fill(tail);
      ctx.restore();
    });
  }

  // 小气泡从礁石和圆窗两侧上浮。半径越大上升越快，亮弧只画在朝向水面的一侧。
  function drawScene() {
    ctx.clearRect(0, 0, width, height);
    drawSchool(.58, .42);
    drawSchool(1, .74);
    for (let i = 0; i < 36; i++) {
      const r = 1 + (i * 7 % 13) ** 2 / 30;
      const y = height - (i * 137 + seconds * (12 + r * 4)) % (height + 16);
      const x = width * (.15 + (i * 37 % 83) / 100) + Math.sin(i + seconds + y / 60) * r;
      ctx.globalAlpha = Math.min(.55, (height - y) / 80) * (r < 3 ? .6 : 1);
      ctx.strokeStyle = '#aff9ff99';
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = '#fff';
      ctx.beginPath();
      ctx.arc(x, y, r * .68, 3.8, 4.95);
      ctx.stroke();
    }
  }

  // 限制为约 30 帧。恢复播放时从暂停点继续，不追赶后台错过的时间。
  function animate(now) {
    if (now - lastTime >= 32) {
      seconds += Math.min(now - lastTime, 100) / 1000;
      lastTime = now;
      drawScene();
    }
    frame = requestAnimationFrame(animate);
  }

  // 海面光束和画布共用运行状态。停帧时保留静态的鱼群和气泡。
  function syncPlayback() {
    cancelAnimationFrame(frame);
    const running = visible && !document.hidden && motion.matches && control?.checked !== false;
    canvas.classList.toggle('is-running', running);
    if (running) {
      lastTime = performance.now();
      frame = requestAnimationFrame(animate);
    }
  }

  control?.addEventListener('change', syncPlayback);
  new ResizeObserver(() => {
    // 仅绘制右侧水域，限制像素密度，避免高分屏为远处的小鱼创建整屏画布。
    const ratio = Math.min(devicePixelRatio, 1.5);
    width = canvas.clientWidth;
    height = canvas.clientHeight;
    canvas.width = Math.round(width * ratio);
    canvas.height = Math.round(height * ratio);
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    drawScene();
  }).observe(canvas);
  canvas.addEventListener('home-visibility', event => {
    visible = event.detail;
    syncPlayback();
  });
  motion.addEventListener('change', syncPlayback);
  document.addEventListener('visibilitychange', syncPlayback);
})();
