(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const slides = [...document.querySelectorAll('#deck section')];
  const demo = slides.findIndex(slide => slide.classList.contains('demo'));
  const pad = n => String(n).padStart(2, '0');
  let current = 0;
  const tabs = slides.map((slide, i) => {
    const tab = document.createElement('button');
    tab.title = `${i+1} · ${slide.dataset.name}`;
    tab.setAttribute('aria-label', tab.title);
    tab.onclick = () => go(i);
    $('chapters').append(tab);
    return tab;
  });
  function go(i) {
    if (!slides[i]) return;
    current = i;
    slides.forEach((slide, n) => {
      slide.hidden = i !== n;
      tabs[n].setAttribute('aria-current', i === n ? 'page' : 'false');
    });
    document.body.classList.toggle('night', slides[i].classList.contains('dark'));
    $('number').value = `${pad(i+1)} / ${pad(slides.length)}`;
    $('name').textContent = slides[i].dataset.name;
    $('prev').disabled = i === 0;
    $('next').disabled = i === slides.length-1;
    window.scrollTo(0, 0);
  }
  $('prev').onclick = () => go(current-1);
  $('next').onclick = () => go(current+1);
  go(0);
  function full() {
    if (!document.fullscreenEnabled) return;
    const change = document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen();
    change.catch(() => {});
  }
  const fullButtons = document.querySelectorAll('.full');
  fullButtons.forEach(button => { button.hidden = !document.fullscreenEnabled; button.onclick = full; });
  document.addEventListener('fullscreenchange', () => {
    fullButtons.forEach(button => button.textContent = document.fullscreenElement ? '退出全屏' : '全屏');
  });
  document.addEventListener('keydown', event => {
    if (!$('show').hidden || event.altKey || event.metaKey || event.ctrlKey) return;
    const key = event.key;
    if (['ArrowRight','PageDown',' '].includes(key)) go(current+1);
    else if (['ArrowLeft','PageUp'].includes(key)) go(current-1);
    else if (key === 'Home') go(0);
    else if (key === 'End') go(slides.length-1);
    else if (key.toLowerCase() === 'f') full();
    else if (key === 'Enter' && current === demo && event.target.tagName !== 'BUTTON') $('launch').click();
    else return;
    event.preventDefault();
  });

  // In the source tree the link opens index.html normally. Only the USB build embeds pages.
  const bundle = $('classroom-pages');
  if (!bundle) return;
  const pages = JSON.parse(bundle.textContent);
  const frames = new Map();
  const menu = [...document.querySelectorAll('#show [data-page]')];
  let active;
  function pause() {
    const play = active?.contentDocument.querySelector('#play[aria-label^="暂停"]');
    if (play) play.click();
    if (active) active.hidden = true;
  }
  function openPage(name) {
    if (!Object.hasOwn(pages, name)) return;
    pause();
    $('deck').hidden = $('controls').hidden = true;
    $('show').hidden = false;
    menu.forEach(b => b.setAttribute('aria-current', b.dataset.page === name ? 'page' : 'false'));
    if (!frames.has(name)) {
      const frame = document.createElement('iframe');
      frame.title = menu.find(b => b.dataset.page === name)?.textContent || '一分钟版';
      frame.dataset.view = name;
      frame.srcdoc = pages[name];
      frame.onload = () => {
        const doc = frame.contentDocument;
        doc.addEventListener('click', event => {
          const link = event.target.closest('a[data-view]');
          if (!link) return;
          event.preventDefault();
          openPage(link.dataset.view);
        });
        if (!frame.hidden && !$('show').hidden) frame.contentWindow.focus();
      };
      frames.set(name, frame);
      $('show').append(frame);
    }
    active = frames.get(name);
    active.hidden = false;
    active.contentWindow.focus();
  }
  function closePage(i) {
    pause();
    $('show').hidden = true;
    $('deck').hidden = $('controls').hidden = false;
    $('deck').focus();
    go(i);
  }
  $('launch').onclick = event => { event.preventDefault(); openPage('index'); };
  menu.forEach(button => button.onclick = () => openPage(button.dataset.page));
  $('return').onclick = () => closePage(demo);
  $('resume').onclick = () => closePage(demo+1);
})();
