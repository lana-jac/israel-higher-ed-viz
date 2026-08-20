"""Repo-relative paths, so the pipeline runs from anywhere."""
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT / 'data' / 'source'
CLEAN = ROOT / 'data' / 'clean'
CLEAN.mkdir(parents=True, exist_ok=True)

S = str(SOURCE) + '/'
C = str(CLEAN) + '/'
