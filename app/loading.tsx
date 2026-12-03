/**
 * 全局导航骨架屏。
 *
 * 三个主页面都是 force-dynamic，每次路由跳转都要等服务端渲染完（约 0.7~1.5s）。
 * 有了这一层，Next 会在点击后立刻渲染骨架（部分预取时连骨架都不用等），
 * 内容再用流式补齐——感知上的“卡住”就没有了。
 */
export default function Loading() {
  return (
    <div className="animate-pulse pt-6 max-sm:pt-[18px]" aria-busy="true" aria-label="页面加载中">
      <div className="mb-5 flex items-end justify-between gap-6 max-sm:flex-col max-sm:items-start max-sm:gap-4">
        <div className="min-w-0 flex-1">
          <div className="h-[22px] w-[220px] rounded-full bg-secondary" />
          <div className="mt-4 h-[38px] w-[320px] max-w-full rounded-xl bg-secondary" />
          <div className="mt-3 h-[14px] w-[420px] max-w-full rounded-md bg-secondary/70" />
        </div>
        <div className="h-9 w-[240px] flex-none rounded-full bg-secondary/70 max-sm:w-full" />
      </div>

      <div className="h-[248px] rounded-[24px] bg-secondary/80" />

      <div className="mt-3.5 flex gap-3.5 max-lg:flex-col">
        <div className="h-[92px] flex-1 rounded-2xl bg-secondary/70" />
        <div className="h-[92px] flex-1 rounded-2xl bg-secondary/70" />
        <div className="h-[92px] flex-1 rounded-2xl bg-secondary/70" />
      </div>

      <div className="mt-4 grid grid-cols-[minmax(0,1.55fr)_minmax(0,1fr)] gap-3.5 max-lg:grid-cols-1">
        <div className="h-[320px] rounded-3xl bg-secondary/70" />
        <div className="flex flex-col gap-3.5">
          <div className="h-[150px] rounded-3xl bg-secondary/60" />
          <div className="h-[150px] rounded-3xl bg-secondary/60" />
        </div>
      </div>

      <div className="mt-3.5 h-[180px] rounded-3xl bg-secondary/60" />
    </div>
  );
}
