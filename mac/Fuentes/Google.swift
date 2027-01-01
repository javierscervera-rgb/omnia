import AppKit
import AuthenticationServices
import CryptoKit
import Security

/// Entrada en Google desde el navegador del Mac (Google no permite hacerlo dentro de una app).
/// La llave para seguir conectado se guarda en el Llavero; la web solo recibe el acceso temporal, como siempre.
@MainActor
final class Google: NSObject, ASWebAuthenticationPresentationContextProviding {
    static let uno = Google()
    private var sesion: ASWebAuthenticationSession?

    struct Fallo: Error { let tipo: String; let mensaje: String }

    /// ID de cliente de Google de tipo «iOS» (no es secreto). Va en Info.plist.
    static var cliente: String {
        let v = Bundle.main.object(forInfoDictionaryKey: "ClienteGoogle") as? String ?? ""
        return v.hasSuffix(".apps.googleusercontent.com") ? v : ""
    }
    private static var esquema: String { cliente.split(separator: ".").reversed().joined(separator: ".") }
    private static var vuelta: String { esquema + ":/oauth2redirect" }

    /// Devuelve lo mismo que recibiría la web de Google: access_token, expires_in, scope y token_type.
    func acceso(cuenta: String, scope: String, correo: String, silencio: Bool) async throws -> [String: Any] {
        guard !Google.cliente.isEmpty else {
            throw Fallo(tipo: "sin_configurar", mensaje: "Falta dar de alta la app en Google para conectar Certificados con Drive y Gmail.")
        }
        if let llave = Llavero.leer(cuenta),
           let r = try? await pedir(["grant_type": "refresh_token", "refresh_token": llave]),
           Google.incluye(r["scope"] as? String ?? "", scope) {
            return limpio(r)
        }
        if silencio { throw Fallo(tipo: "interaction_required", mensaje: "Hay que volver a entrar en Google.") }
        let r = try await entrar(scope: scope, correo: correo)
        if let llave = r["refresh_token"] as? String { Llavero.guardar(llave, cuenta) }
        return limpio(r)
    }

    func salir(cuenta: String) {
        guard let llave = Llavero.leer(cuenta) else { return }
        Llavero.borrar(cuenta)
        var q = URLRequest(url: URL(string: "https://oauth2.googleapis.com/revoke")!)
        q.httpMethod = "POST"
        q.httpBody = Google.formulario(["token": llave])
        q.setValue("application/x-www-form-urlencoded", forHTTPHeaderField: "Content-Type")
        URLSession.shared.dataTask(with: q).resume()
    }

    private func limpio(_ r: [String: Any]) -> [String: Any] {
        r.filter { ["access_token", "expires_in", "scope", "token_type"].contains($0.key) }
    }

    nonisolated static func incluye(_ dados: String, _ pedidos: String) -> Bool {
        let d = Set(dados.split(separator: " "))
        return pedidos.split(separator: " ").allSatisfy { d.contains($0) || ["openid", "email", "profile"].contains(String($0)) }
    }

    private static func azar() -> String {
        var b = [UInt8](repeating: 0, count: 32)
        precondition(SecRandomCopyBytes(kSecRandomDefault, b.count, &b) == errSecSuccess)
        return base64url(Data(b))
    }
    private static func base64url(_ d: Data) -> String {
        d.base64EncodedString().replacingOccurrences(of: "+", with: "-").replacingOccurrences(of: "/", with: "_").replacingOccurrences(of: "=", with: "")
    }

    private func entrar(scope: String, correo: String) async throws -> [String: Any] {
        let secreto = Google.azar(), estado = Google.azar()
        var c = URLComponents(string: "https://accounts.google.com/o/oauth2/v2/auth")!
        c.queryItems = [
            .init(name: "client_id", value: Google.cliente), .init(name: "redirect_uri", value: Google.vuelta),
            .init(name: "response_type", value: "code"), .init(name: "scope", value: scope),
            .init(name: "include_granted_scopes", value: "true"), .init(name: "state", value: estado),
            .init(name: "code_challenge", value: Google.base64url(Data(SHA256.hash(data: Data(secreto.utf8))))),
            .init(name: "code_challenge_method", value: "S256"),
        ]
        c.queryItems?.append(correo.isEmpty ? .init(name: "prompt", value: "select_account") : .init(name: "login_hint", value: correo))
        let url: URL = try await withCheckedThrowingContinuation { k in
            let s = ASWebAuthenticationSession(url: c.url!, callbackURLScheme: Google.esquema) { u, e in
                if let u { k.resume(returning: u) } else {
                    let cancelado = (e as? ASWebAuthenticationSessionError)?.code == .canceledLogin
                    k.resume(throwing: Fallo(tipo: cancelado ? "popup_closed" : "fallo", mensaje: cancelado ? "Se canceló el acceso a Google." : "No se pudo abrir la entrada de Google."))
                }
            }
            s.presentationContextProvider = self
            sesion = s
            if !s.start() { k.resume(throwing: Fallo(tipo: "fallo", mensaje: "No se pudo abrir la entrada de Google.")) }
        }
        let v = Dictionary((URLComponents(url: url, resolvingAgainstBaseURL: false)?.queryItems ?? []).map { ($0.name, $0.value ?? "") }, uniquingKeysWith: { a, _ in a })
        guard v["state"] == estado, let codigo = v["code"] else { throw Fallo(tipo: v["error"] ?? "fallo", mensaje: "Google no dio permiso.") }
        return try await pedir(["grant_type": "authorization_code", "code": codigo, "code_verifier": secreto, "redirect_uri": Google.vuelta])
    }

    private static func formulario(_ v: [String: String]) -> Data {
        var ok = CharacterSet.alphanumerics
        ok.insert(charactersIn: "-._~")
        return Data(v.map { "\($0.key)=\($0.value.addingPercentEncoding(withAllowedCharacters: ok)!)" }.joined(separator: "&").utf8)
    }

    private func pedir(_ v: [String: String]) async throws -> [String: Any] {
        var q = URLRequest(url: URL(string: "https://oauth2.googleapis.com/token")!)
        q.httpMethod = "POST"
        q.setValue("application/x-www-form-urlencoded", forHTTPHeaderField: "Content-Type")
        q.httpBody = Google.formulario(v.merging(["client_id": Google.cliente]) { a, _ in a })
        let (datos, r) = try await URLSession.shared.data(for: q)
        guard (r as? HTTPURLResponse)?.statusCode == 200, let j = try JSONSerialization.jsonObject(with: datos) as? [String: Any] else {
            throw Fallo(tipo: "fallo", mensaje: "Google no aceptó la entrada.")
        }
        return j
    }

    func presentationAnchor(for session: ASWebAuthenticationSession) -> ASPresentationAnchor { NSApp.keyWindow ?? NSApp.windows.first ?? NSWindow() }
}

enum Llavero {
    private static func base(_ c: String) -> [CFString: Any] {
        [kSecClass: kSecClassGenericPassword, kSecAttrService: "OMNIA · Google", kSecAttrAccount: c]
    }
    static func leer(_ c: String) -> String? {
        var q = base(c); q[kSecReturnData] = true
        var r: CFTypeRef?
        guard SecItemCopyMatching(q as CFDictionary, &r) == errSecSuccess, let d = r as? Data else { return nil }
        return String(data: d, encoding: .utf8)
    }
    static func guardar(_ v: String, _ c: String) {
        borrar(c)
        var q = base(c); q[kSecValueData] = Data(v.utf8)
        SecItemAdd(q as CFDictionary, nil)
    }
    static func borrar(_ c: String) { SecItemDelete(base(c) as CFDictionary) }
}
