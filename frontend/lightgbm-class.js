// All scenes use the player's clock, including the quiz reveal and tree selector.
window.createLightClass = function (data, ui) {
  'use strict';
  const {light, history, target, slide, num, count, map, repeat, text, box, dot, path,
    animate, arrow, heading, foot, ink, grey, blue, green, red, line, white} = ui;
  const {trainCount, validCount, base, learningRate, patience, bestIteration, trainMAE, validMAE,
    groups, histogram, residualMedians, examples, featureCount} = data;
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

  // Opening storyboard. All quantities refer to the same simulation as the later close-ups.
  function parcel(x,y) {
    return box(x,y,39,32,'#ffdc9b','#ae7225',3) + box(x+15,y,9,14,'#da9b41','none',0) +
      path(`M${x+5} ${y+25}h10`,'#91601e',2);
  }

  function warehouse() {
    return heading('周四 · 苏州仓','周六的需求还不知道') +
      path('M24 157L166 76L308 157 M38 153V341H294V153',ink,6) +
      box(57,163,218,178,wash,line) + path('M28 342H306',ink,5) +
      mark(166,132,'苏州',ink,23) +
      repeat(base,i=>move(parcel(61+i%5*43,305-Math.floor(i/5)*42),0,-64,.07*i)) +
      arrow(320,244,362,244,blue,true,4) +
      animate(box(379,114,195,215,white,line) + box(379,114,195,53,blue) +
        mark(476,140,'7 月 6 日',white,23) + text(476,201,'先猜',22,grey) +
        mark(476,263,`${base} 箱`,blue,48),1.3) +
      foot('先有一个起点，再从旧记录里学着改',ink);
  }

  function opposite() {
    return heading('第一棵树 · 同一批周六练习','节选两个仓') +
      band(300,88,262,`都先猜 ${base} 箱`) +
      map([groups[0],groups[2]],(g,i)=>{
        const y = 179+i*121, n = g.below+g.equal+g.above, high = g.below > g.above;
        const c = high ? red : green;
        return animate(mark(69,y,names[g.id],ink,26) +
          text(122,y-22,`${n} 次里，${high?g.below:g.above} 次猜${high?'高':'低'}了`,22,ink,550,'start') +
          box(122,y+5,302,23,'#e6ebf1') +
          animate(box(122,y+5,302*(high?g.below:g.above)/n,23,c),.4+i*.95,'sweep') +
          arrow(470,y+(high?-24:24),470,y+(high?24:-24),c,false,5) +
          mark(532,y,high?'调低':'调高',c,25),.2+i*.95);
      }) + foot('一起加，会让上海更偏；一起减，杭州更偏',ink);
  }

  function branchStory() {
    return heading('第一棵树 · 只画出其中一支','练习按情况分开') +
      band(300,82,270,'是上海仓吗？',ink,white,26) +
      animate(path('M300 107V132H102V166 M300 132H405V166',blue,4) +
        band(102,191,154,'是 · 上海',red,blush) + band(405,191,290,'否，再问是苏州吗？'),.6) +
      animate(path('M405 216V242H306V272 M405 242H499V272',blue,4) +
        band(306,296,161,'是 · 苏州',blue,wash) + band(499,296,161,'否 · 杭州',green,mint),1.5) +
      animate(mark(102,251,'往下调',red,25) + mark(306,355,`${firstUpdate} 箱`,blue,28) +
        mark(499,355,'往上调',green,25),2.3);
  }

  // A miniature tree stands for one fixed set of questions, not its full topology.
  function sapling(x,y,color) {
    return path(`M${x} ${y}v19h-29v22 M${x} ${y+19}h29v22`,color,4) +
      dot(x,y,10,color) + dot(x-29,y+41,8,white,color) + dot(x+29,y+41,8,color);
  }

  function moreTrees() {
    const down = totals.findIndex((v,i)=>i>1 && v<totals[i-1]);
    const y = i=>320-200*(totals[i]-base)/(totals[down-1]-base);
    const x = i=>77+i*45;
    return heading('同一道苏州题 · 逐次修改','单位：箱') +
      animate(mark(78,90,'先往上调',green,24) + sapling(78,134,green)) +
      path('M32 320H568',line,2) + dot(32,320,8,ink) + mark(52,356,`起点 ${base}`,ink,22) +
      map(totals.slice(0,down+1),(_,i)=>{
        const c=i===down?red:green;
        return animate(path(`M${x(i-1)} ${i?y(i-1):320}L${x(i)} ${y(i)}`,c,5)+
          dot(x(i),y(i),i===down?10:7,c,white),.23*i);
      }) + animate(mark(x(0)+15,y(0)-37,totals[0],green,22),.5) +
      animate(text(x(down-1),80,`第 ${down} 棵 · ${num(totals[down-1])}`,23,ink,650),.23*(down-1)) +
      animate(arrow(x(down),y(down)+19,x(down),213,red,false,4) +
        mark(456,243,`第 ${down+1} 棵 · ${num(totals[down])}`,red,24) +
        text(456,282,'这次往回调',23,red,650),.23*down+.4) +
      foot('一个点代表加一棵树后的预测，纵向放大了变化',grey);
  }

  function newOrder() {
    return heading('7 月 4 日 · 收到新题','苏州仓') +
      box(32,63,536,97,white,line) + box(32,63,8,97,blue) +
      mark(135,95,'7 月 6 日',ink,25) + text(135,131,'周六',22,grey) +
      path('M232 80V144') + text(318,95,'本仓促销',22,grey) + mark(318,131,'未公布',ink,22) +
      path('M406 80V144') + text(487,95,'实际需求',22,grey) + mark(487,131,'？',ink,29) +
      map([0,1,2,bestIteration-1],(i,j)=>{
        const x=78+j*148;
        return animate(sapling(x,212,blue) + text(x,292,`第 ${i+1} 棵`,22,ink,600) +
          (j ? (j===3 ? mark(x-74,235,'…',grey) : arrow(x-103,234,x-45,234,blue,true,3)) : ''),.5*j);
      }) + animate(band(300,364,396,`合起来预测 ${num(prediction)} 箱`,white,blue,28),2.4);
  }

  function story(i,title,caption,point,note,draw) {
    return slide('先看故事',`看懂大意 · ${i} / 5`,title,caption,point,note,draw);
  }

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

  const values = examples.map(e=>e.yesterday);
  const gradients = examples.map(e=>Math.sign(base-e.demand));
  const cuts = values.slice(1).map((v,i)=>(v+values[i])/2);
  const tone = g => g>0 ? red : g<0 ? green : grey;

  function matrix() {
    const xs = [46,147,260,362,441,531];
    return heading(`训练表 · ${count(trainCount)} 行 × ${featureCount} 列`,'苏州 · 第 3 天') +
      box(14,67,449,261,white,line) + box(478,67,106,261,mint) +
      animate(box(91,67,112,261,wash,blue),1.7) +
      map(['题','昨天需求','周六','促销','…','答案'],(s,i)=>mark(xs[i],95,s,i===1?blue:i===5?green:ink,22)) +
      map(examples,(e,i)=>animate(path(`M24 ${121+i*50}H453`,line,1) +
        map(['ABCD'[i],e.yesterday,e.saturday,e.promo,'…',e.demand],(v,j)=>
          text(xs[j],147+i*50,v,24,j===1?blue:j===5?green:ink,600)),.3*i)) +
      animate(mark(235,366,'特征：做判断的线索',blue,23) + mark(530,366,'标签',green,23),1.4);
  }

  function directions() {
    return heading(`这四题都先猜 ${base} 箱`,'第一轮 · 只看方向') +
      map(['题','实际','猜得怎样','梯度','要怎么改'],(s,i)=>text([47,146,278,406,526][i],88,s,22,grey)) +
      map(examples,(e,i)=>{
        const g=gradients[i], c=tone(g), y=145+i*59;
        return animate(box(18,y-25,564,50,g>0?blush:mint) + mark(47,y,'ABCD'[i],ink,23) +
          mark(146,y,e.demand,ink,25) + mark(278,y,g>0?'猜高了':'猜低了',c,23),i*.32) +
          animate(mark(406,y,signed(g),c,26)+mark(526,y,g>0?'↓ 调低':'↑ 调高',c,23),1.4+i*.22);
      }) + foot('刚好猜中时，梯度记作 0',grey);
  }

  function thresholds() {
    return heading('取出一列 · 昨天需求','同四题 / 箱') +
      text(300,88,'把这一列从小到大排好',23) + path('M60 211H540') +
      map(values,(v,i) => {
        const x = 75+150*i;
        return animate(mark(x,152,`${'ABCD'[i]}  ${v}`,blue,30) + dot(x,211,9,blue),i*.24) +
          (i === 0 ? '' : animate(path(`M${x-75} 185v59`,green,3) +
            mark(x-75,276,cuts[i-1],green,29),.9+i*.38));
      }) + animate(band(300,351,404,`例如：(${values[1]} + ${values[2]}) ÷ 2 = ${cuts[1]}`,green,mint),2.35);
  }

  // Hand calculation for this unweighted L1 configuration; four rows cannot form a real leaf.
  function score(gs) {
    return gs.reduce((sum,g)=>sum+g,0)**2/gs.length;
  }

  function trial(k) {
    const parts = [gradients.slice(0,k+1),gradients.slice(k+1)];
    const [a,b] = parts.map(score), before = score(gradients);
    const gain = a+b-before;
    const frame = slide('长出分支','手算实验 · 四条记录','分界线放在哪里？',
      k===1 ? '左边都要调低，右边都要调高。梯度不再互相抵消，这种分法在三种里得分最高。' :
        `看${k===0?'右':'左'}边，既有要调高的，也有要调低的。把它们放在同一组，两个方向会互相抵消。`,
      `组得分 = 梯度和的平方 ÷ 题数\n增益 = 左组得分 + 右组得分 − 原组得分`,
      '增益衡量分开调整有多划算，不是少错几箱。这里只练算法，正式训练不会拿四条记录单独长树。',()=>
        heading(`昨天需求 ≤ ${cuts[k]} 箱？`,'题号 · 昨天需求') +
        map(values,(v,i)=>mark(90+140*i,79,`${'ABCD'[i]}  ${v}`,blue,25)) +
        path(`M${160+140*k} 52v55`,ink,3) +
        map(parts,(gs,j)=>{
          const x=155+j*290, total=gs.reduce((s,g)=>s+g,0);
          return box(x-137,128,274,138,white,line) + text(x,151,j?'否 · 右组':'是 · 左组',20,grey) +
            map(gs,(g,h)=>{
              const q=j?k+1+h:h, pos=x+(h-(gs.length-1)/2)*85;
              return move(mark(pos,193,`${'ABCD'[q]} ${signed(g)}`,tone(g),23),90+140*q-pos,-88,.14*q);
            }) + animate(text(x,239,`(${signed(total)})² ÷ ${gs.length} = ${num(score(gs))}`,21,ink,650),1.1);
        }) + animate(mark(300,311,`增益：${num(a)} + ${num(b)} − ${before} = ${num(gain)}`,blue,25),1.65));
    frame.controls='<div class="lgb-trees">'+map(cuts,(v,i)=>
      `<button data-state="${i||''}" aria-pressed="${i===k}">切在 ${v}</button>` )+'</div>';
    frame.duration=6000;
    if (k!==1) frame.auto=k===0?'2':'1';
    return frame;
  }
  const splitTrial=trial(0);
  splitTrial.states={'1':trial(1),'2':trial(2)};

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

  function residualExample() {
    const rows = [[14,16],[20,15],[24,23]];
    return heading('假设下一棵树把三题分到一起','示意 / 箱') +
      map(['实际','当前预测','还差多少'],(s,i)=>text(92+203*i,82,s,23,grey)) +
      map(rows,([actual,guess],i)=>{
        const y=139+i*60, r=actual-guess;
        return animate(mark(92,y,actual,ink)+mark(188,y,'−',grey)+mark(295,y,guess,ink)+
          mark(398,y,'=',grey)+mark(498,y,signed(r),r>0?green:red),i*.5);
      }) + animate(path('M30 297H570') + text(107,348,'残差排序',23,ink) +
        map(rows.map(([a,b])=>a-b).sort((a,b)=>a-b),(v,i)=>i===1 ?
          band(353,348,97,signed(v),white,blue,26):mark(353+(i-1)*128,348,signed(v),grey,26)),1.8);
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
    story(1,'周六，苏州仓要几箱？',
      `假如你负责备货，先从过去的记录里挑一个居中的数：${base} 箱。什么情况下，你会把这个数调高或调低？`,
      '可以把 LightGBM 想成一个“经验提取器”。',
      '它先从有答案的旧题里学怎么改，再把学到的办法用在新题上。',warehouse),
    story(2,'每个仓都多猜一箱，行吗？',
      `翻开一批条件相近的旧题。同样猜 ${base} 箱，上海常常嫌多，杭州却常常不够。给所有仓一起加一箱，反而会让不少题错得更远。`,
      '先把需要不同改法的情况分开。',
      '这是训练记录中的一个分组，不代表上海总比杭州需求低。',opposite),
    story(3,'把经验写成一棵树',
      '每问一个是非题，旧记录就分成两路。几次分岔连在一起，就成了一棵决策树。每条路的尽头叫叶子。',
      `走到这片苏州叶子，就给原来的预测加 ${Number(firstUpdate)} 箱。`,
      '一条经验有两部分：什么情况下用，以及用时加减多少。',branchStory),
    story(4,'改过一次，还猜得偏吗？',
      '再拿改过的预测和旧题答案比较。哪里还偏，就再长一棵树去补。新树可以往回调，之前的树原样保留。',
      '每棵新树都在修正前面所有树合起来的预测。',
      '另外留一批题检验效果。继续加树也没进步时，就选回表现最好的一版。',moreTrees),
    story(5,'不看答案，也能用经验',
      '现在轮到苏州这道新题。只看当时知道的线索，在每棵树上走一条路，取出一个学好的数，把它们加起来。',
      '训练时学会怎么改，预测时照着改。',
      `这就是 ${bestIteration} 棵树给出的预测。回到第一棵树：它怎么知道该问什么，又为什么只加 ${Number(firstUpdate)} 箱？`,newOrder),
    slide('拆开原理','拆开原理 · 分三批题','哪些答案可以用？',
      '一道题问一个仓在某一天需要几箱。训练题有真实需求作标签，验证题帮我们挑模型。独立场景留到最后考试。',
      `32 段 × 26 个预测日 × 5 仓 × 7 天\n= ${count(trainCount)} 个训练目标`,
      '同一个目标日可以从不同日期预测，所以这些题并不独立。',sets),
    slide('拆开原理','训练 · 读表','模型能看到哪些线索？',
      '一行是一道题，一列是一种线索，叫特征。这里选了四道苏州题，都从决策日算起预测第 3 天。周六和促销两列里，1 表示是，0 表示否。',
      `${count(trainCount)} 行 × ${featureCount} 列特征\n真实需求是另放的答案，叫标签。`,
      '这张数表叫特征矩阵。昨天需求取自苏州的历史记录，昨天是指做预测的前一天。',matrix),
    slide('拆开原理','训练 · 初始预测','先看方向，还是看差多少？',
      `把全部训练答案排序，中间的数是 ${base} 箱，叫中位数。用它起步，再看每题猜高还是猜低。`,
      '高估 +1　相等 0　低估 −1',
      '这里对绝对误差按预测值求导，得到梯度。正号表示再加会更错，所以应该往下调。',directions),
    slide('长出分支','训练 · 找候选阈值','树的问题从哪来？',
      '人先决定提供哪些线索。机器再从每列取值中找分界线，叫阈值。把列名和阈值合起来，就成了一道是非题。',
      `比如：昨天需求 ≤ ${cuts[1]} 箱？`,
      '这里取相邻值的中点来手算。实际训练会先把数值按范围归入各档，叫分箱，再试档与档之间的边界。',thresholds),
    splitTrial,
    quiz,
    slide('长出分支','训练 · 第 1 棵树 · 第五问',`${leafSize} 道题从哪来？`,
      '“是上海仓”和“是苏州仓”是两列独立的是非题。不是上海，仍可能是苏州或杭州，所以要再问一次。',
      `上海标记 0 → ${count(question.kept)} 题\n苏州标记 1 → ${leafSize} 题`,
      '树会优先拆增益最高的叶子。这里每棵最多 15 片叶，每片至少 20 题；没有合适的分法也会停。',splitWarehouses),
    slide('逐棵修正','训练 · 算出叶值',`为什么看第 ${rank} 位？`,
      `按真实需求排序，正中间是 ${median.demand} 箱。大家先前都猜 ${base}，所以带符号残差的中位数是 ${median.demand} − ${base} = ${medianValue} 箱。`,
      `${medianValue} × 学习率 ${learningRate} → ${firstUpdate}\n${base} ${firstUpdate} = ${totals[0]} 箱`,
      '残差 = 真实 − 当前预测。学习率决定这轮走多远，0.05 就是只走 5%。柱高代表题数。',distribution),
    slide('逐棵修正','手算实验 · 预测已不同','还能直接取需求中位数吗？',
      '第一轮大家都猜一样多，才可以先取需求中位数再减初猜。后来每道题都改过了，要先一行一行算差，再把这些差排序。',
      `中间的残差是 +1 箱\n这片叶子统一加 ${learningRate} × 1 = ${learningRate} 箱`,
      '三道假设题只说明算法。真实需求的中位数是 20 箱，不能把三题的预测都改成 20。',residualExample),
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
    slide('闭卷预测','对答案 · 7 月 6 日','少估多少，就欠多少吗？',
      `实际需求 ${target.demand} 箱。两天前发的货今天到，加上期初库存，共满足 ${stock.demand_met_from_stock} 箱。当天没有旧欠单。`,
      `少估 ${target.demand} − ${num(prediction)} ≈ ${error} 箱\n欠单 ${target.demand} − ${stock.demand_met_from_stock} = ${stock.backorder_end} 箱`,
      '预测误差比较预测和需求，欠单还取决于库存、到货和旧欠单。',reveal),
  ];
};
