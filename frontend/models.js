(() => {
  'use strict';

  const $ = id => document.getElementById(id);
  const {history, light, neural, forecast} = window.MODEL_LESSON;
  const {scenarios} = window.__REPLAY_BUNDLE__;
  const ids = ['lightgbm_highs', 'gnn_highs'];
  const names = ['LightGBM', 'GNN'];
  const blue = '#215ed2', purple = '#7043b9', green = '#007c68', red = '#be4435';
  const ink = '#182c45', grey = '#52687f', line = '#ccd9e8', white = '#fff';
  const colors = [blue, purple];
  const num = (n, p = 2) => n.toFixed(p);
  const count = n => n.toLocaleString('en-US');
  const pct = n => num(100 * n, 1) + '%';
  const md = date => date.slice(5).replace('-', '/');
  const map = (array, render) => array.map(render).join('');
  const repeat = (n, render) => Array.from({length: n}, (_, i) => render(i)).join('');

  function suzhou(id) {
    const scene = scenarios.find(s => s.scenario_id === id);
    const records = ids.map(key => scene.strategies.find(s => s.strategy_id === key).daily_records);
    const lead = scene.network.regions.find(r => r.node_id === 'R2').lead_time;
    return scene.dates.map((date, t) => ({
      date, demand: records[0][t].nodes.R2.demand,
      ahead: records.map(days => days[t - lead]?.nodes.R2.forecast_7d[lead]),
      stock: records.map(days => days[t].nodes.R2),
    }));
  }
  const promo = suzhou('staggered_promo'), steady = suzhou('steady_demand');
  const july = day => promo.findIndex(r => r.date === `2024-07-${String(day).padStart(2, '0')}`);
  const target = promo[july(6)];
  const predictions = ids.map(key => forecast[key][2]);

  // Draw in a fixed coordinate system so that a step change never moves the controls.
  const text = (x, y, s, size = 19, fill = ink, weight = 500, anchor = 'middle') =>
    `<text x="${x}" y="${y}" text-anchor="${anchor}" dy=".35em" font-size="${size}" font-weight="${weight}" fill="${fill}">${s}</text>`;
  const box = (x, y, w, h, fill, stroke = 'none', r = 6) =>
    `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" stroke="${stroke}" stroke-width="1.5" fill="${fill}"/>`;
  const dot = (x, y, r, fill, stroke = 'none') =>
    `<circle cx="${x}" cy="${y}" r="${r}" fill="${fill}" stroke="${stroke}" stroke-width="2"/>`;
  const path = (d, stroke = line, width = 2, cls = '') =>
    `<path d="${d}" fill="none" stroke="${stroke}" stroke-width="${width}" stroke-linejoin="round" class="${cls}" ${cls === 'draw' ? 'pathLength="1"' : ''}/>`;
  const animate = (html, delay = 0, cls = 'enter') => `<g class="${cls}" style="animation-delay:${delay}s">${html}</g>`;
  const heading = (label, right) => text(17, 25, label, 21, ink, 700, 'start') + text(583, 25, right, 17, grey, 500, 'end');
  const foot = (label, color) => text(300, 394, label, 20, color, 650);
  const label = (x, y, w, s, color, active = false) => box(x - w / 2, y - 20, w, 40, active ? color : white, color) +
    text(x, y, s, 18, active ? white : color, 650);

  function arrow(x1, y1, x2, y2, color, pulse = false, width = 3) {
    const a = Math.atan2(y2 - y1, x2 - x1);
    const d = `M${x1} ${y1}L${x2 - 10 * Math.cos(a)} ${y2 - 10 * Math.sin(a)}`;
    return path(d, color, width) + (pulse ? path(d, white, width - 1, 'signal') : '') +
      `<path transform="translate(${x2} ${y2}) rotate(${a * 180 / Math.PI})" d="M0 0L-13 7V-7Z" fill="${color}"/>`;
  }

  function splitDiagram() {
    const root = light.trees[0].path[0];
    const groups = [root.count - root.kept, root.kept];
    return heading('第 1 棵树 · 第一次分裂', '训练样本数') +
      label(300, 87, 210, count(root.count) + ' 个目标', blue, true) +
      text(300, 139, '14 天前，邻仓加权需求大于 0 吗？', 21, ink, 650) +
      map(groups, (n, i) => {
        const x = i ? 439 : 161, color = i ? blue : green;
        return animate(arrow(300, 169, x, 223, color, true, 5) +
          text(x, 186, i ? '是' : '否', 20, color, 700) +
          label(x, 254, 174, count(n), color) +
          repeat(15, j => animate(dot(x - 56 + j % 5 * 28, 298 + Math.floor(j / 5) * 21, 7,
            j < Math.round(n / root.count * 15) ? color : '#e3eaf2'), .4 + j * .045)), .22);
      }) + foot('每组再找条件，直到没有合适的分法或达到上限', grey);
  }

  const questions = {
    11: ['邻仓需求大于 0？', '先看最早一天的邻仓', '历史窗口从 6 月 20 日开始。那天上海要 13 箱，杭州要 17 箱。按两仓的关联权重算，结果大于零，走右边。'],
    901: ['本仓公布促销？', '苏州有活动通知吗？', '这轮只标记了先行仓的活动。虽然苏州之后也会放量，7 月 6 日的苏州促销标记却是 0，所以走左边。'],
    898: ['目标日是周六？', '再看星期几', '7 月 6 日是星期六，这在做预测时已经知道。周六这一列取值为 1，走右边。'],
    0: ['目标仓是上海？', '这是上海的单子吗？', '五个仓共用同一套树。模型用五列 0 或 1 标记目标仓，这一次上海那一列是 0，走左边。'],
    1: ['目标仓是苏州？', '找到苏州的落点', '苏州这一列取值为 1，走右边。至此已经到达叶子，也就是这棵树给出数值的地方。'],
    2: ['目标仓是杭州？'],
  };
  function treePath(step) {
    const tree = light.trees[0];
    const x = i => i % 2 ? 356 : 244, y = i => 68 + i * 57;
    let graph = heading('第 1 棵树 · 苏州的路径', '两侧数字为训练样本数');
    for (let i = 0; i <= step; i++) {
      const b = tree.path[i], side = b.left ? 1 : -1;
      const other = x(i) + side * 191;
      const off = path(`M${x(i)} ${y(i)}L${other} ${y(i+1)}`, grey) +
        label(other, y(i+1), 102, count(b.count - b.kept), grey);
      if (i === step) graph += animate(off, .55, 'fade');
      const branch = path(`M${x(i)} ${y(i)}L${x(i+1)} ${y(i+1)}`, blue, 4, i === step ? 'draw' : '') +
        text(x(i+1) - side * 33, y(i) + 23, b.left ? '否' : '是', 17, blue, 700);
      graph += branch;
    }
    for (let i = 0; i <= step; i++) {
      const b = tree.path[i];
      graph += label(x(i), y(i), 191, questions[b.feature][0], blue, i === step);
      graph += text(x(i) + (b.left ? -1 : 1) * 136, y(i), count(b.count), 17, grey);
    }
    const last = step === tree.path.length - 1;
    return graph + animate(label(x(step+1), y(step+1), 191, last ? `叶子  ${num(tree.leaf)} 箱` :
      count(tree.path[step].kept) + ' 个样本', green, true), .55) +
      foot(last ? '807 个训练目标落在这里' : `已走过 ${step + 1} / 5 个分裂条件`, blue);
  }

  function corrections(n) {
    return heading('各棵树的贡献', '单位：箱') + map(light.trees, (tree, i) => {
      const x = 106 + i * 194;
      const drawn = i < n;
      const color = drawn ? blue : line;
      const shape = path(`M${x} 104l-44 46m44 -46l44 46m-88 0l-27 40m27 -40l27 40m61 -40l-27 40m27 -40l27 40`, color, 2.5) +
        map([[0,104],[-44,150],[44,150],[-71,190],[-17,190],[17,190],[71,190]], ([dx,y]) => dot(x+dx,y,9,y === 190 ? color : white,color));
      const treeLabel = text(x, 65, `第 ${i + 1} 棵`, 18, drawn ? ink : grey, 600);
      const output = drawn ? text(x, 239, (i && tree.leaf >= 0 ? '+' : '') + num(tree.leaf, [2,4,6][i]), 25, blue, 700) : '';
      return treeLabel + (i === n - 1 ? animate(shape) + animate(output, .5) : shape + output);
    }) + path('M45 272H555') + animate(text(300, 318, `累计  ${num(light.totals[n - 1], [2,4,6][n-1])} 箱`, 30, blue, 700), .85) +
      foot('树形为简图，贡献来自本次预测', grey);
  }

  function curve(validation) {
    const series = validation ? neural.validation : light.totals;
    const best = validation ? neural.best : series.length;
    const color = validation ? purple : blue;
    const limits = validation ? [2, 4] : [19, 19.6];
    const x = i => 77 + 482 * i / (series.length - 1);
    const y = v => 327 - 240 * (v - limits[0]) / (limits[1] - limits[0]);
    const d = map(series, (v,i) => `${i ? 'L' : 'M'}${x(i)} ${y(v)}`);
    return heading(validation ? '验证集 · 平均绝对误差' : '苏州 · 逐棵累计预测', '单位：箱') +
      repeat(5, i => {
        const value = limits[0] + i * (limits[1] - limits[0]) / 4;
        return path(`M77 ${y(value)}H559`, '#dbe4ef', 1.5) + text(63, y(value), num(value, validation ? 1 : 2), 17, grey, 500, 'end');
      }) + map(validation ? [1,20,40,60,83] : [1,45,90,135,183], t => text(x(t-1),352,t,18,grey)) +
      animate(path(d, color, 3.5), 0, 'sweep') + dot(x(0), y(series[0]), 5, color) +
      animate(dot(x(best-1), y(series[best-1]), 7, green, white) +
        label(x(best-1)-68, y(series[best-1])-39, 154, `${num(series[best-1], validation ? 3 : 2)} 箱`, green, true), 2.25) +
      foot(validation ? `训练轮次 · 第 ${best} 轮误差最低` : `树的数量 · 共保留 ${best} 棵`, color);
  }

  function sevenDays(model, reveal) {
    const values = forecast[ids[model]];
    const color = colors[model];
    return heading(`${names[model]} · 7 月 4 日预测`, '苏州 / 箱') +
      map(values, (v, i) => {
        const x = 66 + 78 * i, y = 315 - v * 5.55;
        const actual = promo[july(4)+i].demand, ay = 315 - actual * 5.55;
        return (i === 2 ? box(x - 38, 49, 76, 315, '#eaf0f8') : '') +
          animate(box(x-21,y,42,315-y,color,'none',3), i*.12,'grow') +
          animate(text(x,y-17,num(v),17,color,700), i*.12+.3) +
          text(x,340,`7/${4+i}`,18,i === 2 ? ink : grey, i === 2 ? 700 : 500) +
          (reveal && i === 2 ? animate(path(`M${x-32} ${ay}h64`,green,4) + text(x,ay-23,actual,24,green,700),1) : '');
      }) + foot(reveal ? `7 月 6 日需求 ${target.demand} 箱，低估 ${num(target.demand-values[2])} 箱` : '运输需要 2 天，今天发货看第 3 格', reveal ? red : color);
  }

  function trainNetwork(update) {
    const batch = neural.first;
    const color = update ? green : purple;
    const layers = ['历史', '记忆', '融合', '预测', '误差'];
    const sizes = [4, 5, 4, 3, 1];
    const cx = i => 64 + 118 * i, cy = (i, j) => 182 + (j - (sizes[i]-1)/2) * 35;
    const lines = repeat(4, i => repeat(sizes[i], j => repeat(sizes[i+1], k => {
      const a = `${cx(i)} ${cy(i,j)}`, b = `${cx(i+1)} ${cy(i+1,k)}`;
      const d = update ? `M${b}L${a}` : `M${a}L${b}`;
      return path(d, '#d3ddec', 1.5) + (k === j % sizes[i+1] && (!update || i > 0) ?
        animate(path(d, color, 3.5, 'draw'), (update ? 3-i : i)*.42, '') : '');
    })));
    const neurons = map(layers, (name, i) => text(cx(i), 71, name, 19, ink, 650) +
      repeat(sizes[i], j => dot(cx(i),cy(i,j),12,white,i === 4 ? red : purple) +
        animate(dot(cx(i),cy(i,j),7, update && i > 0 && i < 4 ? green : i === 4 ? red : purple),
          (update ? 4-i : i)*.42 + j*.04)));
    return heading(update ? '反向传播 · 更新参数' : '向前计算 · 得到误差', '网络结构示意') + lines + neurons +
      (update ? arrow(536, 295, 182, 295, color, true, 6) : arrow(64, 295, 536, 295, color, true, 6)) +
      text(300, 335, update ? '从误差倒着算，调节模型内部参数' : '根据输入计算预测，再与训练答案比较', 19, grey) +
      animate(foot(update ? `同一批误差  ${num(batch.before)} → ${num(batch.after)} 箱` : `第一批平均误差  ${num(batch.before)} 箱`, color), 1.9);
  }

  function heat(value) {
    const rgb = value < 0 ? '18,131,138' : '112,67,185';
    return `rgba(${rgb},${Math.min(.96, .08 + Math.abs(value) * 1.25)})`;
  }

  function memory() {
    const past = history[1];
    return heading('苏州 · 逐日更新记忆', '上：需求 / 箱') +
      map(past, (v,i) => {
        const x = 52 + i*38, h = v*4.35;
        return animate(box(x-12,172-h,24,h,purple,'none',3),i*.16,'grow') +
          animate(text(x,155-h,v,17,purple,650),i*.16) +
          animate(map(neural.states[i], (n,j) => box(x-16,192+j*4.4,32,4,heat(n),'none',0)), i*.16+.28);
      }) + text(52,353,'6/20',17,grey) + text(546,353,'7/3',17,grey) +
      animate(box(526,186,40,153,'none',purple,2), 2.52) +
      foot('下：每天的 32 个记忆值，紫为正，青为负', purple);
  }

  function messages(detail = false) {
    const cities = ['上海', '苏州', '杭州', '南京', '合肥'];
    const points = [[111,106],[460,177],[111,252],[257,328],[460,328]];
    const links = map(neural.weights, (row, i) => {
      if (!row[1]) return '';
      const [x,y] = points[i];
      return arrow(x+54,y+(i ? -11 : 11),397,177+(i ? 13 : -13),purple,true,4+row[1]*7) +
        text(280,y+(i ? 3 : -3),pct(row[1]),23,purple,700);
    });
    if (detail) {
      return heading('邻仓摘要 · 第一个数', '加权求和') + links +
        map([0,2], (i,j) => {
          const [x,y] = points[i];
          return text(x,y-46,cities[i],20,blue,650) + label(x,y,108,num(neural.local[i][0],4),blue) +
            animate(text(236,y+(j ? -49 : 49),num(neural.local[i][0]*neural.weights[i][1],4),19,purple,650),.45+j*.6);
        }) + text(460,125,'苏州收到',20,purple,650) +
        animate(label(460,177,118,num(neural.incoming[0],4),purple,true),1.85) +
        map(neural.incoming,(v,i) => animate(box(52+i*15.5,320,13,34,heat(v),'none',1),1.9+i*.035)) +
        animate(box(48,316,21,42,'none',purple,2),1.95) + foot('每个位置各算一次，得到 32 个数',purple);
    }
    return heading('五个区域仓 · 苏州收到的消息', '预测关联') + links +
      map(points, ([x,y],i) => {
        const c = i === 1 ? purple : i > 2 ? grey : blue;
        return dot(x,y,i === 1 ? 58 : 46,i === 1 ? purple : white,c) +
          text(x,y-7,cities[i],21,i === 1 ? white : c,700) +
          map(neural.local[i].slice(0,8),(v,j) => box(x-25+j*6.5,y+13,5,10,i === 1 ? white : heat(v),'none',1));
      }) + text(118,328,'无直接连边',18,grey) + foot('箭头传递历史摘要，不运送货物', purple);
  }

  function fuse() {
    const rows = [neural.local[1], neural.incoming, neural.fused];
    const rowNames = ['苏州自身', '邻仓合计', '融合结果'];
    return heading('把两份信息合在一起', '32 个数 / 行') +
      map(rows, (row,i) => {
        const y = [94,170,302][i];
        return animate(text(65,y,rowNames[i],19,ink,650) +
          map(row,(v,j) => box(133+j*13.5,y-20,11.5,40,heat(v),'none',1)), i*.62);
      }) + animate(arrow(350,204,350,269,purple,true,6) +
        text(181,237,'拼接、变换，再加回自身',18,grey),.9) +
      animate(foot(`第 2 个数：${num(rows[0][1],3)} → ${num(rows[2][1],3)}`,purple),1.6);
  }

  function scenariosPlot() {
    const x = i => 53 + 500*i/(promo.length-1), y = v => 321-v*6.35;
    return heading('同一个苏州仓 · 35 天', '每日需求 / 箱') +
      repeat(5, i => path(`M53 ${y(i*10)}H554`,line,1) + text(29,y(i*10),10*i,16,grey)) +
      map([6,19], start => box(x(july(start)) - 6,53,41,268,'#e0f4ee','none',0)) +
      map([promo,steady], (data, i) => animate(path(map(data, (r,j) => `${j ? 'L' : 'M'}${x(j)} ${y(r.demand)}`),i ? blue : green,3.5),i*.3,'sweep')) +
      map([0,july(6),july(19),34], i => text(x(i),345,md(promo[i].date),17,grey)) +
      dot(178,391,6,green) + text(237,391,'错峰促销',19,green,650) + dot(347,391,6,blue) + text(405,391,'平稳需求',19,blue,650);
  }

  function twins() {
    return heading('7 月 4 日 · 预测苏州 7 月 6 日', '箱') +
      map([steady,promo], (scene,i) => {
        const row = scene[july(6)], x = 160 + i * 280;
        return text(x,78,i ? '错峰促销' : '平稳需求',22,ink,700) +
          map([...row.ahead,row.demand],(v,j) => {
            const left = x - 112 + j*80, h = v*5.1, c = [blue,purple,green][j];
            return animate(box(left,310-h,64,h,c,'none',3), j === 2 ? 1.45 : .12*j,'grow') +
              animate(text(left+32,290-h,j === 2 ? v : num(v),19,c,700),j === 2 ? 1.9 : .4) +
              text(left+32,334,['树','图网络','需求'][j],17,grey);
          });
      }) + path('M300 55V345',line,1.5) + foot('同一模型给出相同预测，需求却相差 19 箱', green);
  }

  function wave(start) {
    const data = promo.slice(july(start), july(start) + 3);
    return heading('苏州 · 每天提前两天预测', '单位：箱') +
      map(data, (row,i) => {
        const x = 125 + i*175;
        return text(x,68,md(row.date),20,ink,700) + map([...row.ahead,row.demand],(v,j) => {
          const c = [blue,purple,green][j], y = 318 - v*5.1;
          return animate(box(x-68+j*48,y,40,318-y,c,'none',2), i*.32+j*.1, 'grow') +
            animate(text(x-48+j*48,y-16,j === 2 ? v : num(v,1),17,c,650),i*.32+j*.1+.35);
        });
      }) + map([...names,'仿真需求'],(n,i) => dot(69+i*170,371,6,[blue,purple,green][i]) +
        text(85+i*170,371,n,18,[blue,purple,green][i],650,'start'));
  }

  function debt() {
    const days = promo.slice(july(6),july(9));
    return heading('苏州 · 日末还欠多少箱？', '先还旧账，再供新单') +
      map(days, (day,i) => {
        const y = 99 + i*105, [a,b] = day.stock;
        return text(55,y,md(day.date),20,ink,700) + text(55,y+32,`要 ${day.demand}`,18,green) +
          map([a,b],(row,j) => {
            const width = row.backorder_end*7.4;
            return animate(box(114,y-21+36*j,width,30,colors[j],'none',3) +
              text(137+width,y-6+36*j,row.backorder_end,20,colors[j],700),i*.65+j*.18, 'sweep');
          });
      }) + foot('蓝：LightGBM 方案　紫：GNN 方案', grey);
  }

  function slide(chapter, phase, title, caption, calculation, note, draw) {
    return {chapter, phase, title, caption, calculation, note, draw};
  }
  function answer(model) {
    const v = predictions[model];
    return slide('对答案', '回测 · 7 月 6 日', '周六的需求翻了一倍',
      '这时才揭晓错峰促销场景的需求。模型猜到了周末会比平日忙，却没猜到这次会突然多出这么多订单。',
      `${target.demand} − ${num(v)} ≈ ${num(target.demand-v)} 箱`,
      '这是仿真中事后算出的预测误差。欠了几箱还要看原有库存、到货和旧欠单。', () => sevenDays(model, true));
  }
  const lightSlides = [
    slide('训练分裂','训练 · 学习怎么提问','一棵树怎样长出来？',
      '把不同仓、不同日期的训练记录放在一起。LightGBM 试着用不同条件分组，优先选预计能让整体预测误差下降更多的分法。这是第一棵树实际选中的问题。',
      '32 段 × 26 个预测日 × 5 仓 × 7 天\n= 29,120 个训练目标',
      '同一天的需求可能被不同预测日重复用到。这些目标并不独立。每棵树最多长出 15 个最终分组，叫作叶子。', splitDiagram),
    ...light.trees[0].path.map((b, i) => {
      const [, title, caption] = questions[b.feature];
      return slide('走决策树',`预测 · 第 1 棵树 · 判断 ${i+1}/5`,title,caption,
        `输入 ${num(b.value,b.feature === 11 ? 2 : 0)} ${b.left ? '≤' : '>'} 阈值 ≈ 0，向${b.left ? '左' : '右'}走\n${count(b.count)} → ${count(b.kept)} 个训练目标`,
        i === 0 ? '淡出的是这次没走的分支，换一条记录还可能用到。模型本身没有删掉它。' :
        i === 1 ? '标记为 0 表示没有公布本地活动，不等于一定不会有需求冲击。' :
        '树已经训练好。这里在按已有条件查找，不是拿 7 月 6 日的答案重新训练。', () => treePath(i));
    }),
    slide('逐棵修正','预测 · 第一棵树','这片叶子给出多少箱？',
      '一条记录在每棵树中只到达一个叶子。第一棵树给出的数已经包含模型的初始估计，后面每棵树只需要补一个差值。',
      `第一棵树：${num(light.trees[0].leaf)} 箱`,
      '叶子上的数是训练得到的预测贡献，不是样本数量，也不是发货指令。', () => corrections(1)),
    slide('逐棵修正','训练原理 · 第二棵树','上一棵树哪里还不准？',
      '训练时，模型根据已有预测和训练答案的偏差，学习下一棵树。目标是让绝对误差整体变小。预测时，把新树查到的修正量加上去。',
      '19.05 + 0.0475 = 19.0975 箱',
      '学习率 0.05 控制每次修正的幅度。这里读到的是已缩小的贡献，不要再乘一次。', () => corrections(2)),
    slide('逐棵修正','预测 · 第三棵树','之前的树还算数吗？',
      '算数。第三棵树也从自己的树根出发，找到一个叶子。把它的数加到前两棵的合计上。修正有时为正，也可以为负。',
      '19.0975 + 0.045125\n= 19.142625 箱',
      '这叫梯度提升。每一步都在已有模型的基础上改进，而不是让多棵树各投一票。', () => corrections(3)),
    slide('逐棵修正','预测 · 累加所有树',`为什么停在 ${light.totals.length} 棵？`,
      '训练时另留一批题做验证。连续 25 轮验证误差都没刷新最好成绩，就停止加树，取验证效果最好的版本。图中是这个版本对苏州这一单的累计预测。',
      `第 1 棵 ${num(light.totals[0])} → 第 ${light.totals.length} 棵 ${num(predictions[0])} 箱`,
      '纵轴放大了不足一箱的波动。这不是训练误差曲线，更不是朝着 7 月 6 日的答案逼近。', () => curve(false)),
    slide('七天预测','预测 · 7 月 4 日','为什么取第三格？',
      '历史只看到 7 月 3 日。把不同目标日的日历和预测跨度交给同一组树，得到七个数。今天就是第一格，运输要两天，所以今天发货对应第三格。',
      `7 月 4 日出发 → 7 月 6 日到\n预计需求 ${num(predictions[0])} 箱`,
      '预测可以带小数。调度器还要考虑其他仓的需求和运力，最后决定发多少整箱。', () => sevenDays(0,false)),
    answer(0),
  ];

  const {first, validation, best, local, weights, incoming} = neural;
  const gnnSlides = [
    slide('训练更新','训练 · 正向计算','先让网络试做一批题',
      '图神经网络（GNN）先读每个仓的历史，再把相关仓的消息合起来，给出未来需求。训练时有参考答案，差多少取绝对值，再求平均，就是平均绝对误差（MAE）。',
      `${first.windows} 个时间窗口 × 5 仓 × 7 天\n= ${count(first.targets)} 个训练目标`,
      '圆点示意各层的计算，不代表仓库。这里只用训练样本，误差已换算回箱数。', () => trainNetwork(false)),
    slide('训练更新','训练 · 反向传播','错了，究竟该调哪里？',
      '从误差往回算，估计每个参数稍微变一点，误差会往哪边走。这叫反向传播。Adam 是根据这些方向和历史变化来调整参数的算法。',
      `首次更新前 ${num(first.before)} 箱\n同一批再算 ${num(first.after)} 箱`,
      '这里记录了实际的第一次更新。变的是记忆、融合和输出层的参数，仓库之间的连线权重保持不变。', () => trainNetwork(true)),
    slide('验证选优','验证 · 换一批题','多练几轮一定更好？',
      `把训练样本过一遍叫一轮。每轮结束用另留的 8 段数据检查。第 ${best} 轮之后又练了 ${validation.length - best} 轮，验证误差仍没创新低，就恢复第 ${best} 轮的参数。`,
      `第 1 轮 ${num(validation[0],3)} 箱\n第 ${best} 轮 ${num(validation[best-1],3)} 箱`,
      '验证误差是许多预测的平均值，不能保证遇到某一天的突发需求也能猜准。', () => curve(true)),
    slide('历史记忆','预测 · 7 月 4 日','把两周压进 32 个数',
      '五个仓共用同一个记忆模块，叫门控循环单元（GRU）。它每天读入需求、日期等信息，决定哪些旧信息留下、哪些换成今天的新信息。',
      '6 月 20 日至 7 月 3 日\n每仓 14 天 → 一份 32 维摘要',
      '每一列下方是苏州当日的实际内部状态。颜色越深，数值离零越远。这些数不是库存，也没有固定的业务含义。',memory),
    slide('仓间消息','预测 · 传递信息','哪些仓能给苏州提示？',
      '每个区域仓是一个节点。去掉星期几的影响后，按公开训练段的销量正相关性，为每仓最多选两个来源。箭头叫边，权重表示这条消息占多少。',
      `杭州 ${pct(weights[2][1])} + 上海 ${pct(weights[0][1])} = 100%`,
      '图中只画苏州的入边。它们表示历史关联，不能证明促销一定会传过来。中心仓负责发货，不参与这个预测图。',messages),
    slide('仓间消息','预测 · 消息加权','传来的是一串数',
      '拿摘要的第一个数举例。上海和杭州各送来一个值，乘各自权重再相加。其余 31 个位置也这样算，得到一份邻仓摘要。',
      `${num(local[0][0],4)} × ${num(weights[0][1],4)}\n+ ${num(local[2][0],4)} × ${num(weights[2][1],4)} ≈ ${num(incoming[0],4)}`,
      '权重用的是训练段统计值。即使杭州权重大，也不代表苏州的订单有六成来自杭州。', () => messages(true)),
    slide('仓间消息','预测 · 信息融合','苏州怎么用邻仓消息？',
      '先把苏州和邻仓的摘要并排放在一起。用训练学到的参数把 64 个数变回 32 个，把负的改成零，再加回原来的苏州摘要。',
      '32 个本地值 + 32 个邻仓值\n拼成 64 个数 → 融合成 32 个数',
      '把负值改成零叫 ReLU。模型可以保留本地信息，并不需要把所有邻仓消息照单全收。', fuse),
    slide('七天预测','预测 · 7 月 4 日','把记忆翻译成需求',
      '把融合结果、目标日的日历、苏州已公布的活动和要往后看几天交给输出层。最后一步用 Softplus 把结果变成正数，再换算成箱数。',
      `7 月 4 日出发 → 7 月 6 日到\n预计需求 ${num(predictions[1])} 箱`,
      '七个日期各算一个数。7 月 4 日还没结束，不能把当天的实际需求当作历史。', () => sevenDays(1,false)),
    answer(1),
  ];

  const peaks = [
    slide('两种场景','对照 · 相同训练集','同一套模型，两份考卷',
      '32 段训练数据混合了平稳、单仓促销、同步促销和错峰促销。两种模型各训练一次，分别去跑两份 35 天的仿真，没有针对某份考卷重训。',
      '平稳需求：保留日常起伏\n错峰促销：另加两轮分批放量',
      '两个场景的起始库存、运输条件和随机背景相同。图中绿色区间是苏州受到影响的日期。',scenariosPlot),
    slide('同题对照','对照 · 7 月 6 日','为什么预测一模一样？',
      '7 月 4 日做苏州预测时，两个场景的历史相同，苏州都没有本地促销通知。模型看不到上海未来的活动标记，也还看不到上海 7 月 5 日的需求。',
      `平稳 ${steady[july(6)].demand} 箱，错峰 ${target.demand} 箱\n两种模型都只猜到约 19 箱`,
      '若只看平稳场景，两者都很接近。这个对照说明，模型能不能提前得到信号，和模型本身有多复杂同样重要。',twins),
    slide('第一轮','第一轮 · 7 月 6 至 8 日','两个模型都低估了高峰',
      '苏州运输要两天，所以 6 日看 4 日的预测，7 日看 5 日的预测。等到 6 日能读到上海 5 日的数据时，6 日当天发出的货只能赶上 8 日。',
      `7 日需求 ${promo[july(7)].demand} 箱\n提前两天预测 ${promo[july(7)].ahead.map(v=>num(v)).join(' / ')} 箱`,
      '8 日的需求也被低估，说明即使已经看到上海放量，这次两种模型仍未充分利用这个信号。',()=>wave(6)),
    slide('第二轮','第二轮 · 7 月 19 至 21 日','换一轮活动，结果呢？',
      '7 月 15 日南京先放量，19 日苏州才跟进。相隔 4 天，超过训练时设定的 1 至 2 天。两种模型连续三天都低估了需求。',
      `21 日需求 ${promo[july(21)].demand} 箱\n提前两天预测 ${promo[july(21)].ahead.map(v=>num(v)).join(' / ')} 箱`,
      '苏州没有来自南京的直接预测连线，LightGBM 则能读到所有仓的历史。仅凭这一轮，分不清滞后时间和连线各有多大影响。',()=>wave(19)),
    slide('欠单复盘','库存 · 7 月 6 至 8 日','订单最多那天，反而没欠最多？',
      '7 日需求最高，8 日欠单却更多，因为到货还要先补旧账。以蓝色方案为例，8 日带着 36 箱旧欠单，又来了 33 箱需求，只到货 13 箱，期初现货为零。',
      '7 月 8 日：36 + 33 − 13 = 56 箱\n两种方案日末都欠 56 箱',
      '欠单受库存、运输、到货和历史缺口共同影响。判断模型有没有猜中，应把提前两天的预测和目标日需求直接对比。',debt),
  ];

  const topics = {light: lightSlides, gnn: gnnSlides, peaks};
  const tabs = [...document.querySelectorAll('[data-tab]')];
  const speed = () => Number($('speed').value);
  const duration = 10000;
  let slides, index, timer, remaining, started, pace;
  const motion = () => $('stage').getAnimations({subtree:true});

  function transport() {
    const action = timer ? '暂停' : index === slides.length-1 ? '重新播放' : '播放';
    $('play').title = action + '（空格）';
    $('play').setAttribute('aria-label', action);
    $('play').querySelector('use').setAttribute('href', timer ? '#pause' : '#start');
  }

  function stop() {
    if (!timer) return;
    clearTimeout(timer);
    timer = null;
    remaining = Math.max(0, remaining - (performance.now()-started)*pace);
    for (const a of motion()) if (a.playState === 'running') a.pause();
    transport();
  }

  function start() {
    if (index === slides.length-1) show(0);
    started = performance.now();
    pace = speed();
    for (const a of motion()) {
      a.playbackRate = pace;
      if (a.playState === 'paused') a.play();
    }
    timer = setTimeout(() => {
      show(index+1);
      if (index < slides.length-1) start();
    }, remaining/pace);
    transport();
  }

  function show(i) {
    stop();
    index = Math.min(slides.length-1, Math.max(0, i));
    remaining = duration;
    const current = slides[index];
    for (const id of ['phase','title','caption','calculation','note']) $(id).textContent = current[id];
    $('stage').setAttribute('aria-label', current.title + '。' + current.calculation);
    $('stage').innerHTML = `<svg viewBox="0 0 600 420" aria-hidden="true">${current.draw()}</svg>`;
    for (const a of motion()) a.playbackRate = speed();
    $('progress').value = index;
    $('progress').setAttribute('aria-valuetext', `第 ${index+1} 步：${current.title}`);
    $('count').textContent = `${index+1} / ${slides.length}`;
    $('previous').disabled = index === 0;
    $('nextStep').disabled = index === slides.length-1;
    for (const button of $('chapters').children) {
      button.setAttribute('aria-current', button.dataset.chapter === current.chapter ? 'step' : 'false');
    }
    transport();
  }

  function select(topic) {
    document.body.dataset.topic = topic;
    slides = topics[topic];
    tabs.forEach(tab => tab.setAttribute('aria-pressed', tab.dataset.tab === topic));
    $('context').textContent = topic === 'peaks' ? '苏州仓 · 错峰促销与平稳需求' : '苏州仓 · 7 月 4 日预测 7 月 6 日需求';
    $('progress').max = slides.length-1;
    $('chapters').replaceChildren();
    const chapters = [...new Set(slides.map(s => s.chapter))];
    chapters.forEach((chapter,i) => {
      const button = document.createElement('button');
      button.dataset.chapter = chapter;
      button.innerHTML = `<span>0${i+1}</span>${chapter}`;
      button.onclick = () => show(slides.findIndex(s => s.chapter === chapter));
      $('chapters').append(button);
    });
    show(0);
  }

  tabs.forEach(tab => tab.onclick = () => select(tab.dataset.tab));
  $('previous').onclick = () => show(index-1);
  $('nextStep').onclick = () => show(index+1);
  $('progress').oninput = e => show(Number(e.target.value));
  $('restart').onclick = () => show(0);
  $('play').onclick = () => timer ? stop() : start();
  $('speed').onchange = () => {
    if (timer) { stop(); start(); }
    else for (const a of motion()) a.playbackRate = speed();
  };
  document.addEventListener('visibilitychange', () => { if (document.hidden) stop(); });
  document.addEventListener('keydown', e => {
    if (e.altKey || e.metaKey || e.ctrlKey || e.target.matches('input,select')) return;
    if (e.key === 'ArrowLeft') $('previous').click();
    else if (e.key === 'ArrowRight') $('nextStep').click();
    else if (e.code === 'Space' && !e.target.matches('button,a')) $('play').click();
    else return;
    e.preventDefault();
  });
  $('full').hidden = !document.fullscreenEnabled;
  $('full').onclick = async () => {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await document.documentElement.requestFullscreen();
    } catch { $('full').hidden = true; }
  };
  document.addEventListener('fullscreenchange', () => {
    $('full').title = document.fullscreenElement ? '退出全屏' : '全屏';
    $('full').setAttribute('aria-label', $('full').title);
  });
  select('light');
})();
