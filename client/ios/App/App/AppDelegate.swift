import UIKit

// SwiftUI bilerek kullanılmıyor: yeni Xcode, SwiftUI kullanan uygulamayı iOS 18'de gelen SwiftUICore'a zorunlu bağlar ve
// uygulama daha eski iPhone'larda açılışta kapanır (1.0'daki hata). Denetimi: scripts/check-ios-links.sh.
@main
class AppDelegate: UIResponder, UIApplicationDelegate {
    func application(
        _ application: UIApplication,
        configurationForConnecting connectingSceneSession: UISceneSession,
        options: UIScene.ConnectionOptions
    ) -> UISceneConfiguration {
        let configuration = UISceneConfiguration(name: nil, sessionRole: connectingSceneSession.role)
        configuration.delegateClass = SceneDelegate.self
        return configuration
    }
}
