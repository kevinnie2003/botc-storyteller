// 让 AI 写今晚要发给每个人的信息：拼提示词、请求、整理结果。什么时候写在 nightAuto.ts
import type { OrderInfo } from '../game/types'
import { readNightInfo, type NightInfo, type NightPicks } from '../game/nightInfo'
import { useGame } from '../game/store'
import { t } from '../i18n'
import { makeAIContext } from './context'
import { aiRequestJSON } from './common'
import type { AIJobIO } from './jobs'
import { nightSystem, nightUser, withHouseRules } from './prompts'

export async function writeNight(o: { rows: OrderInfo[]; picks: NightPicks; before: NightInfo[] }, io: Pick<AIJobIO, 'progress' | 'signal'>): Promise<NightInfo[]> {
  const ctx = makeAIContext()
  // 真假判断不能错，强度不用低的；同一夜会再问几次，前面那一大段不变，让 Claude 记住，便宜也快
  const reply = await aiRequestJSON(withHouseRules(nightSystem(ctx)), nightUser(ctx, o), t('正在写出结果…'), io, 'medium', 16000, true)
  return readNightInfo(reply, o.rows, useGame.getState().playersAssignedCharacters.length)
}
