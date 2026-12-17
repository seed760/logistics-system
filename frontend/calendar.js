// Expand the built-in experiment only. Imported replays use their own strategies and events.
function calendarScenes([linked, steady], pack) {
  const planned = { ...linked, scenario_id: 'planned_promo', title: '计划内错峰',
    description: '需求与错峰促销相同，跟随仓也提前公告。' };
  return [linked, planned, steady].map((source, i) => {
    const key = ['linked', 'planned', 'steady'][i];
    const block = pack.scenes[key];
    const entries = source.strategies.map(st => ({ ...st }));
    for (const run of block.runs) {
      const base = source.strategies.find(st => st.strategy_id === run.model);
      const daily_records = run.days.map((day, t) => {
        const ref = base.daily_records[t];
        const nodes = {};
        for (const [id, values] of Object.entries(day.nodes)) {
          nodes[id] = { ...ref.nodes[id] };
          pack.fields.forEach((field, j) => { nodes[id][field] = values[j]; });
        }
        return { ...ref, ...day, nodes };
      });
      const st = { ...base, daily_records, summary_metrics: run.metrics };
      if (run.mode === 'base') entries[entries.findIndex(x => x.strategy_id === run.model)] = st;
      else entries.push({ ...st, strategy_id: `${run.model}_${run.mode}`, mode: run.mode });
    }
    for (const st of entries) {
      if (!/^(gnn|lightgbm)_highs/.test(st.strategy_id)) continue;
      st.model = st.strategy_id.replace(/_(calendar|timing|asymmetric)$/, '');
      st.mode ||= 'base';
      st.version = { base: 'v0.1.0', calendar: 'v0.2.0', timing: 'v0.3.0', asymmetric: 'v0.4.0' }[st.mode];
      const name = st.model === 'gnn_highs' ? 'GNN' : 'LightGBM';
      st.display_name = `${name} · ${st.version}`;
      st.avgRegionalStock = st.daily_records.reduce((sum, day) =>
        sum + Object.values(day.nodes).reduce((total, node) => total + node.on_hand_end, 0), 0) / st.daily_records.length;
      st.focusShortage = pack.focus.reduce((sum, [t, id]) => sum + st.daily_records[t].nodes[id].unmet_demand, 0);
    }
    const events = key === 'steady' ? [] : [
      [8, '苏州发货决策'], [10, '苏州到货验收'], [21, '南京活动收尾'], [23, '苏州第二轮高峰']
    ].map(([t, title]) => ({ t, date: source.dates[t], focus_node: 'R2', title }));
    return { ...source, strategies: entries, highlight_events: events, experiment: { key, flags: block.flags, controls: block.controls,
      timingControls: block.timing_controls, offsets: block.offsets } };
  });
}
