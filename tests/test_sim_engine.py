import numpy as np
import pytest

from logistics import forecast_policy
from logistics.contracts import PolicyDecision
from logistics.models.weekday_ma_forecaster import WeekdayMAForecaster
from logistics.sim_engine import run_simulation


class ScriptedPolicy:
    name = "rop"

    def __init__(self, shipments):
        self.shipments = shipments
        self.contexts = []

    def decide(self, ctx):
        self.contexts.append(ctx)
        return PolicyDecision(dict(zip(ctx.region_ids, self.shipments[ctx.t])))


def small_scenario():
    dates = ["2024-06-26", "2024-06-27", "2024-06-28"]
    return {
        "seed": 42, "dates": dates, "forecast_graph_edges": [],
        "center": {"initial_on_hand": 50, "daily_outbound_capacity": 50, "scheduled_inbound": [0, 0, 0]},
        "regions": [
            {"node_id": node, "lead_time": lead, "lane_daily_capacity": lane, "receiving_capacity": 100,
             "initial_on_hand": 0, "initial_backorder": 0, "initial_in_transit": [],
             "prior_daily_mean": 10, "prior_daily_std": 3}
            for node, lead, lane in (("R1", 1, 30), ("R2", 2, 25))
        ],
        "warmup_demands": {"R1": [8, 9], "R2": [9, 8]},
        "demands": [{"t": t, "date": date, "by_node": {"R1": a, "R2": b}}
                    for t, (date, (a, b)) in enumerate(zip(dates, [(12, 10), (9, 7), (0, 22)]))],
    }


def test_stockpyl_30_20_example_and_policy_clock():
    policy = ScriptedPolicy([(30, 20), (0, 0), (0, 0)])
    records = run_simulation(small_scenario(), policy)
    expected = {
        "actual_shipment": [(30, 20), (0, 0), (0, 0)],
        "inbound_arrivals": [(0, 0), (30, 0), (0, 20)],
        "in_transit_end": [(30, 20), (0, 20), (0, 0)],
        "demand_met_from_stock": [(0, 0), (9, 0), (0, 3)],
        "backorder_end": [(12, 10), (0, 17), (0, 19)],
        "on_hand_end": [(0, 0), (9, 0), (9, 0)],
    }
    for field, values in expected.items():
        assert [tuple(day["nodes"][n][field] for n in ("R1", "R2")) for day in records] == values
    assert all(day["center"]["on_hand_end"] == 0 for day in records)
    assert [ctx.demand_history["R1"] for ctx in policy.contexts] == [(8, 9), (8, 9, 12), (8, 9, 12, 9)]
    assert dict(policy.contexts[1].in_transit["R2"]) == {2: 20}


def test_demand_is_revealed_after_the_decision_not_by_the_replay_curve():
    def play(second_day_demand):
        scenario = small_scenario()
        scenario['demands'][1]['by_node']['R1'] = second_day_demand
        policy = ScriptedPolicy([(30, 20), (0, 0), (0, 0)])
        records = run_simulation(scenario, policy)
        return policy.contexts, records

    normal, normal_replay = play(9)
    surge, surge_replay = play(39)
    # The retrospective curve already differs on day 1, but the policy cannot see it.
    assert normal_replay[0]['nodes']['R1']['actual_next_7d'][1] == 9
    assert surge_replay[0]['nodes']['R1']['actual_next_7d'][1] == 39
    assert normal[:2] == surge[:2]
    assert normal[2].demand_history['R1'][-1] == 9
    assert surge[2].demand_history['R1'][-1] == 39
    assert normal[2].backorder['R1'] == 0
    assert surge[2].backorder['R1'] == 21


