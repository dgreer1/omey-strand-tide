# Omey Strand Tide Planner

A static tide viewer for Omey Strand near Cleggan, County Galway. It shows experimental periods below a provisional **0.7866 m mean sea level (MSL)** level in the Cleggan predictions. A continuous period may contain more than one low tide.

**This is not a safety assessment or crossing advice. No safety margin is included.** The threshold is calibrated to one reported closing, not a verified strand level. Cleggan predictions may differ from actual conditions at Omey. The site does not use live weather or water levels. Weather, waves, sand movement and other factors can cause earlier closing. Check current conditions and local guidance, allow a generous safety margin, and never rely on this site alone.

## Data and assumptions

The supplied `Cleggan_-10.14_53.57_tide_ts.csv` contains 15-minute water levels from 15 July 2026 00:00 to 31 December 2030 23:45. `Cleggan_-10.14_53.57_tides_hilo.csv` supplies high and low tide event times and levels. Levels are in metres relative to MSL. The CSV timestamps have no timezone metadata and are **assumed UTC**; times on the site use Ireland's local timezone: UTC in winter (GMT) and UTC+1 in summer (Irish Standard Time). Each displayed time includes its UTC offset, including on the days the clocks change.

As a sanity check, the supplied 30 November 2026 Cleggan events at 03:09, 09:30, 16:02 and 22:27 UTC are 5–8 minutes earlier than [Tideschart's Cleggan Bay predictions](https://www.tideschart.com/Ireland/Connaught/County-Galway/Cleggan-Bay/) for that day (03:17, 09:36, 16:08 and 22:33 local time). This supports the assumed winter timing but does **not** establish whether the source uses UTC or Irish local time in summer. The sources may use different datums, so their heights should not be directly compared.

On 5 December 2026, a local report estimated that the strand closed between 13:30 and 14:00 and opened at 16:50, Irish time. The supplied Cleggan curve is approximately 0.85–1.02 m MSL during the reported closing range and 0.63 m at opening. These are predicted levels, not measurements at the strand. The two implied levels differ substantially; one opening and an approximate closing are insufficient to establish a reliable threshold.

On 7 December 2026, a local observer reported closing at 14:46 Irish time, with an improved viewpoint. Assuming UTC source times, linear interpolation between the 14:45 and 15:00 Cleggan samples gives **0.7866 m MSL**. This provisional threshold reproduces that closing by construction; it is not an independent accuracy test. The report also mentions 14:25, but identifies 14:46 as the observed moment of closing. Opening times use the same threshold and have not been independently calibrated. Further observations across different weather and tidal conditions are needed, and shifting sand may change the relationship.

The previous table included a rough allowance and gave about 13:18 for the 7 December closing. The previous chart showed the adjusted threshold and other reference lines, but **did not show a separate unadjusted crossing threshold**. The previous unadjusted 0.63 m level would have predicted about 14:29 from the supplied data; the graph reading around 14:15 is not that threshold's crossing. Neither estimate is a measurement of actual water at Omey.

### Previously explored allowances (not currently applied)

The previous adjusted level was **0.63 − 0.24 − 0.50 = −0.11 m MSL**:

* The reported pressure at the observed opening was approximately 1037 hPa. The inverse-barometer approximation is about 1 cm lower sea level per hPa above a reference pressure. Assuming a 1013.25 hPa reference, 1037 hPa could have lowered sea level by about 0.24 m. The actual residual, reference pressure for the supplied predictions, local wind effect, and strand level are unknown. Subtracting 0.24 m is a tentative correction to the inferred opening level, not a measurement.
* For a rough additional-water allowance, matched five-minute observations and predictions at **Roonagh Pier** from the Marine Institute for January–June 2026 were compared at matching UTC times, using their common Ordnance Datum Malin reference. Of 51,940 matched readings, the observed-minus-predicted differences had a median of 0.027 m, 95th percentile of 0.367 m, and 99th percentile of 0.500 m. All observations carried quality flag 0 (unknown); measurements are not verified. The 0.50 m allowance is the rounded sample 99th percentile, **not** an Omey safety limit or probability of safe crossing. It combines weather, tide-model errors, longer-term variation and measurement noise; it cannot isolate wind effects. Roonagh is a different location, and this six-month sample omits the rest of the year, interannual variation and potentially severe storms. Some differences exceeded 0.50 m.
* Sources: [Marine Institute observed tide gauge data](https://erddap.marine.ie/erddap/tabledap/IrishNationalTideGaugeNetwork.html) and [Marine Institute tide predictions](https://erddap.marine.ie/erddap/tabledap/imiTidePrediction.html), both CC BY 4.0. [NTSLF explains storm surges](https://ntslf.org/storm-surges/about-storm-surges); local winds, waves and storms can raise water beyond a fixed allowance.

The two subtractions were a deliberately cautious **exploratory estimate**, not a statistically established confidence interval: adding them does not ensure that an actual closing occurs later. They are no longer applied to the table. Pressure at calibration is uncertain, and the Roonagh residuals already include pressure, wind and other effects at Roonagh. There is no live pressure adjustment. More local observations, long overlapping records, verified datums and a local coastal analysis are required before treating any margin as reliable.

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
