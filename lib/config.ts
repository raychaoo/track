/** 训练强度计算用的心率区间配置，后续可挪到 D1 / 用户设置 */
export const HR_CONFIG = {
  restHr: 55,
  maxHr: 195,
};

export const SITE = {
  title: "Track",
  owner: "raychaoo",
  repo: "https://github.com/raychaoo/track",
};

export interface GearItem {
  id: string;
  sport: "cycling" | "hiking" | "other";
  name: string;
  parts: { name: string; intervalKm: number }[];
}

/** 装备与保养阈值（demo 数据，后续接 D1 的 gear 表） */
export const GEAR: GearItem[] = [
  {
    id: "road",
    sport: "cycling",
    name: "公路车 · Canyon Endurace",
    parts: [
      { name: "链条", intervalKm: 3000 },
      { name: "外胎", intervalKm: 4000 },
    ],
  },
  {
    id: "hike",
    sport: "hiking",
    name: "徒步鞋 · Salomon XA Pro",
    parts: [
      { name: "大底", intervalKm: 800 },
      { name: "中底缓冲", intervalKm: 1200 },
    ],
  },
  {
    id: "trail",
    sport: "other",
    name: "越野跑鞋 · HOKA Speedgoat",
    parts: [
      { name: "大底", intervalKm: 700 },
      { name: "中底缓冲", intervalKm: 900 },
    ],
  },
];
