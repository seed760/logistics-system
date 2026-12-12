from dataclasses import dataclass
from pathlib import Path

import numpy as np
import pandas as pd


HORIZON = 7
LOOKBACK = 14
SEED = 42
REGION_IDS = ("R1", "R2", "R3", "R4", "R5")
SOURCE_REVISION = "c374e85975c82816c495acfa904cc55ab14a47d3"
VALIDATION_START = "2024-06-06"
TEST_START = "2024-06-26"
HOLIDAYS = frozenset(
    ["2024-04-04", "2024-04-05", "2024-04-06", "2024-06-08", "2024-06-09", "2024-06-10"]
    + [f"2024-05-{day:02}" for day in range(1, 6)]
)


@dataclass(frozen=True)
class DemandSeries:
    dates: pd.DatetimeIndex
    values: np.ndarray
    observed: np.ndarray
    uncensored: np.ndarray
    historical_promo: np.ndarray
    announced_promo: np.ndarray


def calendar(dates, announced_promo: np.ndarray) -> np.ndarray:
    dates = pd.DatetimeIndex(dates)
    weekday = np.broadcast_to(np.eye(7)[dates.day_of_week, None, :], (*announced_promo.shape, 7))
    holiday = np.broadcast_to(dates.strftime("%Y-%m-%d").isin(HOLIDAYS)[:, None], announced_promo.shape)
    return np.concatenate([weekday, holiday[..., None], announced_promo[..., None]], axis=-1).astype(np.float32)


def _read_sales(path: Path) -> pd.DataFrame:
    columns = ["product_id", "city_id", "store_id", "dt", "sale_amount", "stock_hour6_22_cnt", "activity_flag"]
    rows = pd.read_parquet(path, columns=columns, filters=[("product_id", "in", [4, 580])])
    rows["dt"] = pd.to_datetime(rows["dt"])
    if rows.duplicated(["product_id", "city_id", "store_id", "dt"]).any():
        raise ValueError(f"Duplicate product/store/date in {path}")
    rows["observed"] = np.isfinite(rows["sale_amount"]) & rows["sale_amount"].ge(0)
    rows["uncensored"] = rows["observed"] & rows["stock_hour6_22_cnt"].eq(0)
    return rows


def build_forecast_graph(series: DemandSeries, train_end: int, region_ids=REGION_IDS) -> list[dict]:
    usable = np.where(series.uncensored[:train_end], series.values[:train_end], np.nan)
    weekday = series.dates[:train_end].day_of_week
    for day in range(7):
        subset = usable[weekday == day]
        usable[weekday == day] = subset - pd.DataFrame(subset).mean().to_numpy()
    corr = pd.DataFrame(usable).corr(min_periods=21).to_numpy()
    graph = []
    for target, target_id in enumerate(region_ids):
        candidates = [(source, corr[source, target]) for source in range(len(region_ids))
                      if source != target and corr[source, target] > 0]
        strongest = sorted(candidates, key=lambda pair: (-pair[1], region_ids[pair[0]]))[:2]
        total = sum(weight for _, weight in strongest)
        graph.extend({"source": region_ids[source], "target": target_id, "weight": float(weight / total)}
                     for source, weight in strongest)
    return graph


def graph_matrix(edges: list[dict], region_ids=REGION_IDS) -> np.ndarray:
    index = {node: i for i, node in enumerate(region_ids)}
    weights = np.zeros((len(index), len(index)), dtype=np.float32)
    for edge in edges:
        weights[index[edge["source"]], index[edge["target"]]] = edge["weight"]
    return weights


def load_public_sales(data_dir: Path) -> tuple[DemandSeries, dict, list[dict]]:
    official_train = _read_sales(data_dir / "train.parquet")
    official_eval = _read_sales(data_dir / "eval.parquet")
    dates = pd.date_range("2024-03-28", "2024-07-02")
    train_dates = dates[dates < VALIDATION_START]
    if (set(official_train["dt"]) != set(dates[dates < TEST_START])
            or set(official_eval["dt"]) != set(dates[dates >= TEST_START])):
        raise ValueError("Parquet dates do not match the expected official split")
    train = official_train[official_train["dt"] < VALIDATION_START]
    stats = train.groupby(["product_id", "city_id", "store_id"]).agg(
        days=("observed", "sum"), clean=("uncensored", "sum"),
    ).reset_index()
    stats = stats[stats["days"].eq(len(train_dates))]
    selection = {}
    for sku, cities in stats.groupby("product_id"):
        groups = []
        sku_train = train[train["product_id"].eq(sku)]
        for city, stores in cities.groupby("city_id"):
            best = stores.sort_values(["clean", "store_id"], ascending=[False, True]).head(2)
            if len(best) < 2:
                continue
            store_ids = best["store_id"].astype(int).tolist()
            pair = sku_train[sku_train["city_id"].eq(city) & sku_train["store_id"].isin(store_ids)]
            clean_days = int(pair.groupby("dt")["uncensored"].all().sum())
            groups.append((clean_days, int(city), store_ids))
        if len(groups) >= len(REGION_IDS):
            selection[int(sku)] = sorted(groups, key=lambda group: (-group[0], group[1]))[:len(REGION_IDS)]
    if not selection:
        raise ValueError("No candidate SKU has five eligible city groups")
    sku_id = min(selection, key=lambda sku: (-sum(group[0] for group in selection[sku]), sku))
    official = pd.concat([official_train, official_eval], ignore_index=True)
    values, observed, uncensored, promos, audit = [], [], [], [], []
    for node, (train_clean, city, stores) in zip(REGION_IDS, selection[sku_id], strict=True):
        rows = official[official["product_id"].eq(sku_id) & official["city_id"].eq(city)
                        & official["store_id"].isin(stores)]
        grid = pd.MultiIndex.from_product([dates, stores], names=["dt", "store_id"])
        rows = rows.set_index(["dt", "store_id"]).reindex(grid)
        daily_observed = rows["observed"].eq(True).groupby(level="dt").all().to_numpy()
        daily_clean = rows["uncensored"].eq(True).groupby(level="dt").all().to_numpy()
        daily_sales = rows["sale_amount"].groupby(level="dt").sum(min_count=len(stores)).to_numpy()
        values.append(np.where(daily_observed, daily_sales, 0))
        observed.append(daily_observed)
        uncensored.append(daily_clean)
        promos.append(rows["activity_flag"].fillna(0).gt(0).groupby(level="dt").any().to_numpy())
        audit.append({
            "node_id": node, "city_id": city, "store_ids": stores, "missing_days": int((~daily_observed).sum()),
            "train_clean_days": train_clean,
            "validation_clean_days": int(daily_clean[(dates >= VALIDATION_START) & (dates < TEST_START)].sum()),
            "test_clean_days": int(daily_clean[dates >= TEST_START].sum()),
        })
    values = np.column_stack(values).astype(np.float32)
    series = DemandSeries(dates, values, np.column_stack(observed), np.column_stack(uncensored),
                          np.column_stack(promos), np.zeros_like(values))
    audit_report = {
        "revision": SOURCE_REVISION, "product_id": sku_id, "groups": audit,
        "train": [str(dates[0].date()), str(train_dates[-1].date())],
        "validation": [VALIDATION_START, "2024-06-25"], "test": [TEST_START, str(dates[-1].date())],
        "target_mask": "both fixed stores present and stock_hour6_22_cnt = 0",
    }
    return series, audit_report, build_forecast_graph(series, len(train_dates))
