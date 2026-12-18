"""Time the local upload queue with six simulated gpmc callbacks per file.

Run from the repository root with
PYTHONPATH=engine/src engine/.venv/bin/python scripts/benchmark-progress.py

File creation is outside the timed section. Validation, fingerprinting, workers,
progress accounting and final snapshot creation are included. No UI or network.
"""

from argparse import ArgumentParser
from pathlib import Path
from statistics import median
from tempfile import TemporaryDirectory
from threading import Event
from time import perf_counter
from unittest.mock import patch

from photonic_engine.gpmc_adapter import ProgressCallback, UploadResult
from photonic_engine.jobs import FileJob, Job, JobManager, NOOP_EMIT
from photonic_engine.store import JobStore

SIZE = 1024


def simulate_upload(
    path: Path, auth: str, cancel: Event, *, album: str | None, on_progress: ProgressCallback
) -> UploadResult:
    on_progress("hashing", SIZE, SIZE)
    on_progress("checking", 0, SIZE)
    on_progress("uploading", SIZE // 2, SIZE)
    on_progress("uploading", SIZE, SIZE)
    on_progress("finalizing", SIZE, SIZE)
    on_progress("complete", SIZE, SIZE)
    return UploadResult(state="completed", media_key=path.name)


def run(files: list[Path], store: JobStore | None) -> float:
    manager = JobManager(store=store, validation_wait=0)
    start = perf_counter()
    job = Job(
        id="benchmark",
        root=str(files[0].parent),
        album_policy="timeline",
        album_name=None,
        files=[
            FileJob(p.name, str(p), SIZE, "image", file_id=p.name) for p in files
        ],
    )
    if store:
        store.create_job(job)
    manager._run_job(job, "", NOOP_EMIT)
    elapsed = perf_counter() - start
    assert job.status == "completed"
    assert job.counts()["completedFiles"] == len(files)
    assert job.counts()["bytesCompleted"] == len(files) * SIZE
    return elapsed


def main() -> None:
    parser = ArgumentParser(description=__doc__)
    parser.add_argument("--sqlite", action="store_true", help="Include local persistence")
    args = parser.parse_args()
    with TemporaryDirectory() as directory, patch(
        "photonic_engine.jobs.upload_file", simulate_upload
    ):
        root = Path(directory)
        files = [root / f"{n}.jpg" for n in range(4000)]
        for path in files:
            path.write_bytes(b"\xff\xd8\xff" + bytes(SIZE - 3))
        store = JobStore(root / "benchmark.db") if args.sqlite else None
        if store and not store.available:
            raise RuntimeError("Could not open the temporary database")
        try:
            run(files[:10], store)
            for size in (500, 1000, 2000, 4000):
                elapsed = median(run(files[:size], store) for _ in range(3))
                print(f"{size:4} files  {elapsed:.3f} s (median of 3)", flush=True)
        finally:
            if store:
                store.close()


if __name__ == "__main__":
    main()
