import SwiftUI
import Capacitor

public struct CapacitorView: UIViewControllerRepresentable {
    public func makeUIViewController(context: Context) -> CAPBridgeViewController {
        TridentViewController()
    }

    public func updateUIViewController(_ vc: CAPBridgeViewController, context: Context) {}
}


/// 网页是多页面的（web/ 的四个 index.html，主网站几个网址也各有一份），
/// Capacitor 默认把没有扩展名的路径都给根目录的 index.html，这里改成先找这个目录自己的 index.html，
/// 比如 /grimoire/ → grimoire/index.html、/library/ → library/index.html、/privacy → privacy.html
struct TridentRouter: Router {
    var basePath: String = ""

    func route(for path: String) -> String {
        let fm = FileManager.default
        let url = URL(fileURLWithPath: path)
        if !url.pathExtension.isEmpty { return basePath + path }
        let dir = path.hasSuffix("/") ? path : path + "/"
        // 只认 www 里面的文件，路径里有 .. 的不往外找
        if !path.contains("..") {
            let page = basePath + dir + "index.html"
            if fm.fileExists(atPath: page) { return page }
            let html = basePath + (path.hasSuffix("/") ? String(path.dropLast()) : path) + ".html"
            if path != "/" && fm.fileExists(atPath: html) { return html }
        }
        return basePath + "/index.html"
    }
}

/// App 用的 Capacitor 页面：换上面的路由
class TridentViewController: CAPBridgeViewController {
    override func router() -> Router { TridentRouter() }
}
