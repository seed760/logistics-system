// All scenes use the player's clock, including the quiz reveal and tree selector.
window.createLightClass = function (data, ui) {
  'use strict';
  const {light, history, target, slide, num, count, map, repeat, text, box, dot, path,
    animate, arrow, heading, foot, ink, grey, blue, green, red, line, white} = ui;
  const {trainCount, validCount, base, learningRate, patience, bestIteration, trainMAE, validMAE,
    groups, histogram, residualMedians} = data;
  const {trees, totals} = light;
  const route = trees[0].path;
  const leafSize = route.at(-1).kept;
  const rank = Math.ceil(leafSize / 2);
  const stop = validMAE.length;
  const prediction = totals.at(-1);
  const stock = target.stock[0];
  const wash = '#eaf1ff', mint = '#ddf5ed', blush = '#ffede9';
  const names = {R1:'上海', R2:'苏州', R3:'杭州'};
  const questions = {11:'邻仓加权需求', 901:'本仓促销', 898:'周六', 0:'上海仓', 1:'苏州仓', 2:'杭州仓'};
  const signed = n => (n > 0 ? '+' : '') + Number(num(n, 6));
  const mark = (x,y,s,c = blue,size = 27) => text(x,y,s,size,c,700);
  const band = (x,y,w,s,c = blue,bg = wash,size = 23) =>
    box(x-w/2,y-24,w,48,bg) + mark(x,y,s,c,size);
  const move = (html,x,y,delay) => `<g class="lgb-travel" style="--x:${x}px;--y:${y}px;animation-delay:${delay}s">${html}</g>`;
  const firstUpdate = signed(learningRate * residualMedians[0]);

  function sets() {
    return heading('一个仓 · 一个目标日', '一条预测题') +
      map([
        ['训练',count(trainCount),'用答案长树',blue,wash],
        ['验证',count(validCount),'用答案选轮数',green,mint],
        ['独立场景','？','封存答案',grey,'#eef2f7'],
      ], ([label,n,action,color,fill],i) => {
        const x = 106+i*194;
        return animate(box(x-88,89,176,223,white,line) + box(x-88,89,176,53,fill) +
          mark(x,115,label,color,24) + mark(x,195,n,color,38) + text(x,269,action,22),i*.65) +
          repeat(4,j => move(box(x-42+j*23,342,16,21,fill,color,2),0,-110,1.7+j*.12));
      }) + foot('训练和验证有标签，独立场景最后才对答案',grey);
  }

  function directions() {
    return heading('第一轮 · 三道练习算例','单位：箱') +
      band(300,89,248,`都先猜 ${base}`) +
      map([base-3,base,base+3],(actual,i) => {
        const x = 110+190*i, color = [red,grey,green][i];
        return animate(arrow(300,124,x,170,line,true,4) + text(x,202,`真实 ${actual}`,24),.3) +
          animate(mark(x,258,['高估','相等','低估'][i],color,26) +
            mark(x,319,signed(Math.sign(base-actual)),color,44),1+i*.5);
      }) + foot('梯度 = 预测减真实的符号',ink);
  }

  // Same four invented examples on both panels; no scores from this toy set.
  const values = [8,12,16,20];
  function thresholds() {
    return heading('小算例 · 昨天本仓需求','特征值 / 箱') +
      text(300,88,'把这一列从小到大排好',23) + path('M60 211H540') +
      map(values,(v,i) => {
        const x = 75+150*i;
        return animate(mark(x,152,v,blue,36) + dot(x,211,9,blue),i*.24) +
          (i === 0 ? '' : animate(path(`M${x-75} 185v59`,green,3) +
            mark(x-75,276,(values[i-1]+v)/2,green,29),.9+i*.38));
      }) + animate(band(300,351,380,'例如：(12 + 16) ÷ 2 = 14',green,mint),2.35);
  }

  function sendApart() {
    return heading('同一算例 · 试切在 14','红：高估　绿：低估') +
      band(300,145,274,'昨天需求 ≤ 14？') +
      map(['是 · 往下调','否 · 往上调'],(s,i) => {
        const x = 153+294*i, c = i ? green : red;
        return animate(arrow(300,178,x,235,c,true,4) + box(x-122,249,244,100,i ? mint : blush) +
          text(x,320,s,22,c,650),.35);
      }) + map(values,(v,i) => {
        const x = 102 + Math.floor(i/2)*294 + i%2*102;
        return text(111+i*126,72,v,24,grey) + move(mark(x,279,`${v}  ${i<2?'+1':'−1'}`,i<2?red:green,23),
          111+i*126-x,-180,.85+i*.25);
      }) + foot('分开后，每组都能朝同一方向改',green);
  }

  const winner = groups.reduce((a,b) => a.gain > b.gain ? a : b);
  const city = names[winner.id];
  const totalG = groups.reduce((sum,g) => sum+g.below-g.above,0);
  const winG = winner.below-winner.above;
  const question = route[3];
  function vote(choice) {
    const reveal = !!choice;
    const pick = names[choice];
    const title = !reveal ? '先把哪个仓单独分出？' :
      (pick ? (choice === winner.id ? '猜对了！' : `你选了${pick}，`) : '') + `${city}得分最高`;
    const frame = slide('长出分支','训练 · 第 1 棵树 · 第四问',title,
      reveal ? `分出${city}后，两边的梯度和分别是 ${signed(winG)} 和 ${signed(totalG-winG)}。按各组大小计分，这样分最能把两种方向隔开。` :
        '前三问筛出同一组练习。现在试着把一个仓和其余仓分开，哪种分法最能让两边各自往同一方向改？',
      reveal ? `梯度和 = 高估数 − 低估数\n${city}的分裂增益 ≈ ${num(winner.gain)}` :
        `这一组有 ${count(question.count)} 个训练目标\n每个候选都跟其余仓比`,
      '这里只展示三个候选。模型还会比较其他可用的特征和阈值。', () =>
        heading(`第 1 棵树 · 从 ${count(trainCount)} 题出发`,'沿这一支往下走') +
        map(route.slice(0,3),(b,i) => {
          const y = 72+42*i;
          return animate(mark(42,y,i+1,grey,20) +
            text(80,y,['14 天前邻仓加权需求 > 0','本仓未公布促销','目标日是周六'][i],21,ink,550,'start') +
            arrow(378,y,436,y,blue,true,4) + mark(510,y,count(b.kept),blue,25),reveal ? 0 : .5*i);
        }) + path('M18 185H582') +
        path('M202 194V311 M398 194V311',line) +
        map(groups,(g,i) => {
          const x = 104+196*i;
          return map(['高估','相等','低估'],(s,j) => text(x+(j-1)*58,211,s,18,[red,grey,green][j])) +
            animate(map([g.below,g.equal,g.above],(n,j) => mark(x+(j-1)*58,250,n,[red,grey,green][j],21)) +
            (reveal ? mark(x,298,`${winner===g?'最高 ':''}${num(g.gain)}`,winner===g?blue:grey,24) : ''),reveal ? i*.15 : 1.5);
        }));
    frame.controls = '<div class="lgb-cities">' + map(groups,g =>
      `<button data-state="${g.id}" aria-pressed="${choice===g.id}" ${reveal?'disabled':''}>${names[g.id]}</button>`)+
      `</div><button class="lgb-reveal" data-state="${reveal?'':'reveal'}">${reveal?'再试一次':'直接揭晓'}</button>`;
    if (!reveal) frame.auto = 'reveal';
    return frame;
  }
  const quiz = vote('');
  quiz.states = Object.fromEntries([...groups.map(g=>g.id),'reveal'].map(id=>[id,vote(id)]));

  function splitWarehouses() {
    const [a,b] = route.slice(3);
    return heading('第 1 棵树 · 两个独立标记','训练目标数') +
      band(300,85,320,`${count(a.count)} 题 · 上海仓？`) +
      animate(arrow(300,116,455,172,line) + arrow(300,116,168,172,blue,true,4) +
        band(455,203,215,`是 · ${count(a.count-a.kept)}`,grey,white) +
        band(168,203,248,`否 · ${count(a.kept)}`),.6) +
      animate(text(168,253,'苏州仓？',23,ink,650) + arrow(168,274,91,314,line) +
        arrow(168,274,302,314,blue,true,4) + band(91,346,162,`否 · ${b.count-b.kept}`,grey,white) +
        band(302,346,190,`是 · ${leafSize}`,white,blue,26),1.65) +
      animate(text(485,346,'到达叶子',23,blue,650),2.5);
  }

  let seen = 0;
  const bars = histogram.map(([demand,n]) => ({demand,n,end:seen+=n}));
  const median = bars.find(b=>b.end>=rank);
  const medianValue = residualMedians[0];
  function distribution() {
    const width = 530/(bars.at(-1).demand-bars[0].demand+1);
    const max = Math.max(...bars.map(b=>b.n));
    const x = d => 35+width*(d-bars[0].demand+.5);
    const pos = x(median.demand);
    return heading(`苏州叶 · ${leafSize} 个训练目标`,'横轴：真实需求 / 箱') +
      text(300,77,`第 ${median.end-median.n+1} 至 ${median.end} 位都是 ${median.demand} 箱`,23) +
      path('M35 266H565') + map(bars,b=>{
        const h = 133*b.n/max, active = b===median;
        return animate(box(x(b.demand)-width*.43,266-h,width*.86,h,active ? green : '#95b4ee','none',1),
          (b.end-b.n)/leafSize*1.8,'grow') + (active || Math.abs(b.demand-median.demand)*width>45 && b.demand%5===0 ?
            text(x(b.demand),288,b.demand,20,active?green:grey,650) : '');
      }) + animate(mark(pos,111,`${median.n} 题`,green,20) +
        box(35,322,530,12,line) + box(35,322,530*(median.end-median.n)/leafSize,12,blue) +
        box(35+530*(median.end-median.n)/leafSize,322,530*median.n/leafSize,12,green) +
        dot(300,328,9,ink,white) + text(35,369,'第 1 位',19,grey,550,'start') +
        mark(300,370,`第 ${rank} 位 · ${median.demand} 箱`,green,25) +
        text(565,369,`第 ${leafSize} 位`,19,grey,550,'end'),2);
  }

  function updateAll() {
    return heading('第 1 棵树 · 每片叶各自更新','合并展示其余叶') +
      map([['苏州这一叶',count(leafSize),`${base} → ${trees[0].leaf}`],
        ['其他叶子',count(trainCount-leafSize),'各加各的修正']],([s,n,t],i) => {
        const x = 150+300*i, c = i?green:blue;
        return animate(text(x,92,s,24) + mark(x,147,n,c,35) + band(x,208,256,t,c,i?mint:wash),.4*i) +
          arrow(x,249,300,319,c,true,5) + repeat(5,j=>move(dot(260+16*j+16*i,334,6,c),x-300,-85,.7+.16*j));
      }) + animate(foot(`下一轮仍有 ${count(trainCount)} 个训练目标`,blue),1.9);
  }

  function rounds() {
    return heading('每轮从全部练习重新分组','跟踪苏州这条路径') +
      map(['树','残差中位数','叶修正','累计预测'],(s,i)=>text([46,183,351,510][i],90,s,22,grey)) +
      map(trees,(tree,i)=>{
        const y = 146+i*80;
        return animate(box(12,y-31,576,62,i===0?wash:mint) + mark(46,y,i+1) +
          mark(183,y,signed(residualMedians[i]),ink,24) + mark(351,y,signed(i?tree.leaf:tree.leaf-base),green,24),i*1.2) +
          animate(mark(510,y,totals[i],blue,25),.5+i*1.2);
      }) + foot(`每片叶子的修正 = 残差中位数 × ${learningRate}`,green);
  }

  function chart(validation) {
    const lines = validation ? [trainMAE,validMAE] : [totals];
    const n = lines[0].length;
    const lo = Math.floor(Math.min(...lines.flat())*10)/10;
    const hi = Math.ceil(Math.max(...lines.flat())*10)/10;
    const x = i=>80+471*i/(n-1);
    const y = v=>313-220*(v-lo)/(hi-lo);
    const ticks = validation ? [1,Math.round(n/3),Math.round(n*2/3),bestIteration,n] : [1,45,90,135,n];
    const bestX = x(bestIteration-1);
    return heading(validation?'每轮平均绝对误差':'苏州 · 每加一棵树后的预测','单位：箱') +
      (validation ? mark(189,63,'训练',blue,21)+mark(291,63,'验证',green,21) +
        box(bestX,92,x(n-1)-bestX,221,blush,'none',0) : mark(300,62,`第一棵 ${totals[0]} → 最后 ${num(prediction)}`,blue,22)) +
      repeat(5,i=>{
        const v = lo+i*(hi-lo)/4;
        return text(65,y(v),num(v),19,grey,500,'end') + path(`M80 ${y(v)}H551`,line,1);
      }) + map(ticks,t=>text(x(t-1),340,t,20,t===bestIteration?green:grey,650)) +
      map(lines,(series,k)=>animate(path(map(series,(v,i)=>`${i?'L':'M'}${x(i)} ${y(v)}`),k?green:blue,3.7),0,'sweep')) +
      animate(path(`M${bestX} 92V313`,green,1.5)+dot(bestX,y(lines.at(-1)[bestIteration-1]),7,green,white) +
        foot(validation ? `第 ${bestIteration} 轮验证最优，第 ${stop} 轮才停` : `累计 ${n} 棵 ≈ ${num(prediction)} 箱`,green),2.5);
  }

  function freeze() {
    return heading('训练结束','独立场景还没开卷') +
      animate(band(300,84,259,`${count(trainCount)} 道练习`,grey,white),.25,'fade') +
      repeat(5,i=>{
        const x=80+i*110;
        return animate(path(`M${x} 177v30h-29v35 M${x} 207h29v35`,blue,4) +
          dot(x,177,12,blue) + box(x-42,237,26,23,mint,green,3)+box(x+16,237,26,23,wash,blue,3),.22*i);
      }) + animate(band(300,327,429,`锁定 ${bestIteration} 棵树的条件和叶值`,white,blue,24) +
        foot('新题只查树，不再修改模型',ink),1.45);
  }

  function exam() {
    const days = history[1];
    return heading('错峰促销 · 苏州仓','7 月 4 日决策前') +
      text(300,80,'已知的 14 天需求 / 箱',22) + map(days,(v,i)=>{
        const x = 40+i*40, h = v*5;
        return animate(box(x-12,245-h,24,h,i===days.length-1?blue:'#95b4ee','none',3),.08*i,'grow') +
          animate(text(x,225-h,v,19),.08*i+.5);
      }) + text(40,269,'6/20',19,grey) + text(580,269,'截至 7/3',19,grey,500,'end') +
      animate(band(300,327,532,'目标：7 月 6 日 · 周六 · 苏州促销标记为 0'),1.7) +
      foot('当天需求：？',green);
  }

  function search(i) {
    const tree = trees[i];
    const frame = slide('闭卷预测',`预测 · 第 ${i+1} 棵树`,'没有答案，怎么走树？',
      '只把已知特征和阈值比大小。每问选一边，到底后读出一片叶子的数。淡色分支还在，别的题可能走那里。',
      `第 ${i+1} 棵树 → ${i?signed(tree.leaf):tree.leaf} 箱`,
      '这里的阈值都接近 0。邻仓指 14 天前的加权需求，其余列是 0 或 1 的标记。',()=>
        heading('同一道苏州题 · 每棵只取一叶','≤ 往左，> 往右') +
        map(tree.path,(b,j)=>{
          const y=74+52*j, side=b.left?-1:1;
          const d=`M300 ${y+17}l${side*37} 9l${-side*37} 9`;
          return animate(text(22,y,questions[b.feature],22,ink,600,'start') +
            text(212,y,Number(num(b.value)),23,blue,700) + dot(300,y,11,blue) +
            path(d,blue,4) + animate(path(`M300 ${y+17}l${-side*37} 9h${-side*37}`,grey,4)+
              dot(300-side*74,y+26,6,grey),.45+j*.63,'fade') +
            text(469,y,`${b.left?'≤':'>'} ${Number(num(b.threshold))}　走${b.left?'左':'右'}`,22,blue,650),j*.63);
        }) + animate(mark(300,338,`叶值 ${i?signed(tree.leaf):tree.leaf} 箱`,green,25),3.2));
    frame.controls = '<div class="lgb-trees">'+map(trees,(_,j)=>
      `<button data-state="${j||''}" aria-pressed="${i===j}">第 ${j+1} 棵</button>`)+'</div>';
    frame.duration = 6500;
    if (i+1<trees.length) frame.auto = String(i+1);
    return frame;
  }
  const lookup = search(0);
  lookup.states = {'1': search(1), '2': search(2)};

  const error = num(target.demand-prediction);
  function reveal() {
    return heading('7 月 6 日 · 苏州仓','单位：箱') +
      map([['模型预测',prediction,blue],['实际需求',target.demand,green]],([s,v,c],i)=>{
        const y=100+i*82, w=336*v/target.demand;
        return text(72,y,s,22,ink,650) + animate(box(140,y-20,w,40,c),.9*i,'sweep') +
          animate(mark(185+w,y,i?v:num(v),c,27),.5+.9*i);
      }) + animate(mark(300,250,`预测少了 ${error} 箱`,red,28),2) +
      animate(path('M26 286H574') + text(300,322,`期初 ${stock.on_hand_start} + 到货 ${stock.inbound_arrivals} = 可供 ${stock.on_hand_start+stock.inbound_arrivals} 箱`,23) +
        mark(300,379,`日末欠单 ${stock.backorder_end} 箱`,ink,28),3.15);
  }

  return [
    slide('准备练习','训练前 · 分三批题','哪些答案可以用？',
      '一道题问一个仓在某一天需要几箱。训练题有真实需求作标签，验证题帮我们挑模型。独立场景留到最后考试。',
      `32 段 × 26 个预测日 × 5 仓 × 7 天\n= ${count(trainCount)} 个训练目标`,
      '同一个目标日可以从不同日期预测，所以这些题并不独立。',sets),
    slide('准备练习','训练 · 初始预测','每道练习先猜多少？',
      `把训练答案排序，中间是 ${base} 箱。所有题都从这里起步。先只看猜高还是猜低，暂时不管差多少。`,
      '高估 +1　相等 0　低估 −1',
      '这是绝对误差的梯度。+1 表示猜高了，修正时反而要往下调。',directions),
    slide('长出分支','训练 · 找候选阈值','树的问题从哪来？',
      '从表里取一列已知信息，叫作特征。相邻的不同数值之间可以划线，试问这一列是否小于或等于这条线。',
      '昨天需求 ≤ 14 箱？',
      '中点只是小算例。实际 LightGBM 会先把相近的数值分箱，再试分箱边界。',thresholds),
    slide('长出分支','训练 · 评比分法','为什么这样分有用？',
      '本来有的题要往上改，有的要往下改，挤在一起会互相抵消。分开后，每边可以各改各的。',
      '每组得分 = 梯度和² ÷ 题数\n增益 = 两边得分之和 − 原组得分',
      '增益是比较候选分法的分数，不是实际少错了几箱。',sendApart),
    quiz,
    slide('长出分支','训练 · 第 1 棵树 · 第五问',`${leafSize} 道题从哪来？`,
      '“是上海仓”和“是苏州仓”是两列独立的是非题。不是上海，仍可能是苏州或杭州，所以要再问一次。',
      `上海标记 0 → ${count(question.kept)} 题\n苏州标记 1 → ${leafSize} 题`,
      '走到不再分叉的地方就叫到达叶子。这里全是训练目标，不是验证集。',splitWarehouses),
    slide('逐棵修正','训练 · 算出叶值',`为什么看第 ${rank} 位？`,
      `按真实需求排序，正中间是 ${median.demand} 箱。大家先前都猜 ${base}，所以带符号残差的中位数是 ${median.demand} − ${base} = ${medianValue} 箱。`,
      `${medianValue} × 学习率 ${learningRate} → ${firstUpdate}\n${base} ${firstUpdate} = ${totals[0]} 箱`,
      '残差 = 真实 − 当前预测。这里取中位数，不是平均误差。柱高代表题数。',distribution),
    slide('逐棵修正','训练 · 全体更新','其他练习去哪了？',
      '每道题都落到某一片叶。每片叶按自己的残差中位数算出修正，再给里面每道题加上同一个数。',
      `${count(leafSize)} + ${count(trainCount-leafSize)} = ${count(trainCount)} 题`,
      '叶子记住一个预测贡献，不需要存下整组练习的答案。',updateAll),
    slide('逐棵修正','训练 · 再长两棵树','下一轮还能都减 19 吗？',
      `不能。每道题要减去各自最新的预测，再重新分组。第 2、3 棵在第二问都改问“${questions[trees[1].path[1].feature]}？”`,
      `第 2 棵：${totals[0]} + ${Number(num(trees[1].leaf,6))}\n= ${totals[1]} 箱`,
      '即使某些题又分到一起，前一轮改过了，这一轮的残差也会变。',rounds),
    slide('验证选优','验证 · 早停','还要继续长树吗？',
      `每加一棵就算一次平均绝对误差（MAE），越低越好。验证误差连续 ${patience} 轮没有创新低，就停止训练。`,
      `验证最低 ${num(validMAE[bestIteration-1],4)} 箱\n第 ${stop} 轮停，保留前 ${bestIteration} 棵`,
      '浅红色是等待改进的轮次。选模型看验证题，不看独立场景。',()=>chart(true)),
    slide('验证选优','训练结束 · 固定模型','把练习题收起来',
      '留下每个分叉的问题、阈值和每片叶的数。接下来只按这些规则查数，不再利用答案分组。',
      `${bestIteration} 棵树 → 一套固定规则`,
      '图中只示意部分树。考试时不会根据真实需求再改叶值。',freeze),
    slide('闭卷预测','独立场景 · 7 月 4 日','苏州周六要几箱？',
      '现在只能看到截至 7 月 3 日的各仓历史，以及提前知道的日历和促销通知。苏州这天没有公布活动。',
      '7 月 4 日发货 → 7 月 6 日到货',
      '七天预测的第一格就是 4 日。苏州运输要两天，所以关注第三格。',exam),
    lookup,
    slide('闭卷预测','预测 · 累加叶值','基准只算一次',
      `第一棵的 ${trees[0].leaf} 已经包含初猜 ${base}。后面只加修正，不再加一次基准，也不用除以树的数量。`,
      `${trees[0].leaf} ${signed(trees[1].leaf)} ${signed(trees[2].leaf)} …\n≈ ${num(prediction)} 箱`,
      '曲线是同一道题的累计预测，不是训练误差。预测也不是直接的发货量。',()=>chart(false)),
    slide('对答案','独立场景 · 7 月 6 日','少估多少，就欠多少吗？',
      `实际需求 ${target.demand} 箱。两天前发的货今天到，加上期初库存，共满足 ${stock.demand_met_from_stock} 箱。当天没有旧欠单。`,
      `少估 ${target.demand} − ${num(prediction)} ≈ ${error} 箱\n欠单 ${target.demand} − ${stock.demand_met_from_stock} = ${stock.backorder_end} 箱`,
      '预测误差比较预测和需求，欠单还取决于库存、到货和旧欠单。',reveal),
  ];
};
