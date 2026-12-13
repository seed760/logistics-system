from datetime import date, datetime, timedelta
import math

from jsonschema import Draft202012Validator, FormatChecker

from .data_prep import HORIZON
from .replay import STRATEGIES
from .scenarios import SCENARIO_IDS


def obj(**fields):
    return {"type": "object", "required": list(fields), "properties": fields}


def array(item, low=0, high=None):
    schema = {"type": "array", "items": item, "minItems": low}
    if high is not None:
        schema["maxItems"] = high
    return schema


BOX = {"type": "integer", "minimum": 0}
LEAD = {"type": "integer", "minimum": 1, "maximum": HORIZON - 1}
NUMBER = {"type": "number"}
NONNEG = {"type": "number", "minimum": 0}
RATE = {"type": "number", "minimum": 0, "maximum": 1}
TEXT = {"type": "string", "minLength": 1}
DATE = {"type": "string", "format": "date"}
BOOL = {"type": "boolean"}
NULL = {"type": "null"}


def nullable(schema):
    return {"anyOf": [schema, NULL]}


NODE = obj(node_id=TEXT, name=TEXT, coord=array(NUMBER, 2, 2))
REGION = obj(**NODE["properties"], lead_time=LEAD, lane_daily_capacity=BOX)
NODE_DAY = obj(
    **dict.fromkeys(("demand", "on_hand_start", "backorder_start", "inbound_arrivals", "planned_shipment",
                     "actual_shipment", "demand_met_from_stock", "unmet_demand", "on_hand_end", "backorder_end",
                     "in_transit_end"), BOX),
    forecast_7d=array(NONNEG, HORIZON, HORIZON),
    actual_next_7d=array(nullable(BOX), HORIZON, HORIZON),
    neighbor_signals=array(obj(source=TEXT, weight=RATE, recent_delta_pct=NUMBER), 0, 2),
)
# Version 1.0.0 import bundles can still carry the legacy ROP entry.
STRATEGY = obj(strategy_id={"enum": [*STRATEGIES, "rop"]}, display_name=TEXT, role=TEXT, available=BOOL)
STRATEGY["allOf"] = [{
    "if": {"properties": {"available": {"const": True}}},
    "then": obj(
        summary_metrics=obj(
            instant_fill_rate=nullable(RATE), stockout_boxes=BOX, ending_backorders=BOX, transport_cost=NONNEG,
            holding_cost=NONNEG, total_cost=NONNEG, lead_time_mae=nullable(NONNEG), fallback_days=BOX,
            recovery_days=nullable(BOX),
        ),
        daily_records=array(obj(
            t=BOX, date=DATE, center=obj(on_hand_start=BOX, inbound=BOX, total_shipped=BOX, on_hand_end=BOX),
            solver=obj(status=TEXT, objective_value=nullable(NONNEG), mip_gap=nullable(NONNEG), used_fallback=BOOL,
                       fallback_reason=nullable(TEXT)),
            nodes={"type": "object", "additionalProperties": NODE_DAY},
        ), 1),
    ),
}]
SCHEMA = obj(
    schema_version={"const": "1.0.0"}, generated_at={"type": "string", "format": "date-time"},
    project_title=TEXT, data_source_note=TEXT, scenarios=array(obj(
        scenario_id={"enum": list(SCENARIO_IDS)}, title=TEXT, subtitle=TEXT, description=TEXT,
        dates=array(DATE, 1),
        network=obj(
            center=NODE, regions=array(REGION, 4, 6),
            transport_edges=array(obj(source=TEXT, target=TEXT, lead_time=LEAD, capacity=BOX), 4, 6),
            forecast_graph_edges=array(obj(source=TEXT, target=TEXT, weight=RATE)),
        ),
        highlight_events=array(obj(t=BOX, date=DATE, focus_node=TEXT, source_node=TEXT, title=TEXT)),
        strategies=array(STRATEGY, 2, 3),
    ), 2, 2),
)


def _require(condition, message):
    if not condition:
        raise ValueError(message)


