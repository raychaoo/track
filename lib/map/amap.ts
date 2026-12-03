/**
 * 高德 JS API 2.0 的按需加载器。
 *
 * 只有配置了 NEXT_PUBLIC_AMAP_KEY 才会走这条路；没配时 TrackMap 会回退到
 * Leaflet + 栅格瓦片，线上不会因为缺 Key 白屏。
 */
const AMAP_KEY = process.env.NEXT_PUBLIC_AMAP_KEY ?? "";
const SECURITY_CODE = process.env.NEXT_PUBLIC_AMAP_SECURITY_CODE ?? "";

/** 官方主题：月光银 / 幻影黑 */
export const AMAP_THEME = {
  light: "amap://styles/light",
  dark: "amap://styles/dark",
} as const;

export function hasAmapKey(): boolean {
  return AMAP_KEY.length > 0;
}

export function amapThemeStyle(): string {
  return document.documentElement.dataset.theme === "dark" ? AMAP_THEME.dark : AMAP_THEME.light;
}

type AMapNamespace = Record<string, unknown>;

let loading: Promise<AMapNamespace> | null = null;

export function loadAmap(): Promise<AMapNamespace> {
  if (!hasAmapKey()) return Promise.reject(new Error("AMAP_KEY missing"));

  const w = window as unknown as { AMap?: AMapNamespace };
  if (w.AMap) return Promise.resolve(w.AMap);
  if (loading) return loading;

  loading = new Promise<AMapNamespace>((resolve, reject) => {
    // 安全密钥必须在脚本加载前挂到 window 上，JS API 2.0 会自取
    (window as unknown as Record<string, unknown>)._AMapSecurityConfig = SECURITY_CODE
      ? { securityJsCode: SECURITY_CODE }
      : undefined;

    const script = document.createElement("script");
    script.src = `https://webapi.amap.com/maps?v=2.0&key=${encodeURIComponent(AMAP_KEY)}`;
    script.async = true;
    script.onload = () => {
      const api = (window as unknown as { AMap?: AMapNamespace }).AMap;
      if (api) resolve(api);
      else reject(new Error("AMap 未挂载到 window"));
    };
    script.onerror = () => reject(new Error("高德 JS API 脚本加载失败"));
    document.head.appendChild(script);
  });

  return loading;
}
