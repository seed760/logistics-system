"""Paired box-demand experiment. Keep the public benchmark and demo files untouched."""
from dataclasses import replace
import json

import numpy as np

from run_backtest import ROOT, fit_models
from logistics.calendar_experiment import EXPERIMENTS, ReadCalendar, add_calendar, arrival_forecasts, planned_scenario
from logistics.data_prep import LOOKBACK, REGION_IDS, graph_matrix, load_public_sales
from logistics.features import build_windows, combine_windows
from logistics.forecast_policy import ForecastPolicy
from logistics.models.weekday_ma_forecaster import WeekdayMAForecaster
from logistics.replay import summarize
from logistics.scenarios import demand_profile, synthetic_training_episodes
from logistics.sim_engine import run_simulation


OUTPUT = ROOT / ".tmp" / "promo-calendar-run"
RULE = "weekday_ma_highs"


def read(path):
    return json.loads((ROOT / path).read_text(encoding="utf-8"))


def save(name, data):
    (OUTPUT / name).write_text(json.dumps(data, ensure_ascii=False, allow_nan=False, indent=2), encoding="utf-8")


def check_reference(records, stats, reference):
    for key in ("stockout_boxes", "ending_backorders", "total_cost", "lead_time_mae"):
        np.testing.assert_allclose(stats[key], reference["summary_metrics"][key], rtol=1e-6)

    def forecasts(days):
        return [[d["nodes"][node]["forecast_7d"] for node in REGION_IDS] for d in days]

    np.testing.assert_allclose(forecasts(records), forecasts(reference["daily_records"]), atol=1e-5)


def evaluate(mode, scene, scenario, model_id, model, focus, baseline):
    forecaster = model if mode == "base" else ReadCalendar(model, EXPERIMENTS[mode][0])
    policy = ForecastPolicy(model_id, forecaster, REGION_IDS, scenario["regions"],
                            scenario["known_calendar_features"], scenario["center"]["scheduled_inbound"])
    records = run_simulation(scenario, policy, before_decide=policy.set_center_stock)
    stats = summarize(records, scenario)
    optimal = sum(day["solver"]["status"] == "optimal" for day in records)
    assert len(records) == optimal == 35 and not stats["fallback_days"]
    assert all(day["nodes"][node]["demand"] == scenario["demands"][t]["by_node"][node]
               for t, day in enumerate(records) for node in REGION_IDS)
    # The rule ignores calendars, so its planned result must also match the linked replay.
    if mode == "base" and (scene != "planned" or model_id == RULE):
        check_reference(records, stats, baseline[scenario["scenario_id"], model_id])

    run = {"mode": mode, "scene": scene, "model": model_id}
    points = [{**run, **p} for p in arrival_forecasts(records, scenario, focus)]
    suzhou = next(p for p in points if p["node"] == "R2" and p["target"] == "2024-07-06")
    targets = [(t, region["node_id"]) for region in scenario["regions"]
               for t in range(region["lead_time"], len(records))]
    errors = np.array([p["prediction"] - p["actual"] for p in arrival_forecasts(records, scenario, targets)])
    row = {
        **run, "fill": 100 * stats["instant_fill_rate"], "shortage": stats["stockout_boxes"],
        "end": stats["ending_backorders"], "cost": stats["total_cost"], "lead_mae": stats["lead_time_mae"],
        "focus_mae": float(np.mean([abs(p["actual"] - p["prediction"]) for p in points])),
        "suzhou": suzhou["prediction"], "best": getattr(model, "best_iteration", getattr(model, "best_epoch", None)),
        "optimal": optimal, "fallback": stats["fallback_days"], "transport": stats["transport_cost"],
        "holding": stats["holding_cost"], "backorder": stats["backorder_cost"],
        "avg_regional_stock": sum(n["on_hand_end"] for r in records for n in r["nodes"].values()) / len(records),
        "arrival_count": len(errors), "arrival_under": int((errors < 0).sum()),
        "arrival_over": int((errors > 0).sum()), "arrival_bias": float(errors.mean()),
        "arrival_mae": float(np.abs(errors).mean()),
        "focus_unmet": sum(records[t]["nodes"][node]["unmet_demand"] for t, node in focus),
    }
    save(f"{mode}-{scene}-{model_id}.json", records)
    print(mode, scene, model_id, f"fill={row['fill']:.2f}%", f"unmet={row['shortage']}",
          f"cost={row['cost']:.2f}", f"focus_mae={row['focus_mae']:.4f}", flush=True)
    return row, points


def main():
    OUTPUT.mkdir(exist_ok=True, parents=True)
    linked = read("configs/scenarios/staggered_promo.json")
    planned, focus = planned_scenario(linked)
    assert len(focus) == 12
    scenarios = {"planned": planned, "linked": linked, "steady": read("configs/scenarios/steady_demand.json")}
    baseline = {(s["scenario_id"], v["strategy_id"]): v
                for s in read("frontend/data/replay_bundle.json")["scenarios"]
                for v in s["strategies"] if v.get("available")}
    sales, _, edges = load_public_sales(ROOT / "data/raw/freshretailnet-50k")
    graph = graph_matrix(edges)
    profile = demand_profile(sales)

    def windows(seeds):
        return combine_windows([build_windows(s, LOOKBACK, len(s.dates))
                                for s in synthetic_training_episodes(profile, seeds)])

    train, valid = windows(range(100, 132)), windows(range(500, 508))
    assert (train.mask.sum(), valid.mask.sum()) == (29120, 7280)
    summary, details = [], []
    for mode, (inputs, weight) in EXPERIMENTS.items():
        models = fit_models(graph, replace(train, known=add_calendar(train.known, inputs, train.history)),
                            replace(valid, known=add_calendar(valid.known, inputs, valid.history)),
                            ablation=False, under_weight=weight)
        if mode == "base":
            models[RULE] = WeekdayMAForecaster()
        for scene, scenario in scenarios.items():
            for model_id, model in models.items():
                row, points = evaluate(mode, scene, scenario, model_id, model, focus, baseline)
                summary.append(row)
                details.extend(points)
    save("summary.json", summary)
    save("detail.json", details)
    print("completed", len(summary), "runs")


if __name__ == "__main__":
    main()
