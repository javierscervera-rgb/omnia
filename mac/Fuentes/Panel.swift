import AppKit
import Combine
import PDFKit
import SwiftUI
import WebKit

/// Ventana sin marco del sistema que puede escribir y redimensionarse.
class VentanaLibre: NSWindow {
    override var canBecomeKey: Bool { true }
    override var canBecomeMain: Bool { true }

    convenience init(marco: NSRect, redimensionable: Bool) {
        self.init(contentRect: marco, styleMask: redimensionable ? [.borderless, .resizable, .miniaturizable] : [.borderless], backing: .buffered, defer: false)
        isOpaque = false
        backgroundColor = .clear
        hasShadow = true
        isReleasedWhenClosed = false
        animationBehavior = .none
        collectionBehavior = [.fullScreenAuxiliary]
    }
}

/// Barra del título: se arrastra, y con doble clic se minimiza.
final class Asa: NSView {
    var doble: () -> Void = {}
    override var mouseDownCanMoveWindow: Bool { false }
    override func acceptsFirstMouse(for event: NSEvent?) -> Bool { true }
    override func mouseDown(with e: NSEvent) {
        if e.clickCount == 2 { doble() } else { window?.performDrag(with: e) }
    }
}

/// Una ventana de cristal con una de las webs dentro. La web es la de verdad: mismos datos, misma entrada y mismas funciones.
@MainActor
final class Panel: NSObject, NSWindowDelegate, WKNavigationDelegate, WKUIDelegate, WKScriptMessageHandler, WKDownloadDelegate {
    static let altoTitulo: CGFloat = 46
    static let radio: CGFloat = 26

    let ventana: VentanaLibre
    let web: WKWebView
    let datos: Ventana
    private let cristal = Cristal(radio: Panel.radio)
    private let cuerpo = NSView()
    private weak var asa: NSView?
    private let titulo = NSTextField(labelWithString: "")
    private var botones: [NSButton] = []
    private(set) var minimizada = false
    private var animando = false
    private var imagen: CGImage?
    private(set) var ampliada = false
    private var antesDeAmpliar: NSRect?
    private(set) var faltaClave = false
    private var descargas: [ObjectIdentifier: URL] = [:]
    /// Ventanas que abren las propias webs (por ejemplo, la de la Vicaría).
    private var hijas: [Panel] = []
    private weak var madre: Panel?
    /// Solo en Promultis: entrar desde el navegador del Mac.
    private(set) var entrada: Entrada?
    private(set) var portada: NSView?
    private var cambios: AnyCancellable?
    var oyente: ((String, [String: Any]) -> Void)?

    init(_ v: Ventana, marco: NSRect, configuracion: WKWebViewConfiguration? = nil, madre: Panel? = nil) {
        datos = v
        self.madre = madre
        ventana = VentanaLibre(marco: marco, redimensionable: true)
        let c = configuracion ?? Panel.configuracion()
        // La configuración de una ventana hija comparte mensajes con la de su madre: cada una usa la suya.
        c.userContentController = Panel.guiones()
        web = WKWebView(frame: .zero, configuration: c)
        super.init()
        c.userContentController.add(Debil(self), name: "omnia")
        Panel.bloquearGoogle(en: c.userContentController)
        montar()
        if v.id == "promultis", madre == nil {
            let e = Entrada(app: v.url) { [weak self] in self?.entro($0) }
            entrada = e
            cambios = e.$otraForma.dropFirst().sink { [weak self] si in self?.verPortada(!si && self?.pideEntrada(self?.web.url) == true) }
        }
        if configuracion == nil { inicio() }
    }

    // MARK: Montaje

    private static func configuracion() -> WKWebViewConfiguration {
        let c = WKWebViewConfiguration()
        c.websiteDataStore = .default()
        c.applicationNameForUserAgent = "OmniaMac/1.0"
        c.mediaTypesRequiringUserActionForPlayback = []
        c.preferences.javaScriptCanOpenWindowsAutomatically = true
        return c
    }

    static func recurso(_ nombre: String, _ ext: String) -> String {
        guard let u = Bundle.main.url(forResource: nombre, withExtension: ext), let t = try? String(contentsOf: u, encoding: .utf8) else {
            fatalError("Falta \(nombre).\(ext) en la app")
        }
        return t
    }

