from dataclasses import dataclass

import numpy as np
import pandas as pd

from .data_prep import DemandSeries, HORIZON, LOOKBACK, calendar


@dataclass(frozen=True)
class Windows:
    history: np.ndarray
    known: np.ndarray
    target: np.ndarray
    mask: np.ndarray


def history_features(dates, values, observed, uncensored, promo) -> np.ndarray:
    return np.concatenate([
        np.where(observed, values, 0)[..., None], observed[..., None], uncensored[..., None],
        calendar(dates, promo),
    ], axis=-1).astype(np.float32).transpose(1, 0, 2)


def build_windows(series: DemandSeries, start: int, end: int, *, partial=False) -> Windows:
    if not LOOKBACK <= start < end <= len(series.dates):
        raise ValueError("Invalid time split or insufficient warmup")
    history = history_features(series.dates, series.values, series.observed, series.uncensored,
                               series.historical_promo)
    future_dates = pd.date_range(series.dates[0], periods=len(series.dates) + HORIZON - 1)
    promo = np.pad(series.announced_promo, ((0, HORIZON - 1), (0, 0)))
    known = calendar(future_dates, promo).transpose(1, 0, 2)
    histories, covariates, targets, masks = [], [], [], []
    for t in range(start, end if partial else end - HORIZON + 1):
        stop = min(t + HORIZON, end)
        targets.append(np.pad(series.values[t:stop].T, ((0, 0), (0, t + HORIZON - stop))))
        masks.append(np.pad(series.uncensored[t:stop].T, ((0, 0), (0, t + HORIZON - stop))))
        histories.append(history[:, t-LOOKBACK:t])
        covariates.append(known[:, t:t+HORIZON])
    if not histories:
        raise ValueError("Split has no forecast windows")
    return Windows(np.stack(histories), np.stack(covariates), np.stack(targets), np.stack(masks))


def combine_windows(windows: list[Windows]) -> Windows:
    return Windows(*(np.concatenate([getattr(window, field) for window in windows])
                     for field in ("history", "known", "target", "mask")))


def forecast_metrics(predictions: np.ndarray, windows: Windows, lead_times: list[int]) -> dict:
    error = np.abs(predictions - windows.target)
    cumulative = []
    for node, lead in enumerate(lead_times):
        valid = windows.mask[:, node, :lead].all(axis=-1)
        signed = predictions[valid, node, :lead] - windows.target[valid, node, :lead]
        cumulative.extend(np.abs(signed.sum(axis=-1)))
    if not windows.mask.any() or not cumulative:
        raise ValueError("Insufficient uncensored targets to compute forecast metrics")
    return {
        "mae": float(error[windows.mask].mean()), "target_count": int(windows.mask.sum()),
        "lead_time_mae": float(np.mean(cumulative)), "lead_time_count": len(cumulative),
    }
