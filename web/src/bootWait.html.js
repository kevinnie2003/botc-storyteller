// 打开页面时一直停在图标画面（网断了、程序文件没下载下来）：12 秒还没好就在图标下面写“连接失败”和“再试一次”。
// 这时程序还没下载下来，所以原样写进四个页面的 html 里（vite.config.ts 的 bootWait），不能引用别的文件
(function () {
  var shown = false
  function show() {
    var logo = document.getElementById('boot-logo')
    if (shown || !logo) return
    shown = true
    var en = false
    try { en = localStorage.getItem('Language') === 'en' } catch { /* 读不到就用中文 */ }
    var text = document.createElement('div')
    text.textContent = en ? 'Connection failed' : '连接失败'
    var button = document.createElement('button')
    button.textContent = en ? 'Try again' : '再试一次'
    button.onclick = function () { location.reload() }
    logo.appendChild(text)
    logo.appendChild(button)
  }
  setTimeout(show, 12000)
  // 入口的程序文件直接失败了就不用等
  window.addEventListener('error', function (e) { if (e.target && e.target.tagName === 'SCRIPT') show() }, true)
})()
