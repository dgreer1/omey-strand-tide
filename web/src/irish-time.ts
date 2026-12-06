export const timezone = "Europe/Dublin";

export function localDateToUtc(dateText: string): number {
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

export function formatIrishTime(
  value: number | string,
  includeDate = false,
  includeMinutes = true,
): string {
  const date = new Date(value);
  const time = new Intl.DateTimeFormat("en-IE", {
    timeZone: timezone,
    ...(includeDate ? { weekday: "short", day: "numeric", month: "short" } : {}),
    hour: "numeric",
    ...(includeMinutes ? { minute: "2-digit" } : {}),
    hour12: true,
  }).format(date);
  const offset = new Intl.DateTimeFormat("en-GB", {
    timeZone: timezone,
    timeZoneName: "shortOffset",
  }).formatToParts(date).find((part) => part.type === "timeZoneName")?.value;
  if (!offset) throw new Error("Could not determine the Irish time offset.");
  return `${time} ${offset === "GMT" ? "UTC+0" : offset.replace("GMT", "UTC")}`;
}
