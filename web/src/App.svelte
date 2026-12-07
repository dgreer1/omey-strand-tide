<script lang="ts">
  import { onMount } from "svelte";
  import { findWindows, type Point, type TideWindow } from "./tide";
  import { formatIrishTime, localDateToUtc, timezone } from "./irish-time";

  const baseUrl = import.meta.env.BASE_URL;

  interface Chunk {
    file: string;
    start_ms: number;
    end_ms: number;
  }

  interface Manifest {
    timezone: string;
    threshold_m: number;
    forecast: {
      start_ms: number;
      end_ms: number;
      resolution_minutes: number;
      chunks: Chunk[];
    };
  }

  interface TideEvent {
    time: string;
    type: "high" | "low";
    level_m: number;
  }

  interface TideChunk {
    start_ms: number;
    step_ms: number;
    levels_m: number[];
  }

  interface CrossingSlot {
    start: number;
    lows: number[];
    end: number;
    durationMinutes: number;
    startKnown: boolean;
    endKnown: boolean;
  }

  interface CrossingDay {
    key: string;
    label: string;
    slots: CrossingSlot[];
  }

  let manifest: Manifest | undefined;
  let events: TideEvent[] = [];
  let selectedDay = todayInIreland();
  let daysToShow = 3;
  let loading = true;
  let errorMessage = "";
  let crossingDays: CrossingDay[] = [];
  let nowMs = Date.now();
  const chunkCache = new Map<string, Promise<TideChunk>>();
  let refreshId = 0;

  function todayInIreland(): string {
    return new Intl.DateTimeFormat("sv-SE", { timeZone: timezone }).format(new Date());
  }

  function addCalendarDays(dateText: string, count: number): string {
    const [year, month, day] = dateText.split("-").map(Number);
    const result = new Date(Date.UTC(year, month - 1, day + count));
    return `${result.getUTCFullYear()}-${String(result.getUTCMonth() + 1).padStart(2, "0")}-${String(result.getUTCDate()).padStart(2, "0")}`;
  }

  function localDateKey(value: number): string {
    return new Intl.DateTimeFormat("sv-SE", {
      timeZone: timezone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(new Date(value));
  }

  function formatDateLabel(dateText: string): string {
    return new Intl.DateTimeFormat("en-IE", {
      timeZone: timezone,
      weekday: "long",
      day: "numeric",
      month: "long",
    }).format(new Date(localDateToUtc(dateText)));
  }

  function formatSlotTime(value: number, lowDay: string): string {
    const rounded = Math.round(value / 60_000) * 60_000;
    return formatIrishTime(rounded, localDateKey(rounded) !== lowDay);
  }

  function getChunk(chunk: Chunk): Promise<TideChunk> {
    let request = chunkCache.get(chunk.file);
    if (!request) {
      request = fetch(`${baseUrl}data/${chunk.file}`).then((response) => {
        if (!response.ok) throw new Error(`Could not load forecast data (${response.status}).`);
        return response.json() as Promise<TideChunk>;
      }).catch((error: unknown) => {
        chunkCache.delete(chunk.file);
        throw error;
      });
      chunkCache.set(chunk.file, request);
    }
    return request;
  }

  async function loadRange(start: number, end: number): Promise<Point[]> {
    if (!manifest) return [];
    const chunks = manifest.forecast.chunks.filter(
      (chunk) => chunk.end_ms >= start && chunk.start_ms <= end,
    );
    const loaded = await Promise.all(chunks.map((chunk) => getChunk(chunk)));
    const points: Point[] = [];

    for (const data of loaded) {
      for (let index = 0; index < data.levels_m.length; index += 1) {
        const time = data.start_ms + index * data.step_ms;
        if (time >= start && time <= end) points.push({ time, level: data.levels_m[index] });
      }
    }
    return points;
  }

  function makeCrossingDays(windows: TideWindow[], rangeStart: number, rangeEnd: number): CrossingDay[] {
    const days = new Map<string, CrossingDay>();
    for (const window of windows) {
      if (window.end <= rangeStart || window.start >= rangeEnd) continue;
      const key = localDateKey(Math.max(window.start, rangeStart));
      let day = days.get(key);
      if (!day) {
        const label = formatDateLabel(key);
        day = { key, label: key === todayInIreland() ? `Today · ${label}` : label, slots: [] };
        days.set(key, day);
      }
      day.slots.push({
        start: window.start,
        lows: events
          .filter((event) => {
            const time = new Date(event.time).getTime();
            return event.type === "low" && time >= window.start && time <= window.end;
          })
          .map((event) => new Date(event.time).getTime()),
        end: window.end,
        durationMinutes: Math.round((window.end - window.start) / 60_000),
        startKnown: window.startKnown,
        endKnown: window.endKnown,
      });
    }
    return [...days.values()];
  }

  function formatDuration(minutes: number): string {
    const hours = Math.floor(minutes / 60);
    const remainingMinutes = minutes % 60;
    return hours ? `${hours}h ${remainingMinutes}m` : `${remainingMinutes}m`;
  }

  async function refreshSchedule(): Promise<void> {
    if (!manifest) return;
    const requestId = ++refreshId;
    loading = true;
    errorMessage = "";
    try {
      if (!selectedDay) throw new Error("Choose a start date.");
      daysToShow = Math.max(1, Math.min(30, Math.floor(Number(daysToShow) || 1)));
      const endDay = addCalendarDays(selectedDay, daysToShow);
      const start = localDateToUtc(selectedDay);
      const end = localDateToUtc(endDay);
      const stepMs = manifest.forecast.resolution_minutes * 60_000;
      if (start < manifest.forecast.start_ms || end - stepMs > manifest.forecast.end_ms) {
        throw new Error("The selected date range is outside the supplied Cleggan tide data.");
      }
      let windowStart = Math.max(manifest.forecast.start_ms, start - 86_400_000);
      let windowEnd = Math.min(manifest.forecast.end_ms, end + 86_400_000);
      let windowPoints = await loadRange(windowStart, windowEnd);
      while (windowPoints.length) {
        const extendStart = windowPoints[0].level <= manifest.threshold_m && windowStart > manifest.forecast.start_ms;
        const extendEnd = windowPoints[windowPoints.length - 1].level <= manifest.threshold_m && windowEnd < manifest.forecast.end_ms;
        if (!extendStart && !extendEnd) break;
        if (extendStart) windowStart = Math.max(manifest.forecast.start_ms, windowStart - 86_400_000);
        if (extendEnd) windowEnd = Math.min(manifest.forecast.end_ms, windowEnd + 86_400_000);
        windowPoints = await loadRange(windowStart, windowEnd);
      }
      if (requestId !== refreshId) return;
      crossingDays = makeCrossingDays(findWindows(windowPoints, manifest.threshold_m), start, end);
      if (!windowPoints.length) {
        errorMessage = "No tide data is available for this date range.";
      }
    } catch (error) {
      if (requestId !== refreshId) return;
      errorMessage = error instanceof Error ? error.message : "Could not load the tide forecast.";
    } finally {
      if (requestId === refreshId) loading = false;
    }
  }

  onMount(() => {
    const timer = window.setInterval(() => {
      nowMs = Date.now();
    }, 30_000);

    void (async () => {
      try {
        const [manifestResponse, eventsResponse] = await Promise.all([
          fetch(`${baseUrl}data/manifest.json`),
          fetch(`${baseUrl}data/events.json`),
        ]);
        if (!manifestResponse.ok || !eventsResponse.ok) {
          throw new Error("The forecast data is not available yet. Try again shortly.");
        }
        manifest = (await manifestResponse.json()) as Manifest;
        const eventData = (await eventsResponse.json()) as { events: TideEvent[] };
        events = eventData.events;
        await refreshSchedule();
      } catch (error) {
        errorMessage = error instanceof Error ? error.message : "Could not initialize the tide viewer.";
      } finally {
        loading = false;
      }
    })();

    return () => {
      window.clearInterval(timer);
    };
  });
</script>

<svelte:head>
  <title>Omey Strand Tide Planner</title>
  <meta name="description" content="Cleggan tide predictions and low-water windows for Omey Strand." />
</svelte:head>

<main class="page-shell">
  <header class="masthead">
    <img class="brand-mark" src={`${baseUrl}omey-icon.svg`} alt="" aria-hidden="true" />
    <div>
      <p class="eyebrow">Near Cleggan · County Galway</p>
      <h1>Omey Strand <span>Tide planner</span></h1>
    </div>
    <div class="clock-card">
      <span>Irish local time</span>
      <strong>{formatIrishTime(nowMs, true)}</strong>
    </div>
  </header>

  <aside class="safety-notice">
    <strong>These are experimental estimates, not safe crossing times.</strong> No safety margin
    is included. Water can cover the strand earlier or stay higher for longer than shown,
    especially in stormy weather. This is not a live forecast. Check local advice and conditions,
    allow plenty of time, and never rely on this planner alone.
  </aside>

  {#if !manifest}
    <p class:error-message={!!errorMessage} class="schedule-message" role={errorMessage ? "alert" : "status"}>
      {errorMessage || "Loading tide predictions…"}
    </p>
  {/if}
  {#if manifest}
    <section class="planner-card" aria-labelledby="schedule-title">
      <div class="planner-toolbar">
        <div>
          <p class="eyebrow">Estimated low-water periods</p>
          <h2 id="schedule-title">
            {#if daysToShow === 1 && selectedDay === todayInIreland()}
              Today's low-water windows
            {:else}
              Low-water windows
            {/if}
          </h2>
          <p class="range-caption">
            {daysToShow} day{daysToShow === 1 ? "" : "s"} ·
            {formatDateLabel(selectedDay)} to
            {formatDateLabel(addCalendarDays(selectedDay, daysToShow - 1))}
          </p>
          <p class="range-caption">Irish local time: GMT (UTC) in winter and Irish Standard Time (UTC+1) in summer. Each time shows its offset, including when clocks change. Source times are assumed UTC; summer timing is not yet verified.</p>
        </div>
        <div class="controls">
        <label>
          <span>Start date</span>
          <input type="date" bind:value={selectedDay} on:change={refreshSchedule} />
        </label>
        <label>
          <span>Number of days (1–30)</span>
          <input type="number" min="1" max="30" step="1" bind:value={daysToShow} on:change={refreshSchedule} />
        </label>
      </div>
      </div>

      {#if loading}
        <p class="schedule-message">Loading today's tide windows…</p>
      {:else if errorMessage}
        <p class="schedule-message error-message" role="alert">{errorMessage}</p>
      {:else if crossingDays.length}
        <p class="range-caption">No safety margin is included. Grouped by opening date or the selected start date if already open; a period can contain multiple low tides.</p>
        <div class="table-wrap">
          <table class="schedule-table">
            <thead>
              <tr>
                <th scope="col">Estimated opening</th>
                <th scope="col">Low tide(s)</th>
                <th scope="col">Estimated closing</th>
                <th scope="col">Duration</th>
              </tr>
            </thead>
            {#each crossingDays as day (day.key)}
              <tbody>
                <tr class="day-row">
                  <th colspan="4" scope="rowgroup">{day.label}</th>
                </tr>
                {#each day.slots as slot}
                  <tr class="sailing-row">
                    <td data-label="Estimated opening">{slot.startKnown ? formatSlotTime(slot.start, day.key) : "Outside data"}</td>
                    <td data-label="Low tide(s)">{slot.lows.length ? slot.lows.map((low) => formatSlotTime(low, day.key)).join(", ") : "None in available data"}</td>
                    <td data-label="Estimated closing">{slot.endKnown ? formatSlotTime(slot.end, day.key) : "Outside data"}</td>
                    <td data-label="Duration">{slot.startKnown && slot.endKnown ? formatDuration(slot.durationMinutes) : "Unavailable"}</td>
                  </tr>
                {/each}
              </tbody>
            {/each}
          </table>
        </div>
      {:else}
        <p class="schedule-message">No estimated low-water period in this date range.</p>
      {/if}
      <details class="allowance-info">
        <summary><span class="info-icon" aria-hidden="true">i</span> How are these times estimated?</summary>
        <p>
          These experimental times are based on the reported 2:46 p.m. closing on 7 December 2026
          and predicted Cleggan tides. They are intended for comparison with further observations,
          not for planning a safe crossing. The opening time is not independently calibrated.
        </p>
        <p>
          Storms, waves, air pressure, seasonal changes and shifting sand can affect when the
          strand is covered. No allowance for these effects or live weather or water-level check
          is included. Ask locally and check conditions before crossing.
        </p>
      </details>
    </section>
  {/if}

  {#if manifest}
    <footer>
      <p>
        Supplied Cleggan predictions are in metres relative to mean sea level (MSL). The source
        timestamps are assumed to be UTC; this assumption has not been verified in summer.
        Times are displayed in Irish local time: UTC in winter and UTC+1 in summer.
        Windows are interpolated from 15-minute samples; low tide times come from the
        supplied high/low file. The provisional level is based on one reported closing, with
        no safety margin; it does not use current weather or water levels and is not a safety guarantee.
        The data ends on 31 December 2030.
      </p>
    </footer>
  {/if}
</main>
