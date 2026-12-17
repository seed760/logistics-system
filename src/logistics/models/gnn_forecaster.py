from copy import deepcopy

import numpy as np
import torch
from torch import nn

from ..features import Windows


class DemandGraph(nn.Module):
    def __init__(self, graph, history_channels, known_channels, hidden_size, use_neighbors):
        super().__init__()
        self.register_buffer("weights", torch.tensor(graph if use_neighbors else np.zeros_like(graph)))
        self.gru = nn.GRU(history_channels, hidden_size, batch_first=True)
        self.fusion = nn.Sequential(nn.Linear(2 * hidden_size, hidden_size), nn.ReLU())
        self.head = nn.Sequential(
            nn.Linear(hidden_size + known_channels + 1, hidden_size), nn.ReLU(),
            nn.Linear(hidden_size, 1), nn.Softplus(),
        )

    def forward(self, history, known):
        batch, nodes, days, channels = history.shape
        _, hidden = self.gru(history.reshape(batch * nodes, days, channels))
        local = hidden[0].reshape(batch, nodes, -1)
        neighbors = torch.einsum("ji,bjh->bih", self.weights, local)
        fused = local + self.fusion(torch.cat([local, neighbors], dim=-1))
        horizon = known.shape[2]
        steps = torch.arange(1, horizon + 1, device=known.device, dtype=known.dtype) / horizon
        step_feature = steps.view(1, 1, horizon, 1).expand(batch, nodes, -1, -1)
        combined = torch.cat([fused.unsqueeze(2).expand(-1, -1, horizon, -1), known, step_feature], dim=-1)
        return self.head(combined).squeeze(-1)


class GNNForecaster:
    def __init__(self, graph: np.ndarray, seed: int, *, use_neighbors=True, hidden_size=32, under_weight=1):
        if not np.isfinite(under_weight) or under_weight <= 0:
            raise ValueError("Underprediction weight must be positive and finite")
        self.under_weight = under_weight
        self.graph = graph
        self.seed = seed
        self.use_neighbors = use_neighbors
        self.hidden_size = hidden_size

    def _loss(self, prediction, target, mask):
        error = prediction[mask] - target[mask]
        if self.under_weight == 1:
            return error.abs().mean()
        return (self.under_weight * torch.relu(-error) + torch.relu(error)).mean()

    def _inputs(self, history, known):
        history = history.astype(np.float32, copy=True)
        history[..., 0] /= self.scale
        return torch.from_numpy(history), torch.from_numpy(known)

    def fit(self, train: Windows, validation: Windows, *, epochs=110, patience=12):
        if not train.mask.any() or not validation.mask.any():
            raise ValueError("Training and validation require at least one unmasked target")
        torch.set_num_threads(2)
        torch.manual_seed(self.seed)
        generator = torch.Generator().manual_seed(self.seed)
        self.scale = max(float(train.target[train.mask].mean()), 1e-6)
        self.model = DemandGraph(
            self.graph, train.history.shape[-1], train.known.shape[-1], self.hidden_size, self.use_neighbors,
        )
        train_h, train_k = self._inputs(train.history, train.known)
        valid_h, valid_k = self._inputs(validation.history, validation.known)
        train_y = torch.from_numpy(train.target / self.scale)
        valid_y = torch.from_numpy(validation.target / self.scale)
        train_mask = torch.from_numpy(train.mask)
        valid_mask = torch.from_numpy(validation.mask)
        optimizer = torch.optim.Adam(self.model.parameters(), lr=0.006)
        best_loss = float("inf")
        best_weights = None
        self.best_epoch = 0
        self.validation_mae = []
        self.validation_loss = []
        self.first_update = None
        for epoch in range(1, epochs + 1):
            self.model.train()
            for indices in torch.randperm(len(train_y), generator=generator).split(64):
                mask = train_mask[indices]
                if not mask.any():
                    continue
                optimizer.zero_grad()
                prediction = self.model(train_h[indices], train_k[indices])
                loss = self._loss(prediction, train_y[indices], mask)
                loss.backward()
                optimizer.step()
                if self.first_update is None:
                    # Compare the same mini-batch on both sides of the first Adam step.
                    with torch.no_grad():
                        updated = self.model(train_h[indices], train_k[indices])
                        self.first_update = {
                            'windows': len(indices), 'targets': int(mask.sum()),
                            'before': loss.item() * self.scale,
                            'after': self._loss(updated, train_y[indices], mask).item() * self.scale,
                        }
            self.model.eval()
            with torch.no_grad():
                estimate = self.model(valid_h, valid_k)
                validation_loss = self._loss(estimate, valid_y, valid_mask).item()
                mae = (estimate[valid_mask] - valid_y[valid_mask]).abs().mean().item()
            self.validation_loss.append(validation_loss * self.scale)
            self.validation_mae.append(mae * self.scale)
            if validation_loss < best_loss - 1e-6:
                best_loss = validation_loss
                self.best_epoch = epoch
                best_weights = deepcopy(self.model.state_dict())
            if epoch - self.best_epoch >= patience:
                break
        if best_weights is None:
            raise RuntimeError("GNN did not produce a finite validation loss")
        self.model.load_state_dict(best_weights)
        return self

    def predict(self, history: np.ndarray, known: np.ndarray) -> np.ndarray:
        self.model.eval()
        with torch.inference_mode():
            return self.model(*self._inputs(history, known)).numpy() * self.scale
