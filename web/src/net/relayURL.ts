// 中转的地址：打包时写进来的（deploy.yml），本机开发时连同一台电脑的 8787。单独一个文件，出错上报（errorReport.ts）不用带上整个联机代码
export function relayURL(): string | null {
  const env = (import.meta.env.VITE_RELAY_URL as string | undefined)?.replace(/\/$/, '')
  if (env) return env
  const host = location.hostname
  if (host === 'localhost' || host === '127.0.0.1' || /^\d+\.\d+\.\d+\.\d+$/.test(host) || host.endsWith('.local')) {
    return `http://${host}:8787`
  }
  return null
}
