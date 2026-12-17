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
  function calendar(day, weekday, value, caption, extra = '') {
    return `<div class="calendar ${extra}"><b>7 月 ${day} 日 · 周${weekday}</b><strong>${value}</strong><span>${caption}</span></div>`;
  }
  function opening() {
    return `<div class="pair">${calendar(4,'四','今天','苏州仓')}<div class="trip"><div class="parcel"></div></div>
      ${entry(calendar(6,'六','?','当天需求','weekend'),450)}</div>`;
  }
  function graph() {
    return `<div class="graph">${sources.map((i,j) => `<div class="route wh${i}">
      ${warehouse(i)}<div class="wire" style="--wait:${450+j*520}ms">
        <b>${weight(i)}</b><span class="mail">${mail}</span></div></div>`).join('')}
      <div class="destination">${warehouse(1)}</div></div>`;
  }
  function note(title,body,cls='') {
    return `<div class="note ${cls}"><span>${title}</span><b>${body}</b></div>`;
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
  const fusionSlot = 4;
  const adjustment = (fused[fusionSlot]-local[1][fusionSlot]).toFixed(3);
  function combine() {
    return `<div class="combine"><div class="flow">${entry(`<div class="stacked">${note('苏州','自己的记忆','suzhou')}${note('杭州和上海','邻仓消息','green')}</div>`)}
      ${arrow}${entry('<div class="cell">融合层</div>',450)}${arrow}${entry(note('苏州','更新的记忆','suzhou'),1050)}</div>
      ${entry(`<div class="adjust">看第 5 格　${local[1][fusionSlot].toFixed(3)} ＋ ${adjustment} ＝ <b>${fused[fusionSlot].toFixed(3)}</b></div>`,1550)}</div>`;
  }
  function predict() {
    return `<div class="flow">${entry(`<div class="stacked">${note('苏州','更新的记忆','suzhou')}${note('第 3 天 · 周六','本仓无公告','green')}</div>`)}
      ${arrow}${entry('<div class="cell">预测层</div>',450)}${arrow}${entry(note('周六需求',`${saturday} 箱`,'suzhou'),1000)}</div>`;
  }
  function practice() {
    return `<div class="practice"><b>首批训练 · 平均每题差多少？</b>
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

  // The two overview drawings are the same ones used in the full lesson.
  function network(backward) {
    return `<svg class="network" viewBox="0 0 600 420" role="img" aria-label="${backward ? '从误差往回算到记忆层' : '从历史往前算到误差'}">${window.lessonDrawing.trainNetwork(backward)}</svg>`;
  }
  function gate() {
    return `<div class="flow">${entry(`<div class="stacked">${note('昨天的记忆','32 个数','suzhou')}${note('今天的记录','12 个数','green')}</div>`)}
      ${arrow}${entry('<div class="cell">GRU</div>',350)}${arrow}${entry(note('新的记忆','32 个数','suzhou'),900)}</div>`;
  }
  function oneCell() {
    return `<div class="terms">${entry(note('旧记忆 · 留八成','0.50 × 80%','suzhou'))}<span>＋</span>
      ${entry(note('候选值 · 用两成','0.10 × 20%','green'),500)}</div>
      ${entry('<div class="answer">更新后这一格　<b>0.42</b></div>',1100)}`;
  }
  function aggregate() {
    return messages()+entry(`<div class="answer">第 1 格　${local[2][0].toFixed(3)} × ${weight(2)} ＋ ${local[0][0].toFixed(3)} × ${weight(0)} ≈ <b>${incoming[0].toFixed(2)}</b></div>`,1550);
  }
  function loss() {
    return `<div class="flow">${entry(note('参数 w','4','suzhou'))}${arrow}${entry(note('预测 · 2 × 4 ＋ 10','18 箱','suzhou'),350)}${arrow}${entry(note('答案','20 箱','green'),850)}</div>
      ${entry('<div class="answer">绝对误差　|18 − 20| ＝ <b>2 箱</b></div>',1300)}`;
  }
  function chain() {
    return `<div class="derivative">
      <div class="flow">${note('参数 w','4','suzhou')}${arrow}${note('预测值','18','suzhou')}${arrow}${note('绝对误差','2','green')}</div>
      <div class="return">${entry('←　乘 2',700)}${entry('←　乘 −1',150)}</div>
      ${entry('<div class="answer">误差对 w 的梯度　<b>−1 × 2 ＝ −2</b></div>',1250)}
      ${entry('<div class="trial">试着把 w 调到 4.1：预测 18.2，误差 1.8</div>',1800)}
    </div>`;
  }
  // Keep all speaker text on screen, independent of drawing and playback time.
  function page(section,title,draw,body,key,closing,update) {
    return [section,title,draw,`<p>${body}</p><strong>${key}</strong><p>${closing}</p>`,update];
  }
  function figure(title,source,draw,caption) {
    return () => `<figure><figcaption><b>${title}</b><span>${source}</span></figcaption>
      <div class="visual">${draw()}</div><div class="legend">${caption}</div></figure>`;
  }
  const pages = [
    page('全貌 · 向前计算','苏州仓怎么猜需求？',()=>network(false),
      '先看左图。每个仓把过去的订单记下来，苏州再听听邻仓的消息，结合自己的情况，猜出要多少箱。这就是图神经网络，简称 GNN。',
      '读历史 → 合消息 → 猜需求',
      '训练时，旧订单里有答案。每道题不管多猜还是少猜，都记下相差的箱数，再算平均。这就是平均绝对误差。'),
    page('全貌 · 反向传播','猜错了，该调哪里？',()=>network(true),
      '这次从右往左看。要是把某个参数稍微调大，误差会变大还是变小？沿着刚才的计算一步步往回算，就能回答这个问题。',
      `第一次平均差 ${first.before.toFixed(2)} 箱<br>调完参数，同一批平均差 ${first.after.toFixed(2)} 箱`,
      '这就是反向传播的用处。等会儿我们拿一道小题算一遍。先看看最左边的历史是怎么记住的。'),
    page('记忆 · 先看一道题','周四能看到哪些订单？',figure('苏州仓 · 错峰促销','仿真案例',opening,`前两个周六的需求：${demand[2]} 箱、${demand[9]} 箱`),
      '今天是 7 月 4 日，周四。货要走两天，咱们得先猜周六要多少箱。能翻的订单，最晚只到昨天。',
      '6 月 20 日到 7 月 3 日<br>每个仓各读 14 天记录',
      '人可以挑出前两个周六来比较。机器怎么从两周的记录里挑出值得记的线索？'),
    page('记忆 · GRU','今天的记录怎么写进去？',figure('一天读一条记录','五仓共用一套规则',gate,'旧记忆和今天的记录，分别换算后再组合'),
      '负责记笔记的模块叫门控循环单元，简称 GRU。今天的需求、星期等信息有 12 个数，旧笔记却有 32 格。',
      '先用两组权重，把新旧信息都换算成 32 格，再逐格组合。',
      '这样，每一格都能参考昨天和今天的信息，再决定留下什么、写进什么。'),
    page('记忆 · 看其中一格','昨天的事留多少？',figure('更新一格记忆','手算示意',oneCell,'0.40 ＋ 0.02 ＝ 0.42'),
      '假设昨天这一格是 0.50，结合今天的记录，GRU 算出一个备选的新值 0.10。要是旧值留八成，新值就占两成。',
      '这次更新，0.50 变成了 0.42。',
      '这个比例叫更新门。每一天、每一格的比例，都由模型根据当时的信息来算。'),
    page('记忆 · 逐天看','14 天要写 14 份笔记吗？',figure('苏州仓 · 逐日更新','模型记录',memory,'拖动圆点，看看哪几格变了'),
      '只要一份。每天读完新记录，GRU 就把这 32 格更新一遍。图上每格代表一个数，颜色越深，离零越远。',
      '读到第 14 天，留下 32 个数。',
      '这就是苏州的历史摘要。杭州和上海也各有一份。接下来，苏州该更听谁的？',readDay),
    page('融合 · 边权从哪来','杭州为什么占得多？',figure('给苏州传消息的两个仓','训练前确定',graph,'箭头传的是历史摘要，百分比是消息的权重'),
      '仓库叫节点，传消息的线叫边。用训练期的记录，先扣掉各仓同星期几的平均需求，再看剩下的起伏跟苏州有多同步。',
      '最多选两个正相关最强的仓，把各自的相关系数除以两者之和。',
      `这个比例就是边权。杭州占 ${weight(2)}，上海占 ${weight(0)}。训练期间这两个比例固定。`),
    page('融合 · 先聚合邻仓','两份消息怎么合成一份？',figure('对应的格子相加','模型记录',aggregate,'两份 32 格摘要，合成一份 32 格消息'),
      '看黑框圈出的第一格。杭州的数乘杭州的权重，上海的数乘上海的权重，再把两项加起来。',
      `合起来，第一格约为 ${incoming[0].toFixed(2)}。`,
      '其余 31 格也一样算。这一步叫聚合。到这里，苏州自己的笔记还没用上。'),
    page('融合 · 再看苏州自己','苏州会照抄邻仓吗？',figure('两份摘要一起看','模型记录',combine,'融合层算出改动，再加回本仓记忆'),
      '苏州把自己的 32 个数和刚收到的 32 个数排在一起。融合层看完这 64 个数，给苏州的每一格算出一个改动。',
      `比如第 5 格，加了 ${adjustment}，变成 ${fused[fusionSlot].toFixed(3)}。`,
      '这里用到的 ReLU 会把负的改动变成零。最后得到的还是 32 个数，接下来才换成箱数。'),
    page('预测 · 从记忆到箱数','怎么把 32 个数变成箱数？',figure('周四预测周六','苏州仓',predict,'同一份记忆，换一个目标日，就能再算一次'),
      '预测层先看更新后的记忆，还要看猜的是星期几、本仓有没有已公布的活动、往后看几天。',
      '周四算第 1 天，周六就是第 3 天。',
      '预测层把这些线索加权组合，最后用一个叫 Softplus 的函数让结果为正，再换算成箱数。'),
    page('预测 · 一次看七天','周六的预测在哪一格？',figure('7 月 4 日到 10 日','单位：箱',seven,'紫色柱子是这次要看的周六'),
      '这七根柱子，都是周四早上算出来的。它们共用刚才那份记忆，换的是各自的日期和那天已知的安排。',
      `第三格，周六预测 ${saturday} 箱。`,
      '先记住这个数。等到周六，看看这次仿真里，苏州到底接到了多少订单。'),
    page('预测 · 揭晓答案','这次少猜了多少？',figure('同一个周六','错峰促销仿真',reveal,`少猜了 ${(actual-Number(saturday)).toFixed(2)} 箱`),
      '周四能看到的历史里，上海的订单还没涨起来，苏州自己的日历上也没有活动公告。模型没猜到这个高峰。',
      '这道题用来考试，答案只用来评分。',
      '那误差是怎么帮机器学习的？咱们回到训练时，换一道有答案的旧题来算。'),
    page('反向传播 · 先算误差','差了两箱，参数就加二吗？',figure('只看一个参数','手算示意',loss,'预测 ＝ 2 × w ＋ 10，答案是 20 箱'),
      '假设只用一个参数 w 来猜需求。现在 w 等于 4，猜了 18 箱，答案是 20 箱。两者相差 2 箱。',
      '要是把 w 从 4 加到 6，预测就变成 22 箱了。',
      '还是差两箱。要调好这个参数，得先弄清楚：它动一点，误差会跟着动多少？'),
    page('反向传播 · 链式求导','怎么从误差倒着算？',figure('沿箭头往回算','接上页手算题',chain,'在 w ＝ 4 附近，调大一点会让误差减小'),
      '从右往左看。现在猜少了。预测每增加 0.1 箱，误差就减小 0.1 箱，斜率是 −1。再看左边，w 每增加 0.1，预测就多 0.2 箱，斜率是 2。',
      '两段斜率相乘：−1 × 2 ＝ −2。',
      '这叫链式求导。算出的 −2 就是误差对 w 的梯度。它说的是附近的变化率，调多少还得另算。'),
    page('反向传播 · 更新参数','那么，参数到底调多少？',figure('回到模型的第一次更新','仿真训练记录',practice,`同一批 ${first.targets.toLocaleString('en-US')} 道题，调完再算一次`),
      '实际训练时，先把一批题的绝对误差取平均，再一路往回算每个参数的梯度。多条路影响同一个参数，就把各路的贡献加起来。',
      '优化器 Adam 参考当前和过去的梯度，用学习率控制每一步的大小。',
      '这样反复练习，模型就学会了怎样记历史、用邻仓消息、猜需求。仓库之间的边权始终不变。')
  ];
  window.startTalk(pages, {duration:20000, staticText:true});
})();