    private static func guiones() -> WKUserContentController {
        let u = WKUserContentController()
        // Primero las rutas más largas: /misas/ antes que /.
        let sitios: [[String: Any]] = Ventana.todas.sorted { $0.url.path.count > $1.url.path.count }.map { v in
            ["origen": v.url.origen, "ruta": v.id == "misas" ? v.url.path + "/" : "/", "css": v.css.map { recurso($0, "css") } ?? "",
             "clave": v.id == "misas" || v.id == "camaras", "google": v.id == "certificados"]
        }
        let ajustes: [String: Any] = ["sitios": sitios, "comun": recurso("comun", "css"), "entrada": recurso("omnia", "css")]
        let json = String(data: try! JSONSerialization.data(withJSONObject: ajustes), encoding: .utf8)!
        let js = recurso("puente", "js").replacingOccurrences(of: "const A = AJUSTES;", with: "const A = \(json);")
        u.addUserScript(WKUserScript(source: js, injectionTime: .atDocumentStart, forMainFrameOnly: true))
        return u
    }

    /// La entrada de Google para navegadores no funciona dentro de una app: se usa la de Google.swift.
    private static func bloquearGoogle(en u: WKUserContentController) {
        let regla = #"[{"trigger":{"url-filter":"^https://accounts\\.google\\.com/gsi/"},"action":{"type":"block"}}]"#
        WKContentRuleListStore.default().compileContentRuleList(forIdentifier: "google", encodedContentRuleList: regla) { l, _ in if let l { u.add(l) } }
    }

