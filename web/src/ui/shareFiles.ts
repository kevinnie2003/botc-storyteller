// 弹系统分享，记着上一次分享有没有结束（iPhone 上会卡住）

/** 还没结束的系统分享：iPhone 上分享面板关掉后，这个 promise 有时一直不结束，再调用分享会被拒绝 */
let sharing: Promise<void> | null = null

/**
 * 弹系统分享（里面有“存储图像”）。shared 分享了，cancelled 用户取消，blocked 浏览器不让分享
 * （上一次分享卡住没结束、或者不认为是用户点的）：这时提示用户长按图片保存
 */
export async function shareFiles(files: File[], title?: string): Promise<'shared' | 'cancelled' | 'blocked'> {
  if (sharing) return 'blocked'
  const p = navigator.share(title ? { files, title } : { files })
  const tracked: Promise<void> = p.then(() => {}, () => {}).then(() => { if (sharing === tracked) sharing = null })
  sharing = tracked
  try {
    await p
    return 'shared'
  } catch (e) {
    return (e as Error)?.name === 'AbortError' ? 'cancelled' : 'blocked'
  }
}