def validate_replay(bundle: dict) -> None:
    Draft202012Validator(SCHEMA, format_checker=FormatChecker()).validate(bundle)
    _require(datetime.fromisoformat(bundle["generated_at"]).tzinfo is not None, "Missing generation timezone")
    _require({scenario["scenario_id"] for scenario in bundle["scenarios"]} == set(SCENARIO_IDS), "Missing preset")
    for scene in bundle["scenarios"]:
        dates = scene["dates"]
        _require(all(date.fromisoformat(b) - date.fromisoformat(a) == timedelta(days=1)
                     for a, b in zip(dates, dates[1:])), "Scenario dates must be consecutive")
        network = scene["network"]
        ids = {r["node_id"] for r in network["regions"]}
        _require(network["center"]["node_id"] == "C0" and "C0" not in ids
                 and len(ids) == len(network["regions"]), "Invalid node IDs")
        lanes = {r["node_id"]: (r["lead_time"], r["lane_daily_capacity"]) for r in network["regions"]}
        _require(len(network["transport_edges"]) == len(ids)
                 and {e["target"] for e in network["transport_edges"]} == ids
                 and all(e["source"] == "C0" and lanes[e["target"]] == (e["lead_time"], e["capacity"])
                         for e in network["transport_edges"]), "Invalid transport edges")
        incoming = {node: {} for node in ids}
        for edge in network["forecast_graph_edges"]:
            src, dst, weight = edge["source"], edge["target"], edge["weight"]
            _require(src in ids and dst in ids and src != dst and src not in incoming[dst] and weight > 0,
                     "Invalid forecast edge")
            incoming[dst][src] = weight
        for edges in incoming.values():
            _require(len(edges) <= 2 and (not edges or math.isclose(sum(edges.values()), 1)), "Invalid incoming weights")
        for event in scene["highlight_events"]:
            t = event["t"]
            _require(t < len(dates) and event["date"] == dates[t]
                     and event["focus_node"] in ids and event["source_node"] in ids, "Invalid highlight event")
        strategies = {strategy["strategy_id"]: strategy for strategy in scene["strategies"]}
        _require(len(strategies) == len(scene["strategies"])
                 and all(strategies.get(name, {}).get("available") for name in ("lightgbm_highs", "gnn_highs")),
                 "Invalid strategy list")
        demand_path = None
        for strategy in strategies.values():
            if not strategy["available"]:
                continue
            records = strategy["daily_records"]
            _require(len(records) == len(dates), "Missing daily records")
            path = []
            for t, (date_text, day) in enumerate(zip(dates, records)):
                _require(day["t"] == t and day["date"] == date_text and day["nodes"].keys() == ids,
                         "Mismatched date, index, or regions")
                center = day["center"]
                shipped = sum(row["actual_shipment"] for row in day["nodes"].values())
                _require(center["total_shipped"] == shipped
                         and center["on_hand_start"] + center["inbound"] - shipped == center["on_hand_end"],
                         "Center balance mismatch")
                path.append({name: row["demand"] for name, row in day["nodes"].items()})
                for name, row in day["nodes"].items():
                    _require(row["actual_shipment"] == row["planned_shipment"] <= lanes[name][1]
                             and row["demand"] == row["demand_met_from_stock"] + row["unmet_demand"],
                             "Shipment or fulfillment mismatch")
                    _require(row["on_hand_start"] - row["backorder_start"] + row["inbound_arrivals"] - row["demand"]
                             == row["on_hand_end"] - row["backorder_end"], "Region inventory balance mismatch")
                    future = [rec["nodes"][name]["demand"] for rec in records[t:t + HORIZON]]
                    _require(row["actual_next_7d"] == future + [None] * (HORIZON - len(future)),
                             "Invalid future actuals or tail padding")
                    _require(len(row["neighbor_signals"]) == len(incoming[name])
                             and {s["source"]: s["weight"] for s in row["neighbor_signals"]} == incoming[name],
                             "Mismatched neighbor signals")
            _require(demand_path is None or demand_path == path, "Strategies must share the same demand path")
            demand_path = path
