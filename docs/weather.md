# 天气上下文 · Open-Meteo 回填

## 目标

每条活动在详情页显示当天的真实天气：**最高/最低温、降水量、最大风速、天气现象、日出日落**，并在总览里做“温度 × 里程”这类交叉分析。

## 数据源

- **Open-Meteo Historical Weather API**：`https://archive-api.open-meteo.com/v1/archive`
  免费、无需 key、支持 ERA5 再分析（1940 至今，滞后约 5 天）。
- 近 5 天内的活动走 `https://api.open-meteo.com/v1/forecast` 的 `past_days`，保证新导入的活动立刻有天气。
- 取数只需要 **日期 + 一个坐标**：用轨迹点集的中点（或起点），日级数据对几十公里内不敏感。

请求参数：

```
latitude, longitude
start_date = end_date = 活动日期（本地时区）
daily = temperature_2m_max,temperature_2m_min,temperature_2m_mean,
        precipitation_sum,precipitation_hours,wind_speed_10m_max,
        weather_code,sunrise,sunset
timezone = Asia/Shanghai
```

## 回填脚本

`scripts/backfill-weather.mjs`

```
node scripts/backfill-weather.mjs --db .wrangler/state/d1/...   # 本地
node scripts/backfill-weather.mjs --remote                     # 线上（wrangler d1 execute）
```

行为：

1. 查出 `activities LEFT JOIN activity_weather WHERE activity_weather.activity_id IS NULL`
   （或 `--refresh` 强制重刷）。
2. 按日期分组合并请求（同一天的多条活动只请求一次）。
3. 每条写入 `activity_weather`，`fetched_at` 记录抓取时间。
4. 失败重试 3 次（指数退避），单条失败不阻断整体，最后打印失败清单。
5. 幂等：重复执行只会补齐缺失行。

速率：Open-Meteo 免费额度约 10000 次/天，93 条活动合并成 ~40 次请求，秒级完成。

## 存储

```sql
activity_weather(
  activity_id, date,
  temp_max_c, temp_min_c, temp_mean_c,
  precipitation_mm, precipitation_hours,
  wind_max_kmh, weather_code, sunrise, sunset, fetched_at
)
```

WMO weather code → 中文文案 / 图标在 `lib/weather/codes.ts` 里映射（晴 / 多云 / 雾 / 小雨 / 阵雨 / 雪 …）。

## 展示

- 详情页：标题下方一行「18° / 9° · 晴 · 风速 12 km/h · 日出 06:41」。
- 总览：年度对比里加一个「气温」维度不好表达，改为在活动列表行内显示一个小天气图标。
- 分析页（后续）：「按气温分桶的均速」散点，看高温是否掉速。
