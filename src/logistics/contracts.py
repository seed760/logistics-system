from dataclasses import dataclass, field
from typing import Any, Mapping, Protocol, Sequence


@dataclass(frozen=True)
class PolicyContext:
    t: int
    date: str
    region_ids: Sequence[str]
    center_available: int
    center_daily_outbound_capacity: int
    on_hand: Mapping[str, int]
    backorder: Mapping[str, int]
    in_transit: Mapping[str, Mapping[int, int]]
    lead_times: Mapping[str, int]
    lane_capacity: Mapping[str, int]
    receiving_capacity: Mapping[str, int | None]
    demand_history: Mapping[str, Sequence[int]]
    prior_mean: Mapping[str, float]
    prior_std: Mapping[str, float]


@dataclass(frozen=True)
class PolicyDecision:
    planned_shipments: Mapping[str, int]
    diagnostics: Mapping[str, Any] = field(default_factory=dict)


class ReplenishmentPolicy(Protocol):
    name: str

    def decide(self, ctx: PolicyContext) -> PolicyDecision:
        ...


def shipment_limit(ctx: PolicyContext, node: str) -> int:
    lane = ctx.lane_capacity[node]
    capacity = ctx.receiving_capacity[node]
    if capacity is None:
        return lane
    due = ctx.t + ctx.lead_times[node]
    reserved = sum(qty for arrival, qty in ctx.in_transit[node].items() if arrival <= due)
    return min(lane, max(0, capacity - ctx.on_hand[node] - reserved))


def validate_shipments(ctx: PolicyContext, shipments: Mapping[str, int]) -> None:
    if shipments.keys() != set(ctx.region_ids):
        raise ValueError("Shipments must cover exactly the scenario regions")
    for node, qty in shipments.items():
        if type(qty) is not int or not 0 <= qty <= shipment_limit(ctx, node):
            raise ValueError(f"Invalid planned shipment for {node}: {qty!r}")
    if sum(shipments.values()) > min(ctx.center_available, ctx.center_daily_outbound_capacity):
        raise ValueError("Planned shipments exceed center availability")
