(() => {
  'use strict';

  const root = document.documentElement;
  const header = document.querySelector('.site-header');
  const restoringHistory = performance.getEntriesByType?.('navigation')[0]?.type === 'back_forward';

  // 只在本次原生锚点导航开始时启用平滑滚动，保留浏览器管理的历史、焦点与修饰键行为。
  document.addEventListener('click', (event) => {
    if (event.defaultPrevented || event.button || event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return;
    const link = event.target.closest?.('a[href]');
    if (!link?.hash || link.target || link.hasAttribute('download')) return;
    if (link.origin !== location.origin || link.pathname !== location.pathname || link.search !== location.search) return;
    if (tocLinks.length) {
      // 旧浏览器没有逐条历史记录的访问接口，只在离开章节时给当前记录附上阅读点。
      if (!window.navigation?.currentEntry && location.hash && location.hash !== link.hash) {
        history.replaceState({ ...history.state, victorReading: readingPoint() }, '');
      }
      pinHeading(link.hash);
    }
    root.classList.add('anchor-jump');
    requestAnimationFrame(() => root.classList.remove('anchor-jump'));
  });

  // 窄屏换行和浏览器缩放会改变导航高度，锚点与目录共用实际尺寸。
  function updateHeaderHeight() {
    root.style.setProperty('--header-height', `${header.getBoundingClientRect().height}px`);
  }
  if (header) {
    updateHeaderHeight();
    if ('ResizeObserver' in window) new ResizeObserver(updateHeaderHeight).observe(header);
    else window.addEventListener('resize', updateHeaderHeight);
  }

  // 底色跟随链接的实际点击范围，手机横排和桌面居中导航共用同一套定位。
  const nav = header?.querySelector('.site-nav');
  if (nav) {
    function markNav(link) {
      if (link) {
        const { offsetLeft, offsetWidth } = link;
        nav.style.setProperty('--nav-x', offsetLeft + 'px');
        nav.style.setProperty('--nav-width', offsetWidth + 'px');
      }
      nav.style.setProperty('--nav-active', link ? 1 : 0);
    }
    // 离开导航时优先保留键盘焦点，文章页没有选中项则淡出底色。
    function restoreNav() {
      markNav(nav.querySelector('a:focus') || nav.querySelector('a[aria-current]'));
    }
    nav.querySelectorAll('a').forEach(link => {
      link.addEventListener('pointerenter', event => {
        if (event.pointerType !== 'touch') markNav(link);
      });
      link.addEventListener('focus', () => markNav(link));
      link.addEventListener('blur', restoreNav);
    });
    nav.addEventListener('pointerleave', restoreNav);
    window.addEventListener('resize', restoreNav);
    restoreNav();
  }

  const systemTheme = window.matchMedia('(prefers-color-scheme: dark)');
  const themeOptions = [...document.querySelectorAll('input[name="theme-mode"]')];
  const diagrams = [...document.querySelectorAll('.mermaid')].map((element) => {
    // 构建时的占位文案不属于 Mermaid 源码；未收录尺寸的图仍读取原始元素。
    const source = (element.querySelector('.mermaid-source') || element).cloneNode(true);
    source.querySelectorAll('br').forEach((br) => br.replaceWith('<br/>'));
    return { element, source: source.textContent };
  });
  let themeMode = 'dark';
  let mermaidLoader;
  let diagramQueue = Promise.resolve();
  let diagramRevision = 0;

  // 禁用存储的浏览器仍可在当前页面切换主题。
  try {
    const saved = localStorage.getItem('victor-theme');
    if (['system', 'light', 'dark'].includes(saved)) themeMode = saved;
  } catch {}

  // 只在含图表的页面加载 Mermaid，失败时保留可读的原始图表内容。
  function loadMermaid() {
    if (window.mermaid) return Promise.resolve(window.mermaid);
    if (!mermaidLoader) {
      mermaidLoader = new Promise((resolve, reject) => {
        const script = document.createElement('script');
        script.src = 'https://unpkg.com/mermaid@10.6.1/dist/mermaid.min.js';
        script.onload = () => {
          if (window.mermaid) {
            window.mermaid.initialize({ startOnLoad: false });
            resolve(window.mermaid);
          } else reject(new Error('Mermaid unavailable'));
        };
        script.onerror = () => {
          script.remove();
          reject(new Error('Mermaid unavailable'));
        };
        document.head.append(script);
      }).catch((error) => {
        mermaidLoader = undefined;
        throw error;
      });
    }
    return mermaidLoader;
  }

  // 串行绘图并丢弃过时结果，快速切换主题时不会被旧的异步结果覆盖。
  function renderDiagrams() {
    if (!diagrams.length) return;
    const revision = ++diagramRevision;
    diagramQueue = diagramQueue.then(async () => {
      if (revision !== diagramRevision) return;
      const mermaid = await loadMermaid();
      if (revision !== diagramRevision) return;
      mermaid.initialize({
        startOnLoad: false,
        securityLevel: 'strict',
        theme: root.dataset.theme === 'dark' ? 'dark' : 'default',
      });
      for (const [index, diagram] of diagrams.entries()) {
        if (revision !== diagramRevision) return;
        try {
          const { svg, bindFunctions } = await mermaid.render(`diagram-${revision}-${index}`, diagram.source);
          if (revision !== diagramRevision) return;
          diagram.element.innerHTML = svg;
          diagram.element.removeAttribute('data-render-error');
          if (bindFunctions) bindFunctions(diagram.element);
        } catch {
          if (revision !== diagramRevision) return;
          diagram.element.textContent = diagram.source;
          diagram.element.dataset.renderError = '图表暂时无法显示，以下为原始内容';
        }
      }
    }).catch(() => {
      if (revision !== diagramRevision) return;
      diagrams.forEach(({ element, source }) => {
        // CDN 不可用时撤掉占位，恢复源码，避免留下永远加载中的空框。
        if (!element.querySelector('svg')) element.textContent = source;
        element.dataset.renderError = '图表加载失败，以下为原始内容';
      });
    });
  }

  // 两种偏好可能显示同一种配色，此时只移动选中滑块。
  function resolvedTheme() {
    return themeMode === 'system' ? (systemTheme.matches ? 'dark' : 'light') : themeMode;
  }

  // data-theme 保存实际配色；system 偏好继续跟随系统变化。
  function applyTheme() {
    const theme = resolvedTheme();
    const changed = root.dataset.theme !== theme;
    root.dataset.theme = theme;
    root.style.colorScheme = theme;
    themeOptions.forEach((option) => { option.checked = option.value === themeMode; });
    if (changed) renderDiagrams();
  }

  applyTheme();
  if (!diagramRevision) renderDiagrams();
  let themeTransition;
  themeOptions.forEach((option) => option.addEventListener('change', () => {
    if (!option.checked) return;
    themeMode = option.value;
    try { localStorage.setItem('victor-theme', themeMode); } catch {}
    // 只有主动切换才从图标中心展开新配色，首次加载和系统自动变色不播放全屏动画。
    if (!document.startViewTransition || root.dataset.theme === resolvedTheme() ||
        window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      applyTheme();
      return;
    }
    const { left, top, width, height } = option.closest('label').getBoundingClientRect();
    root.style.setProperty('--theme-origin', `${left + width / 2}px ${top + height / 2}px`);
    root.classList.add('switching-theme');
    const current = document.startViewTransition(applyTheme);
    themeTransition = current;
    current.finished.finally(() => {
      // 快速连点会跳过前一次动画，旧动画结束时不能清掉新动画的圆心。
      if (current !== themeTransition) return;
      root.classList.remove('switching-theme');
      root.style.removeProperty('--theme-origin');
      themeTransition = null;
    });
  }));
  systemTheme.addEventListener('change', () => {
    if (themeMode === 'system') applyTheme();
  });

  // 揭幕期间先接收首页共享的可见性，避免错过标题首次进入视口的通知。
  function initHeroWordFlip() {
    const word = document.querySelector('#hero-word');
    if (!word || !('IntersectionObserver' in window)) return;
    const current = word.querySelector('.hero-word-current');
    const next = word.querySelector('.hero-word-next');
    const words = word.dataset.words.split(',');
    const motionControl = document.querySelector('#home-motion');
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
    let visible = false;
    let revealed = false;
    let index = 0;
    let timer;

    // 每次恢复都先完整停留 1.2 秒，避免回到页面时立即翻字。
    function scheduleFlip() {
      clearTimeout(timer);
      word.classList.remove('is-flipping');
      if (revealed && visible && !document.hidden && !reducedMotion.matches && motionControl?.checked !== false) {
        timer = setTimeout(flip, 1200);
      }
    }

    // CSS 完成一次 400ms 翻转后，再把新词变为静态层，下一轮只更新隐藏层。
    function flip() {
      next.textContent = words[(index + 1) % words.length];
      word.classList.add('is-flipping');
      timer = setTimeout(() => {
        index = (index + 1) % words.length;
        current.textContent = words[index];
        scheduleFlip();
      }, 400);
    }

    word.addEventListener('home-visibility', event => {
      visible = event.detail;
      scheduleFlip();
    });
    motionControl?.addEventListener('change', scheduleFlip);
    document.addEventListener('visibilitychange', scheduleFlip);
    reducedMotion.addEventListener('change', scheduleFlip);

    // 无论揭幕自然结束还是被跳过，都从当前可见范围决定是否开始计时。
    return () => {
      revealed = true;
      scheduleFlip();
    };
  }
  // 等首页完全露出后再开始标题的首次停留，脚本加载较晚时直接进入阅读状态。
  function initHomeCover() {
    const revealTitle = initHeroWordFlip();
    const cover = document.querySelector('#home-cover:not([hidden])');
    if (!cover) return revealTitle?.();
    const arrival = document.querySelector('.home-shell').getAnimations?.().find(item => item.animationName === 'home-arrive');
    const listeners = new AbortController();
    const { signal } = listeners;

    // 移除封面会同时解除首页入场样式。点击、滚动和键盘操作都可提前结束。
    function finishCover() {
      listeners.abort();
      cover.remove();
      revealTitle?.();
    }
    if (!arrival) return finishCover();
    arrival.addEventListener('finish', finishCover, { signal });
    arrival.addEventListener('cancel', finishCover, { signal });
    for (const event of ['pointerdown', 'wheel', 'keydown', 'pagehide']) {
      window.addEventListener(event, finishCover, { signal, passive: true });
    }
  }
  initHomeCover();

  const dialog = document.querySelector('#search-dialog');
  const searchInput = document.querySelector('#site-search');
  const results = document.querySelector('#search-results');
  let indexPromise;
  let searchRevision = 0;
  let searchTrigger;

  // 搜索文件也按外部输入处理：过滤异常记录和站外/脚本 URL。
  async function loadSearchIndex() {
    if (!indexPromise) {
      indexPromise = fetch('/search-index.json').then(async (response) => {
        if (!response.ok) throw new Error('Search unavailable');
        const data = await response.json();
        if (!Array.isArray(data)) throw new Error('Invalid search index');
        return data.filter((item) => {
          if (!item || !['title', 'heading', 'url', 'text'].every((key) => typeof item[key] === 'string')) return false;
          try {
            const url = new URL(item.url, location.href);
            return url.origin === location.origin && ['http:', 'https:'].includes(url.protocol);
          } catch { return false; }
        });
      }).catch((error) => {
        indexPromise = undefined;
        throw error;
      });
    }
    return indexPromise;
  }

  // 只创建文本节点和 mark，正文里的 HTML 不会成为搜索结果中的可执行内容。
  function appendHighlighted(element, text, terms) {
    const escaped = terms.map((term) => term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
    const pattern = new RegExp(escaped.join('|'), 'gi');
    let offset = 0;
    for (const match of text.matchAll(pattern)) {
      element.append(document.createTextNode(text.slice(offset, match.index)));
      const mark = document.createElement('mark');
      mark.textContent = match[0];
      element.append(mark);
      offset = match.index + match[0].length;
    }
    element.append(document.createTextNode(text.slice(offset)));
  }

  // 英文优先整词、词首、词中。保留最佳位置，让排序和原文摘录指向同一次匹配。
  function findSearchTerm(text, term) {
    const first = text.indexOf(term);
    if (first < 0) return null;
    if (!/^[a-z0-9]+$/.test(term)) return { start: first, end: first + term.length, penalty: 0 };

    let best;
    for (let start = first; start >= 0; start = text.indexOf(term, start + term.length)) {
      const end = start + term.length;
      const inside = /[a-z0-9]/.test(text[start - 1] || '');
      const penalty = inside ? 2 : /[a-z0-9]/.test(text[end] || '') ? 1 : 0;
      if (!best || penalty < best.penalty) best = { start, end, penalty };
      if (!penalty) break;
    }
    return best;
  }

  // 从命中处向两侧找自然断句，保留关键词内部的标点和边界处的完整变量名。
  function excerpt(text, hit) {
    const left = text.slice(0, hit.start);
    const right = text.slice(hit.start);
    // 流程图和时序图的索引包含绘图语法，命中标签时仅展示读者在图上看到的文字。
    const node = left.lastIndexOf('["');
    const closing = right.indexOf('"]');
    if (node >= 0 && hit.start - node < 28 && !left.slice(node).includes('"]') && closing >= hit.end - hit.start) {
      return text.slice(node + 2, hit.start + closing);
    }
    if (/\bparticipant \S+ as $/.test(left)) return right.split(' participant ', 1)[0].slice(0, Math.max(48, hit.end - hit.start));

    const boundary = Math.max(left.lastIndexOf('。'), left.lastIndexOf('！'), left.lastIndexOf('？')) + 1;
    let start = Math.max(boundary, hit.start - 20);
    // 避免摘录从上一张图的半句图注开始。
    const captionEnd = left.lastIndexOf('」');
    if (start > boundary && captionEnd >= start) {
      const space = left.indexOf(' ', captionEnd);
      if (space > 0 && space < hit.start - 1) start = space + 1;
    }
    if (start > boundary && left.lastIndexOf('（') >= start) start = left.lastIndexOf('（');
    const after = text.slice(hit.end, hit.end + 48);
    const stop = after.search(/[。！？；;]/);
    const comma = after.indexOf('，');
    let end = hit.end + after.length;
    if (stop >= 0) end = hit.end + stop + 1;
    else if (comma >= 8) end = hit.end + comma;
    while (start > 0 && /[a-z0-9_]/i.test(text[start - 1]) && /[a-z0-9_]/i.test(text[start])) start--;
    while (end < text.length && /[a-z0-9_]/i.test(text[end - 1]) && /[a-z0-9_]/i.test(text[end])) end++;
    return `${start > boundary ? '…' : ''}${text.slice(start, end).trim()}${end < text.length && stop < 0 ? '…' : ''}`;
  }

  // 每篇文章的首条索引是标题和引言。标题命中时，不把无关章节也列作匹配。
  function groupSearchResults(index, terms) {
    const groups = new Map();
    for (const item of index) {
      const title = item.title.toLowerCase();
      const heading = item.heading.toLowerCase();
      const body = heading + ' ' + item.text.toLowerCase();
      const titleHit = terms.every(term => title.includes(term));
      const searchable = item.heading && titleHit ? body : title + ' ' + body;
      const hits = terms.map(term => findSearchTerm(searchable, term));
      if (hits.includes(null)) continue;

      const articleUrl = item.url.split('#')[0];
      const penalty = hits.reduce((sum, hit) => sum + hit.penalty, 0);
      const rank = !item.heading && titleHit ? 0 : terms.every(term => heading.includes(term)) ? 1 : 2;
      if (!groups.has(articleUrl)) groups.set(articleUrl, []);
      groups.get(articleUrl).push({ item, penalty, rank });
    }
    // 匹配程度相同时依次优先文章标题、章节名、正文，最后保留原有顺序。
    const compare = (a, b) => a.penalty - b.penalty || a.rank - b.rank;
    const articles = [...groups.values()];
    for (const group of articles) group.sort(compare);
    return articles.sort((a, b) => compare(a[0], b[0]));
  }

  // 每条原文都指向所在章节。仅文章标题匹配时，不附加无关摘要。
  function renderSearchSnippet(item, terms) {
    const heading = item.heading.toLowerCase();
    const body = item.text.toLowerCase();
    // 多词搜索先摘录标题和章节名里没出现的词，避免两处都只显示同一个词。
    const title = item.title.toLowerCase();
    const missing = terms.filter(term => !heading.includes(term) && !title.includes(term));
    const hits = (missing.length ? missing : terms).map(term => findSearchTerm(body, term)).filter(Boolean);
    if (!hits.length && !terms.some(term => heading.includes(term))) return null;
    const showHeading = !hits.length || terms.every(term => heading.includes(term));
    const link = document.createElement('a');
    link.className = 'search-snippet';
    link.href = item.url;
    link.title = item.heading || '文章开头';
    const line = document.createElement('span');
    const [hit] = hits.sort((a, b) => a.penalty - b.penalty || a.start - b.start);
    appendHighlighted(line, showHeading ? item.heading : excerpt(item.text, hit), terms);
    link.append(line);
    if (item.heading && !showHeading) {
      const label = document.createElement('small');
      appendHighlighted(label, item.heading, terms);
      link.append(label);
    }
    return link;
  }

  // 每篇只显示一次标题，三条以内直接展示，更多时先给出最相关的两条原文。
  function renderSearchResult(group, terms) {
    const { item } = group[0];
    const result = document.createElement('li');
    const link = document.createElement('a');
    link.className = 'search-result-link';
    link.href = item.url;
    appendHighlighted(link, item.title, terms);
    result.append(link);
    const snippets = group.map(hit => renderSearchSnippet(hit.item, terms)).filter(Boolean);
    if (snippets.length <= 3) {
      result.append(...snippets);
    } else {
      result.append(...snippets.slice(0, 2));
      const details = document.createElement('details');
      const summary = document.createElement('summary');
      const more = `查看其余 ${snippets.length - 2} 个章节`;
      summary.textContent = more;
      details.addEventListener('toggle', () => {
        summary.textContent = details.open ? '收起其他章节' : more;
      });
      details.append(summary, ...snippets.slice(2));
      result.append(details);
    }
    return result;
  }

  // 每次输入使用独立序号，较慢的索引请求不会把旧查询写回界面。
  async function search() {
    const revision = ++searchRevision;
    results.scrollTop = 0;
    const terms = [...new Set(searchInput.value.trim().toLowerCase().split(/\s+/).filter(Boolean))];
    if (!terms.length) {
      results.textContent = '输入关键词，搜索文章标题、章节和正文。';
      return;
    }
    results.textContent = '正在搜索…';
    try {
      const index = await loadSearchIndex();
      if (revision !== searchRevision) return;
      const articles = groupSearchResults(index, terms);
      results.replaceChildren();
      const summary = document.createElement('p');
      summary.className = 'search-summary';
      summary.textContent = articles.length ? `找到 ${articles.length} 篇文章` : '没有找到匹配内容，试试更短的关键词。';
      results.append(summary);
      if (!articles.length) return;
      const hint = document.createElement('span');
      hint.textContent = '↑ ↓ 选择　Enter 打开';
      summary.append(hint);
      const list = document.createElement('ul');
      list.className = 'search-result-list';
      for (const group of articles) list.append(renderSearchResult(group, terms));
      results.append(list);
    } catch {
      if (revision === searchRevision) results.textContent = '暂时无法加载搜索内容，请检查网络后重新输入。';
    }
  }

  // 点击原生 dialog 外部遮罩时关闭弹窗；从内部拖选到遮罩松手时保持打开。
  function bindDialogBackdropClose(dialogElement) {
    let pressedInside = false;
    const isBackdropEvent = (event) => {
      if (event.target !== dialogElement) return false;
      const bounds = dialogElement.getBoundingClientRect();
      return event.clientX < bounds.left || event.clientX > bounds.right ||
        event.clientY < bounds.top || event.clientY > bounds.bottom;
    };
    dialogElement.addEventListener('pointerdown', (event) => {
      pressedInside = !isBackdropEvent(event);
    });
    dialogElement.addEventListener('click', (event) => {
      const shouldClose = !pressedInside && isBackdropEvent(event);
      pressedInside = false;
      if (shouldClose) dialogElement.close();
    });
    dialogElement.addEventListener('close', () => { pressedInside = false; });
  }

  // 快捷键也能从看图或目录进入搜索。先退出旧弹窗，再记住正文里的焦点。
  function openSearch(trigger) {
    if (dialog.open) return;
    document.querySelector('#media-viewer[open], #mobile-toc-dialog[open]')?.close();
    searchTrigger = trigger || document.activeElement;
    dialog.showModal();
    searchInput.focus({ preventScroll: true });
    searchInput.select();
    search();
  }

  if (dialog && searchInput && results) {
    document.querySelectorAll('[data-open-search]').forEach((button) => {
      button.addEventListener('click', () => openSearch(button));
    });
    document.querySelectorAll('[data-close-search]').forEach((button) => {
      button.addEventListener('click', () => dialog.close());
    });
    bindDialogBackdropClose(dialog);
    // 取消搜索只还原焦点，不能把读者拉回已经滚出视口的触发按钮。
    dialog.addEventListener('close', () => {
      if (!dialog.open) searchTrigger?.focus({ preventScroll: true });
    });
    // 让浏览器处理原生锚点和历史。选中本篇章节后，键盘阅读也从目标标题继续。
    results.addEventListener('click', (event) => {
      const link = event.target.closest('a');
      if (!link || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      searchTrigger = null;
      dialog.close();
      if (!link.hash || link.pathname !== location.pathname || link.search !== location.search) return;
      const target = document.getElementById(headingId(link.hash));
      if (!target || !article?.contains(target)) return;
      if (!target.hasAttribute('tabindex')) target.tabIndex = -1;
      target.focus({ preventScroll: true });
    });
    searchInput.addEventListener('input', search);
    // 在可见链接间移动真实焦点，保留原生 Tab、展开和回车操作，不干扰输入法选词。
    dialog.addEventListener('keydown', (event) => {
      if (event.isComposing || event.keyCode === 229 || event.altKey || event.metaKey || event.ctrlKey || event.shiftKey) return;
      // 搜索框默认先清空文字。与关闭按钮保持一致，一次 Esc 退出并保留查询。
      if (event.key === 'Escape') {
        event.preventDefault();
        dialog.close();
        return;
      }
      if (event.target === searchInput && event.key === 'Enter') {
        event.preventDefault();
        results.querySelector('.search-result-link')?.click();
        return;
      }
      if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
      const links = [...results.querySelectorAll('li > a, details[open] a')];
      const current = links.indexOf(event.target);
      if (!links.length || (current === -1 && event.target !== searchInput)) return;
      event.preventDefault();
      const next = event.key === 'ArrowDown' ? current + 1 : current - 1;
      if (current === -1 && next < 0) links.at(-1).focus();
      else (links[next] || searchInput).focus();
    });
    document.addEventListener('keydown', (event) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        openSearch();
      }
    });
  }

  const article = document.querySelector('#article-content');
  const backTop = document.querySelector('.back-top');
  if (backTop && article) {
    let directionAnchor = 0;

    // 只计算正文：底部进入视口即读完，标题、相邻文章和评论不拉长进度。
    function updateBackTop() {
      const { top, height, bottom } = article.getBoundingClientRect();
      const viewport = window.innerHeight;
      const progress = height > viewport
        ? Math.max(0, Math.min(1, -top / (height - viewport)))
        : Number(bottom <= viewport);
      backTop.style.setProperty('--reading-progress', `${progress * 100}%`);
      header?.style.setProperty('--read', progress);
      backTop.setAttribute('aria-label', `回到顶部（已阅读 ${Math.round(progress * 100)}%）`);
      const y = window.scrollY;
      backTop.classList.toggle('is-visible', y > 130);
      // 累计移动够 8px 再判断方向，避免手指轻微回弹让窄屏按钮闪烁。
      if (Math.abs(y - directionAnchor) >= 8) {
        backTop.classList.toggle('is-scrolling-down', y > directionAnchor);
        directionAnchor = y;
      }
    }

    // 回到整页顶部；减少动态效果时直接定位。
    backTop.addEventListener('click', () => {
      window.scrollTo({ top: 0, behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' });
    });
    window.addEventListener('scroll', updateBackTop, { passive: true });
    window.addEventListener('resize', updateBackTop);
    // 图片、图表和代码折叠改变正文高度时，静止中的进度环也要同步。
    if ('ResizeObserver' in window) new ResizeObserver(updateBackTop).observe(article);
    updateBackTop();
  }
  const tocLinks = [...document.querySelectorAll('.toc-link')];
  const headings = article ? [...article.querySelectorAll('h1[id], h2[id], h3[id], h4[id], h5[id], h6[id]')] : [];
  const tocDialog = document.querySelector('#mobile-toc-dialog');
  const tocNav = document.querySelector('.desktop-toc nav');
  let currentHeadingId;
  let pinnedHeadingId;

  // 目录链接与地址栏使用相同的解码规则，兼容中文标题。
  function headingId(hash) {
    try { return decodeURIComponent(hash.slice(1)); } catch { return hash.slice(1); }
  }

  // 高亮包含链接自身的上下留白，换行时随整行增高。只滚动目录，不连带移动正文。
  function revealTocLink(link, container) {
    if (!link || !container) return;
    const bounds = container.getBoundingClientRect();
    if (!bounds.height) return;
    const item = link.getBoundingClientRect();
    const list = link.closest('.toc');
    if (list) {
      list.style.setProperty('--marker-top', `${item.top - list.getBoundingClientRect().top}px`);
      list.style.setProperty('--marker-height', `${item.height}px`);
    }
    const pad = list ? Math.min(44, bounds.height * .17) : 8;
    if (item.top < bounds.top + pad) container.scrollTop += item.top - bounds.top - pad;
    else if (item.bottom > bounds.bottom - pad) container.scrollTop += item.bottom - bounds.bottom + pad;
  }

  // 桌面和手机目录共用当前章节，只在章节变化时更新高亮和目录位置。
  function setCurrentHeading(id) {
    if (currentHeadingId === id) return;
    currentHeadingId = id;
    tocLinks.forEach((link) => {
      if (headingId(link.hash) === id) link.setAttribute('aria-current', 'location');
      else link.removeAttribute('aria-current');
    });
    const current = document.querySelector('.desktop-toc .toc-link[aria-current]');
    if (current) revealTocLink(current, tocNav || current.closest('.desktop-toc'));
  }

  // 只有主动点击章节链接或首次打开深链接才锁定目标，避免平滑滚动途中逐节闪动。
  function pinHeading(hash) {
    const id = headingId(hash);
    pinnedHeadingId = headings.find(heading => heading.id === id)?.id;
    if (pinnedHeadingId) setCurrentHeading(pinnedHeadingId);
  }

  // 点击目录时高亮会提前切换，阅读位置应始终按正文中实际经过的标题计算。
  function readingHeading() {
    const edge = header ? header.getBoundingClientRect().height + 72 : 120;
    let current;
    for (const heading of headings) {
      if (heading.getBoundingClientRect().top > edge) break;
      current = heading;
    }
    return current;
  }

  // 页头可能在一行和两行之间切换，以它的下沿为基准。首节之前按页面顶部计算。
  function readingOffset(heading) {
    return heading ? heading.getBoundingClientRect().top - (header?.getBoundingClientRect().height || 0) : -window.scrollY;
  }

  // 记住章节和偏移量，避免前面的图表或代码改变高度时偏离原段落。
  function readingPoint() {
    const heading = readingHeading();
    return { id: heading?.id, offset: readingOffset(heading) };
  }

  if (tocNav) {
    // 只在上下还有目录项时淡出边缘，标题始终留在滚动区外。
    function updateTocEdges() {
      tocNav.classList.toggle('above', tocNav.scrollTop > 1);
      tocNav.classList.toggle('below', tocNav.scrollTop + tocNav.clientHeight < tocNav.scrollHeight - 1);
    }
    tocNav.addEventListener('scroll', updateTocEdges, { passive: true });
    if ('ResizeObserver' in window) {
      // 窗口缩放或字体加载引起换行时，重新测量标记位置。
      const observer = new ResizeObserver(() => {
        updateTocEdges();
        revealTocLink(tocNav.querySelector('[aria-current]'), tocNav);
      });
      observer.observe(tocNav);
      observer.observe(tocNav.querySelector('.toc'));
    }
  }

  if (headings.length && tocLinks.length) {
    // 图表预留空间的样式可能排在首个标题之前，不算开场段落。
    const opensWithHeading = article.querySelector(':scope > :not(style, script)') === headings[0];
    // 每帧最多计算一次；平滑滚动结束时即使没有新的交叉事件，也能准确选中章节。
    function updateCurrentHeading() {
      if (pinnedHeadingId) return;
      // 短文最后一节可能永远到不了顶部判定线。
      if (window.scrollY > 0 && article.getBoundingClientRect().bottom <= window.innerHeight + 1) {
        return setCurrentHeading(headings[headings.length - 1].id);
      }
      let current = readingHeading();
      // 直接以标题开篇时即可标记首节，另有开场段落时留空。
      if (!current && opensWithHeading && headings[0].getBoundingClientRect().top < window.innerHeight) current = headings[0];
      setCurrentHeading(current?.id);
    }
    let scheduled = false;
    // 合并同一帧内的滚动、尺寸变更和用户输入。
    function scheduleCurrentHeading() {
      if (scheduled) return;
      scheduled = true;
      requestAnimationFrame(() => {
        scheduled = false;
        updateCurrentHeading();
      });
    }
    // 手动滚动正文后恢复跟随，单独翻阅目录时保留原来的阅读位置。
    function releaseHeading(event) {
      if (!pinnedHeadingId || event.target.closest?.('.desktop-toc, dialog, .mobile-toc-trigger')) return;
      if (event.type === 'keydown' && ![' ', 'PageUp', 'PageDown', 'ArrowUp', 'ArrowDown', 'Home', 'End'].includes(event.key)) return;
      pinnedHeadingId = undefined;
      scheduleCurrentHeading();
    }
    for (const type of ['wheel', 'touchstart', 'pointerdown', 'keydown']) {
      window.addEventListener(type, releaseHeading, { passive: true });
    }
    backTop?.addEventListener('click', releaseHeading);
    window.addEventListener('scroll', scheduleCurrentHeading, { passive: true });
    // 宽度变化会让正文重新换行。切回双栏时收起手机目录，避免重复显示。
    let lastWidth = window.innerWidth;
    window.addEventListener('resize', () => {
      if (lastWidth !== window.innerWidth) pinnedHeadingId = undefined;
      lastWidth = window.innerWidth;
      if (tocDialog?.open && tocNav?.offsetWidth) tocDialog.close();
      scheduleCurrentHeading();
    });
    // 同一个锚点可以在历史中出现多次。只在同页跳转前记录，前进和后退也更新离开的位置。
    const positions = new WeakMap();
    const nav = window.navigation;
    nav?.addEventListener('navigate', event => {
      if (event.hashChange && nav.currentEntry) positions.set(nav.currentEntry, readingPoint());
    });

    // 浏览器有时只滚到地址里的旧标题。等原生滚动完成后再校正，不干预新链接和跨页返回。
    window.addEventListener('hashchange', () => {
      const point = nav?.currentEntry ? positions.get(nav.currentEntry) : history.state?.victorReading;
      if (!point && pinnedHeadingId === headingId(location.hash)) return;
      pinnedHeadingId = undefined;
      if (point) {
        if (!nav?.currentEntry) {
          const { victorReading, ...rest } = history.state;
          history.replaceState(rest, '');
        }
        const heading = point.id && document.getElementById(point.id);
        const delta = readingOffset(heading) - point.offset;
        if (Math.abs(delta) > 1) window.scrollTo({ top: window.scrollY + delta, behavior: 'instant' });
      }
      scheduleCurrentHeading();
    });
    if ('ResizeObserver' in window) new ResizeObserver(scheduleCurrentHeading).observe(article);
    if (!restoringHistory) pinHeading(location.hash);
    updateCurrentHeading();
  }
  tocLinks.forEach((link) => link.addEventListener('click', (event) => {
    if (event.button || event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return;
    const mobileToc = link.closest('details.mobile-toc');
    if (mobileToc) mobileToc.open = false;
    if (tocDialog?.open && tocDialog.contains(link)) tocDialog.close();
  }));

  const mobileToc = document.querySelector('.mobile-toc');
  const tocTrigger = document.querySelector('.mobile-toc-trigger');
  if (mobileToc && tocTrigger && typeof tocDialog?.showModal === 'function') {
    const nav = mobileToc.querySelector('nav');
    const summary = mobileToc.querySelector('summary');
    let openedFrom;
    // 复用页首目录节点；无 dialog 支持或 JS 未加载时仍可展开原生 details。
    tocDialog.append(nav);
    document.querySelector('.site-nav')?.append(tocTrigger);
    root.classList.add('mobile-toc-ready');
    summary.setAttribute('aria-haspopup', 'dialog');
    summary.setAttribute('aria-controls', tocDialog.id);

    // 在弹层可见后再定位当前项，确保长目录打开就能看到正在读的章节。
    function openToc(event) {
      event.preventDefault();
      openedFrom = event.currentTarget;
      tocDialog.showModal();
      root.classList.add('toc-open');
      const current = nav.querySelector('[aria-current="location"]');
      if (current) revealTocLink(current, nav);
    }
    summary.addEventListener('click', openToc);
    tocTrigger.addEventListener('click', openToc);
    tocDialog.querySelector('[data-close-toc]').addEventListener('click', () => tocDialog.close());
    bindDialogBackdropClose(tocDialog);
    // Esc、关闭按钮和选章都走同一清理，恢复焦点时不改变原来的滚动位置。
    tocDialog.addEventListener('close', () => {
      root.classList.remove('toc-open');
      if (!dialog?.open) openedFrom?.focus({ preventScroll: true });
    });
  }

  if (headings.length) {
    const status = document.createElement('span');
    status.className = 'sr-only';
    status.setAttribute('role', 'status');
    article.append(status);
    let highlighted;
    let highlightTimer;
    let statusTimer;

    // 只提示锚点指向的正文标题，不改变目录导航或浏览器自己的滚动位置。
    function highlightChapter() {
      let id;
      try { id = decodeURIComponent(location.hash.slice(1)); } catch { return; }
      highlighted?.classList.remove('is-chapter-target');
      clearTimeout(highlightTimer);
      highlighted = headings.find((heading) => heading.id === id);
      if (!highlighted) return;
      highlighted.classList.add('is-chapter-target');
      highlightTimer = setTimeout(() => highlighted?.classList.remove('is-chapter-target'), 2000);
    }
    window.addEventListener('hashchange', highlightChapter);
    tocLinks.forEach((link) => link.addEventListener('click', () => {
      if (link.hash === location.hash) highlightChapter();
    }));
    highlightChapter();

    headings.forEach((heading) => {
      const link = heading.querySelector('a.headerlink');
      if (!link) return;
      const label = `复制章节链接：${heading.textContent.trim()}`;
      link.setAttribute('aria-label', label);
      link.title = '复制本节链接';
      let feedbackTimer;
      let copying = false;

      // 提示不占正文空间；读屏提示和可见反馈使用同一份文案。
      function showLinkFeedback(message) {
        clearTimeout(feedbackTimer);
        clearTimeout(statusTimer);
        link.dataset.feedback = message;
        status.textContent = message;
        feedbackTimer = setTimeout(() => { delete link.dataset.feedback; }, 3000);
        // 共享读屏提示只由最后一次操作清理，避免旧章节提前清掉新反馈。
        statusTimer = setTimeout(() => { status.textContent = ''; }, 3000);
      }
      link.addEventListener('click', async (event) => {
        // 修饰键仍能打开原生章节链接，无剪贴板权限时也保留地址栏复制的退路。
        if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
        if (!navigator.clipboard?.writeText) {
          showLinkFeedback('请从地址栏复制本节链接');
          return;
        }
        event.preventDefault();
        if (copying) return;
        copying = true;
        try {
          await navigator.clipboard.writeText(link.href);
          showLinkFeedback('本节链接已复制');
        } catch {
          location.hash = link.hash;
          showLinkFeedback('复制失败，请从地址栏复制');
        } finally {
          copying = false;
        }
      });
    });
  }

  // Hexo 用 br 保存换行，克隆后转成文本，避免复制时把代码行粘在一起。
  function codeText(code) {
    const clone = code.cloneNode(true);
    clone.querySelectorAll('br').forEach((br) => br.replaceWith('\n'));
    return clone.textContent.replace(/\n$/, '');
  }

  const languageNames = {
    ts: 'TypeScript',
    typescript: 'TypeScript',
    tsx: 'TSX',
    js: 'JavaScript',
    javascript: 'JavaScript',
    jsx: 'JSX',
    py: 'Python',
    python: 'Python',
    html: 'HTML',
    css: 'CSS',
    scss: 'SCSS',
    less: 'Less',
    vue: 'Vue',
    json: 'JSON',
    yaml: 'YAML',
    yml: 'YAML',
    toml: 'TOML',
    xml: 'XML',
    sql: 'SQL',
    sh: 'Shell',
    bash: 'Bash',
    zsh: 'Zsh',
    shell: 'Shell',
    go: 'Go',
    golang: 'Go',
    rs: 'Rust',
    rust: 'Rust',
    java: 'Java',
    c: 'C',
    cpp: 'C++',
    'c++': 'C++',
    cs: 'C#',
    csharp: 'C#',
    'c#': 'C#',
    php: 'PHP',
    rb: 'Ruby',
    ruby: 'Ruby',
    swift: 'Swift',
    kt: 'Kotlin',
    kotlin: 'Kotlin',
    md: 'Markdown',
    markdown: 'Markdown',
    diff: 'Diff',
    dockerfile: 'Dockerfile',
    docker: 'Dockerfile',
    text: 'Text',
    plaintext: 'Text',
    txt: 'Text',
  };

  function formatLanguageName(rawName) {
    if (!rawName) return 'Text';
    const key = rawName.toLowerCase();
    if (languageNames[key]) return languageNames[key];
    return rawName.charAt(0).toUpperCase() + rawName.slice(1);
  }

  article?.querySelectorAll('figure.highlight').forEach((figure, index) => {
    const code = figure.querySelector('td.code');
    const table = figure.querySelector('table');
    if (!code || !table) return;
    const text = codeText(code);
    const lines = text.split('\n').length;
    const toolbar = document.createElement('div');
    toolbar.className = 'code-toolbar';
    const language = document.createElement('span');
    language.className = 'code-language';
    const rawLanguage = [...figure.classList].find((name) => name !== 'highlight');
    language.textContent = formatLanguageName(rawLanguage);
    const copy = document.createElement('button');
    copy.type = 'button';
    copy.className = 'code-copy';
    copy.textContent = '复制代码';
    copy.setAttribute('aria-live', 'polite');
    let copyFeedbackTimer;
    copy.addEventListener('click', async () => {
      // 等待剪贴板授权时忽略重复操作，不禁用按钮，以免键盘焦点丢失。
      if (copy.hasAttribute('aria-busy')) return;
      clearTimeout(copyFeedbackTimer);
      copy.setAttribute('aria-busy', 'true');
      delete copy.dataset.feedback;
      copy.textContent = '复制中…';
      try {
        await navigator.clipboard.writeText(text);
        copy.dataset.feedback = 'success';
        copy.textContent = '已复制';
      } catch {
        copy.dataset.feedback = 'error';
        copy.textContent = '复制失败，请手动选择代码';
      } finally {
        copy.removeAttribute('aria-busy');
        // 图标与读屏文案一起恢复，后一次复制会重新计时。
        copyFeedbackTimer = setTimeout(() => {
          delete copy.dataset.feedback;
          copy.textContent = '复制代码';
        }, 2500);
      }
    });
    toolbar.append(language, copy);
    const content = document.createElement('div');
    content.className = 'code-content';
    content.id = `code-content-${index}`;
    content.tabIndex = 0;
    content.setAttribute('role', 'region');
    content.setAttribute('aria-label', `${language.textContent} 代码内容`);
    table.replaceWith(content);
    content.append(table);
    figure.prepend(toolbar);
    if (lines > 16) {
      figure.classList.add('is-collapsed');
      const toggle = document.createElement('button');
      toggle.type = 'button';
      toggle.className = 'code-toggle';
      toggle.setAttribute('aria-controls', content.id);
      toggle.setAttribute('aria-expanded', 'false');
      toggle.textContent = `展开全部 ${lines} 行`;
      toggle.addEventListener('click', () => {
        const blockTop = figure.getBoundingClientRect().top;
        const collapsed = figure.classList.toggle('is-collapsed');
        toggle.setAttribute('aria-expanded', String(!collapsed));
        toggle.textContent = collapsed ? `展开全部 ${lines} 行` : '收起代码';
        // 从长代码末尾收起时回到代码块开头，避免落到后面不相关的正文。
        if (collapsed && blockTop < 0) figure.scrollIntoView({ behavior: 'instant', block: 'start' });
      });
      figure.append(toggle);
    }
  });

  article?.querySelectorAll(':scope > table').forEach((table, index) => {
    const group = document.createElement('div');
    group.className = 'article-table';
    const scroll = document.createElement('div');
    scroll.className = 'article-table-scroll';
    const hint = document.createElement('p');
    hint.className = 'article-table-hint';
    hint.id = `article-table-hint-${index}`;
    hint.textContent = '左右滑动查看完整表格';
    hint.hidden = true;
    table.replaceWith(group);
    scroll.append(table);
    group.append(hint, scroll);

    // 只有被裁切的表格需要提示和键盘停靠点，普通表格保持原来的阅读顺序。
    function updateTableOverflow() {
      const overflow = scroll.scrollWidth > scroll.clientWidth + 1;
      hint.hidden = !overflow;
      if (overflow) {
        scroll.tabIndex = 0;
        scroll.setAttribute('role', 'region');
        scroll.setAttribute('aria-label', table.caption?.textContent.trim() || '文章表格');
        scroll.setAttribute('aria-describedby', hint.id);
      } else {
        scroll.removeAttribute('tabindex');
        scroll.removeAttribute('role');
        scroll.removeAttribute('aria-label');
        scroll.removeAttribute('aria-describedby');
      }
    }
    if ('ResizeObserver' in window) {
      const observer = new ResizeObserver(updateTableOverflow);
      observer.observe(scroll);
      observer.observe(table);
    } else window.addEventListener('resize', updateTableOverflow);
    updateTableOverflow();
  });

  // 首次异步绘图/代码折叠可能移动 hash 目标；仅在用户尚未操作时校准一次。
  function alignInitialAnchor() {
    const initialHash = location.hash;
    if (restoringHistory || !article || !initialHash || (!diagrams.length && !article.querySelector('.code-toggle'))) return;
    let target;
    try { target = document.getElementById(decodeURIComponent(initialHash.slice(1))); } catch { return; }
    // 留言位于正文之后，同样会被前面的异步图表和代码折叠推移。
    if (!target || !(article.closest('.reading-article') || article).contains(target)) return;
    let pending = true;
    const interactions = ['wheel', 'touchstart', 'pointerdown', 'keydown', 'hashchange'];
    // 主动滚动、点击或新的锚点导航优先，取消后不再调整阅读位置。
    function cancel() {
      pending = false;
      interactions.forEach((type) => window.removeEventListener(type, cancel, true));
    }
    interactions.forEach((type) => window.addEventListener(type, cancel, { capture: true, passive: true }));
    const loaded = document.readyState === 'complete' ? Promise.resolve() : new Promise((resolve) => {
      window.addEventListener('load', resolve, { once: true });
    });
    Promise.all([loaded, diagramQueue]).then(() => {
      if (!pending) return;
      requestAnimationFrame(() => requestAnimationFrame(() => {
        const shouldAlign = pending && location.hash === initialHash;
        cancel();
        // 校准不是导航动画，instant 同时避免 reduced-motion 下的额外移动过程。
        if (shouldAlign) target.scrollIntoView({ behavior: 'instant', block: 'start' });
      }));
    });
  }
  alignInitialAnchor();
})();
