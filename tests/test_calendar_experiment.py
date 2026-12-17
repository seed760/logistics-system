from copy import deepcopy
import json
from pathlib import Path

import numpy as np

from logistics.calendar_experiment import add_calendar, arrival_forecasts, planned_scenario


def test_disclosure_changes_only_preannounced_follower_dates():
    path = Path(__file__).resolve().parents[1] / "configs/scenarios/staggered_promo.json"
    source = json.loads(path.read_text(encoding="utf-8"))
    original = deepcopy(source)
    planned, focus = planned_scenario(source)
    assert source == original
    expected = {(day, node) for node, begin in [("R2", 10), ("R3", 11), ("R3", 20), ("R2", 23)]
                for day in range(begin, begin + 3)}
    assert len(focus) == 12 and set(focus) == expected
    for day, node in expected:
        original["known_calendar_features"][day]["announced_promo_by_node"][node] = 1
    assert original == planned
    # The schedule can be constructed even if all demand labels are withheld.
    del source["demands"]
    assert planned_scenario(source)[0]["known_calendar_features"] == planned["known_calendar_features"]


def test_calendar_preserves_source_and_day_across_batches_without_self_or_holiday_leakage():
    known = np.zeros((2, 5, 7, 9), np.float32)
    known[..., 7] = 1  # Holiday is shared and already available to the target.
    known[0, 0, 1, 8] = 1  # Shanghai tomorrow
    known[0, 1, 2, 8] = 1  # Suzhou in two days
    known[1, 4, 6, 8] = 1  # Different window, last warehouse and date
    saved = known.copy()
    packed = add_calendar(known, "calendar")
    zeros = add_calendar(known, "zeros")
    assert packed.shape == zeros.shape == (2, 5, 7, 44)
    np.testing.assert_array_equal(known, saved)
    np.testing.assert_array_equal(zeros[..., :9], saved)
    np.testing.assert_array_equal(packed[..., :9], saved)
    assert not zeros[..., 9:].any()
    for target_day in range(7):
        other = packed[:, :, target_day, 9:]
        assert np.flatnonzero(other[0, 0]).tolist() == [9]
        assert np.flatnonzero(other[0, 1]).tolist() == [1]
        assert np.flatnonzero(other[0, 2]).tolist() == [1, 9]
        assert np.flatnonzero(other[1, 1]).tolist() == [34]
        assert not other[1, 4].any()


def test_arrival_error_uses_prediction_available_at_dispatch_not_arrival():
    scenario = {"regions": [{"node_id": "R2", "lead_time": 2}], "dates": ["07-04", "07-05", "07-06"]}
    records = [{"nodes": {"R2": {"forecast_7d": [10, 11, 19]}}}, {},
               {"nodes": {"R2": {"forecast_7d": [37, 38, 39], "demand": 37}}}]
    assert list(arrival_forecasts(records, scenario, [(2, "R2")])) == [
        {"decision": "07-04", "target": "07-06", "node": "R2", "prediction": 19, "actual": 37}
    ]


def test_timing_at_dispatch_uses_published_boundaries_and_not_demand():
    hist = np.zeros((1, 5, 14, 12), np.float32)
    known = np.zeros((1, 5, 7, 9), np.float32)
    hist[0, 3, -2:, -1] = 1  # Nanjing July 15/16
    known[0, 3, 0, -1] = 1  # July 17 is the last day
    known[0, 0, 1:4, -1] = 1  # Shanghai starts tomorrow
    base = add_calendar(known, "calendar")
    packed = add_calendar(known, "timing", hist)
    control = add_calendar(known, "timing_zeros", hist)
    np.testing.assert_array_equal(packed[..., :44], base)
    np.testing.assert_array_equal(control[..., :44], base)
    assert not control[..., 44:].any()
    assert packed.dtype == np.float32 and packed.shape == (1, 5, 7, 54)
    offsets = packed[..., 44:].reshape(1, 5, 7, 5, 2) * 7
    np.testing.assert_allclose(offsets[0, 1, 2, 3], [4, 2])  # Suzhou target July 19
    np.testing.assert_allclose(offsets[0, 1, 0, 0], [-1, -3])
    assert not offsets[0, 3, :, 3].any()  # target's own block excluded
    hist[..., 0] = 999
    np.testing.assert_array_equal(add_calendar(known, "timing", hist), packed)


def test_offsets_keep_both_dates_from_one_event_and_mask_unknown_edges():
    from logistics.calendar_experiment import promotion_offsets

    hist = np.zeros((2, 5, 14, 12), np.float32)
    known = np.zeros((2, 5, 7, 9), np.float32)
    hist[0, 0, -3:-1, -1] = 1
    known[0, 0, 2:5, -1] = 1
    known[0, 1, 5:, -1] = 1  # Cannot see the end beyond the horizon.
    hist[0, 2, :2, -1] = 1  # Cannot see the start before the history.
    known[0, 3, -1, -1] = 1  # last visible day starts a new event
    hist[0, 4, 0, -1] = 1  # first visible day ends an event
    days = promotion_offsets(hist, known) * 7
    np.testing.assert_allclose(days[0, 0, 0], [3, 2])  # tie -> earlier event
    np.testing.assert_allclose(days[0, 0, 1], [-1, -3])
    np.testing.assert_allclose(days[0, 1, 5], [0, -7])
    np.testing.assert_allclose(days[0, 2, 0], [-7, 13])
    np.testing.assert_allclose(days[0, 3, 0], [-6, -7])
    np.testing.assert_allclose(days[0, 4, 0], [-7, 14])
    np.testing.assert_allclose(days[1], -7)  # no promotions; no cross-window leakage


