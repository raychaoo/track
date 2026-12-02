import { weatherLabel } from "@/lib/weather/codes";
import type { WeatherDaily } from "@/lib/types";

/** 详情页顶部那行天气：18° / 9° · 晴 · 风 12 km/h · 日出 06:41 */
export function WeatherLine({ weather }: { weather: WeatherDaily | null }) {
  if (!weather) {
    return null;
  }
  const { label, icon } = weatherLabel(weather.weatherCode);
  const temp =
    weather.tempMaxC !== null && weather.tempMinC !== null
      ? `${Math.round(weather.tempMaxC)}° / ${Math.round(weather.tempMinC)}°`
      : "—";

  const parts = [
    `${icon} ${temp}`,
    label,
    weather.windMaxKmh !== null ? `风 ${Math.round(weather.windMaxKmh)} km/h` : null,
    weather.precipitationMm ? `降水 ${weather.precipitationMm.toFixed(1)} mm` : null,
    weather.sunrise ? `日出 ${weather.sunrise}` : null,
    weather.sunset ? `日落 ${weather.sunset}` : null,
  ].filter(Boolean);

  return (
    <div className="mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-2xl border border-border/60 bg-secondary/40 px-3.5 py-2 text-[11.5px] text-muted-foreground">
      {parts.map((part, i) => (
        <span key={i} className={i === 0 ? "font-semibold text-foreground/80" : undefined}>
          {part}
        </span>
      ))}
    </div>
  );
}
