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
        assert block["flags"] == [day["announced_promo_by_node"] for day in scene["known_calendar_features"]]
        models = {"gnn_highs", "lightgbm_highs"}
        modes = {"base", "calendar"} if name == "planned" else {"calendar"}
        assert set(block["controls"]) == models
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
