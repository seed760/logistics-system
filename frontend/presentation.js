(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const slides = [...document.querySelectorAll('#deck section')];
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
    else if (key === 'Enter' && slides[current].contains($('launch')) && !event.target.closest('button, a')) $('launch').click();
    else return;
    event.preventDefault();
  });

  // USB links open a fresh copy of this one file, addressed by a page fragment.
  // Use an absolute file URL inside srcdoc: a bare fragment would target the frame.
  const bundle = $('classroom-pages');
  if (!bundle || !location.hash) return;
  const pages = JSON.parse(bundle.textContent);
  const name = location.hash.slice(1);
  if (!Object.prototype.hasOwnProperty.call(pages, name)) return;
  $('deck').hidden = $('controls').hidden = true;
  $('show').hidden = false;
  const frame = document.createElement('iframe');
  frame.allowFullscreen = true;
  frame.onload = () => {
    const doc = frame.contentDocument;
    frame.title = document.title = doc.title;
    for (const link of doc.querySelectorAll('a[data-view]')) {
      link.href = new URL('#' + link.dataset.view, location.href).href;
    }
    frame.contentWindow.focus();
  };
  frame.srcdoc = pages[name];
  $('show').append(frame);
})();
