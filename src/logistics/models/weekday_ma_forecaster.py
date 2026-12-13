import numpy as np

from ..data_prep import HORIZON


class WeekdayMAForecaster:
    """Average the two previous occurrences of each forecast weekday."""

    def predict(self, history: np.ndarray, _known: np.ndarray) -> np.ndarray:
        # The history ends at t-1. The two weeks align with t..t+6 by weekday.
        weeks = history[..., -2 * HORIZON:, :]
        observed = weeks[..., 1].astype(bool)
        values = np.where(observed, weeks[..., 0], 0)
        observed_days = observed.sum(axis=-1, keepdims=True)
        # When neither weekday was observed, use this region's 14-day mean.
        # A completely unobserved region has no estimate and returns zero.
        fallback = np.divide(values.sum(axis=-1, keepdims=True), observed_days,
                             out=np.zeros_like(values[..., :1]), where=observed_days > 0)
        weekday_count = observed[..., :HORIZON] + observed[..., HORIZON:].astype(int)
        weekday_sum = values[..., :HORIZON] + values[..., HORIZON:]
        return np.divide(weekday_sum, weekday_count, out=np.broadcast_to(fallback, weekday_sum.shape).copy(),
                         where=weekday_count > 0)
