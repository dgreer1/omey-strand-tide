<script lang="ts">
  import { onMount } from "svelte";
  import { init, use } from "echarts/core";
  import { LineChart } from "echarts/charts";
  import {
    DataZoomComponent,
    GridComponent,
    MarkAreaComponent,
    MarkLineComponent,
    MarkPointComponent,
    TooltipComponent,
  } from "echarts/components";
  import type { ECharts, EChartsOption } from "echarts/core";
  import { CanvasRenderer } from "echarts/renderers";
  import { findWindows, type Point, type TideWindow } from "./tide";

  use([
    LineChart,
    DataZoomComponent,
    GridComponent,
    MarkAreaComponent,
    MarkLineComponent,
    MarkPointComponent,
    TooltipComponent,
    CanvasRenderer,
  ]);

  const timezone = "Europe/Dublin";
  const baseUrl = import.meta.env.BASE_URL;

  interface Chunk {
    file: string;
    start_ms: number;
    end_ms: number;
  }

  interface Manifest {
    timezone: string;
    threshold_m: number;
    allowances: {
      observed_opening_level_m: number;
      calibration_pressure_m: number;
      water_level_m: number;
    };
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

  interface TideReferenceLine {
    name: string;
    level: number;
    color: string;
  }

  let chartElement: HTMLDivElement;
  let chart: ECharts | undefined;
  let manifest: Manifest | undefined;
  let events: TideEvent[] = [];
  let selectedDay = todayInIreland();
  let daysToShow = 3;
  let loading = true;
  let errorMessage = "";
  let visiblePoints: Point[] = [];
  let visibleEvents: TideEvent[] = [];
  let crossingDays: CrossingDay[] = [];
  let referenceLines: TideReferenceLine[] = [];
  let nowMs = Date.now();
  const chunkCache = new Map<string, Promise<TideChunk>>();
  let refreshId = 0;

  function todayInIreland(): string {
    return new Intl.DateTimeFormat("sv-SE", { timeZone: timezone }).format(new Date());
  }

  function localDateToUtc(dateText: string): number {
    const [year, month, day] = dateText.split("-").map(Number);
    const localAsUtc = Date.UTC(year, month - 1, day);
    let result = localAsUtc;
    const formatter = new Intl.DateTimeFormat("en-GB", {
      timeZone: timezone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hourCycle: "h23",
    });

    for (let attempt = 0; attempt < 3; attempt += 1) {
      const parts = Object.fromEntries(
        formatter.formatToParts(new Date(result)).map((part) => [part.type, part.value]),
      );
      const representedAsUtc = Date.UTC(
        Number(parts.year),
        Number(parts.month) - 1,
        Number(parts.day),
        Number(parts.hour),
        Number(parts.minute),
        Number(parts.second),
      );
      result = localAsUtc - (representedAsUtc - result);
    }
    return result;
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

  function formatTime(value: number | string, includeDate = false): string {
    const date = new Date(value);
    return new Intl.DateTimeFormat("en-IE", {
      timeZone: timezone,
      ...(includeDate ? { weekday: "short", day: "numeric", month: "short" } : {}),
      hour: "numeric",
      minute: "2-digit",
      hour12: true,
    }).format(date);
  }

  function formatSlotTime(value: number, lowDay: string): string {
    const rounded = Math.round(value / 60_000) * 60_000;
    return localDateKey(rounded) === lowDay ? formatTime(rounded) : formatTime(rounded, true);
  }

  function formatAxisTime(value: number): string {
    return new Intl.DateTimeFormat("en-IE", {
      timeZone: timezone,
      ...(daysToShow > 1 ? { day: "numeric", month: "short" } : {}),
      hour: "numeric",
      hour12: true,
    }).format(new Date(value));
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

  function getReferenceLines(start: number, days: number): TideReferenceLine[] {
    const referenceEnd = localDateToUtc(addCalendarDays(selectedDay, Math.max(days, 30)));
    const referenceEvents = events.filter((event) => {
      const eventTime = new Date(event.time).getTime();
      return eventTime >= start && eventTime <= referenceEnd;
    });
    const highs = referenceEvents
      .filter((event) => event.type === "high")
      .map((event) => event.level_m);
    const lows = referenceEvents
      .filter((event) => event.type === "low")
      .map((event) => event.level_m);
    if (!highs.length || !lows.length) return [];

    return [
      { name: "Spring high", level: Math.max(...highs), color: "#b86f36" },
      { name: "Neap high", level: Math.min(...highs), color: "#d19a43" },
      { name: "Neap low", level: Math.max(...lows), color: "#4b8c91" },
      { name: "Spring low", level: Math.min(...lows), color: "#35677d" },
    ];
  }

  function downsampleForChart(points: Point[], threshold: number): Point[] {
    if (points.length <= 1800) return points;

    const targetCount = Math.max(300, ((chart?.getWidth() ?? 0) - 80) * 2);
    const stride = Math.ceil(points.length / targetCount);
    const indices = new Set<number>([0, points.length - 1]);
    for (let index = 0; index < points.length; index += stride) indices.add(index);

    for (let index = 1; index < points.length; index += 1) {
      const previous = points[index - 1].level;
      const current = points[index].level;
      if ((previous < threshold && current >= threshold) || (previous >= threshold && current < threshold)) {
        indices.add(index - 1);
        indices.add(index);
      }
    }

    for (const event of visibleEvents) {
      const step = (points[1]?.time ?? points[0].time) - points[0].time;
      const index = Math.round((new Date(event.time).getTime() - points[0].time) / step);
      if (index >= 0 && index < points.length) indices.add(index);
    }

    return [...indices]
      .sort((left, right) => left - right)
      .map((index) => points[index]);
  }

  function renderChart(): void {
    if (!chart || !manifest || !visiblePoints.length) return;
    const chartPoints = downsampleForChart(visiblePoints, manifest.threshold_m);
    const highLowPoints = (daysToShow <= 7 ? visibleEvents : []).map((event) => ({
      name: event.type === "high" ? "High" : "Low",
      coord: [new Date(event.time).getTime(), event.level_m],
      value: event.type === "high" ? "High" : "Low",
      itemStyle: { color: event.type === "high" ? "#f5a85d" : "#71c7cf" },
      label: { position: event.type === "high" ? "top" : "bottom" },
    }));
    const belowThresholdData = chartPoints.map((point) => [
      point.time,
      Math.min(point.level, manifest.threshold_m),
    ]);
    let minLevel = manifest.threshold_m;
    let maxLevel = manifest.threshold_m;
    for (const point of visiblePoints) {
      minLevel = Math.min(minLevel, point.level);
      maxLevel = Math.max(maxLevel, point.level);
    }
    for (const reference of referenceLines) {
      minLevel = Math.min(minLevel, reference.level);
      maxLevel = Math.max(maxLevel, reference.level);
    }
    const levelPadding = Math.max((maxLevel - minLevel) * 0.12, 0.12);

    const option: EChartsOption = {
      animation: false,
      grid: { left: 64, right: 24, top: 34, bottom: 82 },
      tooltip: {
        trigger: "axis",
        axisPointer: { type: "cross" },
        formatter: (items) => {
          const item = Array.isArray(items) ? items[0] : items;
          const value = Number(item?.value?.[1]);
          return `${formatTime(Number(item?.value?.[0]), true)}<br/>${value.toFixed(3)} m`;
        },
      },
      xAxis: {
        type: "time",
        min: visiblePoints[0].time,
        max: visiblePoints[visiblePoints.length - 1].time,
        axisLabel: {
          formatter: (value: number) => formatAxisTime(value),
          hideOverlap: true,
        },
        splitLine: { show: false },
      },
      yAxis: {
        type: "value",
        name: "Water level (m MSL)",
        min: minLevel - levelPadding,
        max: maxLevel + levelPadding,
        splitNumber: 5,
        axisLabel: { formatter: (value: number) => value.toFixed(1) },
        splitLine: { lineStyle: { color: "#e5edf0" } },
      },
      dataZoom: [
        { type: "inside", xAxisIndex: 0, filterMode: "none" },
        { type: "slider", xAxisIndex: 0, height: 22, bottom: 24, brushSelect: false },
      ],
      series: [
        {
          name: "Predicted tide",
          type: "line",
          z: 3,
          showSymbol: false,
          data: chartPoints.map((point) => [point.time, point.level]),
          lineStyle: { color: "#087e8b", width: 2.5 },
          markLine: {
            symbol: ["none", "none"],
            data: [
              {
                yAxis: manifest.threshold_m,
                name: "Crossing threshold",
                lineStyle: { color: "#c35b3b", type: "dashed", width: 2 },
                label: {
                  formatter: `Threshold ${manifest.threshold_m.toFixed(2)} m`,
                  position: "insideStartTop",
                },
              },
              {
                xAxis: nowMs,
                name: "Now",
                lineStyle: { color: "#273642", width: 2 },
                label: { formatter: "Now" },
              },
              ...referenceLines.map((reference) => ({
                yAxis: reference.level,
                name: reference.name,
                lineStyle: { color: reference.color, type: "dotted" as const, width: 1.5 },
                label: {
                  formatter: `${reference.name} ${reference.level.toFixed(2)} m`,
                  position: "insideStartTop" as const,
                },
              })),
            ],
          },
          markPoint: {
            symbolSize: 30,
            label: {
              color: "#18343d",
              fontSize: 9,
              fontWeight: 700,
              formatter: "{b}",
            },
            data: highLowPoints,
          },
        },
        {
          name: "Water below threshold",
          type: "line",
          z: 2,
          showSymbol: false,
          data: belowThresholdData,
          lineStyle: { opacity: 0 },
          areaStyle: { color: "rgba(97, 159, 104, 0.30)", origin: manifest.threshold_m },
          silent: true,
          tooltip: { show: false },
        },
      ],
    };
    chart.setOption(option, true);
  }

  async function refreshChart(): Promise<void> {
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
      const chartPoints = await loadRange(start, end);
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
      visiblePoints = chartPoints;
      visibleEvents = events.filter((event) => {
        const eventTime = new Date(event.time).getTime();
        return eventTime >= start && eventTime < end;
      });
      crossingDays = makeCrossingDays(findWindows(windowPoints, manifest.threshold_m), start, end);
      referenceLines = getReferenceLines(start, daysToShow);
      if (!visiblePoints.length) {
        errorMessage = "No tide data is available for this date range.";
      }
      renderChart();
    } catch (error) {
      if (requestId !== refreshId) return;
      errorMessage = error instanceof Error ? error.message : "Could not load the tide forecast.";
    } finally {
      if (requestId === refreshId) loading = false;
    }
  }

  onMount(() => {
    chart = init(chartElement, undefined, { renderer: "canvas" });
    const resizeObserver = new ResizeObserver(() => chart?.resize());
    resizeObserver.observe(chartElement);
    const timer = window.setInterval(() => {
      nowMs = Date.now();
      renderChart();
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
        await refreshChart();
      } catch (error) {
        errorMessage = error instanceof Error ? error.message : "Could not initialize the tide viewer.";
      } finally {
        loading = false;
      }
    })();

    return () => {
      window.clearInterval(timer);
      resizeObserver.disconnect();
      chart?.dispose();
    };
  });
</script>

<svelte:head>
  <title>Omey Strand Tide Planner</title>
  <meta name="description" content="Cleggan tide predictions and low-water windows for Omey Strand." />
</svelte:head>

<main class="page-shell">
  <header class="masthead">
    <div class="brand-mark" aria-hidden="true">OS</div>
    <div>
      <p class="eyebrow">Near Cleggan · County Galway</p>
      <h1>Omey Strand <span>Tide planner</span></h1>
    </div>
    <div class="clock-card">
      <span>Irish local time</span>
      <strong>{formatTime(nowMs, true)}</strong>
    </div>
  </header>

  <aside class="safety-notice">
    <strong>These are not safe crossing times.</strong> Water can cover the strand earlier or stay
    higher for longer than shown, especially in stormy weather. The estimate is based on one
    observation and is not a live forecast. Check local advice and conditions, leave plenty of
    time, and never rely on this planner alone.
  </aside>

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
        </div>
        <div class="controls">
        <label>
          <span>Start date</span>
          <input type="date" bind:value={selectedDay} on:change={refreshChart} />
        </label>
        <label>
          <span>Number of days (1–30)</span>
          <input type="number" min="1" max="30" step="1" bind:value={daysToShow} on:change={refreshChart} />
        </label>
      </div>
      </div>

      {#if loading}
        <p class="schedule-message">Loading today's tide windows…</p>
      {:else if errorMessage}
        <p class="schedule-message error-message" role="alert">{errorMessage}</p>
      {:else if crossingDays.length}
        <p class="range-caption">These times include extra room for higher water, but that cannot guarantee a safe crossing. Grouped by opening date or the selected start date if already open; a period can contain multiple low tides.</p>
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
        <p class="schedule-message">No estimated low-water period after the allowance in this date range.</p>
      {/if}
      <details class="allowance-info">
        <summary><span class="info-icon" aria-hidden="true">i</span> Why is extra room included?</summary>
        <p>
          Stormy weather can push water higher and waves can wash over the strand. Water levels
          also change with the seasons and from year to year. We have allowed for some extra water,
          but it is only a rough estimate and may not be enough, especially in a storm. There is
          no live weather or water-level check here. Ask locally and check conditions before crossing.
        </p>
        <p>
          The estimate uses {manifest.allowances.water_level_m.toFixed(2)} m of extra room and
          another {manifest.allowances.calibration_pressure_m.toFixed(2)} m because air pressure
          was unusually high during the single reported opening. These amounts have not been
          verified at Omey and cannot guarantee safety.
        </p>
      </details>
    </section>
  {/if}

  <section class="graph-card" aria-labelledby="chart-title">
    <div class="graph-heading">
      <div>
        <p class="eyebrow">Cleggan tide predictions</p>
        <h2 id="chart-title">Tide level</h2>
        <p class="range-caption">Green shading shows predicted tide below the adjusted level. Neap and spring lines use available predictions over the next 30 days.</p>
      </div>
    </div>
    <div class="legend" aria-label="Chart legend">
      <span><i class="legend-line"></i> Predicted tide</span>
      <span><i class="legend-window"></i> At or below threshold</span>
      <span><i class="legend-threshold"></i> Adjusted level{manifest ? ` ${manifest.threshold_m.toFixed(2)} m MSL` : ""}</span>
      <span><i class="legend-reference"></i> Neap / spring levels</span>
      <span><i class="legend-now"></i> Current time</span>
    </div>
    <div class="chart-wrap">
      <div bind:this={chartElement} class="chart" role="img" aria-label="Interactive predicted tide chart"></div>
      {#if loading}<div class="loading-overlay">Loading tide predictions…</div>{/if}
      {#if errorMessage}<div class="message-overlay" role="alert">{errorMessage}</div>{/if}
    </div>
  </section>

  {#if manifest}
    <footer>
      <p>
        Supplied Cleggan predictions are in metres relative to mean sea level (MSL). The source
        timestamps are assumed to be UTC and displayed in Irish local time, including daylight
        saving. Windows are interpolated from 15-minute samples; low tide times come from the
        supplied high/low file. The adjusted level is based on one reported opening and rough
        allowances; it does not use current weather or water levels and is not a safety guarantee.
        The data ends on 31 December 2030.
      </p>
    </footer>
  {/if}
</main>
