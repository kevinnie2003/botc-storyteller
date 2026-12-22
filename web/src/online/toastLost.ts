// 有一段录音丢了的通知条（说书人录音 recorder.ts、玩家录私聊 player/talkRecorder.ts 共用）
import { showToast } from '../ui/Toasts'
import { t } from '../i18n'

/** offline：网络不通没发出去；不然是发出去了、转不出来 */
export function toastLost(offline: boolean) {
  showToast(offline
    ? { id: 'talk-unsent', title: t('有一段录音没发出去'), message: t('网络连接失败，试了几次都不行，这一段没有文字。') }
    : { id: 'talk-lost', title: t('有一段录音转不出来'), message: t('试了几次都不行，这一段没有文字。') })
}
