"use client";

import Giscus from "@giscus/react";
import { useEffect, useState } from "react";

import { giscusThemeUrl } from "@/lib/giscus-theme";

type Theme = "light" | "dark";

/**
 * giscus 评论：绑定仓库 Discussions。
 * 默认值写死在这里（和 blog 一致），所以没有 .env.local 也能跑；
 * 环境变量 NEXT_PUBLIC_* 可覆盖，注意它们是构建期内联的。
 *
 * 这里只负责挂 iframe；卡片、标题与「全局 / 单条开关」在 CommentsPanel 里。
 */
const GISCUS = {
  repo: "raychaoo/track" as `${string}/${string}`,
  repoId: "R_kgDOWD2V6g",
  category: "General",
  categoryId: "DIC_kwDOWD2V6s4DMeme",
} as const;

export function Comments({ term }: { term: string }) {
  const [theme, setTheme] = useState<Theme>("light");

  useEffect(() => {
    const read = () =>
      setTheme(document.documentElement.dataset.theme === "dark" ? "dark" : "light");
    read();

    const observer = new MutationObserver(read);
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["data-theme"],
    });
    return () => observer.disconnect();
  }, []);

  const repo = (process.env.NEXT_PUBLIC_GISCUS_REPO || GISCUS.repo) as `${string}/${string}`;
  const repoId = process.env.NEXT_PUBLIC_GISCUS_REPO_ID || GISCUS.repoId;
  const category = process.env.NEXT_PUBLIC_GISCUS_CATEGORY || GISCUS.category;
  const categoryId = process.env.NEXT_PUBLIC_GISCUS_CATEGORY_ID || GISCUS.categoryId;

  // iframe 里读不到站点的 CSS 变量，主题以 data: URL 传给 giscus（见 lib/giscus-theme.ts）
  const themeHref = giscusThemeUrl(theme);

  return repo && repoId && categoryId ? (
    <div className="min-h-[220px]">
      <Giscus
        repo={repo}
        repoId={repoId}
        category={category}
        categoryId={categoryId}
        mapping="specific"
        term={term}
        reactionsEnabled="1"
        emitMetadata="0"
        inputPosition="bottom"
        theme={themeHref}
        lang="zh-CN"
        loading="lazy"
      />
    </div>
  ) : (
    <p className="rounded-2xl bg-secondary/60 px-4 py-3 text-[12px] text-muted-foreground">
      还没配置 giscus：在 `.env.local` 里填 `NEXT_PUBLIC_GISCUS_REPO / REPO_ID /
      CATEGORY_ID` 后即可启用。
    </p>
  );
}
