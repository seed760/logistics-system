import lightgbm as lgb
import numpy as np

from ..features import Windows


def _statistics(values, observed):
    count = np.maximum(observed.sum(axis=-1), 1)
    mean = (values * observed).sum(axis=-1) / count
    variance = (((values - mean[..., None]) ** 2) * observed).sum(axis=-1) / count
    return mean, np.sqrt(variance)


class LightGBMForecaster:
    def __init__(self, graph: np.ndarray, seed: int, *, under_weight=1):
        if not np.isfinite(under_weight) or under_weight <= 0:
            raise ValueError("Underprediction weight must be positive and finite")
        self.under_weight = under_weight
        self.graph = graph
        self.seed = seed

    def _features(self, history, known):
        batch, nodes, horizon, _ = known.shape
        volumes = history[..., 0]
        observed = history[..., 1]
        aggregates = np.stack([
            *_statistics(volumes[..., -7:], observed[..., -7:]),
            *_statistics(volumes, observed),
        ], axis=-1)
        recent, _ = _statistics(volumes[..., -3:], observed[..., -3:])
        previous, _ = _statistics(volumes[..., -10:-3], observed[..., -10:-3])
        delta = (recent - previous) / np.maximum(previous, 0.01)
        adjacent_values = np.einsum("ji,bjt->bit", self.graph, volumes)
        adjacent_mask = np.einsum("ji,bjt->bit", self.graph, observed)
        adjacent_values = np.divide(adjacent_values, adjacent_mask, out=np.zeros_like(adjacent_values),
                                    where=adjacent_mask > 0)
        off_diagonal = 1 - np.eye(nodes)
        other_values = np.einsum("ij,bjt->bit", off_diagonal, volumes)
        other_counts = np.einsum("ij,bjt->bit", off_diagonal, observed)
        other_mean = other_values / np.maximum(other_counts, 1)
        weighted_delta = delta @ self.graph
        all_history = np.broadcast_to(history.reshape(batch, 1, -1), (batch, nodes, history[0].size))
        node_features = np.concatenate([
            np.broadcast_to(np.eye(nodes), (batch, nodes, nodes)), aggregates, delta[..., None],
            weighted_delta[..., None], adjacent_values, adjacent_mask, other_mean, all_history,
        ], axis=-1)
        features = np.concatenate([
            np.repeat(node_features[:, :, None, :], horizon, axis=2), known,
            np.broadcast_to(np.arange(1, horizon + 1)[None, None, :, None], (batch, nodes, horizon, 1)),
        ], axis=-1)
        return features.reshape(batch * nodes * horizon, -1)

    def fit(self, train: Windows, validation: Windows, *, evaluation=None):
        features = self._features(train.history, train.known)
        valid_features = self._features(validation.history, validation.known)
        train_mask, valid_mask = train.mask.ravel(), validation.mask.ravel()
        train_set = lgb.Dataset(features[train_mask], label=train.target.ravel()[train_mask])
        valid_set = lgb.Dataset(valid_features[valid_mask], label=validation.target.ravel()[valid_mask])
        early_stopping = lgb.early_stopping(25, verbose=False)
        callbacks = [early_stopping]
        valid_sets = [valid_set]
        valid_names = None
        if evaluation is not None:
            valid_sets = [train_set, valid_set]
            valid_names = ["training", "validation"]
            callbacks.append(lgb.record_evaluation(evaluation))
        objective = {"objective": "regression_l1", "metric": "mae"}
        if self.under_weight != 1:
            # Pinball loss scales the weighted absolute error by 1 / (1 + weight).
            objective = {"objective": "quantile", "metric": "quantile",
                         "alpha": self.under_weight / (1 + self.under_weight)}
        self.model = lgb.train(
            {**objective, "learning_rate": 0.05,
             "num_leaves": 15, "min_data_in_leaf": 20, "num_threads": 2,
             "seed": self.seed, "deterministic": True, "force_col_wise": True, "verbosity": -1},
            train_set,
            num_boost_round=280,
            valid_sets=valid_sets,
            valid_names=valid_names,
            callbacks=callbacks,
        )
        self.early_stopping_rounds = early_stopping.stopping_rounds
        self.best_iteration = self.model.best_iteration
        return self

    def predict(self, history: np.ndarray, known: np.ndarray) -> np.ndarray:
        values = self.model.predict(self._features(history, known), num_threads=2)
        return np.maximum(values.reshape(known.shape[:3]), 0)
