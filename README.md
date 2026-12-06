# Omey Strand Tide Planner

A static tide viewer for Omey Strand near Cleggan, County Galway. It shows Cleggan predictions and estimated periods at or below a provisional **0.63 m mean sea level (MSL)** threshold. A continuous period may contain more than one low tide.

**This is not a safety assessment or crossing advice.** The threshold is based on one reported opening and has not been verified against the strand. Cleggan predictions may differ from actual conditions at Omey. Weather, waves and other factors affect water levels. Check current conditions and local guidance, allow a generous safety margin, and never rely on this site alone.

## Data and assumptions

The supplied `Cleggan_-10.14_53.57_tide_ts.csv` contains 15-minute water levels from 15 July 2026 00:00 to 31 December 2030 23:45. `Cleggan_-10.14_53.57_tides_hilo.csv` supplies high and low tide event times and levels. Levels are in metres relative to MSL. The CSV timestamps have no timezone metadata and are **assumed UTC**; times on the site use Ireland's local timezone, including daylight saving.

As a sanity check, the supplied 30 November 2026 Cleggan events at 03:09, 09:30, 16:02 and 22:27 UTC are 5–8 minutes earlier than [Tideschart's Cleggan Bay predictions](https://www.tideschart.com/Ireland/Connaught/County-Galway/Cleggan-Bay/) for that day (03:17, 09:36, 16:08 and 22:33 local time). This supports the assumed winter timing but does **not** establish whether the source uses UTC or Irish local time in summer. The sources may use different datums, so their heights should not be directly compared.

On 5 December 2026, a local report estimated that the strand closed between 13:30 and 14:00 and opened at 16:50, Irish time. The supplied Cleggan curve is approximately 0.85–1.02 m MSL during the reported closing range and 0.63 m at opening. The provisional threshold uses the opening level, yielding a predicted opening around 16:50 and an earlier closing around 13:01 that day. This is a conservative choice only for that particular observation, not evidence that future closing times will be conservative. The two implied levels differ substantially: one opening and an approximate closing are insufficient to establish a reliable threshold. More independently observed openings and closings under varied conditions are needed.

On that date, the supplied Cleggan high/low times (02:41, 08:48, 14:57 and 21:04 UTC) differ by 13, 8, 4 and 1 minutes from the reported Inishbofin app times (02:28, 08:40, 14:53 and 21:05 local time). This is consistent with the UTC assumption in December but does not verify summer timestamps or establish that the locations have identical tides.

Windows are estimated by linear interpolation between the 15-minute samples; they are not precise measurements. Very short periods below the threshold can be missed between samples. If a window extends beyond the available data, its missing boundary and duration are marked unavailable. The site does not extrapolate beyond the supplied data; update both CSV files to extend coverage.

## Run locally

Requirements: Python 3.10+ and Node.js 22+.

```powershell
python -m unittest discover -s tests -v
Set-Location web
npm ci
npm test
npm run dev
```

The development and production build scripts convert the supplied CSVs to monthly JSON files under `web/public/data/`. Generated files are not committed.

## GitHub Pages

Site URL: <https://dgreer1.github.io/omey-strand-tide/>.

`.github/workflows/pages.yml` builds and deploys the site on pushes to `main` and on manual runs. Enable **Settings → Pages → Build and deployment → GitHub Actions** in the repository settings if not already enabled. Publishing uses only the supplied finite dataset; deploying again does not extend its coverage.
