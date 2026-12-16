"""Export the extra experimental runs without duplicating shared demands or signals."""
import json

import numpy as np

from run_calendar_experiment import OUTPUT, ROOT, check_reference, read
from logistics.calendar_experiment import planned_scenario, promotion_offsets
from logistics.data_prep import HORIZON, LOOKBACK, REGION_IDS
from logistics.replay import summarize


MODELS = ("lightgbm_highs", "gnn_highs")
FIELDS = ("on_hand_start", "backorder_start", "inbound_arrivals", "planned_shipment", "actual_shipment",
          "demand_met_from_stock", "unmet_demand", "on_hand_end", "backorder_end", "in_transit_end", "forecast_7d")


def dispatch_offsets(flags):
    """Expose the actual timing inputs for classroom inspection, in days, not weeks."""
    raw = np.array([[row[node] for node in REGION_IDS] for row in flags], dtype=np.float32)
    padded = np.pad(raw, ((LOOKBACK, HORIZON - 1), (0, 0)))
    windows = np.lib.stride_tricks.sliding_window_view(padded, LOOKBACK + HORIZON, axis=0)[..., None]
    values = promotion_offsets(windows[:, :, :LOOKBACK], windows[:, :, LOOKBACK:])
    days = np.rint(values * HORIZON).astype(int)
    return [{node: [[None if v == -HORIZON else v for v in pair] for pair in channel.tolist()]
             for node, channel in zip(REGION_IDS, row) if np.any(channel != -HORIZON)} for row in days]


def export():
    linked = read("configs/scenarios/staggered_promo.json")
    planned, focus = planned_scenario(linked)
    scenes = {"linked": linked, "planned": planned, "steady": read("configs/scenarios/steady_demand.json")}
    originals = {s["scenario_id"]: s for s in read("frontend/data/replay_bundle.json")["scenarios"]}
    payload = {"fields": FIELDS, "focus": focus, "scenes": {}}
    for name, scenario in scenes.items():
        ref = originals[scenario["scenario_id"]]
        assert ref["dates"] == scenario["dates"]
        flags = [day["announced_promo_by_node"] for day in scenario["known_calendar_features"]]
        block = {"flags": flags, "runs": [], "controls": {}, "timing_controls": {}}
        block["offsets"] = dispatch_offsets(flags)
        payload["scenes"][name] = block
        for model in MODELS:
            source = next(s for s in ref["strategies"] if s["strategy_id"] == model)
            for mode in ("base", "calendar", "zeros", "timing", "timing_zeros"):
                records = read(OUTPUT / f"{mode}-{name}-{model}.json")
                stats = summarize(records, scenario)
                days = []
                for day, original in zip(records, source["daily_records"], strict=True):
                    assert day["date"] == original["date"] and day["t"] == original["t"]
                    assert day["solver"]["status"] == "optimal" and not day["solver"]["used_fallback"]
                    nodes = {}
                    for key, base in original["nodes"].items():
                        node = day["nodes"][key]
                        assert all(node[k] == v for k, v in base.items() if k not in FIELDS)
                        nodes[key] = [node[field] for field in FIELDS]
                    days.append({"center": day["center"], "solver": day["solver"], "nodes": nodes})
                if mode in ("zeros", "timing_zeros"):
                    key = "controls" if mode == "zeros" else "timing_controls"
                    block[key][model] = stats["stockout_boxes"]
                elif mode == "base" and name != "planned":
                    check_reference(records, stats, source)
                else:
                    block["runs"].append({"model": model, "mode": mode, "metrics": stats, "days": days})
    data = json.dumps(payload, ensure_ascii=False, allow_nan=False, separators=(",", ":"))
    path = ROOT / "frontend/data/calendar_replay.js"
    path.write_text(f"window.__CALENDAR_REPLAY__ = {data};\n", encoding="utf-8")
    print(path.name, path.stat().st_size, "bytes")


if __name__ == "__main__":
    export()
