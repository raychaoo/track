import type { Metadata, Viewport } from "next";
import "leaflet/dist/leaflet.css";
import "./globals.css";
import { TopBar } from "@/components/layout/TopBar";
import { isAdmin } from "@/lib/auth/guard";
import { listSummariesCached } from "@/lib/db";
import { listYears, sportsWithData } from "@/lib/data/stats";

export const metadata: Metadata = {
  title: {
    default: "Track · 户外运动数据",
    template: "%s · Track",
  },
  description:
    "把骑行与徒步的 GPX 轨迹汇总成一张可对比的年度数据面板：里程、爬升、速度、心率与探索范围。",
  openGraph: {
    title: "Track · 户外运动数据",
    description: "骑行与徒步的轨迹分析：里程、爬升、心率、探索网格。",
    type: "website",
  },
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f7f5f2" },
    { media: "(prefers-color-scheme: dark)", color: "#0d0b09" },
  ],
  width: "device-width",
  initialScale: 1,
};

/** 首帧前定主题，避免刷新闪白 */
const themeScript = `
(function(){
  try {
    var saved = localStorage.getItem('track-theme');
    var prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
    var theme = saved === 'dark' || saved === 'light' ? saved : (prefersDark ? 'dark' : 'light');
    document.documentElement.dataset.theme = theme;
  } catch (e) {}
})();
`;

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  // 顶栏的年份 / 运动类型筛选都需要全量数据，空分类不在筛选里出现
  // 主理人身份同样在布局里判定一次（isAdmin 内部有 React cache，同请求只验一次）：
  // 顶栏口令入口与导航里的「导入」都跟着它走
  const [all, admin] = await Promise.all([listSummariesCached(), isAdmin()]);
  // 顶栏筛选只展示公开轨迹：隐藏轨迹不应通过年份 / 运动类型筛选项露出痕迹
  const visible = all.filter((activity) => activity.visible !== false);
  const years = listYears(visible);
  const sports = sportsWithData(visible);
  return (
    <html lang="zh-CN" data-theme="light" suppressHydrationWarning>
      <head>
        {/* 字体是 CSS 里 @font-face 引的，浏览器要等 86KB 的 CSS 下载 + 解析完才发现；
            这里提前声明，等于把这一跳从串行改成了并行。 */}
        <link
          rel="preload"
          href="/fonts/plus-jakarta-sans-latin-wght-normal.woff2"
          as="font"
          type="font/woff2"
          crossOrigin="anonymous"
        />
        {/* 地图瓦片在另一个域名上，先把 DNS 热起来，地图出图更快 */}
        {[1, 2, 3, 4].map((n) => (
          <link key={n} rel="dns-prefetch" href={`https://webrd0${n}.is.autonavi.com`} />
        ))}
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body>
        <TopBar years={years} sports={sports} admin={admin} />
        <main className="mx-auto w-[min(calc(100%-40px),1440px)] pb-24 max-sm:w-[calc(100%-24px)] max-sm:pb-14">
          {children}
        </main>
      </body>
    </html>
  );
}
