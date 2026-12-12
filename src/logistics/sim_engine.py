from collections import defaultdict
from types import MappingProxyType

from stockpyl.demand_source import DemandSource
from stockpyl.policy import Policy
from stockpyl.sim import initialize, step
from stockpyl.supply_chain_network import network_from_edges

from .contracts import PolicyContext, ReplenishmentPolicy, validate_shipments
from .data_prep import HORIZON


class PlannedQuantityPolicy(Policy):
    planned_quantity = 0

    def _get_order_quantity_base_stock(self, inventory_position):
        return self.planned_quantity


def _boxes(quantity) -> int:
    rounded = round(quantity)
    if quantity < 0 or abs(quantity - rounded) > 1e-7:
        raise RuntimeError(f"Stockpyl returned a noninteger or negative box count: {quantity}")
    return rounded


def _region_status(state, center_product, node_product, t: int):
    net = state.inventory_level[node_product]
    backlog = _boxes(state.backorders_by_successor[None][node_product])
    if backlog != _boxes(max(0, -net)):
        raise RuntimeError("Stockpyl region backlog disagrees with its net inventory")
    pipeline = state.inbound_shipment_pipeline[0][center_product]
    in_transit = {t + days: _boxes(qty) for days, qty in enumerate(pipeline) if qty}
    if sum(in_transit.values()) != _boxes(state.on_order_by_predecessor[0][center_product]):
        raise RuntimeError("Stockpyl region pipeline disagrees with its open orders")
    return _boxes(max(0, net)), backlog, in_transit


def _make_network(scenario, regions):
    center = scenario["center"]
    starts = {0: center["initial_on_hand"]}
    lead_times = {0: 0}
    sources = {}
    for i, (node_id, region) in enumerate(regions.items(), 1):
        on_hand, backlog = region["initial_on_hand"], region["initial_backorder"]
        if on_hand < 0 or backlog < 0 or (on_hand and backlog):
            raise ValueError(f"Invalid initial physical stock and customer backlog at {node_id}")
        lead = region["lead_time"]
        if not 1 <= lead < HORIZON:
            raise ValueError(f"Invalid shipment lead time on {node_id}")
        starts[i] = on_hand - backlog
        lead_times[i] = lead
        sources[i] = DemandSource(type="D", demand_list=[row["by_node"][node_id] for row in scenario["demands"]])
    network = network_from_edges(
        [(0, i) for i in range(1, len(regions) + 1)], shipment_lead_time=lead_times,
        order_lead_time=0, demand_source=sources, initial_inventory_level=starts,
    )
    for node in network.nodes:
        node.inventory_policy = PlannedQuantityPolicy(type="BS", base_stock_level=0, node=node)
    # The extra initialized period exposes the pipeline after the final step.
    initialize(network, len(scenario["dates"]) + 1, rand_seed=scenario["seed"])
    center_product, = network.nodes_by_index[0].product_indices
    for i, region in enumerate(regions.values(), 1):
        node = network.nodes_by_index[i]
        product, = node.product_indices
        initial = node.state_vars[0]
        initial.backorders_by_successor[None][product] = region["initial_backorder"]
        batches = defaultdict(int)
        for batch in region["initial_in_transit"]:
            if batch["arrival_t"] < 0 or batch["qty"] < 0:
                raise ValueError("Initial shipments must have nonnegative arrival dates and quantities")
            batches[batch["arrival_t"]] += batch["qty"]
        if batches:
            for state in node.state_vars:
                pipeline = state.inbound_shipment_pipeline[0][center_product]
                pipeline.extend([0] * max(0, max(batches) + 1 - len(pipeline)))
            for day, qty in batches.items():
                initial.inbound_shipment_pipeline[0][center_product][day] = qty
            initial.on_order_by_predecessor[0][center_product] = sum(batches.values())
            initial.pending_finished_goods[product] = sum(batches.values())
    return network


def _neighbor_signals(ctx, edges, node):
    signals = []
    for edge in edges:
        if edge["target"] != node:
            continue
        source = edge["source"]
        history = ctx.demand_history[source]
        recent, baseline = history[-3:], history[-10:-3]
        avg = sum(baseline) / len(baseline) if baseline else ctx.prior_mean[source]
        latest = sum(recent) / len(recent) if recent else avg
        signals.append({"source": source, "weight": edge["weight"],
                        "recent_delta_pct": (latest - avg) / max(avg, 1)})
    return signals


