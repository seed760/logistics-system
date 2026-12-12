from dataclasses import replace

import numpy as np
import pandas as pd
import pytest

from logistics.data_prep import DemandSeries, build_forecast_graph, graph_matrix
from logistics.features import build_windows
from logistics.models.gnn_forecaster import GNNForecaster
from logistics.models.lgbm_forecaster import LightGBMForecaster


@pytest.fixture
def series():
    rng = np.random.default_rng(42)
    shared = rng.uniform(0, 6, (75, 1))
    y = (1 + shared + rng.uniform(0, 1, (75, 5))).astype(np.float32)
    clean = np.ones(y.shape, dtype=bool)
    clean[30, 0] = False
    flags = np.zeros(y.shape, dtype=np.float32)
    return DemandSeries(pd.date_range("2024-03-28", periods=len(y)), y, np.ones_like(clean), clean, flags, flags.copy())


def test_windows_only_include_past_observations_and_announced_calendar(series):
    first = 50
    reference = build_windows(series, first, 65)
    values = series.values.copy()
    values[first:] += 100
    activity = series.historical_promo.copy()
    activity[first:] = 1
    alternative = build_windows(replace(series, values=values, historical_promo=activity), first, 65)
    np.testing.assert_array_equal(reference.history[0], alternative.history[0])
    np.testing.assert_array_equal(reference.known, alternative.known)
    np.testing.assert_allclose(alternative.target[0] - reference.target[0], 100)
    np.testing.assert_array_equal(reference.history[-1, :, -1, 0], series.values[57])
    test = build_windows(series, 68, 75, partial=True)
    assert test.mask[-1, :, 0].all() and not test.mask[-1, :, 1:].any()


def test_graph_ignores_future_and_normalizes_incoming_edges(series):
    reference = build_forecast_graph(series, 50)
    values = series.values.copy()
    values[50:, 0] *= 500
    assert reference == build_forecast_graph(replace(series, values=values), 50)
    matrix = graph_matrix(reference)
    np.testing.assert_allclose(matrix.sum(axis=0), 1)
    assert (np.count_nonzero(matrix, axis=0) == 2).all()
    assert not np.diagonal(matrix).any()


def test_models_predict_seven_finite_nonnegative_days(series):
    graph = graph_matrix(build_forecast_graph(series, 45))
    train, validation = build_windows(series, 14, 45), build_windows(series, 45, 60)
    models = (
        LightGBMForecaster(graph, 42).fit(train, validation),
        GNNForecaster(graph, 42).fit(train, validation, epochs=3),
        GNNForecaster(graph, 42, use_neighbors=False).fit(train, validation, epochs=3),
    )
    for model in models:
        pred = model.predict(validation.history, validation.known)
        assert pred.shape == validation.target.shape
        assert np.isfinite(pred).all() and (pred >= 0).all()
    assert models[2].model.weights.count_nonzero() == 0
