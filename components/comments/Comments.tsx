"use client";

import Giscus from "@giscus/react";
import { useEffect, useState } from "react";

type Theme = "light" | "dark";

/**
 * giscus 评论：绑定仓库 Discussions。
 * 没配环境变量时降级成一行说明，不会把页面搞崩。
 */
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

  const repo = process.env.NEXT_PUBLIC_GISCUS_REPO as `${string}/${string}` | undefined;
  const repoId = process.env.NEXT_PUBLIC_GISCUS_REPO_ID;
  const category = process.env.NEXT_PUBLIC_GISCUS_CATEGORY || "Comments";
  const categoryId = process.env.NEXT_PUBLIC_GISCUS_CATEGORY_ID;

  return (
    <section className="mt-3.5 rounded-3xl border border-border/80 bg-card px-[22px] py-5 shadow-[var(--shadow-card)]">
      <h2 className="mb-1 text-[15px] font-semibold tracking-[-0.01em]">评论</h2>
      <p className="mb-4 text-[11.5px] text-muted-foreground">
        用 GitHub 账号留言，数据存在本仓库的 Discussions 里。
      </p>

      {repo && repoId && categoryId ? (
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
          theme={theme === "dark" ? "dark_dimmed" : "light"}
          lang="zh-CN"
          loading="lazy"
        />
      ) : (
        <p className="rounded-2xl bg-secondary/60 px-4 py-3 text-[12px] text-muted-foreground">
          还没配置 giscus：在 `.env.local` 里填 `NEXT_PUBLIC_GISCUS_REPO / REPO_ID /
          CATEGORY_ID` 后即可启用。
        </p>
      )}
    </section>
  );
}
