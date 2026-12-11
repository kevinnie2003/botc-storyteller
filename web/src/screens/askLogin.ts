import { showAlert } from '../ui/Alert'
import { t } from '../i18n'

/** 没登录时点上传剧本 */
export const askLogin = (onLogin: () => void) => showAlert({
  title: t('登录后才能上传'), message: t('搜剧本、用剧本不用登录。'),
  buttons: [{ label: t('取消'), role: 'cancel' }, { label: t('去登录'), action: onLogin }],
})
