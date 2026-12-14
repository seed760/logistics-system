(() => {
  'use strict';
  const byId = id => document.getElementById(id);
  const {base, trainCount, validCount, examples, histogram, learningRate, residualMedians,
    bestIteration, validMAE, patience} = window.LGBM_LESSON;
  const {trees, totals} = window.MODEL_LESSON.light;
  const [, , saturday, shanghai, suzhou] = trees[0].path;
  const n = value => value.toLocaleString('zh-CN');
  const forecast = totals[bestIteration - 1].toFixed(2);
  const change = +(trees[0].leaf - base).toFixed(6);
  const tags = ['甲', '乙', '丙', '丁'];
  const enter = (content, delay, cls = '') =>
    `<div class="enter ${cls}" style="--delay:${delay}ms">${content}</div>`;
  const number = (label, value, unit = '箱', cls = '') =>
    `<div class="number ${cls}"><span>${label}</span><strong>${value}<small>${unit}</small></strong></div>`;
  const arrow = '<span class="arrow" aria-hidden="true">→</span>';

  // The same calendar appears when we set the question and when we open the answer.
  function calendar(day, weekday, value, caption, extra = '') {
    return `<div class="calendar ${extra}"><b>7 月 ${day} 日 · 周${weekday}</b>
      <strong>${value}${typeof value === 'number' ? '<small> 箱</small>' : ''}</strong>
      <span>${caption}</span></div>`;
  }
  function opening() {
    return `<div class="pair">${calendar(4,'四','今天','苏州仓')}
      <div class="trip"><div class="parcel"></div></div>
      ${enter(calendar(6,'六','?','当天需求','weekend'),450)}</div>`;
  }
  function firstGuess() {
    return `<div class="pair"><div class="stack"><b>${n(trainCount)}</b>道旧题</div>
      ${arrow}${enter(number('正中间的数',base,'箱','accent'),600)}</div>`;
  }

  // Four selected historical targets for a hand exercise, not a split from the fitted model.
  function ticket(row, i, delay) {
    const up = row.demand > base;
    return `<div class="ticket ${up ? 'up' : 'down'}" data-ticket="${i}">
      <span>${tags[i]}单</span><b>${row.demand}<small> 箱</small></b>
      ${enter(up ? '↑ 加' : '↓ 减',delay,'direction')}</div>`;
  }
  function orders(key) {
    if (!key) return `<div class="orders"><b>都猜 ${base} 箱</b><div class="lineup">
      ${examples.map((row,i) => ticket(row,i,850 + i * 270)).join('')}</div></div>`;
    const groups = key === 'promo' ? ['没促销','有促销'] : ['不是周六','是周六'];
    return `<div class="sort">${groups.map((label,j) => `<div class="pile"><b>${label}</b>
      <div class="lineup">${examples.map((row,i) => row[key] === j ? ticket(row,i,150) : '').join('')}</div>
      ${enter(key === 'saturday' ? ['加还是减？','减'][j] : ['一起减','一起加'][j],1150,'decision')}
      </div>`).join('')}</div>`;
  }
  function threshold() {
    const values = examples.map(r => r.yesterday);
    const cut = (values[1] + values[2]) / 2;
    return `<div class="threshold"><div>昨天的需求量（箱）</div>
      <div class="values">${values.map((v,i) => `<div><span>${tags[i]}单</span><b>${v}</b></div>`).join('')}
      ${enter(`<b>${cut}</b>`,520,'cut')}</div>
      ${enter(`“昨天超过 ${cut} 箱了吗？”`,1150,'asked')}</div>`;
  }
  function tree(test) {
    const split = (city, result, detail, delay) => enter(`<b>是${city}仓吗？</b>
      <div class="fork"><div>是<span>${result}</span></div><div>否<span>${detail}</span></div></div>`,delay,'split');
    const a = shanghai.count - shanghai.kept, b = suzhou.kept;
    return `<div class="tree ${test ? 'tracing' : ''}">
      <div class="trunk">${test ? '苏州的新题' : `${n(saturday.kept)} 道旧题`}</div>
      ${split('上海',test ? '上海' : `上海 ${a}`,test ? '往下走' : `还剩 ${n(shanghai.kept)}`,300)}
      ${split('苏州',test ? `加 ${change} 箱` : `苏州 ${b}`,test ? '杭州' : `杭州 ${shanghai.kept-b}`,1100)}
    </div>`;
  }
  function middle() {
    const side = (suzhou.kept - 1) / 2;
    let count = 0;
    const [middleValue] = histogram.find(([, freq]) => (count += freq) > side);
    return `<div class="median"><div>把 ${suzhou.kept} 个差值从小到大排好</div>
      <div class="rank"><span>前 ${side} 个</span><b>第 ${side + 1} 个</b><span>后 ${side} 个</span></div>
      ${enter(`${middleValue} − ${base} = <em>+${residualMedians[0]} 箱</em>`,840,'equation')}</div>`;
  }
  function measure() {
    return `<div class="measure"><div>这次先改 ${learningRate * 100}%</div>
      <div class="ruler" style="--step:${learningRate * 100}%"><i></i>
      <span>${base}</span><span>${base + residualMedians[0]}</span></div>
      ${enter(`${base} + ${change} = <em>${totals[0]} 箱</em>`,900,'equation')}</div>`;
  }
  function rounds() {
    return `<div class="rounds">${trees.map((_,i) => {
      const before = i ? totals[i-1] : base;
      const delta = +(totals[i] - before).toFixed(6);
      return enter(`<span>第 ${i+1} 棵</span><b>${before}</b><em>+ ${delta}</em><b>= ${totals[i]}</b>`,i*800,'round');
    }).join('')}</div>`;
  }
  function validation() {
    return `<div class="validation"><div>${n(validCount)} 道验证题，平均每题差几箱？</div>
      <div class="scores">${[1,bestIteration,validMAE.length].map((k,i) =>
        enter(number(`第 ${k} 棵`,validMAE[k-1].toFixed(4),'',i === 1 ? 'accent' : ''),i*480)
      ).join('')}</div>${enter(`留下前 ${bestIteration} 棵`,1550,'stamp')}</div>`;
  }
  function sum() {
    return `<div class="sum"><div>从 ${base} 箱开始，每棵树只加一片叶子的修正</div>
      <strong id="running">${forecast}<small> 箱</small></strong>
      <div class="track"><i id="fill"></i></div><span id="used">走完 ${bestIteration} 棵树</span></div>`;
  }
  // The two revealed answers are fixed to the shipped 7/6 replay, not imported user data.
  const actual = {peak:37, steady:18};
  function reveal() {
    return `<div class="pair">${number('周四的预测',forecast)}
      ${enter(calendar(6,'六',actual.peak,'当天需求','weekend'),1100,'unseal')}</div>`;
  }
  function comparison() {
    return `<div class="comparison"><b>两份题，机器都猜 ${forecast} 箱</b>
      ${[['平稳需求',actual.steady],['错峰促销',actual.peak]].map(([tag,y],i) =>
        `<div class="barrow"><span>${tag}</span><div class="bars"><i style="width:${y/actual.peak*100}%;--delay:${i*600}ms"></i></div><b>${y} 箱</b></div>`
      ).join('')}</div>`;
  }

  const hand = '苏州仓 · 4 道旧题，试着分一分';
  const fitted = '实际训练 · 第一棵树';
  const exam = '7 月 4 日 · 回到苏州仓';
  const pages = [
    ['错峰促销 · 苏州仓','周六，苏州仓会接到多少箱订单？', opening,
      '今天才周四，答案先盖住。咱们翻翻旧账，看看 LightGBM 怎么从猜错的地方学经验。'],
    ['翻开旧账 · 开始训练','头一回，连经验都没有，猜多少？',firstGuess,
      `把旧题的实际需求从小到大排好，中间的数叫<b>中位数</b>。咱们先给每道题都猜 ${base} 箱。`],
    [hand,`都猜 ${base} 箱，能一起往上加吗？`,() => orders(),
      '丙和丁倒是想加。可甲只要 14 箱，再加就错得更远了。<b>能把它们分开改吗？</b>'],
    [hand,'先问一句：那天是周六吗？',() => orders('saturday'),
      '看左边，甲想减，丙和丁想加。<b>分过一次，还是意见不一。</b>'],
    [hand,'换一句：那天有促销吗？',() => orders('promo'),
      '这回好办了。左边一起减，右边一起加。就这四道题来说，第二个问题更管用，<b>分裂增益</b>更高。'],
    [hand,'这些问题，是谁想出来的？',threshold,
      '我们提供线索，机器试着划线。比如在 14 和 18 中间切一刀，就有了新问题。<b>多试几种，挑增益高的。</b>'],
    [`第一棵树 · ${n(trainCount)} 道旧题，前三问筛到这一组`,'真训练时，怎么问出一棵树？',() => tree(false),
      `每问一句，就分出两条路，这就是<b>决策树</b>。沿着苏州这条路，${suzhou.kept} 道旧题走到同一个终点，叫<b>叶子</b>。`],
    [fitted + ' · 苏州这片叶子',`这 ${suzhou.kept} 道题，通常差多少？`,middle,
      '每题都用实际需求减去刚才猜的数，这个差叫<b>残差</b>。排在中间的是 +1，意思是该往上加。'],
    [fitted + ' · 苏州这片叶子','那就直接加 1 箱？',measure,
      `先挪一小步，给后面的树留点余地。这里的 ${learningRate * 100}% 叫<b>学习率</b>。这片叶子记住的动作就是“加 ${change} 箱”。`],
    ['继续训练 · 跟着同一道题',`第二棵树，又从 ${base} 箱开始猜吗？`,rounds,
      '接着上次的答案改。每回都重新看旧题还差多少，再长一棵树。<b>旧树留着，新树可以加，也可以减。</b>'],
    ['验证 · 用另外一套题打分','树越多，就越准吗？',validation,
      `另留一套题，只打分，不拿它长树。第 ${bestIteration} 棵时平均差得最少，往后又试了 ${patience} 棵也没赢。`],
    [exam + ' · 第一棵树的最后两问','周六还没到，没答案怎么改？',() => tree(true),
      `还记得这条路吗？光看题面就能走到叶子。<b>加 ${change} 箱</b>是做旧题时学好的，现在不用看答案。`],
    [exam,`${bestIteration} 棵树，听哪一棵的？`,sum,
      '都听。每棵树说的是“再改多少”，所以<b>把改动一个个加上去</b>，不用求平均。'],
    ['7 月 6 日 · 错峰促销','周六到了。咱们猜准了吗？',reveal,
      `这次少猜了 <b>${(actual.peak-forecast).toFixed(2)} 箱</b>。可要是把同一天换成平稳需求，机器会换个答案吗？`],
    ['7 月 6 日 · 苏州仓的两种结局','它到底学会了什么？',comparison,
      '它学会了<b>碰到什么情况，就把答案改多少</b>。周四能看到的线索一样，它就猜得一样，哪怕周六的订单突然翻倍。']
  ];

  const reduce = matchMedia('(prefers-reduced-motion: reduce)');
  const stage = byId('stage'), play = byId('play'), speed = byId('speed');
  const last = pages.length - 1, duration = 10000;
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
    if (pages[page][2] !== sum) return;
    const k = reduce.matches ? bestIteration : Math.min(bestIteration,Math.floor(elapsed/3800*bestIteration));
    const fill = byId('fill');
    if (fill.dataset.count === String(k)) return;
    fill.dataset.count = k;
    fill.style.width = `${k/bestIteration*100}%`;
    byId('used').textContent = `走完 ${k} 棵树`;
    byId('running').firstChild.nodeValue = (k ? totals[k-1] : base).toFixed(k === bestIteration ? 2 : 4);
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
      byId('reply').animate([{opacity:0},{opacity:1}],{delay:playing ? 2350 : 500,duration:400,fill:'backwards'});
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
    if (event.altKey || event.ctrlKey || event.metaKey || event.target === speed) return;
    const keys = {ArrowLeft:() => jump(page-1),ArrowRight:() => jump(page+1),Home:() => jump(0),End:() => jump(last)};
    if (!event.target.closest('button,a')) keys.Space = toggle;
    if (keys[event.code]) { event.preventDefault(); keys[event.code](); }
  });
  const full = byId('full');
  full.hidden = !document.fullscreenEnabled;
  full.onclick = () => document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen();
  document.onfullscreenchange = () => document.fullscreenElement ? setButton(full,'shrink','退出全屏') : setButton(full,'expand','全屏');
  render(0);
})();
