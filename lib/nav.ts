export interface NavItem {
  href: string;
  label: string;
}

export const NAV_ITEMS: NavItem[] = [
  { href: "/", label: "总览" },
  { href: "/tracks", label: "全部轨迹" },
];
