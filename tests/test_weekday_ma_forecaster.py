import numpy as np
import pandas as pd

from logistics.features import history_features
from logistics.models.weekday_ma_forecaster import WeekdayMAForecaster


def test_weekday_average_uses_observation_mask_and_ignores_promotion():
    dates = pd.date_range("2024-06-20", periods=14)
    values = np.stack([np.full(14, 100), np.arange(14) + 20, np.full(14, 500)], axis=1)
    observed = np.zeros_like(values, dtype=bool)
    for day, value in [(0, 0), (7, 4), (8, 10), (3, 14)]:
        observed[day, 0] = True
        values[day, 0] = value
    observed[:, 1] = True
    uncensored = observed.copy()
    uncensored[0, 0] = False
    history = history_features(dates, values, observed, uncensored, np.zeros_like(values))[None]
    known = np.zeros((1, 3, 7, 9))
    expected = [[2, 10, 7, 14, 7, 7, 7], np.arange(7) + 23.5, [0] * 7]
    model = WeekdayMAForecaster()
    np.testing.assert_array_equal(model.predict(history, known)[0], expected)
    np.testing.assert_array_equal(model.predict(history, np.ones_like(known))[0], expected)
