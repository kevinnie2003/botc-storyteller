// 配版页里 AI 的几块，第一次用到才下载（带着很长的提示词），断网也能先下载好
import { lazyPart } from '../ui/lazyPart'

const load = () => import('./AISetup')
export const AISetupNotes = lazyPart(() => load().then((m) => m.AISetupNotes), { ahead: true })
export const AISetupAsk = lazyPart(() => load().then((m) => m.AISetupAsk), { silent: true })
export const AISetupButtons = lazyPart(() => load().then((m) => m.AISetupButtons), { silent: true })
export const AISetupBusy = lazyPart(() => load().then((m) => m.AISetupBusy), { silent: true })
