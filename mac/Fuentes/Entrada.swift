import AppKit
import CryptoKit
import SwiftUI
import WebKit

/// Entrada en Promultis desde el navegador del Mac, donde sí funciona el botón de Google. Es el mismo camino que usa
/// «cloudflared access login»: la app pide la entrada con una llave de un solo uso, se entra en el navegador, y
/// Cloudflare deja la sesión cifrada para esa llave. Vale lo mismo que entrar en la web: mismos permisos y duración.
@MainActor
final class Entrada: ObservableObject {
    @Published private(set) var esperando = false
    @Published private(set) var fallo: String?
    /// La persona prefiere la página de Cloudflare (código por correo, GitHub).
    @Published var otraForma = false
    private var tarea: Task<Void, Never>?
    private let app: URL
    private let hecho: (HTTPCookie) -> Void

    init(app: URL, hecho: @escaping (HTTPCookie) -> Void) { self.app = app; self.hecho = hecho }

    struct Fallo: Error { let mensaje: String }

    func cancelar() { tarea?.cancel(); tarea = nil; esperando = false }

    func empezar() {
        cancelar()
        fallo = nil
        otraForma = false
        esperando = true
        tarea = Task {
            do {
                let llave = Curve25519.KeyAgreement.PrivateKey()
                let u = Entrada.direccion(app: app, aud: try await Entrada.identificador(app), publica: Entrada.texto(llave.publicKey))
                try Task.checkCancellation()
                guard NSWorkspace.shared.open(u) else { throw Fallo(mensaje: "No se pudo abrir el navegador.") }
                let galleta = try await Entrada.recoger(llave, app: app)
                try Task.checkCancellation()
                esperando = false
                hecho(galleta)
            } catch {
                guard !Task.isCancelled else { return }
                esperando = false
                fallo = (error as? Fallo)?.mensaje ?? "No hay conexión con Cloudflare. Vuelve a intentarlo."
            }
        }
    }

    // MARK: El camino de Cloudflare

    /// Base64 de direcciones, con relleno, como lo espera Cloudflare.
    nonisolated static func texto(_ k: Curve25519.KeyAgreement.PublicKey) -> String {
        k.rawRepresentation.base64EncodedString().replacingOccurrences(of: "+", with: "-").replacingOccurrences(of: "/", with: "_")
    }

    nonisolated static func direccion(app: URL, aud: String, publica: String) -> URL {
        var c = URLComponents(url: app, resolvingAgainstBaseURL: false)!
        let base = [URLQueryItem(name: "aud", value: aud), URLQueryItem(name: "token", value: publica)]
        c.path = ""
        c.queryItems = base
        let vuelta = c.url!.absoluteString
        c.path = "/cdn-cgi/access/cli"
        c.queryItems = base + [.init(name: "redirect_url", value: vuelta), .init(name: "send_org_token", value: "true"), .init(name: "edge_token_transfer", value: "true")]
        return c.url!
    }

    private final class SinSaltar: NSObject, URLSessionTaskDelegate {
        func urlSession(_ s: URLSession, task: URLSessionTask, willPerformHTTPRedirection r: HTTPURLResponse, newRequest q: URLRequest, completionHandler: @escaping (URLRequest?) -> Void) { completionHandler(nil) }
    }

    /// El identificador de la aplicación en Cloudflare Access, que la propia web anuncia a quien no ha entrado.
    private nonisolated static func identificador(_ app: URL) async throws -> String {
        var q = URLRequest(url: app, cachePolicy: .reloadIgnoringLocalCacheData, timeoutInterval: 15)
        q.httpMethod = "HEAD"
        q.setValue("true", forHTTPHeaderField: "cf-access-metadata-request")
        let (_, r) = try await sesion.data(for: q, delegate: SinSaltar())
        let h = r as? HTTPURLResponse
        if let j = h?.value(forHTTPHeaderField: "cf-access-metadata"), let aud = datos(j)?["aud"] as? String, !aud.isEmpty { return aud }
        if let l = h?.value(forHTTPHeaderField: "Location"), let u = URL(string: l), u.host?.hasSuffix(".cloudflareaccess.com") == true,
           let kid = URLComponents(url: u, resolvingAgainstBaseURL: false)?.queryItems?.first(where: { $0.name == "kid" })?.value { return kid }
        throw Fallo(mensaje: "Promultis no ha contestado como se esperaba. Vuelve a intentarlo.")
    }

    /// Sin galletas ni caché: nada de la entrada queda en disco.
    private nonisolated static let sesion: URLSession = {
        let c = URLSessionConfiguration.ephemeral
        c.timeoutIntervalForRequest = 70
        return URLSession(configuration: c)
    }()

