import sys
from pathlib import Path

ROOT_DIR = Path(__file__).resolve().parents[1]

# Permite importar la API (backend) y el modelo (ml/pipelines) desde las pruebas
for folder in (ROOT_DIR / "backend", ROOT_DIR / "ml" / "pipelines"):
    sys.path.insert(0, str(folder))
