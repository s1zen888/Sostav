from pathlib import Path

import pytest

from pipeline.ingest import ingest

RAW = Path(__file__).parent / "fixtures" / "baci"


@pytest.fixture(scope="session")
def flows_file(tmp_path_factory):
    out = tmp_path_factory.mktemp("work") / "flows.parquet"
    ingest(RAW, out)
    return out
