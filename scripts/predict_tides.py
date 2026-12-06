from __future__ import annotations

import argparse
import csv
import json
import math
from datetime import datetime, timedelta, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SERIES = ROOT / "Cleggan_-10.14_53.57_tide_ts.csv"
EVENTS = ROOT / "Cleggan_-10.14_53.57_tides_hilo.csv"
STEP = timedelta(minutes=15)
OBSERVED_OPENING_LEVEL_M = 0.63
CALIBRATION_PRESSURE_ALLOWANCE_M = 0.24
WATER_LEVEL_ALLOWANCE_M = 0.50


def read_csv(path: Path, fields: list[str]) -> list[dict[str, str]]:
    with path.open(encoding="utf-8-sig", newline="") as source:
        reader = csv.DictReader(source)
        if reader.fieldnames != fields:
            raise ValueError(f"Unexpected columns in {path}: {reader.fieldnames}")
        return list(reader)


def parse_time(value: str) -> datetime:
    timestamp = datetime.strptime(value, "%Y-%m-%d %H:%M:%S")
    # The supplied files have no timezone metadata; this is a provisional assumption.
    return timestamp.replace(tzinfo=timezone.utc)


def parse_level(value: str) -> float:
    level = float(value)
    if not math.isfinite(level):
        raise ValueError(f"Non-finite tide level: {value}")
    return level


def build_forecast(output_dir: Path, series_path: Path = SERIES, events_path: Path = EVENTS) -> dict:
    rows = read_csv(series_path, ["time", "tide_m"])
    if len(rows) < 2:
        raise ValueError("The tide series must contain at least two samples.")

    chunks: dict[str, dict] = {}
    first = previous = None
    for row in rows:
        timestamp = parse_time(row["time"])
        if previous is not None and timestamp - previous != STEP:
            raise ValueError(f"Tide series is not continuous at {row['time']}")
        if first is None:
            first = timestamp
        previous = timestamp
        month = timestamp.strftime("%Y-%m")
        chunk = chunks.setdefault(
            month, {"start_ms": int(timestamp.timestamp() * 1000), "step_ms": 900_000, "levels_m": []}
        )
        chunk["levels_m"].append(parse_level(row["tide_m"]))

    events = []
    previous_event = None
    for row in read_csv(events_path, ["time", "type", "tide_m"]):
        timestamp = parse_time(row["time"])
        if row["type"] not in ("high", "low"):
            raise ValueError(f"Invalid tide event type: {row['type']}")
        if previous_event is not None and timestamp <= previous_event:
            raise ValueError(f"Tide events are not strictly increasing at {row['time']}")
        previous_event = timestamp
        events.append({"time": timestamp.isoformat(), "type": row["type"], "level_m": parse_level(row["tide_m"])})
    if not events:
        raise ValueError("The tide events file is empty.")

    output_dir.mkdir(parents=True, exist_ok=True)
    metadata = []
    for month, chunk in chunks.items():
        filename = f"forecast-{month}.json"
        (output_dir / filename).write_text(json.dumps(chunk, separators=(",", ":")), encoding="utf-8")
        metadata.append({
            "file": filename,
            "start_ms": chunk["start_ms"],
            "end_ms": chunk["start_ms"] + (len(chunk["levels_m"]) - 1) * chunk["step_ms"],
        })
    (output_dir / "events.json").write_text(json.dumps({"events": events}, separators=(",", ":")), encoding="utf-8")
    manifest = {
        "timezone": "Europe/Dublin",
        "threshold_m": round(
            OBSERVED_OPENING_LEVEL_M - CALIBRATION_PRESSURE_ALLOWANCE_M - WATER_LEVEL_ALLOWANCE_M, 2
        ),
        "allowances": {
            "observed_opening_level_m": OBSERVED_OPENING_LEVEL_M,
            "calibration_pressure_m": CALIBRATION_PRESSURE_ALLOWANCE_M,
            "water_level_m": WATER_LEVEL_ALLOWANCE_M,
        },
        "forecast": {
            "start_ms": int(first.timestamp() * 1000),
            "end_ms": int(previous.timestamp() * 1000),
            "resolution_minutes": 15,
            "chunks": metadata,
        },
    }
    (output_dir / "manifest.json").write_text(json.dumps(manifest, indent=2), encoding="utf-8")
    return manifest


def main() -> None:
    parser = argparse.ArgumentParser(description="Prepare the supplied Cleggan tide data for the site.")
    parser.add_argument("--output", type=Path, default=ROOT / "web" / "public" / "data")
    args = parser.parse_args()
    print(json.dumps(build_forecast(args.output), indent=2))


if __name__ == "__main__":
    main()
