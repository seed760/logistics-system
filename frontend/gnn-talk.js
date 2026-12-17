(() => {
  'use strict';
  // Suzhou, July 4. The trace comes from the original box-demand replay.
  const {history, forecast, neural} = window.MODEL_LESSON;
  const {states, local, weights, incoming, fused, first} = neural;
  const week = forecast.gnn_highs;
  const saturday = week[2].toFixed(2);
  const actual = 37;
  const demand = history[1];
  const names = ['上海', '苏州', '杭州'];
  const days = ['四', '五', '六', '日', '一', '二', '三'];
  const sources = [2, 0];
  const weight = i => (weights[i][1] * 100).toFixed(1) + '%';
  const entry = (body, ms = 0, cls = '') => `<div class="enter ${cls}" style="--delay:${ms}ms">${body}</div>`;
  const arrow = '<span class="go" aria-hidden="true">→</span>';
  const icon = (path, view = '0 0 80 60') => `<svg class="art" viewBox="${view}" aria-hidden="true">${path}</svg>`;
  const warehouse = i => `<div class="warehouse wh${i}">${icon(`
    <path d="M9 22 40 6 71 22V54H9Z" fill="white"/>
    <path d="M4 21 40 3 76 21V27L40 10 4 27Z" fill="currentColor"/>
    <path d="M18 54V29H49V54" fill="currentColor" fill-opacity=".12"/>
    <path d="M19 35H48M19 41H48M18 47H49M1 54H79"/>
    <path d="M55 41H68V54H55Z" fill="#ffd478"/><path d="M61 41V45"/>
    <path d="M34 20H46" stroke-width="4"/>`)}<b>${names[i]}</b></div>`;
  const mail = icon('<rect x="4" y="7" width="32" height="23" rx="3" fill="white"/><path d="m5 9 15 11L35 9"/>','0 0 40 36');
  const diary = icon(`<rect x="18" y="6" width="46" height="49" rx="4" fill="white"/>
    <path d="M27 6V55M14 16H21M14 29H21M14 42H21M34 16H54M34 23H49"/>
    <path d="m34 43 6-8 5 4 10-10" stroke-width="3"/>`);
  const chartIcon = icon(`<path d="M9 53H72M17 53V37H27V53M35 53V24H45V53M53 53V12H63V53" fill="white"/>
    <path d="m13 25 19-13 9 2 12-10"/>`);
  function calendar(day, weekday, value, caption, extra = '') {
    return `<div class="calendar ${extra}"><b>7 月 ${day} 日 · 周${weekday}</b><strong>${value}</strong><span>${caption}</span></div>`;
  }
  function opening() {
    return `<div class="pair">${calendar(4,'四','今天','苏州仓')}<div class="trip"><div class="parcel"></div></div>
      ${entry(calendar(6,'六','?','当天需求','weekend'),450)}</div>`;
  }
  function graph(withWeights) {
    return `<div class="graph">${sources.map((i,j) => `<div class="route wh${i}">
      ${warehouse(i)}<div class="wire" style="--wait:${450+j*520}ms">
        <b>${withWeights ? weight(i) : '发消息'}</b><span class="mail">${mail}</span></div></div>`).join('')}
      <div class="destination">${warehouse(1)}</div></div>`;
  }
  function historyChart() {
    return `<div class="weeks">${[0,7].map(start => `<div><div class="columns">${demand.slice(start,start+7).map((v,i) =>
      `<div class="column ${i===2?'sat':''}"><b>${v}</b><i style="--h:${v/24};--wait:${(start+i)*90}ms"></i><span>${days[i]}</span></div>`).join('')}</div>
      <span>${start ? '6 月 27 日 — 7 月 3 日' : '6 月 20 日 — 6 月 26 日'}</span></div>`).join('')}</div>`;
  }
  function note(title,body,cls='') {
    return `<div class="note ${cls}"><span>${title}</span><b>${body}</b></div>`;
  }
  function gate() {
    return `<div class="flow">${entry(`<div class="stacked">${note('昨天的记忆','留多少？','suzhou')}${note('今天的记录','加什么？','green')}</div>`)}
        ${arrow}${entry('<div class="cell">GRU</div>',400)}${arrow}${entry(note('新的记忆','32 个数','suzhou'),1050)}</div>`;
  }
  function cells(values) {
    return `<div class="cells" aria-hidden="true">${values.map(x=>`<i style="--shade:${Math.min(1,Math.abs(x)*2+.12)};--tone:${x<0?'#cd5935':'#6740b8'}"></i>`).join('')}</div>`;
  }
  function memory() {
    return `<div class="memory"><div class="readout"><b id="reading"></b><span id="step"></span></div>
      <input type="range" aria-label="逐天读苏州仓的记录" min="1" max="14" value="14" step="1" id="day">
      <div id="state"></div><div class="key"><span>32 格记忆</span><span>紫色为正　橙色为负</span></div></div>`;
  }
  function showDay(n) {
    const slider = document.getElementById('day');
    if (slider.dataset.shown === String(n)) return;
    slider.value = slider.dataset.shown = n;
    const date = n<=11 ? `6 月 ${19+n} 日` : `7 月 ${n-11} 日`;
    const reading = `${date} · ${demand[n-1]} 箱`;
    document.getElementById('reading').textContent = reading;
    slider.setAttribute('aria-valuetext',reading);
    document.getElementById('step').textContent = `第 ${n} 天`;
    document.getElementById('state').innerHTML = cells(states[n-1]);
  }
  const dayMs = 435;
  function readDay(elapsed,reduced,seek) {
    const slider = document.getElementById('day');
    if (!slider.oninput) slider.oninput = () => seek((Number(slider.value)-1)*dayMs);
    showDay(reduced ? Number(slider.value) : Math.min(14, 1+Math.floor(elapsed/dayMs)));
  }
  const summary = (label, values, cls) => `<div class="summary ${cls}"><b>${label}</b>${cells(values)}</div>`;
  function messages() {
    return `<div class="flow messages"><div class="stacked">${sources.map((i,j)=>entry(summary(`${names[i]} × ${weight(i)}`,local[i],`wh${i}`),j*320)).join('')}</div>
      <div class="merge"><b>逐格相加</b>${arrow}</div>${entry(summary('邻仓消息',incoming,'wh1'),1100)}</div>`;
  }
  function slot() {
    return `<div class="slot"><div class="terms">${sources.map((i,j)=>entry(`<div class="term wh${i}"><b>${names[i]}第 1 格</b>
      <strong>${local[i][0].toFixed(3)} × ${weight(i)}</strong></div>`,j*450)).join('<span>＋</span>')}</div>
      ${entry(`<div class="answer">邻仓消息第 1 格　≈ <b>${incoming[0].toFixed(2)}</b></div>`,1200)}</div>`;
  }
  const fusionSlot = 4;
  const adjustment = (fused[fusionSlot]-local[1][fusionSlot]).toFixed(3);
  function combine() {
    return `<div class="combine"><div class="flow">${entry(`<div class="stacked">${note('苏州','自己的记忆','suzhou')}${note('杭州和上海','邻仓消息','green')}</div>`)}
      ${arrow}${entry('<div class="cell">融合层</div>',450)}${arrow}${entry(note('苏州','更新的记忆','suzhou'),1050)}</div>
      ${entry(`<div class="adjust">看第 5 格　${local[1][fusionSlot].toFixed(3)} ＋ ${adjustment} ＝ <b>${fused[fusionSlot].toFixed(3)}</b></div>`,1550)}</div>`;
  }
  function predict() {
    return `<div class="flow">${entry(`<div class="stacked">${note('苏州','更新的记忆','suzhou')}${note('两天后 · 周六','本仓无公告','green')}</div>`)}
      ${arrow}${entry('<div class="cell">预测层</div>',450)}${arrow}${entry(note('周六需求','？ 箱','suzhou'),1000)}</div>`;
  }
  function learn() {
    return `<div class="learn"><div class="flow">${['读历史','传消息','猜需求'].map((text,i)=>entry(note(['旧题','邻仓','对答案'][i],text,i===2?'green':'suzhou'),i*360)).join(arrow)}</div>
      ${entry('<div class="backward"><i></i>沿原路往回算，哪些参数该调？</div>',1450)}</div>`;
  }
  function practice() {
    return `<div class="practice"><b>第一批旧题 · 每个预测平均差多少？</b>
      ${[first.before,first.after].map((v,i)=>`<div class="barrow"><span>${i?'调完再猜':'第一次猜'}</span><div class="bars"><i style="width:${v/first.before*100}%;--delay:${i*830}ms"></i></div><b>${v.toFixed(2)} 箱</b></div>`).join('')}</div>`;
  }
  function seven() {
    return `<div class="seven"><div class="columns">${week.map((v,i)=>`<div class="column ${i===2?'sat':''}"><b>${v.toFixed(2)}</b>
      <i style="--h:${v/20};--wait:${i*145}ms"></i><span>周${days[i]}</span></div>`).join('')}</div>
      ${entry(`<div class="answer">第 3 格 · 周六　<b>${saturday} 箱</b></div>`,1250)}</div>`;
  }
  function reveal() {
    return `<div class="pair">${calendar(4,'四',`${saturday}<small> 箱</small>`,'周四猜周六')}${arrow}
      ${entry(calendar(6,'六',`${actual}<small> 箱</small>`,'仿真需求','weekend'),900)}</div>`;
  }
  function recap() {
    const concepts = [[diary,'各仓读历史'],[mail,'邻仓传消息'],[chartIcon,'合起来预测']];
    return `<div class="flow recap">${concepts.map(([art,text],i)=>entry(`${art}<b>${text}</b>`,i*550,`wh${[0,2,1][i]}`)).join(arrow)}</div>`;
  }

  const pages = [
    ['错峰促销 · 苏州仓','周六，苏州仓会接到多少箱订单？',opening,
      '今天是周四，货在路上要走两天。换你来猜，除了翻苏州的订单，还会问问谁？'],
    ['把仓库连起来','苏州能问问别的仓吗？',()=>graph(false),
      '可以。每个仓是一个<b>节点</b>，传消息的连线叫<b>边</b>。图神经网络（GNN）让苏州参考杭州和上海的经验。'],
    ['苏州收到的两条消息','两个仓说的话，分量一样吗？',()=>graph(true),
      '扣掉每周固定的起伏，杭州和苏州的需求更常一起涨落。所以训练前，咱们给杭州更大的<b>权重</b>。'],
    ['先看苏州 · 过去 14 天的需求（箱）','前两个周六，各要了多少箱？',historyChart,
      `一次 ${demand[2]} 箱，一次 ${demand[9]} 箱。咱们一眼就能挑出周六。机器怎么把这两周的线索记下来？`],
    ['一天一天地读','读到新的一天，昨天的事还记得吗？',gate,
      'GRU 叫<b>门控循环单元</b>。它根据旧记忆和新记录，决定留下多少旧信息、写进哪些新信息。'],
    ['苏州的记忆 · 拖动圆点逐天看','读完 14 天，要写 14 份笔记吗？',memory,
      '只用一份，每读一天就更新一次。每格存一个数，颜色越深，离零越远。读完这份记录，就有了<b>苏州的摘要</b>。',readDay],
    ['回到两条连线','杭州和上海发来的消息长什么样？',messages,
      '两个仓各发来 32 个数。看框里的第一格，分别乘上权重再相加。把两份消息合成一份，叫<b>聚合</b>。'],
    ['放大第 1 格 · 数值取近似','第一格合起来是多少？',slot,
      '杭州的权重大，可这一格里，上海的数大得多。算完第一格，<b>其余 31 格也一样算。</b>'],
    ['轮到苏州 · 从 32 格里挑一格看','苏州还听自己的吗？',combine,
      `当然。<b>融合层</b>把两份摘要放在一起看，算出每格要加多少。比如苏州的第 5 格，这次加了 ${adjustment}。`],
    ['准备报数 · 周四看周六','有了这串数，怎么报出箱数？',predict,
      '<b>预测层</b>把这份记忆和周六的线索放在一起算。换成周日，星期和相隔天数都变了，就能再算一个数。'],
    ['回到训练时 · 看一批有答案的旧题','它怎么学会读记录、用消息？',learn,
      '先猜，再对答案。沿着计算过程往回算，看看每个参数怎样影响误差。这叫<b>反向传播</b>。'],
    ['训练实录 · 同一批旧题','调了一次参数，有用吗？',practice,
      '这次有用。机器接着练，再用另留的题挑出表现好的那一轮。真正预测时，<b>用的就是那套参数</b>。'],
    ['7 月 4 日 · 回到苏州仓','一次猜七天，周六在哪一格？',seven,
      `今天周四也算第一天。往后数两天，第三格就是周六。苏州这次报了 <b>${saturday} 箱</b>。`],
    ['7 月 6 日 · 打开仿真订单','周六到了，猜准了吗？',reveal,
      `少猜了 <b>${(actual-Number(saturday)).toFixed(2)} 箱</b>。周四早上，上海的订单还没涨起来，苏州的日历上也没有活动公告。`],
    ['回看这道题 · 图神经网络','邻仓究竟帮苏州做了什么？',recap,
      '邻仓把各自的历史浓缩成消息。苏州把消息和自己的记忆合起来，再看日历，<b>猜出自己的需求</b>。']
  ];
  window.startTalk(pages);
})();
