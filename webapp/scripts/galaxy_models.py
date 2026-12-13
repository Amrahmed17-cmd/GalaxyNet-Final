"""Model definitions copied from the training notebooks, so the exported weights load as-is.

- GalaxyCNN        -> notebooks/GalaxyNet_CNN_pytorch.ipynb (section 6)
- GalaxyMobileNet  -> notebooks/GalaxyNet_MobileNet_pytorch.ipynb (section 6)
"""

from pathlib import Path

import torch
from torch import nn
from torchvision.models import mobilenet_v2

PROJECT_ROOT = Path(__file__).resolve().parents[2]
OUTPUTS = PROJECT_ROOT / "outputs"

CLASS_NAMES = [
    "Round Elliptical",
    "In-between Elliptical",
    "Cigar-shaped Elliptical",
    "Edge-on",
    "Barred Spiral",
    "Unbarred Spiral",
    "Irregular",
    "Merger",
]


class GalaxyCNN(nn.Module):
    def __init__(self, num_classes=8, filters=(32, 64, 128), dense_units=256, dropout_rate=0.4):
        super().__init__()
        layers = []
        in_channels = 3
        for out_channels in filters:
            layers += [
                nn.Conv2d(in_channels, out_channels, 3, padding=1, bias=False),
                nn.BatchNorm2d(out_channels),
                nn.ReLU(inplace=True),
                nn.Conv2d(out_channels, out_channels, 3, padding=1, bias=False),
                nn.BatchNorm2d(out_channels),
                nn.ReLU(inplace=True),
                nn.MaxPool2d(2),
                nn.Dropout2d(dropout_rate / 2),
            ]
            in_channels = out_channels
        self.features = nn.Sequential(*layers)
        self.classifier = nn.Sequential(
            nn.AdaptiveAvgPool2d(1),
            nn.Flatten(),
            nn.Linear(in_channels, dense_units),
            nn.ReLU(inplace=True),
            nn.Dropout(dropout_rate),
            nn.Linear(dense_units, num_classes),
        )

    def forward(self, x):
        return self.classifier(self.features(x))


class GalaxyMobileNet(nn.Module):
    def __init__(self, num_classes=8, dropout_rate=0.3):
        super().__init__()
        backbone = mobilenet_v2(weights=None)
        self.features = backbone.features
        self.classifier = nn.Sequential(
            nn.AdaptiveAvgPool2d(1),
            nn.Flatten(),
            nn.Dropout(dropout_rate),
            nn.Linear(backbone.last_channel, num_classes),
        )

    def forward(self, x):
        return self.classifier(self.features(x))


# Everything the web app needs to know to preprocess an image for each model,
# taken from the notebooks' CONFIG and build_transforms().
MODELS = {
    "cnn": {
        "label": "GalaxyCNN",
        "builder": GalaxyCNN,
        "weights": OUTPUTS / "cnn" / "galaxynet_final.pt",
        "image_size": 160,
        "mean": [0.5, 0.5, 0.5],
        "std": [0.5, 0.5, 0.5],
        "cache_dir": PROJECT_ROOT / "cache" / "galaxynet_resized" / "test" / "Images",
    },
    "mobilenetv2": {
        "label": "MobileNetV2",
        "builder": GalaxyMobileNet,
        "weights": OUTPUTS / "mobilenetv2" / "galaxynet_mobilenetv2_final.pt",
        "image_size": 224,
        "mean": [0.485, 0.456, 0.406],
        "std": [0.229, 0.224, 0.225],
        "cache_dir": PROJECT_ROOT / "cache" / "galaxynet_224px" / "test" / "Images",
    },
}


def load_model(key):
    spec = MODELS[key]
    model = spec["builder"]()
    state = torch.load(spec["weights"], map_location="cpu", weights_only=True)
    model.load_state_dict(state)
    return model.eval()