def test_calendar_replay_matches_scenario_demand_and_scored_metrics():
    from logistics.replay import summarize

    root = Path(__file__).resolve().parents[1]
    raw = (root / "frontend/data/calendar_replay.js").read_text(encoding="utf-8").strip()
    pack = json.loads(raw.removeprefix("window.__CALENDAR_REPLAY__ = ").removesuffix(";"))
    original = json.loads((root / "frontend/data/replay_bundle.json").read_text(encoding="utf-8"))
    refs = {scene["scenario_id"]: scene for scene in original["scenarios"]}
    assert set(pack["scenes"]) == {"linked", "planned", "steady"}
    for name, block in pack["scenes"].items():
        key = "steady_demand" if name == "steady" else "staggered_promo"
        scene = json.loads((root / f"configs/scenarios/{key}.json").read_text(encoding="utf-8"))
        if name == "planned":
            scene, focus = planned_scenario(scene)
            assert pack["focus"] == [list(item) for item in focus]
            assert block["offsets"][21]["R4"][2] == [4, 2]
        assert block["flags"] == [day["announced_promo_by_node"] for day in scene["known_calendar_features"]]
        models = {"gnn_highs", "lightgbm_highs"}
        modes = {"calendar", "timing", "asymmetric"}
        if name == "planned":
            modes.add("base")
        assert len(block["runs"]) == len(models) * len(modes)
        assert set(block["controls"]) == set(block["timing_controls"]) == models
        assert {(r["model"], r["mode"]) for r in block["runs"]} == {(m, v) for m in models for v in modes}
        for run in block["runs"]:
            source = next(s for s in refs[key]["strategies"] if s["strategy_id"] == run["model"])
            records = []
            for day, ref in zip(run["days"], source["daily_records"], strict=True):
                nodes = {}
                assert day["solver"]["status"] == "optimal"
                for node, base in ref["nodes"].items():
                    values = dict(zip(pack["fields"], day["nodes"][node], strict=True))
                    nodes[node] = {**base, **values}
                    assert nodes[node]["demand"] == nodes[node]["demand_met_from_stock"] + nodes[node]["unmet_demand"]
                assert sum(n["actual_shipment"] for n in nodes.values()) == day["center"]["total_shipped"]
                records.append({**day, "nodes": nodes})
            assert summarize(records, scene) == run["metrics"]


def test_asymmetric_uses_calendar_inputs_and_double_underprediction_penalty():
    import torch
    from logistics.calendar_experiment import EXPERIMENTS
    from logistics.models.gnn_forecaster import GNNForecaster

    assert EXPERIMENTS["calendar"] == ("calendar", 1)
    assert EXPERIMENTS["asymmetric"] == ("calendar", 2)
    graph = np.zeros((1, 1), np.float32)
    prediction = torch.tensor([9., 11., 10., 0.], requires_grad=True)
    target = torch.tensor([10., 10., 10., 999.])
    mask = torch.tensor([True, True, True, False])
    basic = GNNForecaster(graph, 0)
    weighted = GNNForecaster(graph, 0, under_weight=2)
    torch.testing.assert_close(basic._loss(prediction, target, mask), torch.tensor(2 / 3))
    loss = weighted._loss(prediction, target, mask)
    assert loss.item() == 1
    loss.backward()
    torch.testing.assert_close(prediction.grad, torch.tensor([-2 / 3, 1 / 3, 0., 0.]))


def test_asymmetric_validation_matches_each_models_training_objective():
    from logistics.features import Windows
    from logistics.models.gnn_forecaster import GNNForecaster
    from logistics.models.lgbm_forecaster import LightGBMForecaster

    graph = np.zeros((5, 5), np.float32)
    history = np.zeros((4, 5, 14, 12), np.float32)
    known = add_calendar(np.zeros((4, 5, 7, 9), np.float32), "calendar")
    target = np.arange(140, dtype=np.float32).reshape(4, 5, 7)
    mask = target < 125
    windows = Windows(history, known, target, mask)
    evaluation = {}
    tree = LightGBMForecaster(graph, 1, under_weight=2).fit(windows, windows, evaluation=evaluation)
    assert tree.model.num_feature() == 938
    assert tree.model.params["objective"] == "quantile" and tree.model.params["alpha"] == 2 / 3
    gnn = GNNForecaster(graph, 1, under_weight=2).fit(windows, windows, epochs=3)
    assert gnn.model.head[0].in_features == 77
    for model in (tree, gnn):
        error = (model.predict(history, known) - target)[mask]
        weighted = np.where(error < 0, -2 * error, error).mean()
        if model is tree:
            score = evaluation["validation"]["quantile"][tree.best_iteration - 1]
            np.testing.assert_allclose(score * 3, weighted, rtol=1e-6)
        else:
            best = gnn.best_epoch - 1
            np.testing.assert_allclose(gnn.validation_loss[best], weighted, rtol=1e-6)
            np.testing.assert_allclose(gnn.validation_mae[best], np.abs(error).mean(), rtol=1e-6)
