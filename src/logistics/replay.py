from datetime import datetime, timedelta, timezone
import json
from pathlib import Path

from .data_prep import HORIZON
from .scenarios import PRESET_EVENTS


STRATEGIES = {
    "lightgbm_highs": ("LightGBM + HiGHS", "baseline_ml"),
    "gnn_highs": ("GNN + HiGHS", "graph_ml"),
    "rop": ("ROP", "baseline_rule"),
}


def summarize(records: list[dict], scenario: dict) -> dict:
    regions = {r["node_id"]: r for r in scenario["regions"]}
    demand = filled = 0
    transport = holding = backorder = 0.0
    lead_errors = []
    for record in records:
        for name, row in record["nodes"].items():
            region = regions[name]
            demand += row["demand"]
            filled += row["demand_met_from_stock"]
            transport += row["actual_shipment"] * region["unit_transport_cost"]
            holding += row["on_hand_end"] * region["unit_holding_cost"]
            backorder += row["backorder_end"] * region["unit_backorder_cost"]
            lead = region["lead_time"]
            actual = row["actual_next_7d"][:lead]
            if None not in actual:
                lead_errors.append(abs(sum(row["forecast_7d"][:lead]) - sum(actual)))
    daily_backlog = [sum(row["backorder_end"] for row in day["nodes"].values()) for day in records]
    recovery = 0
    if any(daily_backlog):
        # Count days from the start of the last backlog episode until full clearance.
        last = max(i for i, backlog in enumerate(daily_backlog) if backlog)
        start = last
        while start and daily_backlog[start - 1]:
            start -= 1
        recovery = last + 1 - start if last + 1 < len(records) else None
    return {
        "instant_fill_rate": filled / demand if demand else None,
        "stockout_boxes": demand - filled, "ending_backorders": daily_backlog[-1],
        "transport_cost": round(transport, 4), "holding_cost": round(holding, 4),
        "backorder_cost": round(backorder, 4), "total_cost": round(transport + holding + backorder, 4),
        "lead_time_mae": sum(lead_errors) / len(lead_errors) if lead_errors else None,
        "fallback_days": sum(day["solver"]["used_fallback"] for day in records), "recovery_days": recovery,
    }


def assemble_replay(scenarios: list[dict], records: dict) -> dict:
    output = {
        "schema_version": "1.0.0",
        "generated_at": datetime.now(timezone(timedelta(hours=8))).isoformat(timespec="seconds"),
        "project_title": "区域需求冲击下基于图神经网络的多仓库存预测与补货仿真",
        "data_source_note": ("需求模式基于 Dingdong-Inc FreshRetailNet-50K（CC BY 4.0）。"
                             "箱数轨迹经合成，仓网及区域仓名为课程仿真设定。"),
        "scenarios": [],
    }
    for scenario in scenarios:
        sid = scenario["scenario_id"]
        center = {key: scenario["center"][key] for key in ("node_id", "name", "coord")}
        regions = [{key: region[key] for key in ("node_id", "name", "coord", "lead_time", "lane_daily_capacity")}
                   for region in scenario["regions"]]
        edges = [{"source": center["node_id"], "target": r["node_id"], "lead_time": r["lead_time"],
                  "capacity": r["lane_daily_capacity"]} for r in regions]
        highlights = []
        if sid == "staggered_promo":
            for start, lead, follower, lag, *_ in PRESET_EVENTS:
                target, source = regions[follower]["node_id"], regions[lead]["node_id"]
                t = start + lag
                highlights.append({"t": t, "date": scenario["dates"][t], "focus_node": target, "source_node": source,
                                   "title": f"{source} 先行促销，{target} 第 {lag} 日出现需求响应"})
        strategies = []
        for name, (display_name, role) in STRATEGIES.items():
            daily = records[sid].get(name)
            strategy = {"strategy_id": name, "display_name": display_name, "role": role,
                        "available": daily is not None}
            if daily is not None:
                strategy.update(summary_metrics=summarize(daily, scenario), daily_records=daily)
            strategies.append(strategy)
        output["scenarios"].append({
            "scenario_id": sid, "title": scenario["title"],
            "subtitle": "先行仓活动与区域滞后需求" if sid == "staggered_promo" else "日均水平与周内节律",
            "description": scenario["description"], "dates": scenario["dates"], "highlight_events": highlights,
            "network": {"center": center, "regions": regions, "transport_edges": edges,
                        "forecast_graph_edges": scenario["forecast_graph_edges"]},
            "strategies": strategies,
        })
    return output


def write_replay(bundle: dict, directory: Path) -> None:
    from .replay_validation import validate_replay

    validate_replay(bundle)
    payload = json.dumps(bundle, ensure_ascii=False, separators=(",", ":"), allow_nan=False)
    directory.mkdir(parents=True, exist_ok=True)
    (directory / "replay_bundle.json").write_text(payload + "\n", encoding="utf-8")
    (directory / "replay_bundle.js").write_text(f"window.__REPLAY_BUNDLE__ = {payload};\n", encoding="utf-8")
