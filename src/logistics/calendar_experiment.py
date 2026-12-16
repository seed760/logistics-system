"""Calendar information controls for the paired simulation, separate from the demo."""
from copy import deepcopy

import numpy as np

from .data_prep import REGION_IDS
from .scenarios import PRESET_EVENTS


def planned_scenario(original):
    """Disclose the predetermined follower dates without inspecting the demand path."""
    planned = deepcopy(original)
    focus = set()
    for start, _, first, lag1, second, lag2, _ in PRESET_EVENTS:
        for index, lag in ((first, lag1), (second, lag2)):
            node = REGION_IDS[index]
            for day in range(start + lag, start + lag + 3):
                flags = planned["known_calendar_features"][day]["announced_promo_by_node"]
                if flags[node]:
                    raise ValueError("Follower promotion already announced in the source scenario")
                flags[node] = 1
                focus.add((day, node))
    return planned, sorted(focus)


def add_calendar(known: np.ndarray, mode: str) -> np.ndarray:
    """Keep the target day's own covariates. Append other nodes' full published window."""
    if mode == "base":
        return known
    if mode not in ("calendar", "zeros"):
        raise ValueError(f"Unknown calendar mode: {mode}")
    batch, nodes, horizon, _ = known.shape
    # Fixed source slots keep the meaning of (warehouse, offset) across all targets.
    flags = known[..., -1]
    mask = 1 - np.eye(nodes, dtype=known.dtype)
    others = flags[:, None, :, :] * mask[None, :, :, None]
    if mode == "zeros":
        others.fill(0)
    width = nodes * horizon
    extra = np.broadcast_to(others.reshape(batch, nodes, 1, width), (batch, nodes, horizon, width))
    return np.concatenate((known, extra), axis=-1)


class ReadCalendar:
    def __init__(self, predictor, mode):
        self.predictor = predictor
        self.mode = mode

    def predict(self, history, known):
        return self.predictor.predict(history, add_calendar(known, self.mode))


def arrival_forecasts(records, scenario, focus):
    """Score each target once, from the decision whose shipment arrives that day."""
    leads = {r["node_id"]: r["lead_time"] for r in scenario["regions"]}
    for day, node in focus:
        lag = leads[node]
        if not 0 <= day - lag <= day < len(records):
            raise ValueError("Target has no dispatch day in this simulation")
        yield {
            "decision": scenario["dates"][day - lag], "target": scenario["dates"][day], "node": node,
            "prediction": records[day - lag]["nodes"][node]["forecast_7d"][lag],
            "actual": records[day]["nodes"][node]["demand"],
        }