    private nonisolated static func recoger(_ llave: Curve25519.KeyAgreement.PrivateKey, app: URL) async throws -> HTTPCookie {
        let u = URL(string: "https://login.cloudflareaccess.org/transfer/" + texto(llave.publicKey))!
        let limite = Date().addingTimeInterval(600)
        while Date() < limite {
            try Task.checkCancellation()
            // Cloudflare deja la petición esperando; si la corta, se vuelve a preguntar.
            if let (d, r) = try? await sesion.data(from: u), let h = r as? HTTPURLResponse, h.statusCode == 200, !d.isEmpty {
                guard let publica = h.value(forHTTPHeaderField: "service-public-key"), let c = galleta(d, de: publica, para: llave, app: app) else {
                    throw Fallo(mensaje: "La respuesta de Cloudflare no es válida. Vuelve a intentarlo.")
                }
                return c
            }
            try await Task.sleep(nanoseconds: 1_500_000_000)
        }
        throw Fallo(mensaje: "Se acabó el tiempo para entrar. Vuelve a intentarlo.")
    }

    /// Abre la respuesta cifrada y la convierte en la sesión de la web, solo para la dirección de Promultis.
    nonisolated static func galleta(_ d: Data, de publica: String, para llave: Curve25519.KeyAgreement.PrivateKey, app: URL) -> HTTPCookie? {
        guard let cifrado = Data(base64Encoded: d, options: .ignoreUnknownCharacters), let claro = Caja.abrir(cifrado, de: publica, para: llave),
              let j = try? JSONSerialization.jsonObject(with: claro) as? [String: Any], let t = j["app_token"] as? String,
              t.range(of: #"^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$"#, options: .regularExpression) != nil,
              let fin = datos(t)?["exp"] as? Double, fin > Date().timeIntervalSince1970 else { return nil }
        let dura = Int(fin - Date().timeIntervalSince1970)
        return HTTPCookie.cookies(withResponseHeaderFields: ["Set-Cookie": "CF_Authorization=\(t); Path=/; Max-Age=\(dura); Secure; HttpOnly"], for: app).first
    }

    /// Contenido de un token firmado (JWT). Quien lo comprueba es Cloudflare.
    private nonisolated static func datos(_ jwt: String) -> [String: Any]? {
        let p = jwt.split(separator: ".")
        guard p.count == 3, let d = base64(String(p[1])) else { return nil }
        return try? JSONSerialization.jsonObject(with: d) as? [String: Any]
    }
    fileprivate nonisolated static func base64(_ t: String) -> Data? {
        var s = t.replacingOccurrences(of: "-", with: "+").replacingOccurrences(of: "_", with: "/").replacingOccurrences(of: "=", with: "")
        while s.count % 4 != 0 { s += "=" }
        return Data(base64Encoded: s)
    }
}

/// Abre un mensaje cerrado con NaCl «box» (Curve25519, XSalsa20 y Poly1305), que es lo que usa Cloudflare y CryptoKit no trae.
/// El mensaje lleva delante sus 24 bytes de «nonce».
enum Caja {
    static func abrir(_ d: Data, de publica: String, para llave: Curve25519.KeyAgreement.PrivateKey) -> Data? {
        let b = [UInt8](d)
        guard b.count >= 40, let p = Entrada.base64(publica), let k = try? Curve25519.KeyAgreement.PublicKey(rawRepresentation: p),
              let s = try? llave.sharedSecretFromKeyAgreement(with: k) else { return nil }
        let nonce = Array(b[0..<24]), sello = Array(b[24..<40]), cifrado = Array(b[40...])
        let comun = s.withUnsafeBytes { [UInt8]($0) }
        let clave = nucleo(nucleo(comun, [UInt8](repeating: 0, count: 16), corto: true), Array(nonce[0..<16]), corto: true)
        var flujo: [UInt8] = []
        var n: UInt64 = 0
        while flujo.count < cifrado.count + 32 {
            flujo += nucleo(clave, Array(nonce[16..<24]) + bytes(n, 8), corto: false)
            n += 1
        }
        let calculado = poly(cifrado, Array(flujo[0..<32]))
        var distinto: UInt8 = 0
        for i in 0..<16 { distinto |= sello[i] ^ calculado[i] }
        guard distinto == 0 else { return nil }
        return Data(cifrado.indices.map { cifrado[$0] ^ flujo[$0 + 32] })
    }

    private static func bytes(_ v: UInt64, _ n: Int) -> [UInt8] {
        var r: [UInt8] = []
        for i in 0..<n { r.append(UInt8(truncatingIfNeeded: v >> UInt64(8 * i))) }
        return r
    }

