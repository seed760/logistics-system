from dataclasses import dataclass
from math import ceil, sqrt
from statistics import mean, stdev

import numpy as np
from scipy.optimize import Bounds, LinearConstraint, milp
from scipy.sparse import coo_matrix

from .contracts import PolicyContext, PolicyDecision, shipment_limit, validate_shipments
from .data_prep import HORIZON


@dataclass(frozen=True)
class RegionCosts:
    transport: float
    holding: float
    backorder: float


def _fallback(ctx: PolicyContext) -> dict[str, int]:
    requests = []
    for node in ctx.region_ids:
        tail = ctx.demand_history[node][-14:]
        mu, sigma = (mean(tail), stdev(tail)) if len(tail) >= 2 else (ctx.prior_mean[node], ctx.prior_std[node])
        lead = ctx.lead_times[node]
        transit = ctx.in_transit[node]
        ip = ctx.on_hand[node] - ctx.backorder[node] + sum(transit.values())
        reorder = ceil(mu * (lead + 1) + sigma * sqrt(lead + 1))
        target = ceil(mu * (lead + 2) + sigma * sqrt(lead + 2))
        near = sum(qty for day, qty in transit.items() if ctx.t <= day < ctx.t + lead)
        urgency = max(0, ctx.backorder[node] + lead * mu - ctx.on_hand[node] - near)
        request = min(shipment_limit(ctx, node), max(0, target - ip)) if ip <= reorder else 0
        requests.append((-urgency, -max(0, reorder - ip), node, request))
    shipments = dict.fromkeys(ctx.region_ids, 0)
    remaining = min(ctx.center_available, ctx.center_daily_outbound_capacity)
    for _, _, node, request in sorted(requests):
        shipments[node] = min(remaining, request)
        remaining -= shipments[node]
    return shipments


def solve_rolling(
    ctx: PolicyContext, forecast: np.ndarray, center_on_hand: int, center_inbound: list[int],
    costs: dict[str, RegionCosts], *, time_limit: float = 2.0, mip_rel_gap: float = 0.001,
) -> PolicyDecision:
    nodes = tuple(ctx.region_ids)
    forecast = np.asarray(forecast, dtype=float)
    if forecast.shape != (len(nodes), HORIZON) or not np.isfinite(forecast).all() or (forecast < 0).any():
        raise ValueError("Each region must have seven finite nonnegative demand forecasts in boxes")
    if len(center_inbound) != HORIZON or center_on_hand < 0 or any(qty < 0 for qty in center_inbound):
        raise ValueError("Center start and seven scheduled inbound quantities must be nonnegative")
    if any(not 1 <= ctx.lead_times[node] < HORIZON for node in nodes):
        raise ValueError("Shipment lead times must fit inside the rolling window")

    count = len(nodes) * HORIZON
    x = np.arange(count).reshape(len(nodes), HORIZON)
    holding, backlog = x + count, x + 2 * count
    center = np.arange(3 * count, 3 * count + HORIZON)
    size = 3 * count + HORIZON
    objective, upper, integrality = np.zeros(size), np.full(size, np.inf), np.zeros(size, dtype=int)
    integrality[x] = 1
    rows, columns, values, lower_rows, upper_rows = [], [], [], [], []

    def constraint(terms, lower=-np.inf, upper_bound=np.inf):
        for index, coefficient in terms:
            rows.append(len(lower_rows))
            columns.append(index)
            values.append(coefficient)
        lower_rows.append(lower)
        upper_rows.append(upper_bound)

    for k in range(HORIZON):
        shipments = [(index, 1) for index in x[:, k]]
        cap = ctx.center_daily_outbound_capacity if k else min(ctx.center_available, ctx.center_daily_outbound_capacity)
        constraint(shipments, upper_bound=cap)
        supply = center_inbound[k]
        balance = shipments + [(center[k], 1)]
        if k:
            balance.append((center[k - 1], -1))
        else:
            supply += center_on_hand
        constraint(balance, supply, supply)

    for i, node in enumerate(nodes):
        lead = ctx.lead_times[node]
        capacity = ctx.receiving_capacity[node]
        objective[x[i]], objective[holding[i]], objective[backlog[i]] = (
            costs[node].transport, costs[node].holding, costs[node].backorder,
        )
        upper[x[i, :HORIZON - lead]] = ctx.lane_capacity[node]
        upper[x[i, HORIZON - lead:]] = 0
        upper[x[i, 0]] = shipment_limit(ctx, node)
        for k in range(HORIZON):
            arrival = ctx.in_transit[node].get(ctx.t + k, 0)
            balance = [(holding[i, k], 1), (backlog[i, k], -1)]
            net = arrival - forecast[i, k]
            if k:
                balance.extend([(holding[i, k - 1], -1), (backlog[i, k - 1], 1)])
            else:
                net += ctx.on_hand[node] - ctx.backorder[node]
            occupancy = []
            if k >= lead:
                balance.append((x[i, k - lead], -1))
                occupancy.append((x[i, k - lead], 1))
            constraint(balance, net, net)
            if capacity is not None:
                reserved = capacity - arrival
                if k:
                    occupancy.append((holding[i, k - 1], 1))
                else:
                    reserved -= ctx.on_hand[node]
                    if reserved < 0:
                        raise ValueError(f"{node} cannot receive its committed arrival at t={ctx.t}")
                constraint(occupancy, upper_bound=reserved)

    matrix = coo_matrix((values, (rows, columns)), shape=(len(lower_rows), size)).tocsc()
    result = milp(objective, integrality=integrality, bounds=Bounds(np.zeros(size), upper),
                  constraints=LinearConstraint(matrix, lower_rows, upper_rows),
                  options={"time_limit": time_limit, "mip_rel_gap": mip_rel_gap})
    status = {0: "optimal", 1: "limit", 2: "infeasible", 3: "unbounded", 4: "solver_error"}.get(
        result.status, "unknown",
    )
    diagnostics = {
        "status": status, "objective_value": None, "mip_gap": None, "mip_dual_bound": None,
        "used_fallback": False, "fallback_reason": None, "plan_7d": None,
    }
    if result.x is not None and result.status in (0, 1):
        solution = result.x.copy()
        rounded = np.rint(solution[x])
        integers_valid = np.allclose(solution[x], rounded, atol=1e-5, rtol=0)
        solution[x] = rounded
        lhs = matrix @ solution
        if (integers_valid and np.isfinite(solution).all() and (solution >= -1e-5).all()
                and (solution <= upper + 1e-5).all() and (lhs >= np.array(lower_rows) - 1e-5).all()
                and (lhs <= np.array(upper_rows) + 1e-5).all()):
            plan = {node: rounded[i].astype(int).tolist() for i, node in enumerate(nodes)}
            shipments = {node: plan[node][0] for node in nodes}
            validate_shipments(ctx, shipments)
            diagnostics.update(objective_value=float(objective @ solution), plan_7d=plan)
            for field in ("mip_gap", "mip_dual_bound"):
                value = getattr(result, field, None)
                diagnostics[field] = float(value) if value is not None and np.isfinite(value) else None
            if status == "limit":
                diagnostics["status"] = "feasible_limit"
            return PolicyDecision(shipments, diagnostics)
        diagnostics["status"] = "invalid_incumbent"
    shipments = _fallback(ctx)
    validate_shipments(ctx, shipments)
    diagnostics.update(used_fallback=True, fallback_reason=f"{diagnostics['status']}: {result.message}")
    return PolicyDecision(shipments, diagnostics)