    private func montar() {
        web.navigationDelegate = self
        web.uiDelegate = self
        web.allowsBackForwardNavigationGestures = datos.lienzo == nil
        if datos.css != nil { web.setValue(false, forKey: "drawsBackground") }
        if #available(macOS 13.3, *) { web.isInspectable = false }

        ventana.delegate = self
        ventana.title = datos.titulo
        ventana.minSize = NSSize(width: datos.lienzo == nil ? 380 : 200, height: 220)
        let raiz = NSView(frame: NSRect(origin: .zero, size: ventana.frame.size))
        ventana.contentView = raiz
        cristal.frame = raiz.bounds
        cristal.autoresizingMask = [.width, .height]
        raiz.addSubview(cristal)

        let asa = Asa(frame: NSRect(x: 0, y: raiz.bounds.height - Panel.altoTitulo, width: raiz.bounds.width, height: Panel.altoTitulo))
        asa.autoresizingMask = [.width, .minYMargin]
        asa.doble = { [weak self] in self?.minimizar(true) }
        raiz.addSubview(asa)
        self.asa = asa

        cuerpo.wantsLayer = true
        cuerpo.layer?.cornerRadius = Panel.radio - 6
        cuerpo.layer?.cornerCurve = .continuous
        cuerpo.layer?.masksToBounds = true
        cuerpo.frame = NSRect(x: 6, y: 6, width: raiz.bounds.width - 12, height: raiz.bounds.height - Panel.altoTitulo - 6)
        cuerpo.autoresizingMask = [.width, .height]
        raiz.addSubview(cuerpo)
        web.frame = cuerpo.bounds
        web.autoresizingMask = [.width, .height]
        cuerpo.addSubview(web)

        titulo.stringValue = datos.titulo
        titulo.font = .systemFont(ofSize: 15, weight: .semibold)
        titulo.lineBreakMode = .byTruncatingTail
        var acciones: [(String, String, Selector)] = datos.id != "misas" ? [] : [
            ("textformat.size.smaller", "Letra más pequeña", #selector(reducirLetra)),
            ("textformat.size.larger", "Letra más grande", #selector(aumentarLetra)),
        ]
        if datos.id == "kiosco" || datos.id == "pantalla" { acciones.append(("square.and.pencil", "Editar en Claude", #selector(editarEnClaude))) }
        acciones += [
            ("arrow.clockwise", "Volver al inicio y recargar", #selector(recargar)),
            ("arrow.up.left.and.arrow.down.right", "Ampliar o reducir", #selector(alternarAmpliada)),
        ]
        acciones.append(madre == nil ? ("minus", "Minimizar en la barra", #selector(pulsarMinimizar)) : ("xmark", "Cerrar", #selector(cerrar)))
        botones = acciones.map { simbolo, texto, sel in
            let b = NSButton(image: NSImage(systemSymbolName: simbolo, accessibilityDescription: texto)!, target: self, action: sel)
            b.isBordered = false
            b.toolTip = texto
            b.setAccessibilityLabel("\(texto): \(datos.titulo)")
            b.widthAnchor.constraint(equalToConstant: 30).isActive = true
            b.heightAnchor.constraint(equalToConstant: 30).isActive = true
            return b
        }
        if datos.id == "misas" { ponerLetra(Memoria.letra) }
        let fila = NSStackView(views: [titulo] + botones)
        fila.orientation = .horizontal
        fila.spacing = 4
        fila.setHuggingPriority(.defaultLow, for: .horizontal)
        titulo.setContentHuggingPriority(.defaultLow, for: .horizontal)
        titulo.setContentCompressionResistancePriority(.defaultLow, for: .horizontal)
        fila.translatesAutoresizingMaskIntoConstraints = false
        asa.addSubview(fila)
        NSLayoutConstraint.activate([
            fila.leadingAnchor.constraint(equalTo: asa.leadingAnchor, constant: 20),
            fila.trailingAnchor.constraint(equalTo: asa.trailingAnchor, constant: -12),
            fila.centerYAnchor.constraint(equalTo: asa.centerYAnchor),
        ])
        poner(claro: false)
        ajustarLienzo()
        subirNivel()
    }

    func subirNivel() { ventana.level = Memoria.encima ? .floating : .normal }

    private func poner(claro: Bool) {
        cristal.poner(claro: claro)
        let color = claro ? NSColor(srgbRed: 0.12, green: 0.09, blue: 0.22, alpha: 1) : .white
        titulo.textColor = color
        for b in botones { b.contentTintColor = color }
    }

    private func ajustarLienzo() {
        guard let l = datos.lienzo, cuerpo.bounds.width > 20 else { return }
        web.pageZoom = cuerpo.bounds.width / l.width
    }

    // MARK: Tamaño de la letra (Misas)

    static let letras = 0.7...1.4
    @objc func reducirLetra() { ponerLetra(Memoria.letra - 0.05) }
    @objc func aumentarLetra() { ponerLetra(Memoria.letra + 0.05) }
    private func ponerLetra(_ v: Double) {
        let n = min(Panel.letras.upperBound, max(Panel.letras.lowerBound, (v * 20).rounded() / 20))
        Memoria.letra = n
        web.pageZoom = n
        botones[0].isEnabled = n > Panel.letras.lowerBound
        botones[1].isEnabled = n < Panel.letras.upperBound
    }

    // MARK: Editar en Claude (Kiosco y Pantalla)

    /// Los enlaces están en la portada de Omnia: si cambian allí, cambian aquí. No se escriben en este código, que es público.
    @objc func editarEnClaude() {
        Task {
            if let u = await enlaceClaude() { NSWorkspace.shared.open(u) } else {
                aviso(App.uno.paneles.contains { $0.faltaClave } ? "Entra antes en Omnia con la contraseña, en la ventana de Cámaras o de Misas." : "No se ha podido leer el enlace de Claude en Omnia. Vuelve a intentarlo.")
            }
        }
    }
    func enlaceClaude() async -> URL? {
        // La ventana de Cámaras tiene cargada la portada de Omnia, con la sesión abierta.
        guard let omnia = App.uno.paneles.first(where: { $0.datos.id == "camaras" }) else { return nil }
        let js = """
            const caja = [...document.querySelectorAll('#vistas .vista')].find((c) => c.querySelector('h3').textContent.toLowerCase().startsWith(cual));
            const puesto = caja?.querySelector('a.editar')?.getAttribute('href');
            if (puesto) return puesto;
            const r = await fetch('/api/enlaces');
            return r.ok ? (await r.json())[cual] || null : null;
            """
        let r = try? await omnia.web.callAsyncJavaScript(js, arguments: ["cual": datos.id], contentWorld: .page)
        guard let t = r as? String, let u = URL(string: t), u.scheme == "https", u.host == "claude.ai" else { return nil }
        return u
    }

    // MARK: Minimizar, ampliar y colocar

    func inicio() { entrada?.otraForma = false; web.load(URLRequest(url: datos.url)) }
    @objc func recargar() { madre == nil ? inicio() : { _ = web.reload() }() }
    @objc private func pulsarMinimizar() { minimizar(true) }
    @objc private func cerrar() { ventana.close() }

    /// La ventana se guarda en su botón de la barra, o sale de él.
    func minimizar(_ si: Bool, animado: Bool = true) {
        guard si != minimizada, madre == nil, !animando else { return }
        // Con un aviso abierto no se esconde: el aviso se quedaría sin contestar.
        if si, ventana.attachedSheet != nil { NSSound.beep(); return }
        minimizada = si
        Memoria.guardar(minimizada: si, datos.id)
        NotificationCenter.default.post(name: .cambio, object: nil)
        guard animado, !App.quieto, let boton = App.uno.boton(datos.id) else {
            if si { ventana.orderOut(nil) } else { ventana.makeKeyAndOrderFront(nil) }
            return
        }
        animando = true
        let marco = ventana.frame
        if si {
            Task {
                imagen = await retrato()
                guard let imagen else { ventana.orderOut(nil); animando = false; return }
                Genio.animar(imagen, ventana: marco, boton: boton, salir: false, nivel: ventana.level) { [weak self] in self?.animando = false }
                ventana.orderOut(nil)
            }
        } else if let imagen {
            Genio.animar(imagen, ventana: marco, boton: boton, salir: true, nivel: ventana.level) { [weak self] in
                self?.ventana.makeKeyAndOrderFront(nil)
                self?.animando = false
                self?.imagen = nil
            }
        } else {
            ventana.makeKeyAndOrderFront(nil)
            animando = false
        }
    }

    /// Imagen de la ventana para el efecto. Se hace dentro de la app, sin pedir permiso para grabar la pantalla.
    private func retrato() async -> CGImage? {
        guard let raiz = ventana.contentView, raiz.bounds.width > 1 else { return nil }
        let c = WKSnapshotConfiguration()
        c.afterScreenUpdates = false
        let foto = try? await web.takeSnapshot(configuration: c)
        let escala = ventana.backingScaleFactor, t = raiz.bounds.size
        guard let b = NSBitmapImageRep(bitmapDataPlanes: nil, pixelsWide: Int(t.width * escala), pixelsHigh: Int(t.height * escala), bitsPerSample: 8, samplesPerPixel: 4, hasAlpha: true, isPlanar: false, colorSpaceName: .deviceRGB, bytesPerRow: 0, bitsPerPixel: 0) else { return nil }
        b.size = t
        NSGraphicsContext.saveGraphicsState()
        defer { NSGraphicsContext.restoreGraphicsState() }
        NSGraphicsContext.current = NSGraphicsContext(bitmapImageRep: b)
        NSBezierPath(roundedRect: raiz.bounds, xRadius: Panel.radio, yRadius: Panel.radio).addClip()
        cristal.color.withAlphaComponent(max(0.8, cristal.color.alphaComponent)).setFill()
        raiz.bounds.fill()
        if let asa, let r = asa.bitmapImageRepForCachingDisplay(in: asa.bounds) {
            asa.cacheDisplay(in: asa.bounds, to: r)
            r.draw(in: asa.frame)
        }
        NSBezierPath(roundedRect: cuerpo.frame, xRadius: Panel.radio - 6, yRadius: Panel.radio - 6).addClip()
        foto?.draw(in: cuerpo.frame, from: .zero, operation: .sourceOver, fraction: 1)
        return b.cgImage
    }

    @objc func alternarAmpliada() {
        guard !minimizada, !animando else { return }
        let animar = !App.quieto
        if let antes = antesDeAmpliar {
            ampliada = false
            antesDeAmpliar = nil
            ventana.setFrame(antes, display: true, animate: animar)
        } else {
            antesDeAmpliar = ventana.frame
            ampliada = true
            var zona = App.uno.zonaLibre(en: ventana.screen)
            if let l = datos.lienzo {
                // La tele y el kiosco guardan su proporción.
                let ancho = min(zona.width, (zona.height - Panel.altoTitulo) * l.width / l.height)
                zona = NSRect(x: zona.midX - ancho / 2, y: zona.maxY - ancho * l.height / l.width - Panel.altoTitulo, width: ancho, height: ancho * l.height / l.width + Panel.altoTitulo)
            }
            ventana.makeKeyAndOrderFront(nil)
            ventana.setFrame(zona, display: true, animate: animar)
        }
    }

    func colocar(_ marco: NSRect) {
        antesDeAmpliar = nil
        ampliada = false
        ventana.setFrame(marco, display: true)
        ajustarLienzo()
        guardar()
    }

    private func guardar() {
        guard madre == nil, !ampliada else { return }
        Memoria.guardar(marco: ventana.frame, datos.id)
    }

    func windowDidMove(_ n: Notification) { guardar() }
    func windowDidResize(_ n: Notification) { ajustarLienzo() }
    func windowDidEndLiveResize(_ n: Notification) { guardar() }
    func windowWillResize(_ sender: NSWindow, to s: NSSize) -> NSSize {
        guard let l = datos.lienzo else { return s }
        return NSSize(width: s.width, height: (s.width - 12) * l.height / l.width + Panel.altoTitulo + 6)
    }
    func windowWillClose(_ n: Notification) {
        web.stopLoading()
        madre?.hijas.removeAll { $0 === self }
    }

    // MARK: Mensajes de las webs (puente.js)

    func userContentController(_ u: WKUserContentController, didReceive m: WKScriptMessage) {
        // Solo se escucha a las webs de la parroquia, nunca a la página de otra dirección.
        guard m.frameInfo.isMainFrame, let origen = web.url?.origen, Ventana.todas.contains(where: { $0.url.origen == origen }),
              let d = m.body as? [String: Any], let tipo = d["tipo"] as? String else { return }
        oyente?(tipo, d)
        switch tipo {
        case "tema": poner(claro: d["valor"] as? String == "claro")
        case "clave": clave(falta: d["falta"] as? Bool ?? false)
        case "imprimir": imprimirWeb(titulo: d["titulo"] as? String ?? datos.titulo)
        case "imprimirPDF", "verPDF":
            guard let t = d["datos"] as? String, let b = Data(base64Encoded: t), let pdf = PDFDocument(data: b) else { return aviso("No se pudo preparar el PDF.") }
            let nombre = d["nombre"] as? String ?? datos.titulo
            if tipo == "verPDF" { VisorPDF.abrir(pdf, nombre: nombre) } else { asomar(); VisorPDF.imprimir(pdf, nombre: nombre, en: ventana) }
        case "google":
            guard origen == Ventana.todas.first(where: { $0.id == "certificados" })?.url.origen, let id = d["id"] as? Int else { return }
            Task { await google(id: id, scope: d["scope"] as? String ?? "", correo: d["correo"] as? String ?? "", silencio: d["silencio"] as? Bool ?? false) }
        case "googleSalir": Google.uno.salir(cuenta: cuentaGoogle)
        default: break
        }
    }

    /// La Vicaría entra con su propia cuenta, distinta de la de Certificados.
    private var cuentaGoogle: String { web.url?.path.hasPrefix("/vicaria") == true ? "vicaria" : "certificados" }

    private func google(id: Int, scope: String, correo: String, silencio: Bool) async {
        var r: [String: Any]
        do { r = try await Google.uno.acceso(cuenta: cuentaGoogle, scope: scope, correo: correo, silencio: silencio) } catch let f as Google.Fallo {
            r = ["fallo": f.tipo, "mensaje": f.mensaje]
            if f.tipo == "sin_configurar" { aviso(f.mensaje) }
        } catch { r = ["fallo": "fallo", "mensaje": "No hay conexión con Google."] }
        _ = try? await web.callAsyncJavaScript("window.__omniaGoogle(id, r)", arguments: ["id": id, "r": r], contentWorld: .page)
    }

    /// Certificados se reconecta solo yendo a Google y volviendo. La app hace ese viaje por él y vuelve con la misma respuesta.
    private func reconectarGoogle(_ u: URL) async {
        let v = Dictionary((URLComponents(url: u, resolvingAgainstBaseURL: false)?.queryItems ?? []).map { ($0.name, $0.value ?? "") }, uniquingKeysWith: { a, _ in a })
        var c = URLComponents()
        if let r = try? await Google.uno.acceso(cuenta: cuentaGoogle, scope: v["scope"] ?? "", correo: v["login_hint"] ?? "", silencio: true) {
            c.queryItems = [.init(name: "access_token", value: r["access_token"] as? String), .init(name: "expires_in", value: "\(r["expires_in"] ?? 3600)"), .init(name: "scope", value: r["scope"] as? String)]
        } else { c.queryItems = [.init(name: "error", value: "interaction_required")] }
        c.queryItems?.append(.init(name: "state", value: v["state"]))
        _ = try? await web.callAsyncJavaScript("history.replaceState(null, '', '#' + h); location.reload()", arguments: ["h": c.percentEncodedQuery ?? ""], contentWorld: .page)
    }

    /// Al poner la contraseña de Omnia en una ventana, las demás entran también.
    private func clave(falta: Bool) {
        let entraba = faltaClave && !falta
        faltaClave = falta
        guard entraba else { return }
        if web.url?.path != datos.url.path { inicio() }
        for p in App.uno.paneles where p !== self && p.faltaClave { p.inicio() }
    }

    // MARK: Imprimir

    private func imprimirWeb(titulo: String) {
        asomar()
        let info = NSPrintInfo.shared.copy() as! NSPrintInfo
        info.paperSize = NSSize(width: 595.28, height: 841.89)
        info.topMargin = 28; info.bottomMargin = 28; info.leftMargin = 28; info.rightMargin = 28
        info.horizontalPagination = .fit
        info.isHorizontallyCentered = true
        info.isVerticallyCentered = false
        let op = web.printOperation(with: info)
        op.jobTitle = titulo
        op.view?.frame = NSRect(x: 0, y: 0, width: 595, height: 842)
        op.runModal(for: ventana, delegate: self, didRun: #selector(impreso(_:bien:contexto:)), contextInfo: nil)
    }
    @objc private func impreso(_ op: NSPrintOperation, bien: Bool, contexto: UnsafeMutableRawPointer?) {
        web.evaluateJavaScript("dispatchEvent(new Event('afterprint'))")
    }

    // MARK: Navegación

    /// Direcciones que se abren dentro de la ventana: la propia web y, en Promultis, las páginas de Cloudflare
    /// con las que se entra (el código del correo y el botón «Cloudflare», también con GitHub o Apple, que pasa por cfapi.net).
    func propia(_ u: URL) -> Bool {
        if u.origen == datos.url.origen { return true }
        guard datos.id == "promultis", u.scheme == "https", let h = u.host else { return false }
        return h.hasSuffix(".cloudflareaccess.com") || ["dash.cloudflare.com", "oidc.iam.cfapi.net", "github.com", "appleid.apple.com"].contains(h)
    }
    /// Google no deja entrar con su botón dentro de una app: se sigue por la entrada del navegador (Entrada.swift).
    func entradaAjena(_ u: URL) -> Bool {
        datos.id == "promultis" && u.host == "accounts.google.com"
    }
    /// La página de Cloudflare que pide entrar en Promultis.
    func pideEntrada(_ u: URL?) -> Bool {
        datos.id == "promultis" && u?.host?.hasSuffix(".cloudflareaccess.com") == true && u?.path.hasPrefix("/cdn-cgi/access/login") == true
    }
    /// Tapa esa página con la entrada por el navegador, salvo que se prefiera usarla.
    func verPortada(_ si: Bool) {
        web.isHidden = si
        guard si else { portada?.removeFromSuperview(); portada = nil; return }
        guard portada == nil, let entrada else { return }
        let v = NSHostingView(rootView: PortadaEntrada(e: entrada))
        v.sizingOptions = []
        v.frame = cuerpo.bounds
        v.autoresizingMask = [.width, .height]
        cuerpo.addSubview(v)
        portada = v
    }
    private func entro(_ c: HTTPCookie) {
        Task {
            await web.configuration.websiteDataStore.httpCookieStore.setCookie(c)
            NSApp.activate(ignoringOtherApps: true)
            asomar()
            inicio()
        }
    }
    func webView(_ w: WKWebView, didCommit n: WKNavigation!) {
        guard let entrada else { return }
        if !pideEntrada(w.url), w.url?.origen == datos.url.origen { entrada.cancelar() }
        verPortada(pideEntrada(w.url) && !entrada.otraForma)
    }
    private static func fuera(_ u: URL) {
        if ["http", "https", "mailto", "tel", "facetime"].contains(u.scheme ?? "") { NSWorkspace.shared.open(u) }
    }

    func webView(_ w: WKWebView, decidePolicyFor a: WKNavigationAction, decisionHandler d: @escaping @MainActor (WKNavigationActionPolicy) -> Void) {
        guard let u = a.request.url else { return d(.cancel) }
        if a.shouldPerformDownload { return d(.download) }
        guard let marco = a.targetFrame else { return d(.allow) }         // ventana nueva: la decide createWebViewWith
        if !marco.isMainFrame || ["about", "blob", "data"].contains(u.scheme ?? "") || propia(u) { return d(.allow) }
        d(.cancel)
        if datos.id == "certificados", u.host == "accounts.google.com", u.path.hasPrefix("/o/oauth2") {
            Task { await reconectarGoogle(u) }
        } else if entradaAjena(u) { (entrada ?? madre?.entrada)?.empezar()
        } else { Panel.fuera(u) }
    }

    func webView(_ w: WKWebView, decidePolicyFor r: WKNavigationResponse, decisionHandler d: @escaping @MainActor (WKNavigationResponsePolicy) -> Void) {
        d(r.canShowMIMEType ? .allow : .download)
    }

    func webView(_ w: WKWebView, didFailProvisionalNavigation n: WKNavigation!, withError e: Error) {
        let c = e as NSError
        guard !(c.domain == NSURLErrorDomain && c.code == NSURLErrorCancelled), c.code != 102 else { return }
        let html = """
        <meta name="color-scheme" content="dark"><body style="font:16px -apple-system;color:#fff;display:grid;place-content:center;text-align:center;height:90vh;margin:0 24px">
        <p>No se puede abrir \(datos.titulo).</p><p style="opacity:.8">Comprueba la conexión a internet y pulsa la flecha de recargar.</p>
        """
        web.loadHTMLString(html, baseURL: nil)
    }

    func webViewWebContentProcessDidTerminate(_ w: WKWebView) { w.reload() }

    // MARK: Ventanas, avisos y archivos que piden las webs

    func webView(_ w: WKWebView, createWebViewWith c: WKWebViewConfiguration, for a: WKNavigationAction, windowFeatures f: WKWindowFeatures) -> WKWebView? {
        guard let u = a.request.url, propia(u) || u.absoluteString == "about:blank" || u.absoluteString.isEmpty else {
            if let u = a.request.url { if entradaAjena(u) { (entrada ?? madre?.entrada)?.empezar() } else { Panel.fuera(u) } }
            return nil
        }
        let p = Panel(datos, marco: ventana.frame.offsetBy(dx: 30, dy: -30), configuracion: c, madre: self)
        hijas.append(p)
        p.ventana.makeKeyAndOrderFront(nil)
        return p.web
    }
    func webViewDidClose(_ w: WKWebView) { if madre != nil { ventana.close() } }

    /// Si la web pregunta algo con la ventana minimizada, la ventana vuelve: si no, el aviso no se vería.
    private func asomar() {
        if minimizada { minimizar(false, animado: false) }
        ventana.orderFront(nil)
    }

    private func alerta(_ texto: String, _ botones: [String]) -> NSAlert {
        asomar()
        let a = NSAlert()
        a.messageText = datos.titulo
        a.informativeText = texto
        for b in botones { a.addButton(withTitle: b) }
        return a
    }
    func aviso(_ texto: String) { alerta(texto, ["Aceptar"]).beginSheetModal(for: ventana) }

    func webView(_ w: WKWebView, runJavaScriptAlertPanelWithMessage m: String, initiatedByFrame f: WKFrameInfo, completionHandler k: @escaping @MainActor () -> Void) {
        alerta(m, ["Aceptar"]).beginSheetModal(for: ventana) { _ in k() }
    }
    func webView(_ w: WKWebView, runJavaScriptConfirmPanelWithMessage m: String, initiatedByFrame f: WKFrameInfo, completionHandler k: @escaping @MainActor (Bool) -> Void) {
        alerta(m, ["Aceptar", "Cancelar"]).beginSheetModal(for: ventana) { k($0 == .alertFirstButtonReturn) }
    }
    func webView(_ w: WKWebView, runJavaScriptTextInputPanelWithPrompt m: String, defaultText t: String?, initiatedByFrame f: WKFrameInfo, completionHandler k: @escaping @MainActor (String?) -> Void) {
        let a = alerta(m, ["Aceptar", "Cancelar"])
        let campo = NSTextField(frame: NSRect(x: 0, y: 0, width: 280, height: 24))
        campo.stringValue = t ?? ""
        a.accessoryView = campo
        a.window.initialFirstResponder = campo
        a.beginSheetModal(for: ventana) { k($0 == .alertFirstButtonReturn ? campo.stringValue : nil) }
    }
    func webView(_ w: WKWebView, runOpenPanelWith p: WKOpenPanelParameters, initiatedByFrame f: WKFrameInfo, completionHandler k: @escaping @MainActor ([URL]?) -> Void) {
        asomar()
        let o = NSOpenPanel()
        o.allowsMultipleSelection = p.allowsMultipleSelection
        o.canChooseDirectories = p.allowsDirectories
        o.beginSheetModal(for: ventana) { k($0 == .OK ? o.urls : nil) }
    }

    func webView(_ w: WKWebView, navigationAction a: WKNavigationAction, didBecome d: WKDownload) { d.delegate = self }
    func webView(_ w: WKWebView, navigationResponse r: WKNavigationResponse, didBecome d: WKDownload) { d.delegate = self }
    /// A Descargas, como en el navegador, sin pisar nunca un archivo que ya esté.
    func download(_ d: WKDownload, decideDestinationUsing r: URLResponse, suggestedFilename s: String, completionHandler k: @escaping @MainActor (URL?) -> Void) {
        let carpeta = FileManager.default.urls(for: .downloadsDirectory, in: .userDomainMask)[0]
        let n = (s as NSString).deletingPathExtension, e = (s as NSString).pathExtension
        var u = carpeta.appendingPathComponent(s), i = 2
        while FileManager.default.fileExists(atPath: u.path) { u = carpeta.appendingPathComponent("\(n) \(i)" + (e.isEmpty ? "" : ".\(e)")); i += 1 }
        descargas[ObjectIdentifier(d)] = u
        k(u)
    }
    func downloadDidFinish(_ d: WKDownload) {
        guard let u = descargas.removeValue(forKey: ObjectIdentifier(d)) else { return }
        DistributedNotificationCenter.default().post(name: .init("com.apple.DownloadFileFinished"), object: u.path)
        oyente?("descarga", ["ruta": u.path])
    }
    func download(_ d: WKDownload, didFailWithError e: Error, resumeData: Data?) {
        descargas.removeValue(forKey: ObjectIdentifier(d))
        aviso("No se pudo guardar el archivo en Descargas.")
    }
}

/// WKUserContentController retiene a quien escucha: así la ventana se puede cerrar del todo.
private final class Debil: NSObject, WKScriptMessageHandler {
    weak var d: WKScriptMessageHandler?
    init(_ d: WKScriptMessageHandler) { self.d = d }
    func userContentController(_ u: WKUserContentController, didReceive m: WKScriptMessage) { d?.userContentController(u, didReceive: m) }
}

/// PDF de un certificado, en su ventana, sin dejar copia en el disco.
@MainActor
enum VisorPDF {
    private static var abiertas: [NSWindow] = []

    static func abrir(_ pdf: PDFDocument, nombre: String) {
        let w = NSWindow(contentRect: NSRect(x: 0, y: 0, width: 720, height: 900), styleMask: [.titled, .closable, .resizable, .miniaturizable], backing: .buffered, defer: false)
        w.isReleasedWhenClosed = false
        w.title = nombre
        let v = VistaPDF()
        v.nombre = nombre
        v.document = pdf
        v.autoScales = true
        w.contentView = v
        w.center()
        w.makeKeyAndOrderFront(nil)
        abiertas.removeAll { !$0.isVisible }
        abiertas.append(w)
    }

    static func imprimir(_ pdf: PDFDocument, nombre: String, en w: NSWindow?) {
        let info = NSPrintInfo.shared.copy() as! NSPrintInfo
        if let p = pdf.page(at: 0) { info.orientation = p.bounds(for: .mediaBox).width > p.bounds(for: .mediaBox).height ? .landscape : .portrait }
        info.topMargin = 0; info.bottomMargin = 0; info.leftMargin = 0; info.rightMargin = 0
        guard let op = pdf.printOperation(for: info, scalingMode: .pageScaleDownToFit, autoRotate: true) else { return }
        op.jobTitle = (nombre as NSString).deletingPathExtension
        if let w { op.runModal(for: w, delegate: nil, didRun: nil, contextInfo: nil) } else { op.run() }
    }
}

final class VistaPDF: PDFView {
    var nombre = ""
    @objc func imprimirVentana(_ s: Any?) { if let d = document { VisorPDF.imprimir(d, nombre: nombre, en: window) } }
}
