from pathlib import Path
import json

import numpy as np
import pandas as pd

from .data_prep import DemandSeries, HOLIDAYS, HORIZON, LOOKBACK, REGION_IDS, SEED, TEST_START, VALIDATION_START


LEAD_TIMES = (1, 2, 2, 1, 3)
SCENARIO_IDS = ("staggered_promo", "steady_demand")
PRESET_EVENTS = ((9, 0, 1, 1, 2, 2, 2.25), (19, 3, 1, 4, 2, 1, 1.85))
REGION_LOCATIONS = (
    ("上海前置仓", [121.40, 31.18]), ("苏州区域仓", [120.58, 31.30]),
    ("杭州区域仓", [120.15, 30.27]), ("南京区域仓", [118.80, 32.06]),
    ("合肥区域仓", [117.23, 31.82]),
)


def demand_profile(public_sales: DemandSeries) -> tuple[np.ndarray, np.ndarray]:
    train = public_sales.dates < VALIDATION_START
    values = np.where(public_sales.uncensored[train], public_sales.values[train], np.nan)
    averages = np.nanmean(values, axis=0)
    baseline = np.clip(20 * averages / max(float(np.median(averages)), 0.01), 14, 26)
    weekdays = public_sales.dates[train].day_of_week
    weekday_means = np.stack([np.nanmean(values[weekdays == day], axis=0) for day in range(7)])
    weekday_factor = np.clip(weekday_means / np.maximum(averages, 0.01), 0.85, 1.15)
    return baseline, weekday_factor


def _episode(profile, seed, dates, events) -> DemandSeries:
    rng = np.random.default_rng(seed)
    baseline, weekday_factor = profile
    n = len(baseline)
    common = rng.normal(0, 0.035, (len(dates), 1))
    independent = rng.normal(0, 0.08, (len(dates), n))
    requests = baseline * weekday_factor[dates.day_of_week] * (1 + common + independent)
    promo = np.zeros(requests.shape, dtype=np.float32)
    for start, lead, follower1, lag1, follower2, lag2, factor in events:
        for node, lag, strength in [(lead, 0, 1), (follower1, lag1, 0.85), (follower2, lag2, 0.70)]:
            if node is None:
                continue
            begin = LOOKBACK + start + lag
            requests[begin:begin + 3, node] *= 1 + (factor - 1) * strength
        begin = LOOKBACK + start
        promo[begin:begin + 3, lead] = 1
    requests = np.maximum(np.rint(requests), 0).astype(np.float32)
    valid = np.ones(requests.shape, dtype=bool)
    return DemandSeries(dates, requests, valid, valid, promo, promo)


def synthetic_training_episodes(profile, seeds) -> list[DemandSeries]:
    episodes = []
    dates = pd.date_range("2024-04-01", periods=LOOKBACK + 32)
    for seed in seeds:
        rng = np.random.default_rng(seed)
        events = []
        mode = seed % 4
        if mode:
            for start in (int(rng.integers(1, 10)), int(rng.integers(14, 22))):
                lead, first, second = rng.choice(len(REGION_IDS), size=3, replace=False).tolist()
                if mode == 1:
                    events.append((start, lead, None, 0, None, 0, float(rng.uniform(1.5, 2.5))))
                else:
                    # Same-day and staggered regional responses share the same exogenous driver.
                    lag = 0 if mode == 2 else int(rng.integers(1, 3))
                    events.append((start, lead, first, lag, second, lag, float(rng.uniform(1.5, 2.5))))
        episodes.append(_episode(profile, seed, dates, events))
    return episodes


def create_scenarios(public_sales: DemandSeries, product_id: int, graph: list[dict]) -> list[dict]:
    profile = demand_profile(public_sales)
    dates = pd.date_range(pd.Timestamp(TEST_START) - pd.Timedelta(days=LOOKBACK), periods=LOOKBACK + 35)
    baseline, _ = profile
    scenarios = []
    for scenario_id in SCENARIO_IDS:
        staggered = scenario_id == "staggered_promo"
        seed = SEED
        episode = _episode(profile, seed, dates, PRESET_EVENTS if staggered else ())
        dates_text = dates[LOOKBACK:].strftime("%Y-%m-%d").tolist()
        regions = []
        for i, (node_id, (name, coord), lead) in enumerate(zip(REGION_IDS, REGION_LOCATIONS, LEAD_TIMES)):
            mean = float(baseline[i])
            regions.append({
                "node_id": node_id, "name": name, "coord": coord, "lead_time": lead,
                "lane_daily_capacity": 55 - 2 * i, "receiving_capacity": 150,
                "initial_on_hand": round(mean * lead), "initial_backorder": 0,
                "initial_in_transit": [{"arrival_t": 0, "qty": round(mean / 2)}],
                "unit_transport_cost": round(1 + 0.15 * i, 2), "unit_holding_cost": 0.25,
                "unit_backorder_cost": 5.0, "prior_daily_mean": round(mean, 4),
                "prior_daily_std": round(mean * 0.1, 4),
            })
        scenarios.append({
            "schema_version": "1.0.0", "scenario_id": scenario_id,
            "title": "错峰促销" if staggered else "平稳需求",
            "description": ("两轮先行仓活动，其他区域需求延迟 1–2 日响应。" if staggered
                            else "区域需求按训练段校准的日均水平及周内节律波动。"),
            "sku_id": f"SKU_{product_id}", "unit": "box", "seed": seed, "horizon_days": HORIZON,
            "dates": dates_text,
            "center": {"node_id": "C0", "name": "华东中心仓", "coord": [121.47, 31.23],
                       "initial_on_hand": 330, "daily_outbound_capacity": 150,
                       "scheduled_inbound": [240 if t % 2 == 0 else 0 for t in range(len(dates_text))]},
            "regions": regions, "forecast_graph_edges": graph,
            "warmup_demands": {node: episode.values[:LOOKBACK, i].astype(int).tolist()
                               for i, node in enumerate(REGION_IDS)},
            "demands": [{"t": t, "date": date, "by_node": dict(zip(REGION_IDS, values.astype(int).tolist()))}
                        for t, (date, values) in enumerate(zip(dates_text, episode.values[LOOKBACK:]))],
            "known_calendar_features": [
                {"t": t, "date": date, "day_of_week": dates[LOOKBACK + t].day_of_week,
                 "is_holiday": date in HOLIDAYS,
                 "announced_promo_by_node": dict(zip(REGION_IDS, episode.announced_promo[LOOKBACK + t].astype(int).tolist()))}
                for t, date in enumerate(dates_text)
            ],
        })
    return scenarios


def write_scenarios(scenarios: list[dict], directory: Path) -> None:
    directory.mkdir(parents=True, exist_ok=True)
    for scenario in scenarios:
        path = directory / f"{scenario['scenario_id']}.json"
        path.write_text(json.dumps(scenario, ensure_ascii=False, indent=2, allow_nan=False) + "\n", encoding="utf-8")
