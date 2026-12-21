import SwiftUI
import Capacitor

@main
struct CapacitorApp: App {
    @UIApplicationDelegateAdaptor(AppDelegate.self) var appDelegate

    var body: some Scene {
        WindowGroup {
            // 网页从状态栏下面开始（和网页从主屏幕打开时一样，顶上不用让开状态栏），底下照旧铺到底。
            // 键盘弹出时不缩小网页（SwiftUI 默认会让开键盘，底部标签栏就被顶到键盘上面）：和 Safari 一样由网页自己滚
            CapacitorView()
                .ignoresSafeArea(.container, edges: .bottom)
                .ignoresSafeArea(.keyboard)
                .background(Color(uiColor: .tridentBackground).ignoresSafeArea())
                .onOpenURL { url in
                    SceneDelegateProxy.shared.handle(openURL: url)
                }
                .onContinueUserActivity(NSUserActivityTypeBrowsingWeb) { activity in
                    SceneDelegateProxy.shared.handle(userActivity: activity)
                }
        }
    }
}

extension UIColor {
    /// 网页的底色（web/src/theme.css 的 --mainbg），状态栏那一条也用它
    static let tridentBackground = UIColor { t in
        t.userInterfaceStyle == .dark
            ? UIColor(red: 0x1e / 255, green: 0x19 / 255, blue: 0x1a / 255, alpha: 1)
            : UIColor(red: 0xef / 255, green: 0xe8 / 255, blue: 0xe6 / 255, alpha: 1)
    }
}
