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

  const {page, figure} = window.talkLayout;
  const hand = '四单手算示意';
  const fitted = '仿真训练记录';
  const middleRank = (suzhou.kept + 1) / 2;
  const boundary = (examples[1].yesterday + examples[2].yesterday) / 2;
  const pages = [
    page('出题 · 苏州仓','周六要备多少箱？',
      figure('周四发货，周六到仓','仿真案例',opening,'先把周六的答案盖起来'),
      '今天是周四，货在路上要走两天。咱们得在发货前，先猜一猜周六有多少订单。换成你，会翻哪些旧账？',
      'LightGBM 先猜一个数，再从过去猜错的地方学会怎么改。',
      '每棵树都能给出一次改动。咱们先看第一棵树是怎么学的，再回来做这道题。'),
    page('起点 · 先给一个答案','还没长出树，先猜多少？',
      figure('把旧题的需求排好',fitted,firstGuess,'所有题从同一个数起步'),
      `这里有 ${n(trainCount)} 道训练题，每道题都知道最后要了多少箱。把这些需求从小到大排好，找到最中间的位置。`,
      `中间的数叫中位数。这批题的中位数是 ${base} 箱。`,
      '咱们按相差多少箱来打分。要是只能给所有题猜同一个数，选中位数，合起来差的箱数最少。'),
    page('找方向 · 看四张旧单',`都猜 ${base} 箱，能一起加吗？`,
      figure('订单上写的是实际需求',hand,()=>orders(),'箭头表示原来的答案该往哪边改'),
      `看甲单，只要 ${examples[0].demand} 箱，咱们猜多了。再看丙单，要 ${examples[2].demand} 箱，同一个答案又猜少了。`,
      '甲、乙要往下减，丙、丁要往上加。',
      '如果只能给一组订单做同一个改动，咱们能不能先把需要同一种改法的单子放到一起？'),
    page('试着分组 · 第一个问题','先按是不是周六分呢？',
      figure('按星期分成两组',hand,()=>orders('saturday'),'看左边三单：一个要减，两个要加'),
      '右边只有乙单，咱们知道该减。麻烦在左边：甲单已经猜多了，丙和丁却还嫌少。',
      '要是给左边三单都加一箱，甲单就离答案更远了。',
      '这次分组还没把方向分清楚。留意乙单的位置，下一页咱们换个问题试试。'),
    page('比较分法 · 分裂增益','换成有没有促销呢？',
      figure('还是刚才的四张单',hand,()=>orders('promo'),'左边一起减，右边一起加'),
      '看，乙单和甲单站到一起了。现在没促销的两单都要减，有促销的两单都要加。两边都知道怎么改了。',
      '模型给每种分法打分。分开后比原来好多少，这个分数叫分裂增益。',
      '就这四单来说，问促销比问星期的增益更高。换一批订单，赢的也可能是另一个问题。'),
    page('寻找问题 · 分界线','机器还会问什么问题？',
      figure('换一条线索看',hand,threshold,'这条分界线只用来演示提问'),
      '星期和促销都能问。要是给机器一列数字，比如昨天的需求量，它怎么把数字变成一句能回答“是”或“否”的话？',
      `在 ${examples[1].yesterday} 和 ${examples[2].yesterday} 中间画条线，问：“昨天超过 ${boundary} 箱了吗？”`,
      '机器会试不同的线索和分界线，比较增益。把选中的问题接起来，就能长出一棵树。'),
    page('第一棵树 · 沿着问题走','苏州走到了哪里？',
      figure('第一棵树的最后两问',fitted,()=>tree(false),'图中数字表示走到这里的训练题数'),
      `前三问从 ${n(trainCount)} 道旧题里筛出 ${n(saturday.kept)} 道。接着排除上海，再问：“是苏州仓吗？”`,
      `最后有 ${suzhou.kept} 道题走到同一个终点。这个终点叫叶子。`,
      '这一串问题和分支就是决策树。同一片叶子里的题，共用一个改动。'),
    page('叶子 · 找到典型差距',`这 ${suzhou.kept} 道题差多少？`,
      figure('把同一片叶子里的残差排好',fitted,middle,'正数表示猜少了，负数表示猜多了'),
      `每道题用实际需求减去当前预测，得到的差就叫残差。第一轮大家都猜 ${base} 箱，咱们就看这一组通常差多少。`,
      `正中间是第 ${middleRank} 个。残差中位数是 +${residualMedians[0]} 箱。`,
      '正号告诉咱们，这组题通常猜少了。那要把这一箱全加上去吗？'),
    page('叶子 · 记住改动','为什么只加这么一点？',
      figure('第一棵树 · 苏州这片叶子',fitted,measure,'蓝色这一小段，就是这次的改动'),
      `先改一小步，给后面的树留点余地。这一步走多大，由学习率来控制。这里取 ${learningRate}，也就是只走 ${learningRate*100}%。`,
      `+${residualMedians[0]} 箱 × ${learningRate} ＝ +${change} 箱。`,
      `这片叶子学到的动作就是“加 ${change} 箱”。以后新题走到这里，也会用上这个动作。`),
    page('继续训练 · 一棵接一棵','第二棵从头猜吗？',
      figure('跟着苏州这道题走',fitted,rounds,'上一行的结果，是下一行的起点'),
      `顺着左图往下看。第一棵改完，答案已经是 ${totals[0]} 箱。第二棵接着这个数改，第三棵又接着第二棵的结果改。`,
      '每长一棵新树，都要重新算一遍：现在还差多少？',
      '这道题前三次碰巧都往上加。后面的树也可以往下减，前面学到的规则照样保留。'),
    page('验证 · 决定何时停','树越多，就越准吗？',
      figure('看看另一套题的成绩',fitted,validation,'平均误差越小，说明这套题答得越准'),
      `咱们另留了 ${n(validCount)} 道题，叫验证集。每加一棵树，就在这套题上算一次平均相差多少箱，用它来挑版本。`,
      `第 ${bestIteration} 棵时误差最小，再试 ${patience} 棵也没超过它。`,
      `所以训练到第 ${validMAE.length} 棵才停，真正拿去做预测的，是前 ${bestIteration} 棵。`),
    page('回到周四 · 做新题','没看到答案，怎么改？',
      figure('再走一次第一棵树','苏州仓 · 预测',()=>tree(true),'沿着“否 → 是”走到苏州的叶子'),
      '回到开头那道题，咱们又到了这两个路口。是上海仓吗？不是。是苏州仓吗？是。',
      `走到这片叶子，就用当时学好的动作：加 ${change} 箱。`,
      '这一路只用了周四已知的线索。周六的答案，咱们还没看。'),
    page('合起来预测 · 苏州仓',`${bestIteration} 棵树，听哪一棵？`,
      figure('把改动一笔笔加起来','周四预测周六',sum,'起点只算一次，每棵树各贡献一次改动'),
      `每棵树都走一遍。每次只到一片叶子，拿到一个带正负号的改动。想想刚才第一棵说的“加 ${change} 箱”。`,
      `从 ${base} 箱出发，把 ${bestIteration} 次改动加起来，不用求平均。`,
      '每棵树回答的都是“再改多少”。把这些改动加完，才是苏州对周六需求的预测。',animateSum),
    page('揭晓 · 7 月 6 日','周六到了，猜准了吗？',
      figure('打开周六的订单','错峰促销仿真',reveal,'把周四的预测和周六的需求放在一起'),
      `苏州仓周四报出的预测是 ${forecast} 箱。到了周六，在这次错峰促销仿真里，订单一共要了 ${actual.peak} 箱。`,
      `${actual.peak} − ${forecast} ＝ ${(actual.peak-forecast).toFixed(2)}，少猜了 ${(actual.peak-forecast).toFixed(2)} 箱。`,
      '这次高峰没猜中。假如把同一个周六换成平稳需求，周四的模型会换一个答案吗？'),
    page('回看 · 同一天的两种情景','为什么两次猜得一样？',
      figure('苏州仓 · 7 月 6 日','两份仿真订单',comparison,'柱子表示当天需求，预测用的是同一套树'),
      `平稳时只要 ${actual.steady} 箱，错峰时要 ${actual.peak} 箱。可在周四早上，这两道题能给模型看的线索完全一样。`,
      `线索一样，走的路就一样。两次都猜 ${forecast} 箱。`,
      '这就是 LightGBM 学到的经验：遇到什么情况，就把答案改多少。要提前分清两个周六，还得有能区分它们的线索。')
  ];

  function animateSum(elapsed, reduced) {
    const k = reduced ? bestIteration : Math.min(bestIteration,Math.floor(elapsed/3800*bestIteration));
    const fill = byId('fill');
    if (fill.dataset.count === String(k)) return;
    fill.dataset.count = k;
    fill.style.width = `${k/bestIteration*100}%`;
    byId('used').textContent = `走完 ${k} 棵树`;
    byId('running').firstChild.nodeValue = (k ? totals[k-1] : base).toFixed(k === bestIteration ? 2 : 4);
  }
  window.startTalk(pages, {duration:20000, staticText:true});
})();
