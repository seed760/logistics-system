from pathlib import Path
import json
import sys


ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "src"))

from logistics.data_prep import LOOKBACK, REGION_IDS, SEED, TEST_START, VALIDATION_START, graph_matrix, load_public_sales
from logistics.features import build_windows, combine_windows, forecast_metrics
from logistics.forecast_policy import ForecastPolicy
from logistics.models.gnn_forecaster import GNNForecaster
from logistics.models.lgbm_forecaster import LightGBMForecaster
from logistics.models.weekday_ma_forecaster import WeekdayMAForecaster
from logistics.replay import assemble_replay, write_replay
from logistics.scenarios import LEAD_TIMES, SCENARIO_IDS, demand_profile, synthetic_training_episodes
from logistics.sim_engine import run_simulation


def print_json(label, data):
    print(label, json.dumps(data, ensure_ascii=False, allow_nan=False), flush=True)


def fit_models(graph, train, validation, *, ablation, under_weight=1):
    models = {
        "lightgbm_highs": LightGBMForecaster(graph, SEED, under_weight=under_weight),
        "gnn_highs": GNNForecaster(graph, SEED, under_weight=under_weight),
    }
    if ablation:
        models["gnn_no_neighbors"] = GNNForecaster(graph, SEED, use_neighbors=False, under_weight=under_weight)
    for name, model in models.items():
        print(f"Training {name}", flush=True)
        model.fit(train, validation)
    return models


def fit_box_models(graph, profile):
    def windows(seeds):
        return combine_windows([build_windows(series, LOOKBACK, len(series.dates))
                                for series in synthetic_training_episodes(profile, seeds)])

    return fit_models(graph, windows(range(100, 132)), windows(range(500, 508)), ablation=False)


def main():
    sales, audit, edges = load_public_sales(ROOT / "data" / "raw" / "freshretailnet-50k")
    print_json("FreshRetailNet audit", {**audit, "forecast_graph_edges": edges})
    graph = graph_matrix(edges)
    train_end = sales.dates.get_loc(VALIDATION_START)
    test_start = sales.dates.get_loc(TEST_START)
    train = build_windows(sales, LOOKBACK, train_end)
    validation = build_windows(sales, train_end, test_start)
    test = build_windows(sales, test_start, len(sales.dates), partial=True)
    test_full = build_windows(sales, test_start, len(sales.dates))
    models = fit_models(graph, train, validation, ablation=True)
    for name, model in models.items():
        print_json(name, {
            "validation": forecast_metrics(model.predict(validation.history, validation.known), validation, LEAD_TIMES),
            "test_rolling": forecast_metrics(model.predict(test.history, test.known), test, LEAD_TIMES),
            "test_full_horizon": forecast_metrics(model.predict(test_full.history, test_full.known), test_full, LEAD_TIMES),
            "best_iteration": model.best_iteration if name == "lightgbm_highs" else model.best_epoch,
        })

    scenario_dir = ROOT / "configs" / "scenarios"
    scenarios = [json.loads((scenario_dir / f"{name}.json").read_text(encoding="utf-8")) for name in SCENARIO_IDS]
    profile = demand_profile(sales)
    print("Training separate box-demand models on simulated episodes", flush=True)
    models = fit_box_models(graph, profile)
    models["weekday_ma_highs"] = WeekdayMAForecaster()
    recorded = {}
    for scenario in scenarios:
        records = {}
        for name, model in models.items():
            policy = ForecastPolicy(name, model, REGION_IDS, scenario["regions"], scenario["known_calendar_features"],
                                    scenario["center"]["scheduled_inbound"])
            records[name] = run_simulation(scenario, policy, before_decide=policy.set_center_stock)
        recorded[scenario["scenario_id"]] = records
    replay = assemble_replay(scenarios, recorded)
    write_replay(replay, ROOT / "frontend" / "data")
    for scenario in replay["scenarios"]:
        for strategy in scenario["strategies"]:
            if strategy["available"]:
                print_json(f"{scenario['scenario_id']} {strategy['strategy_id']}", strategy["summary_metrics"])


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8")
    main()
