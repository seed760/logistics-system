from datetime import date, timedelta
from pathlib import Path
import json

import pytest
from jsonschema import ValidationError

from logistics.replay_validation import validate_replay


ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / "frontend" / "data"


def test_exported_replay_matches_offline_javascript_and_scenario_contract():
    raw = (DATA / "replay_bundle.json").read_text(encoding="utf-8").strip()
    js = (DATA / "replay_bundle.js").read_text(encoding="utf-8").strip()
    assert js == "window.__REPLAY_BUNDLE__ = " + raw + ";"
    replay = json.loads(raw)
    validate_replay(replay)
    for scene in replay["scenarios"]:
        scenario = json.loads((ROOT / "configs" / "scenarios" / (scene["scenario_id"] + ".json"))
                              .read_text(encoding="utf-8"))
        assert scenario["schema_version"] == "1.0.0"
        assert scenario["dates"] == scene["dates"]
        assert scenario["forecast_graph_edges"] == scene["network"]["forecast_graph_edges"]
        assert scenario["unit"] == "box"
        strategies = scene["strategies"]
        assert [strategy["strategy_id"] for strategy in strategies] == ["lightgbm_highs", "gnn_highs", "weekday_ma_highs"]
        assert all(strategy["available"] for strategy in strategies)
        weekday = strategies[2]
        assert (weekday["display_name"], weekday["role"]) == ("同星期均值 + HiGHS", "baseline_rule")
        for strategy in strategies:
            for record, demands in zip(strategy["daily_records"], scenario["demands"], strict=True):
                assert {node: row["demand"] for node, row in record["nodes"].items()} == demands["by_node"]

        start = date.fromisoformat(scenario["dates"][0])
        for node, warmup in scenario["warmup_demands"].items():
            history = {start - timedelta(days=len(warmup) - i): qty for i, qty in enumerate(warmup)}
            for record, actual in zip(weekday["daily_records"], scenario["demands"], strict=True):
                day = date.fromisoformat(record["date"])
                keys = [(day + timedelta(days=offset - 7), day + timedelta(days=offset - 14)) for offset in range(7)]
                assert max(history) == day - timedelta(days=1)
                assert record["nodes"][node]["forecast_7d"] == [(history[a] + history[b]) / 2 for a, b in keys]
                history[day] = actual["by_node"][node]

        if scene["scenario_id"] == "staggered_promo":
            t = scene["dates"].index("2024-07-04")
            assert weekday["daily_records"][t]["nodes"]["R2"]["forecast_7d"] == [14.5, 15, 18, 20.5, 14.5, 14, 14.5]


def test_legacy_replay_validates_with_or_without_unavailable_rop():
    raw = (DATA / "sample_replay_bundle.json").read_text(encoding="utf-8").strip()
    js = (DATA / "sample_replay_bundle.js").read_text(encoding="utf-8").strip()
    assert js == "window.__REPLAY_BUNDLE__ = " + raw + ";"
    replay = json.loads(raw)
    validate_replay(replay)
    for scene in replay["scenarios"]:
        assert len(scene["dates"]) == 14
        scene["strategies"].append({"strategy_id": "rop", "display_name": "ROP", "role": "baseline_rule",
                                    "available": False})
    validate_replay(replay)


def test_replay_rejects_invalid_forecast_and_clock():
    replay = json.loads((DATA / "replay_bundle.json").read_text(encoding="utf-8"))
    day = replay["scenarios"][0]["strategies"][0]["daily_records"][0]
    old = day["nodes"]["R1"]["forecast_7d"][0]
    day["nodes"]["R1"]["forecast_7d"][0] = -1
    with pytest.raises(ValidationError):
        validate_replay(replay)
    day["nodes"]["R1"]["forecast_7d"][0] = old
    day["nodes"]["R1"]["actual_next_7d"][0] = None
    with pytest.raises(ValueError, match="future actuals"):
        validate_replay(replay)
