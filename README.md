# Omey Strand Tide Planner

A static tide viewer for Omey Strand near Cleggan, County Galway. It shows Cleggan predictions and estimated periods at or below a provisional **0 m mean sea level (MSL)** threshold, grouped by the day of low tide.

**This is not a safety assessment or crossing advice.** The threshold has not been verified against the strand, and Cleggan predictions may differ from actual conditions at Omey. Weather, waves and other factors affect water levels. Check current conditions and local guidance, allow a generous safety margin, and never rely on this site alone.

## Data and assumptions

The supplied `Cleggan_-10.14_53.57_tide_ts.csv` contains 15-minute water levels from 15 July 2026 00:00 to 31 December 2030 23:45. `Cleggan_-10.14_53.57_tides_hilo.csv` supplies high and low tide event times and levels. Levels are in metres relative to MSL. The CSV timestamps have no timezone metadata and are **assumed UTC**; times on the site use Ireland's local timezone, including daylight saving.

As a sanity check, the supplied 30 November 2026 Cleggan events at 03:09, 09:30, 16:02 and 22:27 UTC are 5–8 minutes earlier than [Tideschart's Cleggan Bay predictions](https://www.tideschart.com/Ireland/Connaught/County-Galway/Cleggan-Bay/) for that day (03:17, 09:36, 16:08 and 22:33 local time). This supports the assumed winter timing but does **not** establish whether the source uses UTC or Irish local time in summer. The sources may use different datums, so their heights should not be directly compared.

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
