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
        for strategy in scene["strategies"]:
            if strategy["strategy_id"] == "rop":
                assert not strategy["available"]
                continue
            for record, demands in zip(strategy["daily_records"], scenario["demands"], strict=True):
                assert {node: row["demand"] for node, row in record["nodes"].items()} == demands["by_node"]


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
