from pathlib import Path
import json

import numpy as np
import pytest


DATA = Path(__file__).resolve().parents[1] / 'frontend' / 'data'


@pytest.fixture(scope='module')
def lesson():
    raw = (DATA / 'model_lesson.js').read_text(encoding='utf-8').strip()
    return json.loads(raw.removeprefix('window.MODEL_LESSON = ').removesuffix(';'))


def test_lesson_matches_suzhou_replay(lesson):
    replay = json.loads((DATA / 'replay_bundle.json').read_text(encoding='utf-8'))
    for scene in replay['scenarios']:
        t = scene['dates'].index('2024-07-04')
        for key, prediction in lesson['forecast'].items():
            days = next(s['daily_records'] for s in scene['strategies'] if s['strategy_id'] == key)
            actual = days[t + 2]['nodes']['R2']['demand']
            assert actual == (37 if scene['scenario_id'] == 'staggered_promo' else 18)
            assert days[t]['nodes']['R2']['forecast_7d'] == pytest.approx(prediction, abs=1e-5)
            for i, values in enumerate(lesson['history'], 1):
                assert values[-t:] == [day['nodes'][f'R{i}']['demand'] for day in days[:t]]


def test_lesson_tree_paths_and_contributions(lesson):
    light = lesson['light']
    total = 0
    for tree, prediction in zip(light['trees'], light['totals']):
        total += tree['leaf']
        assert total == pytest.approx(prediction)
        n = 32 * 26 * 5 * 7
        for split in tree['path']:
            assert split['count'] == n
            assert split['left'] == (split['value'] <= split['threshold'])
            assert 0 < split['kept'] < n
            n = split['kept']
    assert [b['feature'] for b in light['trees'][0]['path']] == [11, 901, 898, 0, 1]
    assert light['totals'][-1] == pytest.approx(lesson['forecast']['lightgbm_highs'][2])


def test_lesson_reconstructs_messages_and_checkpoint(lesson):
    graph = lesson['neural']
    weights = np.array(graph['weights'])[:, 1]
    assert weights.sum() == pytest.approx(1)
    assert np.shape(graph['states']) == (14, 32)
    np.testing.assert_allclose(graph['states'][-1], graph['local'][1])
    np.testing.assert_allclose(weights @ graph['local'], graph['incoming'], atol=1e-6)
    assert np.all(np.array(graph['fused']) >= graph['local'][1])
    assert graph['first']['targets'] == graph['first']['windows'] * 5 * 7
    assert graph['best'] == np.argmin(graph['validation']) + 1
    assert len(graph['validation']) - graph['best'] == 12


def test_gnn_talk_suzhou_examples(lesson):
    graph = lesson['neural']
    assert len(lesson['history'][1]) == 14
    assert lesson['history'][1][2::7] == [19, 17]
    # The animation shows only Hangzhou (R3) and Shanghai (R1) sending to Suzhou (R2).
    weights = np.array(graph['weights'])[:, 1]
    assert np.flatnonzero(weights).tolist() == [0, 2]
    assert np.round(weights[[2, 0]] * 100, 1).tolist() == [62.8, 37.2]
    assert round(graph['incoming'][0], 2) == 0.28
    old, new = graph['local'][1][4], graph['fused'][4]
    assert [round(x, 3) for x in (old, new - old, new)] == [0.039, 0.280, 0.319]
    assert [round(graph['first'][k], 2) for k in ('before', 'after')] == [7.05, 5.85]
    assert round(lesson['forecast']['gnn_highs'][2], 2) == 19.34
