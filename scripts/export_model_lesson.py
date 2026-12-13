"""Export a small, reproducible teaching trace, without rewriting the replay."""
import json

import numpy as np
import pandas as pd
import torch

from run_backtest import ROOT, demand_profile, fit_box_models, graph_matrix, load_public_sales
from logistics.data_prep import HORIZON, LOOKBACK, REGION_IDS, calendar
from logistics.features import history_features


DATA = ROOT / 'frontend' / 'data'
REGION = 'R2'
DAY = '2024-07-04'
TARGET = '2024-07-06'


def inputs(scene, t):
    past = np.array([(scene['warmup_demands'][i] + [r['by_node'][i] for r in scene['demands'][:t]])[-LOOKBACK:]
                     for i in REGION_IDS], dtype=np.float32).T
    dates = pd.date_range(end=pd.Timestamp(DAY) - pd.Timedelta(days=1), periods=LOOKBACK)
    valid = np.ones_like(past, dtype=bool)
    flags = np.array([[row['announced_promo_by_node'][i] for i in REGION_IDS]
                      for row in scene['known_calendar_features']])
    promo = np.pad(flags, ((LOOKBACK, 0), (0, 0)))[t:t + LOOKBACK]
    history = history_features(dates, past, valid, valid, promo)
    known = calendar(scene['dates'][t:t + HORIZON], flags[t:t + HORIZON])
    return history[None], known.transpose(1, 0, 2)[None]


def explain_trees(model, h, k, node, step):
    features = model._features(h, k)[node * HORIZON + step]
    trees = model.model.dump_model()['tree_info']
    detail, totals = [], []
    total = 0.0
    for tree in trees:
        branch = tree['tree_structure']
        path = []
        while 'split_feature' in branch:
            feature = branch['split_feature']
            value = float(features[feature])
            threshold = branch['threshold']
            if branch['decision_type'] != '<=' or not np.isfinite(value):
                raise ValueError('Only numeric, observed splits supported')
            left = value <= threshold
            chosen = branch['left_child' if left else 'right_child']
            path.append(dict(feature=feature, value=value, threshold=threshold, left=left,
                             count=branch['internal_count'], kept=chosen.get('internal_count', chosen.get('leaf_count'))))
            branch = chosen
        total += branch['leaf_value']
        totals.append(round(total, 8))
        if len(detail) < 3:
            detail.append(dict(path=path, leaf=branch['leaf_value']))
    return dict(trees=detail, totals=totals)


@torch.inference_mode()
def explain_network(model, h, k, node):
    net = model.model
    history, _ = model._inputs(h, k)
    states, hidden = net.gru(history[0])
    local = hidden[0]
    incoming = net.weights.T @ local
    fused = local + net.fusion(torch.cat([local, incoming], dim=-1))
    return dict(best=model.best_epoch, first=model.first_update, validation=np.round(model.validation_mae, 5).tolist(),
                states=states[node].tolist(), local=local.tolist(), weights=net.weights.tolist(),
                incoming=incoming[node].tolist(), fused=fused[node].tolist())


def export():
    scene = json.loads((ROOT / 'configs/scenarios/staggered_promo.json').read_text(encoding='utf-8'))
    replay = json.loads((DATA / 'replay_bundle.json').read_text(encoding='utf-8'))
    promo = next(s for s in replay['scenarios'] if s['scenario_id'] == scene['scenario_id'])
    sales, _, edges = load_public_sales(ROOT / 'data/raw/freshretailnet-50k')
    models = fit_box_models(graph_matrix(edges), demand_profile(sales))
    t = scene['dates'].index(DAY)
    step = scene['dates'].index(TARGET) - t
    node = REGION_IDS.index(REGION)
    h, k = inputs(scene, t)
    traces = {}
    for key, model in models.items():
        records = next(s['daily_records'] for s in promo['strategies'] if s['strategy_id'] == key)
        forecast = model.predict(h, k)[0, node]
        np.testing.assert_allclose(forecast, records[t]['nodes'][REGION]['forecast_7d'], atol=1e-5)
        traces[key] = forecast.tolist()
    light = explain_trees(models['lightgbm_highs'], h, k, node, step)
    np.testing.assert_allclose(light['totals'][-1], traces['lightgbm_highs'][step])
    neural = explain_network(models['gnn_highs'], h, k, node)
    trace = dict(history=h[0, :, :, 0].astype(int).tolist(), forecast=traces, light=light, neural=neural)
    payload = json.dumps(trace, allow_nan=False, separators=(',', ':'))
    (DATA / 'model_lesson.js').write_text(f'window.MODEL_LESSON = {payload};\n', encoding='utf-8')
    print('Trees:', len(light['totals']), 'GNN best/total:', neural['best'], len(neural['validation']))
    print('First tree:', light['trees'][0])


if __name__ == '__main__':
    export()
