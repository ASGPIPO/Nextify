import { defineCloudflareConfig } from "@opennextjs/cloudflare";

// OpenNext for Cloudflare 配置。
// 不启用 R2 增量缓存:本站唯一的动态路由(/posts/[...slug])是 force-dynamic(revalidate=0),
// 不走 ISR;静态资源走 [assets]。故用默认缓存即可,无需 R2 bucket 绑定。
export default defineCloudflareConfig();