    /// Salsa20, y HSalsa20 si es corto.
    private static func nucleo(_ k: [UInt8], _ n: [UInt8], corto: Bool) -> [UInt8] {
        func palabras(_ b: [UInt8]) -> [UInt32] {
            var p = [UInt32](repeating: 0, count: b.count / 4)
            for (i, v) in b.enumerated() { p[i / 4] |= UInt32(v) << UInt32(8 * (i % 4)) }
            return p
        }
        let s = palabras(Array("expand 32-byte k".utf8)), c = palabras(k), m = palabras(n)
        let inicio: [UInt32] = [s[0], c[0], c[1], c[2], c[3], s[1], m[0], m[1], m[2], m[3], s[2], c[4], c[5], c[6], c[7], s[3]]
        var x = inicio
        func gira(_ v: UInt32, _ r: UInt32) -> UInt32 { v << r | v >> (32 - r) }
        let cuartos = [(0, 4, 8, 12), (5, 9, 13, 1), (10, 14, 2, 6), (15, 3, 7, 11), (0, 1, 2, 3), (5, 6, 7, 4), (10, 11, 8, 9), (15, 12, 13, 14)]
        for _ in 0..<10 {
            for (a, b, c, d) in cuartos {
                x[b] ^= gira(x[a] &+ x[d], 7)
                x[c] ^= gira(x[b] &+ x[a], 9)
                x[d] ^= gira(x[c] &+ x[b], 13)
                x[a] ^= gira(x[d] &+ x[c], 18)
            }
        }
        let r: [UInt32] = corto ? [x[0], x[5], x[10], x[15], x[6], x[7], x[8], x[9]] : zip(x, inicio).map { $0 &+ $1 }
        return r.flatMap { bytes(UInt64($0), 4) }
    }

    /// Poly1305, al estilo de TweetNaCl.
    private static func poly(_ m: [UInt8], _ k: [UInt8]) -> [UInt8] {
        func suma(_ h: inout [UInt32], _ c: [UInt32]) {
            var u: UInt32 = 0
            for j in 0..<17 { u += h[j] + c[j]; h[j] = u & 255; u >>= 8 }
        }
        var r: [UInt32] = k[0..<16].map { UInt32($0) }
        r.append(0)
        for i in [3, 7, 11, 15] { r[i] &= 15 }
        for i in [4, 8, 12] { r[i] &= 252 }
        var h = [UInt32](repeating: 0, count: 17)
        var i = 0
        while i < m.count {
            var t: [UInt32] = m[i..<min(i + 16, m.count)].map { UInt32($0) }
            t.append(1)
            while t.count < 17 { t.append(0) }
            suma(&h, t)
            i += 16
            var x = [UInt32](repeating: 0, count: 17)
            for a in 0..<17 { for b in 0..<17 {
                let f: UInt32 = b <= a ? r[a - b] : 320 * r[a + 17 - b]
                x[a] += h[b] * f
            } }
            h = x
            var u: UInt32 = 0
            for j in 0..<16 { u += h[j]; h[j] = u & 255; u >>= 8 }
            u += h[16]; h[16] = u & 3
            u = 5 * (u >> 2)
            for j in 0..<16 { u += h[j]; h[j] = u & 255; u >>= 8 }
            h[16] += u
        }
        let g = h
        var menosP = [UInt32](repeating: 0, count: 17)
        menosP[0] = 5; menosP[16] = 252
        suma(&h, menosP)
        let s: UInt32 = h[16] >> 7 == 0 ? 0 : .max
        for j in 0..<17 { h[j] ^= s & (g[j] ^ h[j]) }
        var fin: [UInt32] = k[16..<32].map { UInt32($0) }
        fin.append(0)
        suma(&h, fin)
        return h[0..<16].map { UInt8(truncatingIfNeeded: $0) }
    }
}

/// Lo que se ve en la ventana de Promultis mientras no se ha entrado.
struct PortadaEntrada: View {
    @ObservedObject var e: Entrada
    var body: some View {
        VStack(spacing: 14) {
            Text("Entrar en Promultis").font(.system(size: 24, weight: .bold)).accessibilityAddTraits(.isHeader)
            if e.esperando {
                ProgressView().controlSize(.small)
                Text("Elige tu cuenta en el navegador. Cuando termines, Promultis se abrirá aquí solo.")
                boton("Volver a abrir el navegador", fuerte: false) { e.empezar() }
                boton("Cancelar", fuerte: false) { e.cancelar() }
            } else {
                Text(e.fallo ?? "Se abre el navegador para elegir tu cuenta de Google y después vuelves aquí.")
                boton("Entrar con Google", fuerte: true) { e.empezar() }
                boton("Entrar de otra forma", fuerte: false) { e.otraForma = true }
            }
        }
        .font(.system(size: 15))
        .multilineTextAlignment(.center)
        .foregroundColor(.white)
        .frame(maxWidth: 380)
        .padding(20)
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .background(Color(red: 0.08, green: 0.055, blue: 0.19).opacity(0.45))
    }
    private func boton(_ t: String, fuerte: Bool, _ a: @escaping () -> Void) -> some View {
        Button(action: a) {
            Text(t).font(.system(size: 15, weight: .semibold)).padding(.horizontal, 20).frame(minHeight: 38)
                .foregroundColor(fuerte ? Color(red: 0.16, green: 0.10, blue: 0.27) : .white)
                .background(Capsule().fill(fuerte ? Color(red: 1, green: 0.81, blue: 0.60) : .white.opacity(0.12)))
                .overlay(Capsule().strokeBorder(.white.opacity(fuerte ? 0 : 0.35), lineWidth: 1))
                .contentShape(Capsule())
        }.buttonStyle(.plain)
    }
}
