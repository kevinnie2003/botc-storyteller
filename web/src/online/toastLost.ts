// 有一段录音丢了的通知条（说书人录音 recorder.ts、玩家录私聊 player/talkRecorder.ts 共用）
import { showToast } from '../ui/Toasts'
import { t } from '../i18n'

/** offline：网络不通没发出去；不然是发出去了、转不出来 */
export function toastLost(offline: boolean) {
  showToast(offline
    ? { id: 'talk-unsent', title: t('音频片段上传失败'), message: t('网络异常且多次重试失败，未能生成转写文本。') }
    : { id: 'talk-lost', title: t('音频片段转写失败'), message: t('多次重试失败，未能生成转写文本。') })
}
