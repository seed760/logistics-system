from dataclasses import replace
from itertools import combinations_with_replacement

import numpy as np
import pytest

from logistics.contracts import PolicyContext
from logistics.highs_solver import RegionCosts, solve_rolling


def make_context():
    nodes = ("R1", "R2")
    zero = dict.fromkeys(nodes, 0)
    return PolicyContext(
        t=4, date="2024-06-30", region_ids=nodes, center_available=4, center_daily_outbound_capacity=4,
        on_hand=zero, backorder=zero, in_transit={"R1": {5: 1}, "R2": {}},
        lead_times={"R1": 1, "R2": 2}, lane_capacity={"R1": 3, "R2": 3},
        receiving_capacity={"R1": 3, "R2": 4}, demand_history=dict.fromkeys(nodes, (3, 4, 5)),
        prior_mean=dict.fromkeys(nodes, 4), prior_std=dict.fromkeys(nodes, 1),
    )


def brute_force(ctx, forecast, costs):
    nodes = ctx.region_ids
    choices = [(-1, -1)] + [(i, day) for i, node in enumerate(nodes) for day in range(7 - ctx.lead_times[node])]
    best = (float("inf"), None)
    for assignment in combinations_with_replacement(choices, ctx.center_available):
        plan = np.zeros((2, 7), dtype=int)
        for i, day in assignment:
            if i >= 0:
                plan[i, day] += 1
        if plan[0, 0] > 2 or (plan > 3).any():
            continue
        total, feasible = 0, True
        for i, node in enumerate(nodes):
            lead = ctx.lead_times[node]
            net = 0
            for day in range(7):
                arrivals = ctx.in_transit[node].get(ctx.t + day, 0)
                if day >= lead:
                    arrivals += plan[i, day - lead]
                feasible &= max(0, net) + arrivals <= ctx.receiving_capacity[node]
                net += arrivals - forecast[i, day]
                cost = costs[node]
                total += plan[i, day] * cost.transport + max(0, net) * cost.holding + max(0, -net) * cost.backorder
        if feasible and total < best[0]:
            best = (total, plan[:, 0].tolist())
    return best


def test_highs_matches_enumerated_optimum():
    ctx = make_context()
    forecast = np.zeros((2, 7))
    forecast[0, 1] = 3
    forecast[1, 2] = 4
    costs = {"R1": RegionCosts(1, 0.25, 8), "R2": RegionCosts(1, 0.25, 5)}
    decision = solve_rolling(ctx, forecast, 4, [0] * 7, costs)
    optimum, first = brute_force(ctx, forecast, costs)
    assert first == [2, 2]
    assert decision.planned_shipments == dict(zip(ctx.region_ids, first))
    assert decision.diagnostics["objective_value"] == pytest.approx(optimum)
    assert decision.diagnostics["status"] == "optimal"
    assert decision.diagnostics["mip_gap"] == pytest.approx(0)


def test_highs_zero_stock_future_inbound_and_infeasibility():
    ctx = replace(make_context(), center_available=0)
    costs = dict.fromkeys(ctx.region_ids, RegionCosts(1, 0.25, 5))
    forecast = np.full((2, 7), 4)
    plan = solve_rolling(ctx, forecast, 0, [0, 4, 0, 0, 0, 0, 0], costs)
    assert sum(plan.planned_shipments.values()) == 0
    assert sum(quantity for by_day in plan.diagnostics["plan_7d"].values() for quantity in by_day) == 4
    impossible = replace(make_context(), in_transit={"R1": {5: 10}, "R2": {}})
    fallback = solve_rolling(impossible, forecast, 4, [0] * 7, costs)
    assert fallback.diagnostics["status"] == "infeasible"
    assert fallback.diagnostics["used_fallback"]
    assert fallback.diagnostics["fallback_reason"]
    assert fallback.planned_shipments == {"R1": 0, "R2": 3}


@pytest.mark.parametrize("bad", [-1.0, float("inf"), float("nan")])
def test_highs_rejects_invalid_forecast(bad):
    ctx = make_context()
    forecast = np.zeros((2, 7))
    forecast[0, 0] = bad
    with pytest.raises(ValueError, match="finite nonnegative"):
        solve_rolling(ctx, forecast, 4, [0] * 7, dict.fromkeys(ctx.region_ids, RegionCosts(1, 0.25, 5)))
