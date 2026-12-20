import json
from pathlib import Path

import numpy as np
import torch
import torch.nn as nn

try:
    import signova_rust_engine as _RUST_ENGINE
except ImportError:
    _RUST_ENGINE = None


DEFAULT_SEQUENCE_LENGTH = 40
DEFAULT_FEATURE_SIZE = 126
MULTIMODAL_FEATURE_SIZE = 165


def load_json(path):
    with Path(path).open("r", encoding="utf-8") as handle:
        return json.load(handle)


def save_json(path, payload):
    path = Path(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("w", encoding="utf-8") as handle:
        json.dump(payload, handle, indent=2)


def normalize_sequence(sequence, sequence_length=DEFAULT_SEQUENCE_LENGTH, feature_size=DEFAULT_FEATURE_SIZE):
    if _RUST_ENGINE is not None:
        raw_rows = [
            [float(x) for x in (row.tolist() if hasattr(row, "tolist") else row)]
            for row in (sequence if isinstance(sequence, (list, tuple, np.ndarray)) else [sequence])
        ]
        if raw_rows:
            return np.asarray(
                _RUST_ENGINE.normalize_sequence(raw_rows, int(sequence_length), int(feature_size)),
                dtype=np.float32,
            )
    frames = np.asarray(sequence, dtype=np.float32)
    if frames.ndim == 1:
        frames = frames.reshape(1, -1)
    if frames.ndim != 2:
        raise ValueError("Expected a 2D sequence array.")

    if frames.shape[1] < feature_size:
        padded = np.zeros((frames.shape[0], feature_size), dtype=np.float32)
        padded[:, : frames.shape[1]] = frames
        frames = padded
    elif frames.shape[1] > feature_size:
        frames = frames[:, :feature_size]

    if len(frames) == 0:
        frames = np.zeros((1, feature_size), dtype=np.float32)

    if len(frames) == sequence_length:
        return frames.astype(np.float32)

    if len(frames) > sequence_length:
        indices = np.linspace(0, len(frames) - 1, sequence_length).round().astype(int)
        return frames[indices].astype(np.float32)

    output = np.zeros((sequence_length, feature_size), dtype=np.float32)
    output[: len(frames)] = frames
    output[len(frames) :] = frames[-1]
    return output


class SignovaSequenceModel(nn.Module):
    def __init__(
        self,
        input_size=DEFAULT_FEATURE_SIZE,
        hidden_size=192,
        num_layers=2,
        num_classes=10,
        dropout=0.25,
        rnn_type="gru",
    ):
        super().__init__()
        recurrent = nn.GRU if rnn_type.lower() == "gru" else nn.LSTM
        self.rnn_type = rnn_type.lower()
        self.input_norm = nn.LayerNorm(input_size)
        self.rnn = recurrent(
            input_size=input_size,
            hidden_size=hidden_size,
            num_layers=num_layers,
            batch_first=True,
            dropout=dropout if num_layers > 1 else 0.0,
            bidirectional=True,
        )
        self.head = nn.Sequential(
            nn.LayerNorm(hidden_size * 2),
            nn.Linear(hidden_size * 2, hidden_size),
            nn.ReLU(),
            nn.Dropout(dropout),
            nn.Linear(hidden_size, num_classes),
        )

    def forward(self, inputs):
        inputs = self.input_norm(inputs)
        outputs, _ = self.rnn(inputs)
        pooled = outputs.mean(dim=1)
        return self.head(pooled)


class PositionalEncoding(nn.Module):
    def __init__(self, model_dim, max_length=256, dropout=0.1):
        super().__init__()
        self.dropout = nn.Dropout(dropout)

        positions = torch.arange(max_length, dtype=torch.float32).unsqueeze(1)
        div_terms = torch.exp(torch.arange(0, model_dim, 2, dtype=torch.float32) * (-np.log(10000.0) / model_dim))
        encoding = torch.zeros(max_length, model_dim, dtype=torch.float32)
        encoding[:, 0::2] = torch.sin(positions * div_terms)
        encoding[:, 1::2] = torch.cos(positions * div_terms[: encoding[:, 1::2].shape[1]])
        self.register_buffer("encoding", encoding.unsqueeze(0))

    def forward(self, inputs):
        inputs = inputs + self.encoding[:, : inputs.size(1)]
        return self.dropout(inputs)


class SignovaTransformerModel(nn.Module):
    def __init__(
        self,
        input_size=DEFAULT_FEATURE_SIZE,
        model_dim=128,
        num_heads=4,
        num_layers=3,
        num_classes=10,
        dropout=0.2,
        max_length=DEFAULT_SEQUENCE_LENGTH,
    ):
        super().__init__()
        self.input_norm = nn.LayerNorm(input_size)
        self.input_projection = nn.Linear(input_size, model_dim)
        self.position = PositionalEncoding(model_dim, max_length=max_length, dropout=dropout)
        encoder_layer = nn.TransformerEncoderLayer(
            d_model=model_dim,
            nhead=num_heads,
            dim_feedforward=model_dim * 4,
            dropout=dropout,
            activation="gelu",
            batch_first=True,
            norm_first=True,
        )
        self.encoder = nn.TransformerEncoder(encoder_layer, num_layers=num_layers)
        self.head = nn.Sequential(
            nn.LayerNorm(model_dim),
            nn.Linear(model_dim, model_dim),
            nn.GELU(),
            nn.Dropout(dropout),
            nn.Linear(model_dim, num_classes),
        )

    def forward(self, inputs):
        inputs = self.input_norm(inputs)
        encoded = self.input_projection(inputs)
        encoded = self.position(encoded)
        encoded = self.encoder(encoded)
        pooled = encoded.mean(dim=1)
        return self.head(pooled)


class SignovaTemporalCNNTransformerModel(nn.Module):
    def __init__(
        self,
        input_size=DEFAULT_FEATURE_SIZE,
        model_dim=128,
        num_heads=4,
        num_layers=3,
        num_classes=10,
        dropout=0.2,
        max_length=DEFAULT_SEQUENCE_LENGTH,
    ):
        super().__init__()
        self.input_norm = nn.LayerNorm(input_size)
        self.input_projection = nn.Linear(input_size, model_dim)
        self.temporal = nn.Sequential(
            nn.Conv1d(model_dim, model_dim, kernel_size=3, padding=1),
            nn.BatchNorm1d(model_dim),
            nn.GELU(),
            nn.Dropout(dropout),
            nn.Conv1d(model_dim, model_dim, kernel_size=5, padding=2),
            nn.BatchNorm1d(model_dim),
            nn.GELU(),
            nn.Dropout(dropout),
        )
        self.position = PositionalEncoding(model_dim, max_length=max_length, dropout=dropout)
        encoder_layer = nn.TransformerEncoderLayer(
            d_model=model_dim,
            nhead=num_heads,
            dim_feedforward=model_dim * 4,
            dropout=dropout,
            activation="gelu",
            batch_first=True,
            norm_first=True,
        )
        self.encoder = nn.TransformerEncoder(encoder_layer, num_layers=num_layers)
        self.head = nn.Sequential(
            nn.LayerNorm(model_dim),
            nn.Linear(model_dim, model_dim),
            nn.GELU(),
            nn.Dropout(dropout),
            nn.Linear(model_dim, num_classes),
        )

    def forward(self, inputs):
        inputs = self.input_norm(inputs)
        projected = self.input_projection(inputs)
        local_motion = self.temporal(projected.transpose(1, 2)).transpose(1, 2)
        encoded = self.position(projected + local_motion)
        encoded = self.encoder(encoded)
        return self.head(encoded.mean(dim=1))


class SignovaMultimodalFusionTransformerModel(nn.Module):
    """Temporal sign classifier for 126 hand + 27 pose + 12 face features.

    ``forward`` deliberately returns the class logits so it remains compatible
    with the existing trainer.  ``forward_with_auxiliary`` additionally exposes
    unknown-sign and language/category heads for a multimodal training run.
    Those heads must not be enabled at inference until trained with explicit
    unknown examples and category labels.
    """
    HAND_SIZE = 126
    POSE_SIZE = 27
    FACE_SIZE = 12

    def __init__(
        self,
        input_size=MULTIMODAL_FEATURE_SIZE,
        model_dim=192,
        num_heads=6,
        num_layers=3,
        num_classes=10,
        num_categories=4,
        dropout=0.2,
        max_length=DEFAULT_SEQUENCE_LENGTH,
    ):
        super().__init__()
        if input_size != self.HAND_SIZE + self.POSE_SIZE + self.FACE_SIZE:
            raise ValueError("multimodal_fusion_transformer requires 165 features: 126 hands, 27 pose, 12 face.")
        branch_dim = model_dim // 3
        fused_dim = branch_dim * 3
        self.hand_branch = nn.Sequential(nn.LayerNorm(self.HAND_SIZE), nn.Linear(self.HAND_SIZE, branch_dim), nn.GELU())
        self.pose_branch = nn.Sequential(nn.LayerNorm(self.POSE_SIZE), nn.Linear(self.POSE_SIZE, branch_dim), nn.GELU())
        self.face_branch = nn.Sequential(nn.LayerNorm(self.FACE_SIZE), nn.Linear(self.FACE_SIZE, branch_dim), nn.GELU())
        self.fusion = nn.Sequential(nn.LayerNorm(fused_dim), nn.Linear(fused_dim, model_dim), nn.GELU(), nn.Dropout(dropout))
        self.temporal = nn.Sequential(
            nn.Conv1d(model_dim, model_dim, kernel_size=3, padding=1), nn.GELU(), nn.Dropout(dropout),
            nn.Conv1d(model_dim, model_dim, kernel_size=5, padding=2), nn.GELU(), nn.Dropout(dropout),
        )
        self.position = PositionalEncoding(model_dim, max_length=max_length, dropout=dropout)
        encoder_layer = nn.TransformerEncoderLayer(
            d_model=model_dim, nhead=num_heads, dim_feedforward=model_dim * 4,
            dropout=dropout, activation="gelu", batch_first=True, norm_first=True,
        )
        self.encoder = nn.TransformerEncoder(encoder_layer, num_layers=num_layers)
        self.attention_pool = nn.Sequential(nn.LayerNorm(model_dim), nn.Linear(model_dim, 1))
        self.classifier = nn.Sequential(nn.LayerNorm(model_dim), nn.Linear(model_dim, model_dim), nn.GELU(), nn.Dropout(dropout), nn.Linear(model_dim, num_classes))
        self.unknown_head = nn.Sequential(nn.LayerNorm(model_dim), nn.Linear(model_dim, model_dim // 2), nn.GELU(), nn.Linear(model_dim // 2, 1))
        self.category_head = nn.Sequential(nn.LayerNorm(model_dim), nn.Linear(model_dim, num_categories))

    def _encode(self, inputs):
        hands = self.hand_branch(inputs[..., :self.HAND_SIZE])
        pose_end = self.HAND_SIZE + self.POSE_SIZE
        pose = self.pose_branch(inputs[..., self.HAND_SIZE:pose_end])
        face = self.face_branch(inputs[..., pose_end:])
        fused = self.fusion(torch.cat((hands, pose, face), dim=-1))
        motion = self.temporal(fused.transpose(1, 2)).transpose(1, 2)
        encoded = self.encoder(self.position(fused + motion))
        weights = torch.softmax(self.attention_pool(encoded).squeeze(-1), dim=1).unsqueeze(-1)
        return (encoded * weights).sum(dim=1)

    def forward_with_auxiliary(self, inputs):
        pooled = self._encode(inputs)
        return {
            "logits": self.classifier(pooled),
            "unknown_logits": self.unknown_head(pooled).squeeze(-1),
            "category_logits": self.category_head(pooled),
        }

    def forward(self, inputs):
        return self.forward_with_auxiliary(inputs)["logits"]


def main():
    sample = torch.zeros(2, DEFAULT_SEQUENCE_LENGTH, DEFAULT_FEATURE_SIZE)
    gru = SignovaSequenceModel(num_classes=5)
    transformer = SignovaTransformerModel(num_classes=5)
    hybrid = SignovaTemporalCNNTransformerModel(num_classes=5)
    print("Signova sequence models are ready.")
    print(f"Input shape: {tuple(sample.shape)}")
    print(f"GRU output shape: {tuple(gru(sample).shape)}")
    print(f"Transformer output shape: {tuple(transformer(sample).shape)}")
    print(f"Temporal CNN Transformer output shape: {tuple(hybrid(sample).shape)}")


if __name__ == "__main__":
    main()
