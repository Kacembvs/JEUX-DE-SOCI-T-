import UIKit
import WebKit

@main
final class AppDelegate: UIResponder, UIApplicationDelegate {
    func application(_ app: UIApplication, didFinishLaunchingWithOptions options: [UIApplication.LaunchOptionsKey: Any]?) -> Bool {
        app.isIdleTimerDisabled = true // l'écran reste allumé pendant la partie
        return true
    }
}

final class SceneDelegate: UIResponder, UIWindowSceneDelegate {
    var window: UIWindow?
    func scene(_ scene: UIScene, willConnectTo session: UISceneSession, options: UIScene.ConnectionOptions) {
        guard let scene = scene as? UIWindowScene else { return }
        let w = UIWindow(windowScene: scene)
        w.rootViewController = GameController()
        w.makeKeyAndVisible()
        window = w
    }
}

/// Affiche le jeu embarqué dans l'application (dossier web/). Aucun site n'est ouvert.
final class GameController: UIViewController, WKScriptMessageHandler, WKNavigationDelegate, WKUIDelegate {
    private let table = UIColor(red: 0x14 / 255, green: 0x3b / 255, blue: 0x41 / 255, alpha: 1)
    private var web: WKWebView!
    override var preferredStatusBarStyle: UIStatusBarStyle { .lightContent }

    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = table
        let conf = WKWebViewConfiguration()
        conf.setURLSchemeHandler(GameFiles(), forURLScheme: "kolonn")
        conf.allowsInlineMediaPlayback = true
        conf.mediaTypesRequiringUserActionForPlayback = []
        conf.userContentController.add(self, name: "share")
        web = WKWebView(frame: view.bounds, configuration: conf)
        web.autoresizingMask = [.flexibleWidth, .flexibleHeight]
        web.isOpaque = false
        web.backgroundColor = table
        web.scrollView.backgroundColor = table
        web.scrollView.contentInsetAdjustmentBehavior = .never
        web.scrollView.bounces = false
        web.navigationDelegate = self
        web.uiDelegate = self
        view.addSubview(web)
        start()
        #if DEBUG
        diagnose()
        #endif
    }

    // Le jeu embarqué peut utiliser le micro ; iOS demande quand même son accord au joueur la première fois.
    func webView(_ webView: WKWebView, requestMediaCapturePermissionFor origin: WKSecurityOrigin, initiatedByFrame frame: WKFrameInfo,
                 type: WKMediaCaptureType, decisionHandler: @escaping (WKPermissionDecision) -> Void) {
        decisionHandler(type == .microphone && origin.protocol == "kolonn" ? .grant : .deny)
    }

    #if DEBUG
    // Pour la construction sur GitHub : note ce que le moteur web de l'iPhone sait faire.
    private func diagnose(_ tries: Int = 0) {
        DispatchQueue.main.asyncAfter(deadline: .now() + 5) {
            let js = "let r={adresse:location.href,etat:document.readyState,securise:isSecureContext,ecran:!!document.querySelector('.screen'),appel:typeof RTCPeerConnection,micro:!!(navigator.mediaDevices&&navigator.mediaDevices.getUserMedia),vocal:typeof MediaRecorder,formats:typeof MediaRecorder==='undefined'?[]:['audio/webm;codecs=opus','audio/mp4'].filter(t=>MediaRecorder.isTypeSupported(t))};try{r.chiffrement=await Talk.selfTest()}catch(e){r.chiffrement=String(e)};return JSON.stringify(r)"
            self.web.callAsyncJavaScript(js, arguments: [:], in: nil, in: .page) { result in
                let text: String
                switch result { case .success(let v): text = "\(v)"; case .failure(let e): text = "erreur \(e)" }
                let dir = FileManager.default.urls(for: .documentDirectory, in: .userDomainMask)[0]
                try? text.write(to: dir.appendingPathComponent("diag.txt"), atomically: true, encoding: .utf8)
                if !text.contains("\"ecran\":true"), tries < 25 { self.diagnose(tries + 1) }
            }
        }
    }
    #endif

    private func start() { web.load(URLRequest(url: URL(string: "kolonn://app/index.html")!)) }

    // iOS a vidé la mémoire du jeu en arrière-plan : on recharge, « Reprendre la partie » est proposé.
    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) { start() }

    func userContentController(_ c: WKUserContentController, didReceive message: WKScriptMessage) {
        guard let text = message.body as? String else { return }
        let sheet = UIActivityViewController(activityItems: [text], applicationActivities: nil)
        sheet.popoverPresentationController?.sourceView = view
        sheet.popoverPresentationController?.sourceRect = CGRect(x: view.bounds.midX, y: view.bounds.midY, width: 1, height: 1)
        present(sheet, animated: true)
    }
}

final class GameFiles: NSObject, WKURLSchemeHandler {
    private let types = ["html": "text/html", "js": "text/javascript", "css": "text/css", "ttf": "font/ttf"]

    func webView(_ webView: WKWebView, start task: WKURLSchemeTask) {
        guard let url = task.request.url, let root = Bundle.main.resourceURL?.appendingPathComponent("web"),
              let type = types[url.pathExtension],
              let data = try? Data(contentsOf: root.appendingPathComponent(url.path)),
              let reply = HTTPURLResponse(url: url, statusCode: 200, httpVersion: "HTTP/1.1",
                                          headerFields: ["Content-Type": type + "; charset=utf-8", "Content-Length": String(data.count)])
        else { task.didFailWithError(URLError(.fileDoesNotExist)); return }
        task.didReceive(reply)
        task.didReceive(data)
        task.didFinish()
    }
    func webView(_ webView: WKWebView, stop task: WKURLSchemeTask) {}
}
