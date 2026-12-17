(() => {
  'use strict';

  const $ = id => document.getElementById(id);
  const presets = ['staggered_promo', 'steady_demand'];
  const defaults = ['lightgbm_highs', 'gnn_highs'];
  const weekday = 'weekday_ma_highs';
  const usesGraph = st => (st.model || st.strategy_id) === 'gnn_highs';
  const colors = ['#2463d4', '#7a4fc6'];
  const charts = new Map();
  let scene, pair, region, timer = null, day = 0, peakDemand;

  function element(tag, text, className) {
    const el = document.createElement(tag);
    if (text != null) el.textContent = text;
    if (className) el.className = className;
    return el;
  }

  function number(value, digits = 0, signed = false) {
    if (value == null) return '—';
    return value.toLocaleString('zh-CN', {
      maximumFractionDigits: digits, minimumFractionDigits: digits,
      signDisplay: signed ? 'exceptZero' : 'auto'
    });
  }

  // Validate both presets before replacing a working replay. Imported strings are text, not HTML.
  function validate(bundle) {
    const check = (valid, message) => { if (!valid) throw new Error(message); };
    const qty = x => Number.isFinite(x) && x >= 0;
    const path = (values, test) => Array.isArray(values) && values.length === 7 && values.every(test);
    check(bundle?.schema_version === '1.0.0', '仅支持 schema_version 1.0.0。');
    check(Array.isArray(bundle.scenarios) && bundle.scenarios.length === 2, '需要两个预设场景。');
    for (const id of presets) {
      const s = bundle.scenarios.find(x => x.scenario_id === id);
      check(s?.network && Array.isArray(s.dates) && s.dates.length && Array.isArray(s.strategies), `缺少场景数据：${id}`);
      const { regions, center, forecast_graph_edges: edges } = s.network;
      check(center?.node_id === 'C0' && regions.length >= 4 && regions.length <= 6, '仓网节点不完整。');
      const ids = new Set(regions.map(r => r.node_id));
      check(ids.size === regions.length && regions.every(r => typeof r.name === 'string' && typeof r.node_id === 'string'
        && r.lead_time >= 1 && qty(r.lane_daily_capacity)) && Array.isArray(edges)
        && edges.every(e => ids.has(e.source) && ids.has(e.target) && qty(e.weight)), '仓网关联信息有误。');
      check(s.highlight_events.every(e => ids.has(e.focus_node) && Number.isInteger(e.t) && e.t >= 0
        && e.t < s.dates.length && s.dates[e.t] === e.date), '关键事件与时间轴不匹配。');
      const active = s.strategies.filter(st => st.available);
      check(defaults.every(k => active.some(st => st.strategy_id === k)), '缺少 LightGBM 或 GNN 策略。');
      for (const st of active) {
        const m = st.summary_metrics;
        check(m && [m.stockout_boxes, m.ending_backorders, m.total_cost, m.holding_cost, m.transport_cost, m.fallback_days].every(qty)
          && [m.instant_fill_rate, m.lead_time_mae].every(v => v === null || qty(v)), '缺少全周期指标。');
        check(Array.isArray(st.daily_records) && st.daily_records.length === s.dates.length, '回放天数不匹配。');
        st.daily_records.forEach((d, t) => {
          const date = s.dates[t];
          check(d.t === t && d.date === date && typeof date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(date) && Number.isFinite(Date.parse(date))
            && d.solver?.status && qty(d.center?.total_shipped) && qty(d.center.on_hand_end), `第 ${t + 1} 日记录有误。`);
          for (const key of ids) {
            const n = d.nodes[key];
            check(n && [n.on_hand_end, n.in_transit_end, n.backorder_end, n.inbound_arrivals, n.demand,
              n.planned_shipment, n.actual_shipment].every(qty) && path(n.forecast_7d, qty)
              && path(n.actual_next_7d, v => v === null || qty(v))
              && n.neighbor_signals.every(v => ids.has(v.source) && qty(v.weight) && Number.isFinite(v.recent_delta_pct)),
            `${date} 的 ${key} 库存、预测或邻仓信号不完整。`);
            check(n.demand === active[0].daily_records[t].nodes[key].demand, `${date} 的 ${key} 顾客需求在策略间不一致。`);
          }
        });
      }
    }
  }

  const pairs = {
    base: defaults, calendar: defaults.map(id => id + '_calendar'),
    timing: defaults.map(id => id + '_timing'), asymmetric: defaults.map(id => id + '_asymmetric')
  };
  const revisions = {
    calendar: ['base', 'calendar'], timing: ['calendar', 'timing'], asymmetric: ['calendar', 'asymmetric']
  };

  function comparison(key) {
    if (pairs[key]) return pairs[key];
    const index = key === 'lightgbm' ? 0 : 1;
    const versions = revisions[$('revision').value];
    return versions.map(version => pairs[version][index]);
  }

  function renderExperiment() {
    const experiment = scene.experiment;
    $('compare').hidden = $('experiment').hidden = $('decision').hidden = !experiment;
    if (!experiment) return;
    const [a, b] = pair;
    const ids = pair.map(st => st.strategy_id);
    const sameModel = a.model && a.model === b.model;
    const revision = sameModel && Object.keys(revisions).find(key =>
      revisions[key].every(mode => mode === a.mode || mode === b.mode));
    if (revision) $('revision').value = revision;
    for (const button of $('compare').querySelectorAll('button')) {
      button.setAttribute('aria-pressed', comparison(button.dataset.pair).every((id, i) => ids[i] === id));
    }
    $('sceneBrief').textContent = {
      linked: '只公布发起仓的活动', planned: '同一批需求，跟随仓也公布活动', steady: '平稳需求，所有仓都没有促销'
    }[experiment.key];
    $('versionBrief').textContent = pair.some(st => st.mode === 'asymmetric')
      ? 'v0.4.0 用 v0.2.0 日历。训练时少估 1 箱扣 2 分，多估扣 1 分。'
      : 'v0.1.0 本仓公告 → v0.2.0 加他仓日历 → v0.3.0 加促销起止时间差。';
    const gap = a.summary_metrics.stockout_boxes - b.summary_metrics.stockout_boxes;
    const delta = gap === 0 ? 'A、B 缺货一样多' : `B 比 A ${gap > 0 ? '少' : '多'}缺 ${Math.abs(gap)} 箱`;
    const detail = sameModel ? '看版本变化' : '看对比条件';
    const stock = revision === 'asymmetric'
      ? `，日均库存 ${number(b.avgRegionalStock - a.avgRegionalStock, 2, true)} 箱` : '';
    $('resultBrief').textContent = `35 天合计，${delta}${stock} · ${detail}`;
    let why = pair.some(st => st.strategy_id === weekday)
      ? '同星期均值只看前两周同一天的需求，不读促销公告。三种方法共用相同的库存和发货规则。'
      : '两种模型用同一批样本训练。四个版本共用 HiGHS，图的连边和边权相同。';
    if (sameModel) {
      const [earlier, later] = a.version < b.version ? [a, b] : [b, a];
      const zero = revision === 'calendar' ? experiment.controls[a.model]
        : revision === 'timing' ? experiment.timingControls[a.model] : null;
      const control = zero == null ? '' : `仅把新增输入填零 ${zero} 箱 → `;
      why = `全期缺货　${earlier.version} ${earlier.summary_metrics.stockout_boxes} 箱 → ${control}${later.version} ${later.summary_metrics.stockout_boxes} 箱。`;
      if (experiment.key !== 'steady') why += `只看苏州、杭州的 12 个跟随仓活动日，${earlier.version} 缺 ${earlier.focusShortage} 箱，${later.version} 缺 ${later.focusShortage} 箱。`;
      else why += '本场景没有活动，差异来自重新训练后的模型。';
      if (revision === 'asymmetric') {
        const diff = key => number(later.summary_metrics[key] - earlier.summary_metrics[key], 2, true);
        why += `\n五个区域仓合计，日均期末库存从 ${number(earlier.avgRegionalStock, 2)} 箱变为 ${number(later.avgRegionalStock, 2)} 箱。`;
        why += `按 v0.4.0 减去 v0.2.0 计算，持有成本 ${diff('holding_cost')}，运输成本 ${diff('transport_cost')}，缺货成本 ${diff('backorder_cost')}，总成本 ${diff('total_cost')}。`;
      }
    }
    $('resultMore').textContent = why;
  }

  function renderDecision(meta, nodes) {
    if (!scene.experiment) return;
    const t = day + meta.lead_time, target = scene.dates[t];
    const box = $('decision');
    if (!target) {
      box.textContent = '这批货会在回放结束后到达，没有对应的实际需求可核对。';
      return;
    }
    const flags = scene.experiment.flags.slice(day, day + 7);
    const others = scene.network.regions.filter(r => r.node_id !== region && flags.some(f => f[r.node_id]))
      .map(r => r.name.slice(0, 2)).join('、');
    const own = flags[meta.lead_time][region] ? '有公告' : '无公告';
    const title = `${scene.dates[day].slice(5)} 发货 → ${target.slice(5)} 到货`;
    box.replaceChildren(element('strong', title));
    nodes.forEach((n, i) => {
      const text = `${i ? 'B' : 'A'} 预测 ${number(n.forecast_7d[meta.lead_time], 2)} · 发 ${n.actual_shipment} 箱`;
      box.append(element('b', text, i ? 'choiceB' : 'choiceA'));
    });
    box.append(element('strong', `到货日需求 ${nodes[0].actual_next_7d[meta.lead_time]} 箱`),
      element('span', `到货日：本仓${own}　｜　7 天内有公告的其他仓：${others || '无'}`));
    if (pair.some(st => st.mode === 'timing')) {
      const offsets = scene.experiment.offsets[day];
      const describe = (n, action) => n == null ? `${action}日未知`
        : n === 0 ? `当天${action}` : n > 0 ? `${n} 天前${action}` : `${-n} 天后${action}`;
      const facts = scene.network.regions.flatMap(r => {
        if (r.node_id === region || !offsets[r.node_id]) return [];
        const [start, end] = offsets[r.node_id][meta.lead_time];
        return [`${r.name.slice(0, 2)}活动：${describe(start, '开始')}，${describe(end, '结束')}`];
      });
      box.append(element('span', `v0.3.0 以 ${target.slice(5)} 为准　${facts.join('；') || '可见日历中没有其他仓活动'}`, 'timingFact'));
    }
  }

  function load(bundle, fileName) {
    if (!window.echarts) throw new Error('未找到本地 ECharts 脚本。');
    validate(bundle);
    $('dashboard').hidden = false;
    $('error').hidden = true;
    $('fileName').textContent = fileName || '内置回测';
    $('fileName').title = fileName || bundle.project_title;
    $('reset').hidden = !fileName;
    $('note').textContent = bundle.data_source_note;
    $('version').textContent = `回放包 v${bundle.schema_version} · ECharts ${echarts.version}`;
    const original = presets.map(id => bundle.scenarios.find(s => s.scenario_id === id));
    const scenes = !fileName && window.__CALENDAR_REPLAY__ ? calendarScenes(original, window.__CALENDAR_REPLAY__) : original;
    $('scenes').replaceChildren(...scenes.map(s => {
      const button = element('button', s.title);
      button.dataset.id = s.scenario_id;
      button.title = s.highlight_events.length ? s.highlight_events.map(event => `${event.date} · ${event.title}`).join('\n') : s.description;
      button.onclick = () => selectScene(s);
      return button;
    }));
    pair = [];
    $('revision').value = 'asymmetric';
    selectScene(scenes[0]);
  }

  function selectScene(next) {
    stop();
    const keep = pair.length && next.experiment && scene?.experiment &&
      ![scene.experiment.key, next.experiment.key].includes('steady');
    scene = next;
    const { network, dates, strategies: entries, highlight_events: events } = scene;
    const available = id => entries.find(st => st.strategy_id === id && st.available);
    const retained = pair.map(st => available(st.strategy_id));
    pair = retained.length && retained.every(Boolean) ? retained : defaults.map(available);
    // Keep line weights comparable across the whole replay, including strategy swaps.
    peakDemand = pair[0].daily_records.reduce((peak, d) =>
      Math.max(peak, ...network.regions.map(r => d.nodes[r.node_id].demand)), 1);
    [...$('scenes').children].forEach(btn => btn.setAttribute('aria-pressed', btn.dataset.id === scene.scenario_id));
    $('span').textContent = `${dates[0]} 至 ${dates.at(-1)} · ${dates.length} 天`;
    const choices = [...Object.values(pairs).flat(), weekday, 'rop'].map(available).filter(Boolean);
    function choose(key) {
      stop();
      pair = comparison(key).map(available);
      renderMetrics();
      renderDay(day);
    }
    for (const button of $('compare').querySelectorAll('button')) {
      button.onclick = () => choose(button.dataset.pair);
    }
    $('revision').onchange = () => {
      const model = pair[0].model;
      if (model && pair[1].model === model) choose(model === defaults[0] ? 'lightgbm' : 'gnn');
    };
    pair.forEach((_, i) => {
      const select = $('strategy' + i);
      select.replaceChildren(...choices.map(st => new Option(st.display_name, st.strategy_id)));
      select.onchange = () => {
        const selected = available(select.value);
        if (selected === pair[1 - i]) pair[1 - i] = pair[i];
        pair[i] = selected;
        renderMetrics();
        renderDay(day);
      };
    });
    $('region').replaceChildren(...network.regions.map(r => new Option(`${r.node_id} ${r.name}`, r.node_id)));
    if (!keep) region = events[0]?.focus_node || network.regions[0].node_id;
    $('slider').max = dates.length - 1;
    const count = Math.min(dates.length, 5);
    $('ticks').replaceChildren(...Array.from({ length: count }, (_, i) => {
      const t = Math.round(i * (dates.length - 1) / Math.max(1, count - 1));
      return element('span', dates[t].slice(5));
    }));
    $('events').replaceChildren(...events.map(e => {
      const btn = element('button', `${e.date.slice(5)}  ${e.title}`);
      btn.onclick = () => { region = e.focus_node; seek(e.t); };
      return btn;
    }));
    if (!events.length) $('events').textContent = scene.description;
    renderMetrics();
    renderDay(keep ? day : 0);
  }

  function renderMetrics() {
    renderExperiment();
    $('edges').disabled = !pair.some(usesGraph);
    const rows = document.querySelectorAll('tbody tr');
    rows.forEach(row => { while (row.cells.length > 1) row.deleteCell(1); });
    const data = pair.map(({ summary_metrics: m, strategy_id, display_name }, i) => {
      $('strategy' + i).value = strategy_id;
      $('name' + i).textContent = display_name;
      $('inventory' + i).textContent = `${display_name} · 库存演化（箱）`;
      const shortage = m.backorder_cost ?? m.total_cost - m.transport_cost - m.holding_cost;
      return [m.instant_fill_rate == null ? null : m.instant_fill_rate * 100, m.stockout_boxes, m.ending_backorders,
        m.total_cost, [m.transport_cost, m.holding_cost, shortage], m.lead_time_mae, m.fallback_days];
    });
    const digits = [2, 0, 0, 2, 2, 2, 0];
    digits.forEach((precision, i) => {
      const [a, b] = data.map(values => values[i]);
      if (Array.isArray(a)) {
        for (const [j, costs] of [a, b, b.map((v, k) => v - a[k])].entries()) {
          const cell = element('td', null, 'costs');
          cell.append(...costs.map(v => element('span', number(v, 2, j === 2))));
          rows[j].append(cell);
        }
        return;
      }
      const diff = a == null || b == null ? null : Number((b - a).toFixed(precision));
      [a, b, diff].forEach((v, j) => {
        const suffix = i || v == null ? '' : j === 2 ? ' 个百分点' : '%';
        const cell = element('td', number(v, precision, j === 2) + suffix);
        if (j === 2 && v) cell.className = (i === 0 ? v > 0 : v < 0) ? 'better' : 'worse';
        rows[j].append(cell);
      });
    });
  }

  function renderDay(t) {
    day = t;
    const last = scene.dates.length - 1;
    $('date').textContent = scene.dates[t];
    $('index').textContent = `第 ${t + 1} / ${last + 1} 天`;
    $('slider').value = t;
    $('slider').setAttribute('aria-valuetext', scene.dates[t]);
    $('slider').style.setProperty('--pos', `${100 * t / (last || 1)}%`);
    $('previous').disabled = t === 0;
    $('following').disabled = t === last;
    $('play').disabled = last === 0;
    scene.highlight_events.forEach((e, i) => $('events').children[i].setAttribute('aria-pressed', e.t === t));
    pair.forEach((st, i) => {
      const c = st.daily_records[t].center;
      $('flow' + i).replaceChildren('中心到货 ', element('strong', c.inbound), '  ·  实发 ', element('strong', c.total_shipped));
    });
    renderNetworks();
    renderDetails();
  }

  function stop() {
    clearInterval(timer);
    timer = null;
    $('play').querySelector('use').setAttribute('href', '#start');
    $('play').setAttribute('aria-label', $('play').title = '播放');
  }

  function start() {
    stop();
    const last = scene.dates.length - 1;
    if (day === last) renderDay(0);
    $('play').querySelector('use').setAttribute('href', '#pause');
    $('play').setAttribute('aria-label', $('play').title = '暂停');
    timer = setInterval(() => {
      renderDay(day + 1);
      if (day === last) stop();
    }, 1200 / Number($('speed').value));
  }

  function seek(t) {
    stop();
    renderDay(t);
  }

  function chart(id) {
    if (!charts.has(id)) charts.set(id, echarts.init($(id)));
    return charts.get(id);
  }

  function focusRegion(id) {
    region = id;
    seek(day);
    $('details').scrollIntoView({ block: 'start' });
  }

  // Label offsets and quadratic control points on the hand-drawn 1000 × 400 sketch.
  // Match the coordinate neighbourhood, never infer a city from an imported node ID.
  const slots = [
    [125, 131, 'below', '445 -98'], [376, 102, 'below inline', '630 49'],
    [661, 196, 'left', '742 124'], [792, 211, 'below', '871 210'],
    [592, 323, 'left', '972 366']
  ];

  function project(coord) {
    if (!Array.isArray(coord) || coord.length !== 2 || !coord.every(Number.isFinite)) return null;
    return [(coord[0] - 116.45) * 160, (32.88 - coord[1]) * 400 / 3.23];
  }

  function renderMap() {
    const { regions, center, forecast_graph_edges: edges } = scene.network;
    const positions = regions.map(r => project(r.coord));
    const layouts = positions.map(p => p && slots.find(([x, y]) => Math.hypot(p[0] - x, p[1] - y) < 12));
    const geo = layouts.every(Boolean) && new Set(layouts).size === regions.length;
    const origin = project(center.coord);
    const nearShanghai = origin && Math.hypot(origin[0] - 803, origin[1] - 204) < 12;
    // C0 and the Shanghai depot are only a few pixels apart: separate their symbols.
    const hub = geo ? [855, 150] : [500, 200];
    const locations = new Map();
    const [a, b] = pair.map(st => st.daily_records[day].nodes);
    $('geography').hidden = !geo;
    $('mapNote').textContent = geo
      ? `华东 · 课程示意，非实际仓址 ｜ 中心仓${nearShanghai ? '错位标注' : '为示意锚点'}`
      : '无适用地理坐标 · 仓网示意，中心仓为示意锚点';
    $('mapDate').textContent = scene.dates[day].slice(5);
    $('routes').replaceChildren();
    $('pins').replaceChildren();
    $('dailyRows').replaceChildren();
    $('dailyNames').replaceChildren(...pair.map((st, i) => {
      const name = element('span', null, 'row');
      name.append(element('b', i ? 'B' : 'A', `badge ${i ? 'b' : 'a'}`), st.display_name);
      return name;
    }));

    function path(d, cls, width) {
      const line = document.createElementNS('http://www.w3.org/2000/svg', 'path');
      line.setAttribute('d', d);
      line.setAttribute('class', cls);
      line.style.strokeWidth = width;
      $('routes').append(line);
    }
    function pin(node, [x, y], caption) {
      node.style.left = `${x / 10}%`;
      node.style.top = `${y / 4}%`;
      node.append(caption);
      $('pins').append(node);
    }
    pin(element('div', null, 'pin hub'), hub, element('span', '中心仓'));
    if (geo && nearShanghai) path(`M${hub} L${origin}`, 'leader', 1.5);
    regions.forEach(({ node_id: id, name }, i) => {
      const side = i % 2;
      const rows = Math.ceil((regions.length - side) / 2);
      const point = geo ? positions[i] : [side ? 800 : 200, 35 + 262 * Math.floor(i / 2) / (rows - 1)];
      const [, , align, control] = geo ? layouts[i] : [0, 0, 'below'];
      const demand = a[id].demand;
      const selected = region === id;
      const title = `${id} ${name} · 需求 ${number(demand)} 箱`;
      const label = name.replace(/(前置|区域)?仓$/, '') || id;
      locations.set(id, point);
      path(`M${hub} ${control ? 'Q' + control : 'L'} ${point}`, demand ? 'demand' : 'empty',
        demand ? 1 + 7 * demand / peakDemand : 1);
      const marker = element('button', null, `pin ${align}`);
      const caption = element('span');
      caption.append(element('b', label), element('strong', `${number(demand)} 箱`));
      pin(marker, point, caption);

      const row = element('button');
      row.append(element('span', label), element('strong', number(demand)));
      for (const key of ['actual_shipment', 'backorder_end']) {
        const cell = element('span');
        cell.append(element('b', number(a[id][key])), element('b', number(b[id][key])));
        row.append(cell);
      }
      for (const btn of [marker, row]) {
        btn.title = title;
        btn.dataset.node = id;
        btn.setAttribute('aria-pressed', selected);
        btn.onclick = () => focusRegion(id);
      }
      marker.setAttribute('aria-label', title);
      row.setAttribute('aria-label', `${title}，A/B 实发 ${a[id].actual_shipment}、${b[id].actual_shipment}，期末欠单 ${a[id].backorder_end}、${b[id].backorder_end}`);
      $('dailyRows').append(row);
    });
    if ($('edges').checked && pair.some(usesGraph)) {
      const seen = new Set();
      for (const { source, target } of edges) {
        const from = locations.get(source), to = locations.get(target);
        const key = [from.join(), to.join()].sort().join('|');
        if (seen.has(key)) continue; // Show reciprocal associations once; dual charts retain directions.
        seen.add(key);
        path(`M${from} L${to}`, 'association', 2);
      }
    }
  }

  function showNetworks(map) {
    $('showMap').setAttribute('aria-pressed', map);
    $('showPair').setAttribute('aria-pressed', !map);
    $('demandView').hidden = !map;
    $('pairKey').hidden = $('pairView').hidden = map;
    if (!map) pair.forEach((_, i) => charts.get('network' + i)?.resize());
    renderNetworks();
  }

  // Draw in panel pixels so both strategies share positions and lane widths at every date.
  function renderNetworks() {
    if (!$('demandView').hidden) return renderMap();
    const { regions, center, forecast_graph_edges: edges } = scene.network;
    const capacity = Math.max(1, ...regions.map(r => r.lane_daily_capacity));
    pair.forEach((st, index) => {
      const instance = chart('network' + index);
      const { nodes, center: hub } = st.daily_records[day];
      const w = instance.getWidth(), h = instance.getHeight();
      const cx = w / 2, cy = h / 2;
      const compact = w < 510;
      const boxW = Math.min(164, w * .277), boxH = 76;
      const hubW = Math.min(120, w * .215);
      const inset = compact ? 6 : 16;
      const shapes = [];
      const locations = new Map();
      const text = (x, y, value, size, fill, bold = false, width = w) => shapes.push({
        type: 'text', silent: true, z: 4,
        style: { x, y, text: String(value), fill, font: `${bold ? 600 : 400} ${size}px "Microsoft YaHei", sans-serif`,
          align: 'center', verticalAlign: 'middle', width, overflow: 'truncate' }
      });
      const rect = (x, y, width, height, fill, stroke, lineWidth = 1, onclick) => shapes.push({
        type: 'rect', shape: { x: x - width / 2, y: y - height / 2, width, height, r: 7 },
        style: { fill, stroke, lineWidth }, z: 3, silent: !onclick, onclick, cursor: onclick ? 'pointer' : 'default'
      });
      function arrow(x, y, angle, fill) {
        const points = [[x, y], ...[-.48, .48].map(a => [x - 8 * Math.cos(angle + a), y - 8 * Math.sin(angle + a)])];
        shapes.push({ type: 'polygon', shape: { points }, style: { fill }, z: 2, silent: true });
      }

      // Place related R1/R2/R3 on successive perimeter positions.
      const left = Math.floor(regions.length / 2);
      regions.forEach(({ node_id }, i) => {
        const sign = i < left ? -1 : 1;
        const count = sign < 0 ? left : regions.length - left;
        const row = sign < 0 ? i : regions.length - 1 - i;
        const x = cx + sign * (cx - inset - boxW / 2);
        const y = 58 + (h - 116) * row / (count - 1);
        locations.set(node_id, { x, y, sign });
      });

      if ($('edges').checked && usesGraph(st)) {
        for (const edge of edges) {
          const from = locations.get(edge.source), to = locations.get(edge.target);
          const angle = Math.atan2(to.y - from.y, to.x - from.x);
          const dx = Math.cos(angle), dy = Math.sin(angle);
          const pad = Math.min(boxW / 2 / Math.abs(dx), boxH / 2 / Math.abs(dy)) + 2;
          const offset = 8;
          const bend = from.sign === to.sign ? 12 : 19;
          const x1 = from.x + pad * dx - offset * dy, y1 = from.y + pad * dy + offset * dx;
          const x2 = to.x - pad * dx - offset * dy, y2 = to.y - pad * dy + offset * dx;
          const cpx1 = (x1 + x2) / 2 - bend * dy, cpy1 = (y1 + y2) / 2 + bend * dx;
          const stroke = '#b26021';
          shapes.push({ type: 'bezierCurve', shape: { x1, x2, y1, y2, cpx1, cpy1 }, silent: true,
            style: { stroke, lineWidth: 1 + edge.weight * 1.8, lineDash: [5, 3] } });
          arrow(x2, y2, Math.atan2(y2 - cpy1, x2 - cpx1), stroke);
        }
      }

      const tone = colors[index];
      const status = [
        ['正常', '#078268', '#effaf6', '#79cbb5'], ['预警', '#a25b09', '#fffaed', '#edb450'],
        ['缺货', '#bf342e', '#fff3f1', '#e8918c']
      ];
      for (const { node_id: id, name } of regions) {
        const { x, y, sign } = locations.get(id);
        const n = nodes[id], sent = n.actual_shipment;
        const x1 = cx + sign * hubW / 2, y1 = cy + Math.sign(y - cy) * 22;
        const x2 = x - sign * (boxW / 2 + 2), y2 = y;
        const stroke = sent ? tone : '#9caec3';
        shapes.push({ type: 'line', shape: { x1, y1, x2, y2 }, silent: true, z: 1,
          style: { stroke, opacity: .75, lineWidth: sent ? 1.4 + 6 * sent / capacity : 1, lineDash: sent ? null : [3, 3] } });
        arrow(x2, y2, Math.atan2(y2 - y1, x2 - x1), stroke);
        const midX = (x1 + x2) / 2, midY = (y1 + y2) / 2;
        rect(midX, midY, compact ? 23 : 34, 20, '#ffffff', '#d9e1ee');
        text(midX, midY, sent, compact ? 11 : 13, stroke, true);

        const [label, color, bg, border] = status[n.backorder_end > 0 ? 2 : n.on_hand_end < n.forecast_7d[1] ? 1 : 0];
        const selected = region === id;
        rect(x, y, boxW, boxH, bg, selected ? tone : border, selected ? 2.5 : 1.2, () => focusRegion(id));
        const title = compact ? `${id} ${name.slice(0, 2)}` : `${id} ${name}`;
        const size = compact ? 11 : 13;
        text(x - 14, y - 22, title, size, '#192b40', true, boxW - 32);
        text(x + boxW / 2 - 19, y - 22, label, compact ? 10 : 12, color, true);
        ['现货', '在途', '欠单'].forEach((item, j) => {
          const px = x + (j - 1) * (boxW - 5) / 3;
          text(px, y + 1, item, compact ? 10 : 12, '#53677c');
          const value = [n.on_hand_end, n.in_transit_end, n.backorder_end][j];
          text(px, y + 21, value, compact ? 13 : 16, j === 2 && value ? color : '#172c43', true);
        });
      }
      const hubTone = hub.on_hand_end ? '#08795f' : '#a25b09';
      rect(cx, cy, hubW, 86, hubTone, hubTone);
      text(cx, cy - 24, compact ? '中心仓' : `${center.node_id} ${center.name}`, compact ? 12 : 14, 'white', true, hubW - 6);
      text(cx, cy + 2, number(hub.on_hand_end), compact ? 16 : 21, 'white', true);
      text(cx, cy + 26, hub.on_hand_end ? '期末现货' : '预警 · 无货', compact ? 10 : 12, '#ffffff', false, hubW - 4);
      instance.setOption({ animation: false, graphic: { elements: shapes } }, true);
    });
  }

  function drawLines(id, dates, series, cursor) {
    const instance = chart(id);
    const lines = series.map(([name, data, color, dashed]) => ({
      type: 'line', name, data, connectNulls: false, symbol: 'circle', symbolSize: 6,
      showSymbol: cursor == null || dates.length === 1, itemStyle: { color },
      lineStyle: { type: dashed ? 'dashed' : 'solid', width: 2.4 }
    }));
    if (cursor != null) {
      lines[0].markLine = { symbol: 'none', silent: true, label: { show: false },
        lineStyle: { color: '#42536c', type: 'dashed', width: 1.6 }, data: [{ xAxis: cursor }] };
    }
    instance.setOption({
      animation: false,
      grid: { left: 38, top: 40, bottom: 28, right: 26 },
      legend: { top: 2, itemWidth: 18, itemGap: 12, selectedMode: false, textStyle: { color: '#364a63' } },
      tooltip: { trigger: 'axis', renderMode: 'richText', confine: true,
        valueFormatter: v => v == null ? '—' : number(v, Number.isInteger(v) ? 0 : 2) },
      xAxis: { type: 'category', data: dates.map(date => date.slice(5)), boundaryGap: false,
        axisTick: { show: false }, axisLabel: { hideOverlap: true, color: '#586b81' }, axisLine: { lineStyle: { color: '#dce3ec' } } },
      yAxis: { type: 'value', min: 0, splitNumber: 4, minInterval: 1, axisLabel: { color: '#586b81' },
        splitLine: { lineStyle: { color: '#e9edf3' } } },
      series: lines
    }, true);
  }

  function renderDetails() {
    const meta = scene.network.regions.find(r => r.node_id === region);
    const records = pair.map(s => s.daily_records[day]);
    const nodes = records.map(d => d.nodes[region]);
    const [node] = nodes;
    renderDecision(meta, nodes);
    $('region').value = region;
    $('lead').textContent = `${scene.dates[day]} · 需求 ${node.demand} 箱 · 提前期 ${meta.lead_time} 天 · 运能 ${meta.lane_daily_capacity} 箱/日`;
    const graph = pair.findIndex(usesGraph);
    const signals = nodes[graph]?.neighbor_signals || [];
    $('signals').replaceChildren(...signals.map(signal => {
      const source = scene.network.regions.find(r => r.node_id === signal.source);
      const entry = element('div');
      entry.append(element('div', `${source.node_id} ${source.name} → ${region}`, 'row'),
        element('p', `边权 ${number(signal.weight, 3)}　近期增幅 ${number(100 * signal.recent_delta_pct, 1, true)}%`));
      return entry;
    }));
    if (graph >= 0) {
      $('signals').prepend(element('p', `${pair.every(usesGraph) ? 'A/B' : graph ? 'B' : 'A'} · GNN 邻仓历史信号`));
      if (!signals.length) $('signals').append(element('p', '该仓没有关联邻仓。'));
    }
    pair.forEach((st, i) => {
      if (usesGraph(st)) return;
      if (st.model === defaults[0] && pair.every(s => s.model === defaults[0])) {
        if (i === 0) $('signals').append(element('p', 'A/B · LightGBM 共用多仓历史和邻仓加权统计。'));
        $('signals').append(element('p', `${i ? 'B' : 'A'} · ${{base: '看本仓目标日的公告。', calendar: '另看其他仓七天公告。', timing: '再看距促销开始、结束各几天。', asymmetric: '用 v0.2.0 的日历，训练时低估按双倍计罚。'}[st.mode]}`));
        return;
      }
      const source = st.strategy_id === weekday ? '同星期均值：取本仓目标日前 7、14 天的实际需求均值，不用邻仓信息。'
        : (st.model || st.strategy_id) === 'lightgbm_highs' ? 'LightGBM：用多仓历史和邻仓加权统计做判断，不传递神经网络消息。' : st.display_name;
      $('signals').append(element('p', `${i ? 'B' : 'A'} · ${source}`));
    });

    const dates = Array.from({ length: 7 }, (_, i) => new Date(Date.parse(scene.dates[day]) + i * 86400000).toISOString().slice(0, 10));
    drawLines('forecast', dates, [
      ['A 预测', node.forecast_7d, colors[0]], ['B 预测', nodes[1].forecast_7d, colors[1]],
      ['实际', node.actual_next_7d, '#162839', true]
    ]);
    $('shipments').replaceChildren();
    nodes.forEach((n, i) => {
      const solver = records[i].solver;
      const fallback = solver.used_fallback;
      const status = fallback ? `回退：${solver.fallback_reason || solver.status}` : solver.status;
      const entry = element('div'), head = element('div', null, 'row');
      head.append(element('b', i ? 'B' : 'A', `badge ${i ? 'b' : 'a'}`), pair[i].strategy_id === 'rop' ? 'ROP' : 'HiGHS',
        element('span', status, fallback ? 'status warn' : 'status'));
      const summary = element('p');
      summary.append('计划 ', element('strong', n.planned_shipment), '　→　实发 ', element('strong', n.actual_shipment));
      entry.append(head, summary);
      $('shipments').append(entry);

      const history = pair[i].daily_records.map(d => d.nodes[region]);
      drawLines('history' + i, scene.dates, [
        ['现货', history.map(r => r.on_hand_end), '#2269cf'], ['在途', history.map(r => r.in_transit_end), '#7a4fc6'],
        ['到货', history.map(r => r.inbound_arrivals), '#008362', true], ['欠单', history.map(r => r.backorder_end), '#ca3c36']
      ], day);
    });
  }

  function showError(error) {
    $('error').textContent = `无法载入回放包：${error instanceof TypeError ? '数据结构不符合契约。' : error.message}`;
    $('error').hidden = false;
  }

  $('previous').onclick = () => seek(day - 1);
  $('following').onclick = () => seek(day + 1);
  $('play').onclick = () => timer ? stop() : start();
  $('modelLesson').onclick = stop;
  $('speed').onchange = () => { if (timer) start(); };
  $('slider').oninput = e => seek(Number(e.target.value));
  $('showMap').onclick = () => showNetworks(true);
  $('showPair').onclick = () => showNetworks(false);
  $('edges').onchange = () => renderNetworks();
  $('region').onchange = e => { region = e.target.value; renderDay(day); };
  $('back').onclick = () => $('topology').scrollIntoView();
  $('import').onclick = () => { stop(); $('file').click(); };
  $('file').onchange = async e => {
    const file = e.target.files[0];
    if (!file) return;
    e.target.value = '';
    try { load(JSON.parse(await file.text()), file.name); } catch (err) { showError(err); }
  };
  $('reset').onclick = () => {
    try { load(window.__REPLAY_BUNDLE__); } catch (err) { showError(err); }
  };
  document.addEventListener('visibilitychange', () => { if (document.hidden) stop(); });
  window.addEventListener('resize', () => {
    if (!charts.size) return;
    charts.forEach(instance => { if (instance.getDom().clientWidth) instance.resize(); });
    renderNetworks();
  });
  try { load(window.__REPLAY_BUNDLE__); } catch (err) { showError(err); }
})();