def run_simulation(scenario: dict, policy: ReplenishmentPolicy, *, before_decide=None) -> list[dict]:
    regions = {region["node_id"]: region for region in scenario["regions"]}
    region_ids = tuple(regions)
    center_spec = scenario["center"]
    center_capacity = center_spec["daily_outbound_capacity"]
    network = _make_network(scenario, regions)
    center = network.nodes_by_index[0]
    center_product, = center.product_indices
    region_nodes = {node: network.nodes_by_index[i] for i, node in enumerate(region_ids, 1)}
    products = {name: node.product_indices[0] for name, node in region_nodes.items()}
    history = {node: list(scenario["warmup_demands"][node]) for node in region_ids}

    def region_map(key):
        return MappingProxyType({node: region[key] for node, region in regions.items()})

    lead_times, lane_capacity, receiving_capacity = map(
        region_map, ("lead_time", "lane_daily_capacity", "receiving_capacity"),
    )
    prior_mean, prior_std = map(region_map, ("prior_daily_mean", "prior_daily_std"))
    records = []
    for t, date in enumerate(scenario["dates"]):
        start = center.state_vars[t]
        if any(start.backorders_by_successor[node.index][center_product] for node in region_nodes.values()):
            raise RuntimeError(f"Center has an old internal backorder before {date}")
        center_start = _boxes(start.inventory_level[center_product])
        scheduled = center_spec["scheduled_inbound"][t]
        status = {name: _region_status(node.state_vars[t], center_product, products[name], t)
                  for name, node in region_nodes.items()}
        on_hand, backlog, transit = (
            MappingProxyType({name: state[i] for name, state in status.items()}) for i in range(3)
        )
        for name in region_ids:
            capacity = receiving_capacity[name]
            if capacity is not None and on_hand[name] + transit[name].get(t, 0) > capacity:
                raise ValueError(f"Existing arrivals exceed {name} receiving capacity on {date}")
        ctx = PolicyContext(
            t=t, date=date, region_ids=region_ids, center_available=min(center_start + scheduled, center_capacity),
            center_daily_outbound_capacity=center_capacity, on_hand=on_hand, backorder=backlog,
            in_transit=MappingProxyType({node: MappingProxyType(queue) for node, queue in transit.items()}),
            lead_times=lead_times, lane_capacity=lane_capacity, receiving_capacity=receiving_capacity,
            demand_history=MappingProxyType({node: tuple(values) for node, values in history.items()}),
            prior_mean=prior_mean, prior_std=prior_std,
        )
        if before_decide is not None:
            before_decide(center_start)
        decision = policy.decide(ctx)
        validate_shipments(ctx, decision.planned_shipments)
        center.inventory_policy.planned_quantity = scheduled
        for name, node in region_nodes.items():
            node.inventory_policy.planned_quantity = decision.planned_shipments[name]
        step(network, consistency_checks="E")
        center_state = center.state_vars[t]
        inbound = _boxes(center_state.get_inbound_shipment())
        center_end = _boxes(center_state.inventory_level[center_product])
        actual = {name: _boxes(center_state.outbound_shipment[node.index][center_product])
                  for name, node in region_nodes.items()}
        total = sum(actual.values())
        if inbound != scheduled or actual != dict(decision.planned_shipments) or center_start + inbound - total != center_end:
            raise RuntimeError(f"Center shipment or balance mismatch on {date}")
        replay_nodes = {}
        for name, node in region_nodes.items():
            now = node.state_vars[t]
            product = products[name]
            arrivals = _boxes(now.inbound_shipment[0][center_product])
            demand = _boxes(now.inbound_order[None][product])
            immediate = _boxes(now.demand_met_from_stock[product])
            ending_oh, ending_bo, ending_transit = _region_status(
                node.state_vars[t + 1], center_product, product, t + 1,
            )
            expected_pipeline = {day: qty for day, qty in transit[name].items() if day > t}
            if actual[name]:
                due = t + lead_times[name]
                expected_pipeline[due] = expected_pipeline.get(due, 0) + actual[name]
            net = on_hand[name] - backlog[name] + arrivals - demand
            expected_met = min(demand, max(0, on_hand[name] + arrivals - backlog[name]))
            if (arrivals != transit[name].get(t, 0) or expected_pipeline != ending_transit
                    or immediate != expected_met or net != ending_oh - ending_bo
                    or demand != scenario["demands"][t]["by_node"][name]):
                raise RuntimeError(f"Stockpyl state or fulfillment mismatch at {name} on {date}")
            forecast = decision.diagnostics.get("forecast_7d", {}).get(name)
            if forecast is None:
                tail = ctx.demand_history[name][-14:]
                forecast = [sum(tail) / len(tail) if tail else prior_mean[name]] * HORIZON
            actual_next = [row["by_node"][name] for row in scenario["demands"][t:t + HORIZON]]
            replay_nodes[name] = {
                "demand": demand, "on_hand_start": on_hand[name], "backorder_start": backlog[name],
                "inbound_arrivals": arrivals, "planned_shipment": decision.planned_shipments[name],
                "actual_shipment": actual[name], "demand_met_from_stock": immediate, "unmet_demand": demand - immediate,
                "on_hand_end": ending_oh, "backorder_end": ending_bo, "in_transit_end": sum(ending_transit.values()),
                "forecast_7d": forecast, "actual_next_7d": actual_next + [None] * (HORIZON - len(actual_next)),
                "neighbor_signals": _neighbor_signals(ctx, scenario["forecast_graph_edges"], name),
            }
            history[name].append(demand)
        metrics = {"status": "not_applicable", "objective_value": None, "mip_gap": None, "used_fallback": False,
                   "fallback_reason": None}
        metrics.update({key: decision.diagnostics[key] for key in metrics if key in decision.diagnostics})
        records.append({
            "t": t, "date": date, "center": {"on_hand_start": center_start, "inbound": inbound,
                                            "total_shipped": total, "on_hand_end": center_end},
            "solver": metrics, "nodes": replay_nodes,
        })
    return records