def test_weekday_forecasts_enter_shared_solver_before_stockpyl_reveals_demand(monkeypatch):
    solve = forecast_policy.solve_rolling
    calls = []

    def record_solve(ctx, forecast, center_stock, inbound, costs):
        result = solve(ctx, forecast, center_stock, inbound, costs)
        calls.append((ctx, forecast, result))
        return result

    monkeypatch.setattr(forecast_policy, "solve_rolling", record_solve)

    def play(second_day_demand):
        scenario = small_scenario()
        scenario["demands"][1]["by_node"]["R1"] = second_day_demand
        scenario["warmup_demands"] = {"R1": list(range(14)), "R2": list(range(30, 44))}
        regions = scenario["regions"]
        nodes = tuple(region["node_id"] for region in regions)
        for region in regions:
            region.update(unit_transport_cost=1, unit_holding_cost=0.25, unit_backorder_cost=5)
        calendar = [{"t": t, "date": date, "day_of_week": t + 2, "is_holiday": False,
                     "announced_promo_by_node": dict.fromkeys(nodes, 0)}
                    for t, date in enumerate(scenario["dates"])]
        policy = forecast_policy.ForecastPolicy("weekday_ma_highs", WeekdayMAForecaster(), nodes, regions, calendar,
                                                scenario["center"]["scheduled_inbound"])
        calls.clear()
        records = run_simulation(scenario, policy, before_decide=policy.set_center_stock)

        assert all(day["solver"]["status"] == "optimal" for day in records)
        for t, ((ctx, forecast, decision), day) in enumerate(zip(calls, records, strict=True)):
            assert ctx.t == day["t"] == t
            assert ctx.date == day["date"] == scenario["dates"][t]
            for i, node in enumerate(nodes):
                history = scenario["warmup_demands"][node] + [row["by_node"][node] for row in scenario["demands"][:t]]
                assert ctx.demand_history[node] == tuple(history)
                assert day["nodes"][node]["forecast_7d"] == forecast[i].tolist()
                assert day["nodes"][node]["actual_shipment"] == decision.planned_shipments[node]
        return np.stack([call[1] for call in calls])

    normal, surge = play(9), play(39)
    np.testing.assert_array_equal(normal[0], [np.arange(7) + 3.5, np.arange(7) + 33.5])
    np.testing.assert_array_equal(normal[:2], surge[:2])
    np.testing.assert_array_equal(normal[:, 1], surge[:, 1])
    np.testing.assert_array_equal(surge[2, 0] - normal[2, 0], [0, 0, 0, 0, 0, 0, 15])


def test_stockpyl_initial_customer_backlog_pipeline_and_center_inbound():
    scenario = small_scenario()
    scenario["center"].update(initial_on_hand=0, scheduled_inbound=[25, 0, 0])
    scenario["regions"][0].update(initial_backorder=4, initial_in_transit=[{"arrival_t": 0, "qty": 10},
                                                                          {"arrival_t": 2, "qty": 3}])
    policy = ScriptedPolicy([(0, 20), (0, 0), (0, 0)])
    records = run_simulation(scenario, policy)
    assert records[0]["center"] == {"on_hand_start": 0, "inbound": 25, "total_shipped": 20, "on_hand_end": 5}
    assert records[0]["nodes"]["R1"]["demand_met_from_stock"] == 6
    assert records[2]["nodes"]["R1"]["inbound_arrivals"] == 3
    assert sum(day["nodes"]["R1"]["inbound_arrivals"] for day in records) == 13
    assert policy.contexts[0].center_available == 25


def test_rejects_overcapacity_receipt_and_noninteger_shipments():
    scenario = small_scenario()
    with pytest.raises(ValueError, match="Invalid planned shipment"):
        run_simulation(scenario, ScriptedPolicy([(30.0, 20), (0, 0), (0, 0)]))
    scenario["regions"][0].update(receiving_capacity=5, initial_in_transit=[{"arrival_t": 0, "qty": 6}])
    with pytest.raises(ValueError, match="receiving capacity"):
        run_simulation(scenario, ScriptedPolicy([(0, 0)] * 3))
