import numpy as np
import pandas as pd

from .contracts import PolicyContext, PolicyDecision
from .data_prep import HORIZON, LOOKBACK, calendar
from .features import history_features
from .highs_solver import RegionCosts, solve_rolling


class ForecastPolicy:
    def __init__(self, name, forecaster, region_ids, regions, calendar_rows, scheduled_inbound):
        self.name = name
        self.forecaster = forecaster
        self.region_ids = tuple(region_ids)
        self.dates = pd.DatetimeIndex([row["date"] for row in calendar_rows])
        self.start_date = self.dates[0]
        self._center_start = None
        self.costs = {r["node_id"]: RegionCosts(r["unit_transport_cost"], r["unit_holding_cost"],
                                               r["unit_backorder_cost"]) for r in regions}
        self.inbound = tuple(scheduled_inbound)
        self.announced = np.array([[row["announced_promo_by_node"][node] for node in self.region_ids]
                                   for row in calendar_rows], dtype=np.float32)
        extended_dates = pd.date_range(self.start_date, periods=len(self.dates) + HORIZON - 1)
        promo = np.pad(self.announced, ((0, HORIZON - 1), (0, 0)))
        self.known = calendar(extended_dates, promo)
        for t, row in enumerate(calendar_rows):
            if self.dates[t] != extended_dates[t] or row["t"] != t or row["day_of_week"] != self.dates[t].day_of_week:
                raise ValueError("Scenario calendar does not align to its decision periods")
            self.known[t, :, 7] = bool(row["is_holiday"])

    def decide(self, ctx: PolicyContext) -> PolicyDecision:
        if self._center_start is None:
            raise RuntimeError("Rolling optimization requires the uncapped start-of-day center stock")
        if tuple(ctx.region_ids) != self.region_ids or self.dates[ctx.t] != pd.Timestamp(ctx.date):
            raise ValueError("Policy context does not match the fitted node order and decision clock")
        values = np.zeros((LOOKBACK, len(self.region_ids)), dtype=np.float32)
        observed = np.zeros(values.shape, dtype=bool)
        for i, node in enumerate(self.region_ids):
            tail = ctx.demand_history[node][-LOOKBACK:]
            if tail:
                values[-len(tail):, i] = tail
                observed[-len(tail):, i] = True
        past_promo = np.zeros_like(values)
        first = max(0, ctx.t - LOOKBACK)
        if ctx.t > first:
            past_promo[-(ctx.t - first):] = self.announced[first:ctx.t]
        dates = pd.date_range(end=pd.Timestamp(ctx.date) - pd.Timedelta(days=1), periods=LOOKBACK)
        past = history_features(dates, values, observed, observed, past_promo)
        for t in range(first, ctx.t):
            past[:, LOOKBACK - ctx.t + t, -2] = self.known[t, :, 7]
        h, k = past[None, ...], self.known[ctx.t:ctx.t + HORIZON].transpose(1, 0, 2)[None, ...]
        forecast = self.forecaster.predict(h, k)[0]
        supply = list(self.inbound[ctx.t:ctx.t + HORIZON])
        supply += [0] * (HORIZON - len(supply))
        result = solve_rolling(ctx, forecast, self._center_start, supply, self.costs)
        return PolicyDecision(result.planned_shipments,
                              {**result.diagnostics, "forecast_7d": dict(zip(self.region_ids, forecast.tolist()))})

    def set_center_stock(self, center_start: int) -> None:
        self._center_start = center_start
