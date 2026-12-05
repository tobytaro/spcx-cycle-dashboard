import { defineConfig, type ProxyOptions } from "vite";

const UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36";

function yahooProxy(target: string): ProxyOptions {
  return {
    target,
    changeOrigin: true,
    secure: true,
    rewrite: (path) => path.replace(/^\/api\/yahoo[12]?/, ""),
    configure: (proxy) => {
      proxy.on("proxyReq", (proxyReq) => {
        proxyReq.setHeader("User-Agent", UA);
        proxyReq.setHeader("Accept", "application/json,text/plain,*/*");
        proxyReq.setHeader("Accept-Language", "en-US,en;q=0.9");
      });
    },
  };
}

export default defineConfig({
  server: {
    host: true,
    port: 5173,
    proxy: {
      "/api/yahoo1": yahooProxy("https://query1.finance.yahoo.com"),
      "/api/yahoo2": yahooProxy("https://query2.finance.yahoo.com"),
      "/api/yahoo": yahooProxy("https://query1.finance.yahoo.com"),
    },
  },
  preview: {
    host: true,
    port: 4173,
  },
});
