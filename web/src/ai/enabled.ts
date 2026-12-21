// AI 功能的总开关：打包时写 VITE_AI=off（App 里 `AI=off npm run web`），所有 AI 入口都不显示，像没有这个功能一样：
// AI 说书、AI 配版、抽完补完、AI 复盘、玩家代替生成复盘、AI 选剧本、图片生成剧本、剧本工坊的 AI 补全和画图、AI Key 设置。
// 别人生成的、存在账号和存档里的复盘照样能看。网页版一直是完整版（2026-12-20 用户定的，见 app/README.md）
export const AI_ON: boolean = import.meta.env.VITE_AI !== 'off'
