export interface NavItem {
  href: string;
  label: string;
  /** 窄屏用短标签，避免顶栏一行放不下 */
  short?: string;
}

export const NAV_ITEMS: NavItem[] = [
  { href: "/", label: "总览" },
  { href: "/insights", label: "分析" },
  { href: "/tracks", label: "全部轨迹" },
  { href: "/import", label: "导入 GPX", short: "导入" },
];
