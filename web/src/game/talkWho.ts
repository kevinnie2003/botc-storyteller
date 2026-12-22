// 录音里是谁：座位从 0 开始，-1 是说书人（说书人自己录的私聊、玩家选了和说书人聊）
import { t } from '../i18n'

export const talkWho = (seat: number): string => (seat < 0 ? t('说书人') : t('{n}号', { n: seat + 1 }))
/** “3号、说书人” */
export const talkWhoAll = (seats: readonly number[]): string => seats.map(talkWho).join(t('、'))
