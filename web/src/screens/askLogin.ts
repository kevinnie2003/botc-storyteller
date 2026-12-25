import { showAlert } from '../ui/Alert'
import { t } from '../i18n'

/** 没登录时点上传剧本 */
export const askLogin = (onLogin: () => void) => showAlert({
  title: t('请登录后上传'), message: t('检索与使用剧本无需登录。'),
  buttons: [{ label: t('取消'), role: 'cancel' }, { label: t('去登录'), action: onLogin }],
})
