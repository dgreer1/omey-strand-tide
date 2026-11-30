export interface Point {
  time: number;
  level: number;
}

export interface TideWindow {
  start: number;
  end: number;
  startKnown: boolean;
  endKnown: boolean;
}

export function findWindows(points: Point[], threshold: number): TideWindow[] {
  const windows: TideWindow[] = [];
  let start = points[0]?.level <= threshold ? points[0].time : undefined;
  let startKnown = start === undefined;

  for (let index = 1; index < points.length; index += 1) {
    const previous = points[index - 1];
    const current = points[index];
    if (previous.level > threshold && current.level <= threshold) {
      const fraction = (threshold - previous.level) / (current.level - previous.level);
      start = previous.time + fraction * (current.time - previous.time);
      startKnown = true;
    } else if (previous.level <= threshold && current.level > threshold && start !== undefined) {
      const fraction = (threshold - previous.level) / (current.level - previous.level);
      const end = previous.time + fraction * (current.time - previous.time);
      windows.push({ start, end, startKnown, endKnown: true });
      start = undefined;
    }
  }
  if (start !== undefined && points.length) {
    windows.push({ start, end: points[points.length - 1].time, startKnown, endKnown: false });
  }
  return windows;
}
