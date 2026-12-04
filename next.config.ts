import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  // 本地用 127.0.0.1 打开时，Next 16 默认会拦掉 dev 的 HMR / 客户端资源
  allowedDevOrigins: ["127.0.0.1", "localhost", "100.64.0.12", "192.168.1.74"],
  devIndicators: false,
  experimental: {
    // 客户端路由缓存。页面全都是 force-dynamic，默认 staleTimes.dynamic 为 0，
    // 于是每次前进/后退/回访都要重新打一次服务端（0.7~1.5s）。
    // 60s 内直接复用已取到的 RSC payload，回访和来回切换基本瞬时。
    staleTimes: {
      dynamic: 60,
      static: 300,
    },
  },
};

export default nextConfig;
