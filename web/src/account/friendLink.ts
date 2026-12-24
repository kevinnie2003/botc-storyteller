// 打开别人的好友链接（me/?friend=<随机码>）：问一下要不要加他为好友。没登录的先记着，登录后接着问
import { addFriend, lookupFriendCode, useAccount } from '../net/account'
import { showAlert } from '../ui/Alert'
import { t } from '../i18n'

const PENDING_KEY = 'PendingFriend'
/** 微信自带的浏览器：Google 不让在里面登录 */
const inWeChat = () => /MicroMessenger/i.test(navigator.userAgent)

/** 页面打开时调一次：网址里的 friend 拿出来记着（网址里去掉，刷新不再问），登录了就问 */
export function takeFriendLink() {
  const url = new URL(location.href)
  const code = url.searchParams.get('friend')
  // 微信里没登录：不能用 Google，让他换浏览器打开，或者就在这页用邮箱登录。网址里的 friend 留着，换过去接着加
  const wechat = inWeChat() && !useAccount.getState().token
  if (code && wechat) {
    try { sessionStorage.setItem(PENDING_KEY, code) } catch { /* 存不了就只能换浏览器 */ }
    showAlert({ title: t('登录后加好友'), message: t('微信里不能用 Google 账号登录。点右上角的“…”，选“在浏览器中打开”，登录后就能加好友。也可以在这一页用邮箱登录。'), buttons: [{ label: t('好') }] })
  } else if (code) {
    try { sessionStorage.setItem(PENDING_KEY, code) } catch { /* 存不了就只问这一次 */ }
    url.searchParams.delete('friend')
    history.replaceState(history.state, '', url.href)
    if (!useAccount.getState().token) {
      showAlert({ title: t('登录后加好友'), message: t('在这一页登录就行。'), buttons: [{ label: t('好') }] })
    }
  }
  void askPending(code)
  // 登录了：接着问
  useAccount.subscribe((s, prev) => { if (s.token && !prev.token) void askPending(null) })
}

async function askPending(fromURL: string | null) {
  let code = fromURL
  try { code = sessionStorage.getItem(PENDING_KEY) ?? fromURL } catch { /* 用网址里的 */ }
  const me = useAccount.getState().user
  if (!code || !me) return
  try { sessionStorage.removeItem(PENDING_KEY) } catch { /* 没关系 */ }
  // 微信里登录的，网址里还留着：去掉，刷新不再问
  const url = new URL(location.href)
  if (url.searchParams.has('friend')) { url.searchParams.delete('friend'); history.replaceState(history.state, '', url.href) }
  let name = ''
  try {
    const who = await lookupFriendCode(code)
    if (who.self) {
      showAlert({ title: t('这是你自己的好友链接'), message: t('发给别人，对方打开就能加你。'), buttons: [{ label: t('好') }] })
      return
    }
    name = who.name
  } catch (e) {
    showAlert({ title: t('添加好友失败'), message: (e as Error).message, buttons: [{ label: t('好') }] })
    return
  }
  const friend = code
  showAlert({
    title: t('加 {name} 为好友？', { name }),
    message: t('成为好友后能看到对方在哪个房间、直接进去，也能看对方的战绩。'),
    buttons: [
      { label: t('取消'), role: 'cancel' },
      {
        label: t('加好友'), action: () => {
          addFriend(friend)
            .then(() => {
              window.dispatchEvent(new Event('friends-changed'))
              showAlert({ title: t('已加 {name} 为好友', { name }), message: t('在“我的”里的“好友”能看到。'), buttons: [{ label: t('好') }] })
            })
            .catch((e: Error) => showAlert({ title: t('添加好友失败'), message: e.message, buttons: [{ label: t('好') }] }))
        },
      },
    ],
  })
}
