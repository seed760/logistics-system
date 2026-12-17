// Each page supplies a scene label, question, drawing, reply and optional animation callback.
window.startTalk = function startTalk(pages, options) {
  'use strict';
  const byId = id => document.getElementById(id);
  const reduce = matchMedia('(prefers-reduced-motion: reduce)');
  const stage = byId('stage'), play = byId('play'), speed = byId('speed');
  const last = pages.length - 1, duration = options?.duration ?? 10000;
  let page = 0, elapsed = 0, playing = false, frame, previousTime;
  const dots = pages.map(([,question],i) => {
    const button = document.createElement('button');
    button.title = `第 ${i+1} 页：${question}`;
    button.setAttribute('aria-label',button.title);
    button.addEventListener('click',() => jump(i));
    byId('pages').append(button);
    return button;
  });
  function setButton(button,icon,title) {
    button.title = title;
    button.setAttribute('aria-label',title);
    button.querySelector('use').setAttribute('href',`#${icon}`);
  }
  function paint() {
    dots[page].style.setProperty('--progress',`${elapsed/duration*100}%`);
    const update = pages[page][4];
    if (update) update(elapsed, reduce.matches, seek);
  }
  function seek(ms) {
    cancelAnimationFrame(frame);
    playing = false;
    elapsed = Math.min(duration, Math.max(0, ms));
    // Keep the explanation visible even if the viewer scrubs before it fades in.
    for (const animation of byId('reply').getAnimations()) animation.finish();
    paint();
    sync();
  }
  function render(i) {
    const [scene,question,draw,reply] = pages[i];
    const old = new Map([...stage.querySelectorAll('[data-ticket]')].map(el => [el.dataset.ticket,el.getBoundingClientRect()]));
    page = i;
    elapsed = playing ? 0 : duration;
    byId('scene').textContent = scene;
    byId('question').textContent = question;
    stage.innerHTML = draw();
    byId('reply').innerHTML = reply;
    byId('count').textContent = `${String(i+1).padStart(2,'0')} / ${pages.length}`;
    byId('previous').disabled = !i;
    byId('forward').disabled = i === last;
    dots.forEach((dot,j) => {
      dot.setAttribute('aria-current',j === i ? 'step' : 'false');
      dot.classList.toggle('past',j < i);
    });
    if (!reduce.matches) {
      for (const el of stage.querySelectorAll('[data-ticket]')) {
        const from = old.get(el.dataset.ticket);
        if (!from) continue;
        const to = el.getBoundingClientRect();
        const x = from.x-to.x, y = from.y-to.y;
        // Give the one ticket changing sides a separate lane through the other three.
        const lift = el.dataset.ticket === '1' ? -to.height * .44 : 0;
        el.animate([{transform:`translate(${x}px,${y}px)`},
          {transform:`translate(${x/2}px,${y/2+lift}px)`},{transform:'none'}],
          {duration:760,easing:'ease-in-out'});
      }
      if (!options?.staticText) byId('reply').animate([{opacity:0},{opacity:1}],{delay:playing ? 2350 : 500,duration:400,fill:'backwards'});
    }
    paint();
    sync();
  }
  function sync() {
    const replay = page === last && elapsed === duration;
    setButton(play,playing ? 'pause' : replay ? 'repeat' : 'start',
      (playing ? '暂停' : replay ? '重播' : '播放') + '（空格）');
    for (const animation of document.querySelector('main').getAnimations({subtree:true})) {
      animation.playbackRate = +speed.value;
      if (!playing && elapsed < duration) animation.pause();
      else if (animation.playState === 'paused') animation.play();
    }
  }
  function tick(now) {
    elapsed += (now - previousTime) * +speed.value;
    previousTime = now;
    if (elapsed >= duration) {
      if (page === last) { jump(last); return; }
      render(page+1);
    } else paint();
    frame = requestAnimationFrame(tick);
  }
  function jump(i) {
    if (i < 0 || i > last) return;
    cancelAnimationFrame(frame);
    playing = false;
    render(i);
  }
  function toggle() {
    playing = !playing;
    if (playing) {
      if (elapsed === duration) render(page === last ? 0 : page);
      previousTime = performance.now();
      frame = requestAnimationFrame(tick);
    } else cancelAnimationFrame(frame);
    sync();
  }
  byId('previous').onclick = () => jump(page-1);
  byId('forward').onclick = () => jump(page+1);
  byId('home').onclick = () => jump(0);
  play.onclick = toggle;
  speed.onchange = sync;
  document.addEventListener('visibilitychange',() => { if (document.hidden && playing) toggle(); });
  document.addEventListener('keydown',event => {
    if (event.altKey || event.ctrlKey || event.metaKey || event.target.matches('select,input')) return;
    const keys = {ArrowLeft:() => jump(page-1),ArrowRight:() => jump(page+1),Home:() => jump(0),End:() => jump(last)};
    if (!event.target.closest('button,a')) keys.Space = toggle;
    if (keys[event.code]) { event.preventDefault(); keys[event.code](); }
  });
  const full = byId('full');
  full.hidden = !document.fullscreenEnabled;
  full.onclick = () => document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen();
  document.onfullscreenchange = () => document.fullscreenElement ? setButton(full,'shrink','退出全屏') : setButton(full,'expand','全屏');
  render(0);
};

// Both classroom decks use the same diagram and read-aloud panels.
window.talkLayout = (() => {
  // Keep all speaker text on screen, independent of drawing and playback time.
  function page(section,title,draw,body,key,closing,update) {
    return [section,title,draw,`<p>${body}</p><strong>${key}</strong><p>${closing}</p>`,update];
  }
  function figure(title,source,draw,caption) {
    return () => `<figure><figcaption><b>${title}</b><span>${source}</span></figcaption>
      <div class="visual">${draw()}</div><div class="legend">${caption}</div></figure>`;
  }
  return {page, figure};
})();
