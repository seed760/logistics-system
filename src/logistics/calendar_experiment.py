"""Calendar information controls for the paired simulation, separate from the demo."""
from copy import deepcopy

import numpy as np

from .data_prep import REGION_IDS
from .scenarios import PRESET_EVENTS


# Run id -> (input transformation for both fit and inference, penalty for underestimating).
EXPERIMENTS = {
    "base": ("base", 1), "calendar": ("calendar", 1), "zeros": ("zeros", 1),
    "timing": ("timing", 1), "timing_zeros": ("timing_zeros", 1),
    "asymmetric": ("calendar", 2),
}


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


def promotion_offsets(history: np.ndarray, known: np.ndarray) -> np.ndarray:
    """Signed (target - boundary) in weeks, by source. -1 means unknown.

    Only use the last history channel and already announced horizon. An activity
    touching a window edge has an unobserved start or end on that side. Choose
    the nearest active day for each target (earlier on ties), then its own run.
    """
    batch, nodes, horizon, _ = known.shape
    if history.shape[:2] != (batch, nodes):
        raise ValueError("History and calendar must use the same batch and node order")
    flags = np.concatenate((history[..., -1], known[..., -1]), axis=2) > 0
    length = flags.shape[2]
    days = np.arange(length)
    targets = days[-horizon:, None]
    distances = np.where(flags[:, :, None, :], np.abs(targets - days), length)
    closest = distances.argmin(axis=-1)
    # Locate the inactive day immediately before and after the chosen run.
    before = np.maximum.accumulate(np.where(flags, -1, days), axis=-1)
    after = np.minimum.accumulate(np.where(flags, length, days)[..., ::-1], axis=-1)[..., ::-1]
    start = np.take_along_axis(before, closest, axis=2) + 1
    end = np.take_along_axis(after, closest, axis=2) - 1
    bounds = np.stack((start, end), axis=-1)
    visible = flags.any(axis=2)[..., None, None] & np.stack((start > 0, end < length - 1), axis=-1)
    offsets = (targets - bounds) / horizon  # seven days; minimum valid offset is -6/7
    return np.where(visible, offsets, -1).astype(known.dtype)


def add_calendar(known: np.ndarray, mode: str, history=None) -> np.ndarray:
    """Keep the target day's own covariates. Append other nodes' full published window."""
    if mode == "base":
        return known
    if mode not in ("calendar", "zeros", "timing", "timing_zeros"):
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
    if mode in ("calendar", "zeros"):
        return np.concatenate((known, extra), axis=-1)
    # v0.3 keeps the whole v0.2 calendar. Only the two offsets per source vary.
    timing = np.zeros((batch, nodes, horizon, nodes, 2), dtype=known.dtype)
    if mode == "timing":
        if history is None:
            raise ValueError("Timing needs the visible history of promotion flags")
        offsets = promotion_offsets(history, known).transpose(0, 2, 1, 3)
        timing[:] = offsets[:, None] * mask[None, :, None, :, None]
    return np.concatenate((known, extra, timing.reshape(batch, nodes, horizon, -1)), axis=-1)


class ReadCalendar:
    def __init__(self, predictor, mode):
        self.predictor = predictor
        self.mode = mode

    def predict(self, history, known):
        return self.predictor.predict(history, add_calendar(known, self.mode, history))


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
