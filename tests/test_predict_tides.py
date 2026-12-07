import csv
import json
import tempfile
import unittest
from pathlib import Path

from scripts.predict_tides import build_forecast


class ClegganDataTests(unittest.TestCase):
    def test_converts_utc_times_and_preserves_samples_and_events_across_months(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            series = root / "series.csv"
            events = root / "events.csv"
            series.write_text(
                "time,tide_m\n2026-07-31 23:45:00,-0.5\n"
                "2026-08-01 00:00:00,0.5\n", encoding="utf-8"
            )
            events.write_text(
                "time,type,tide_m\n2026-07-31 23:50:00,low,-0.6\n", encoding="utf-8"
            )
            manifest = build_forecast(root / "out", series, events)
            first, second = manifest["forecast"]["chunks"]
            self.assertEqual(second["start_ms"] - first["end_ms"], 900_000)
            source = Path(__file__).resolve().parents[1] / "Cleggan_-10.14_53.57_tide_ts.csv"
            with source.open(encoding="utf-8-sig", newline="") as tide_file:
                levels = {
                    row["time"]: float(row["tide_m"])
                    for row in csv.DictReader(tide_file)
                    if row["time"] in ("2026-12-07 14:45:00", "2026-12-07 15:00:00")
                }
            at_closing = levels["2026-12-07 14:45:00"] + (
                levels["2026-12-07 15:00:00"] - levels["2026-12-07 14:45:00"]
            ) / 15
            self.assertAlmostEqual(manifest["threshold_m"], at_closing, places=4)
            self.assertNotIn("allowances", manifest)
            self.assertEqual(json.loads((root / "out" / first["file"]).read_text())["levels_m"], [-0.5])
            self.assertEqual(json.loads((root / "out" / "events.json").read_text())["events"][0]["time"],
                             "2026-07-31T23:50:00+00:00")

    def test_rejects_gaps_and_invalid_event_types(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            series, events = root / "series.csv", root / "events.csv"
            events.write_text("time,type,tide_m\n2026-01-01 00:00:00,unknown,0\n", encoding="utf-8")
            series.write_text("time,tide_m\n2026-01-01 00:00:00,0\n2026-01-01 00:30:00,1\n", encoding="utf-8")
            with self.assertRaisesRegex(ValueError, "not continuous"):
                build_forecast(root / "out", series, events)
            series.write_text("time,tide_m\n2026-01-01 00:00:00,0\n2026-01-01 00:15:00,1\n", encoding="utf-8")
            with self.assertRaisesRegex(ValueError, "event type"):
                build_forecast(root / "out", series, events)


if __name__ == "__main__":
    unittest.main()
