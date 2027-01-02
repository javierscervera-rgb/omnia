import CryptoKit
import AppKit
import WebKit

/// Comprobaciones automáticas con copias locales de las webs y datos inventados. No va en la app que se instala.
@MainActor
enum Pruebas {
    static let dir = ProcessInfo.processInfo.environment["OMNIA_DIR"] ?? "/tmp/omnia-pruebas"
    static var vistos: [String: [String: Any]] = [:]
    static var lineas: [String] = []

    static func preparar() {
        let urls = ["misas": "http://localhost:8802/misas", "camaras": "http://localhost:8802/", "promultis": "http://localhost:8803/", "certificados": "http://localhost:8801/"]
        Ventana.todas = Ventana.todas.map { v in var v = v; if let u = urls[v.id] { v.url = URL(string: u + (v.id == "misas" ? "/" : ""))! }; return v }
        for v in Ventana.todas { Memoria.guardar(minimizada: false, v.id) }
    }
    static func apunta(_ nombre: String, _ bien: Bool, _ extra: Any = "") {
        lineas.append("\(bien ? "BIEN" : "FALLO") \(nombre) \(extra)")
        try? lineas.joined(separator: "\n").write(toFile: dir + "/resultado.txt", atomically: true, encoding: .utf8)
    }
    static func espera(_ s: Double) async { try? await Task.sleep(nanoseconds: UInt64(s * 1e9)) }
    static func panel(_ id: String) -> Panel { App.uno.paneles.first { $0.datos.id == id }! }
    static func js(_ id: String, _ codigo: String) async -> Any? {
        do { return try await panel(id).web.callAsyncJavaScript(codigo, arguments: [:], contentWorld: .page) } catch { return "ERROR \(error)" }
    }
    static func foto(_ n: String) async {
        await espera(1.5)
        let p = Process(); p.executableURL = URL(fileURLWithPath: "/usr/sbin/screencapture"); p.arguments = ["-x", "\(dir)/\(n).png"]
        try? p.run(); p.waitUntilExit()
    }
    /// Un fondo de escritorio con colores, para ver la transparencia.
    static func fondo() {
        let i = NSImage(size: NSSize(width: 1024, height: 768), flipped: false) { r in
            NSGradient(colors: [.systemOrange, .systemPink, .systemIndigo, .systemTeal])!.draw(in: r, angle: 70); return true
        }
        let u = URL(fileURLWithPath: dir + "/fondo.tiff")
        try? i.tiffRepresentation?.write(to: u)
        for s in NSScreen.screens { try? NSWorkspace.shared.setDesktopImageURL(u, for: s) }
    }
    /// Deja a la vista solo estas, sin animar.
    static func solo(_ ids: String...) { for p in App.uno.paneles { p.minimizar(!ids.contains(p.datos.id), animado: false) } }
    static func empezar() {
        for p in App.uno.paneles { p.oyente = { t, d in vistos[t] = d } }
        Task {
            fondo()
            await espera(10)
            for _ in 0..<20 { if "\(await js("promultis", "return document.body.innerText.length") ?? 0)" != "0" { break }; panel("promultis").inicio(); await espera(2) }
            // La contraseña se pone una vez y entran las dos ventanas de Omnia
            apunta("Omnia pide la contraseña", panel("misas").faltaClave && panel("camaras").faltaClave)
            solo("misas", "camaras", "kiosco", "pantalla")
            await foto("0-clave")
            _ = await js("misas", "document.querySelector('#clave').value = 'inventada'; document.querySelector('form').submit()")
            await espera(6)
            let m = await js("misas", "return location.pathname + '|' + !!document.querySelector('#app:not([hidden])')")
            let k = await js("camaras", "return document.querySelectorAll('#lista-camaras .vista').length")
            apunta("entran las dos ventanas", "\(m ?? "")" == "/misas/|true" && "\(k ?? "")" == "3", "\(m ?? "") \(k ?? "")")
            await foto("1-templo")
            for id in ["misas", "certificados", "promultis"] {
                let r = await js(id, "return document.adoptedStyleSheets.length + '|' + document.documentElement.dataset.vidrio + '|' + getComputedStyle(document.body).backgroundColor + '|' + document.body.innerText.length")
                apunta("cristal en \(id)", "\(r ?? "")".hasPrefix("1|oscuro|rgba(0, 0, 0, 0)"), r ?? "nada")
            }
            // Misas: lista, semana y mes, sin el enlace al portal
            var vistas: [String] = []
            for m in ["semana", "mes", "lista"] {
                let r = await js("misas", "document.querySelector('[data-m=\(m)]').click(); await new Promise(r => setTimeout(r, 600)); return [!document.querySelector('#cua').hidden, document.querySelectorAll('#cua .blo').length > 0, document.querySelectorAll('#cua .cm .nd').length >= 28, getComputedStyle(document.querySelector('#bOm')).display].join()")
                vistas.append("\(r ?? "nada")")
                if m != "lista" { panel("misas").alternarAmpliada(); await foto("18-misas-\(m)"); panel("misas").alternarAmpliada() }
            }
            apunta("vistas de Misas", vistas[0] == "true,true,false,none" && vistas[1] == "true,false,true,none" && vistas[2].hasPrefix("false") && vistas[2].hasSuffix("none"), vistas.joined(separator: "|"))
            // Los botones de Claude toman su enlace de la portada de Omnia
            let ek = await panel("kiosco").enlaceClaude(), ep = await panel("pantalla").enlaceClaude()
            apunta("enlaces de Claude", ek?.path.hasPrefix("/cowork/project/") == true && ep?.absoluteString == "https://claude.ai/share/inventado", "\(ek?.absoluteString ?? "nada")")

            // Letra de Misas: empieza reducida, los iconos la cambian y se recuerda
            let pm = panel("misas"), l0 = pm.web.pageZoom
            pm.aumentarLetra(); let l1 = pm.web.pageZoom
            pm.reducirLetra(); pm.reducirLetra(); let l2 = pm.web.pageZoom
            for _ in 0..<20 { pm.reducirLetra() }; let l3 = pm.web.pageZoom
            for _ in 0..<20 { pm.aumentarLetra() }; let l4 = pm.web.pageZoom
            await foto("19-letra-grande")
            Memoria.letra = 0.9; pm.reducirLetra()
            await espera(1)
            let sobra = await js("misas", "return document.documentElement.scrollWidth - innerWidth")
            apunta("letra de Misas", [l0, l1, l2, l3, l4, pm.web.pageZoom].map { Int(($0 * 100).rounded()) } == [85, 90, 80, 70, 140, 85] && Memoria.letra == 0.85, "\([l0, l1, l2, l3, l4])")
            apunta("Misas cabe a lo ancho", (sobra as? Int ?? 99) <= 0, sobra ?? "nada")

            // Una cámara a toda la ventana, y vuelta con Reducir y con Esc
            let toda = """
              const c = document.querySelectorAll('#lista-camaras .vista')[1], b = c.querySelector('.ampliar');
              const llena = () => { const r = c.getBoundingClientRect(), i = c.querySelector('.imagen').getBoundingClientRect(); return r.top === 0 && r.left === 0 && r.width === innerWidth && r.height === innerHeight && i.height === innerHeight; };
            """
            let ca = await js("camaras", toda + "b.click(); await new Promise(r => setTimeout(r, 300)); return llena() + '|' + b.textContent")
            apunta("cámara a toda la ventana", "\(ca ?? "")" == "true|Reducir", ca ?? "nada")
            await foto("16-camara")
            let cb = await js("camaras", toda + "b.click(); const x = llena(); b.click(); const y = llena(); dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })); return x + '|' + y + '|' + llena() + '|' + b.textContent")
            apunta("la cámara vuelve a su tamaño", "\(cb ?? "")" == "false|true|false|Ampliar", cb ?? "nada")
            // Efecto Aladino, despacio para la foto
            apunta("la barra tiene los seis botones", Ventana.todas.allSatisfy { App.uno.boton($0.id) != nil })
            let sitio = panel("misas").ventana.frame
            Genio.duracion = 6
            panel("misas").minimizar(true)
            await foto("7-aladino")
            await espera(7)
            apunta("minimizar en la barra", panel("misas").minimizada && !panel("misas").ventana.isVisible)
            App.uno.pulsar("misas")
            await foto("7b-aladino-sale")
            await espera(7)
            apunta("volver a su sitio", !panel("misas").minimizada && panel("misas").ventana.isVisible && panel("misas").ventana.frame == sitio)
            Genio.duracion = 0.45
            App.uno.pulsar("certificados"); await espera(1)
            apunta("el botón trae al frente", panel("certificados").ventana.isVisible && !panel("certificados").minimizada)
            App.uno.pulsar("certificados"); await espera(2)
            apunta("el botón minimiza la de delante", panel("certificados").minimizada)
            App.uno.minimizarTodo(); await espera(2)
            apunta("minimizar todo", App.uno.paneles.allSatisfy { $0.minimizada && !$0.ventana.isVisible })
            App.uno.minimizarTodo(); await espera(2)
            apunta("mostrar todo", App.uno.paneles.allSatisfy { !$0.minimizada && $0.ventana.isVisible })
            await foto("11-todas")
            solo("misas")
            for (n, a) in [("12-barra-media", 640.0), ("13-barra-iconos", 100.0)] {
                App.uno.anchoBarra(a); await foto(n)
                apunta("barra de \(Int(a))", Ventana.todas.allSatisfy { App.uno.boton($0.id) != nil })
            }
            App.uno.barraDelante(); App.uno.estado.raton = 72; await foto("14-dock-iconos"); App.uno.estado.raton = nil
            App.uno.anchoBarra(2000)
            App.uno.estado.raton = 123; await foto("15-dock"); App.uno.estado.raton = nil
            // Un aviso con la ventana minimizada la trae de vuelta
            solo("misas")
            let ta = Task { await js("promultis", "return confirm('¿Seguro?')") }
            await espera(2)
            let ha = panel("promultis").ventana.attachedSheet
            apunta("un aviso recupera la ventana minimizada", ha != nil && !panel("promultis").minimizada && panel("promultis").ventana.isVisible)
            if let ha { panel("promultis").ventana.endSheet(ha, returnCode: .cancel) }
            _ = await ta.value
            solo("promultis", "certificados")
            await foto("2-despacho")

            // Firma, registro y certificado de bautismo
            let abierto = await js("certificados", """
              const s = document.querySelector('#selFirma'); s.selectedIndex = 1; s.dispatchEvent(new Event('change', { bubbles: true }));
              await new Promise(r => setTimeout(r, 500));
              [...document.querySelectorAll('.cert')].find(b => /Certificado de\\s+bautismo/i.test(b.innerText)).click();
              await new Promise(r => setTimeout(r, 800));
              return document.querySelector('h1').innerText + '|' + typeof PDFLib;
            """)
            apunta("abrir certificado de bautismo", "\(abierto ?? "")".lowercased().contains("bautismo|object"), abierto ?? "nada")
            await foto("3-certificado")

            // Imprimir: el PDF llega a la impresora del Mac
            _ = await js("certificados", "imprimirPDF((await crearPDF(false)).bytes)")
            await espera(4)
            apunta("imprimir certificado", ((vistos["imprimirPDF"]?["datos"] as? String)?.count ?? 0) > 1000)
            apunta("hoja de imprimir abierta", panel("certificados").ventana.attachedSheet != nil)
            await foto("4-imprimir")
            if let s = panel("certificados").ventana.attachedSheet { panel("certificados").ventana.endSheet(s, returnCode: .cancel); s.orderOut(nil) }
            await espera(1)

            // Guardar PDF: va a Descargas
            _ = await js("certificados", "await descargarPDF(false)")
            await espera(4)
            let ruta = vistos["descarga"]?["ruta"] as? String ?? ""
            let cabecera = FileManager.default.contents(atPath: ruta)?.prefix(4)
            apunta("guardar PDF en Descargas", cabecera == Data("%PDF".utf8), (ruta as NSString).lastPathComponent)

            // Ver PDF en ventana propia
            _ = await js("certificados", "const u = URL.createObjectURL(new Blob([(await crearPDF(false)).bytes], { type: 'application/pdf' })); return !!window.open(u, '_blank')")
            await espera(2)
            apunta("ver PDF en su ventana", NSApp.windows.contains { $0.contentView is VistaPDF && $0.isVisible })
            for w in NSApp.windows where w.contentView is VistaPDF { w.close() }

            // Google: la web pide el acceso y recibe la respuesta de la app
            let g = await js("certificados", "return await new Promise(r => { google.accounts.oauth2.initTokenClient({ client_id: 'x', scope: 'a', prompt: '', callback: () => r('dado'), error_callback: e => r('fallo:' + e.type) }).requestAccessToken(); setTimeout(() => r('sin respuesta'), 6000) })")
            apunta("Google contesta", "\(g ?? "")" == "fallo:interaction_required", g ?? "nada")
            await espera(1)
            if let s = panel("certificados").ventana.attachedSheet { panel("certificados").ventana.endSheet(s, returnCode: .cancel) }

            // Reconexión automática: va a Google y vuelve sin salir de la ventana
            _ = await js("certificados", "localStorage.setItem('certificados.g.conectado', 'true'); sessionStorage.removeItem('certificados.g.intentado'); setTimeout(() => location.reload(), 50)")
            await espera(6)
            let rg = await js("certificados", "return sessionStorage.getItem('certificados.g.intentado') + '|' + location.hash + '|' + !!document.querySelector('#selFirma')")
            apunta("reconexión con Google", "\(rg ?? "")" == "1||true", rg ?? "nada")

            // La entrada de Promultis se queda en su ventana; lo demás sale al navegador
            let p = panel("promultis"), c0 = panel("certificados")
            let dentro = ["https://ejemplo.cloudflareaccess.com/cdn-cgi/access/login", "https://dash.cloudflare.com/oauth2/auth", "https://oidc.iam.cfapi.net/api/v1/sso/init", "https://github.com/login/oauth/authorize", "https://appleid.apple.com/auth/authorize"]
            let fuera = ["https://wa.me/34600000000", "https://dash.cloudflare.com.ejemplo.org/", "https://ejemplocloudflareaccess.com/", "http://dash.cloudflare.com/", "https://github.com.ejemplo.org/"]
            apunta("entrada de Promultis dentro de la app", dentro.allSatisfy { p.propia(URL(string: $0)!) && !c0.propia(URL(string: $0)!) } && fuera.allSatisfy { !p.propia(URL(string: $0)!) })
            let ajenas = ["https://accounts.google.com/o/oauth2/v2/auth"]
            apunta("Google de Promultis va al navegador", ajenas.allSatisfy { p.entradaAjena(URL(string: $0)!) && !c0.entradaAjena(URL(string: $0)!) } && !p.entradaAjena(URL(string: fuera[0])!))

            // Entrada por el navegador: la caja cifrada se abre con un ejemplo hecho con libsodium, y una alterada no
            let llave = try! Curve25519.KeyAgreement.PrivateKey(rawRepresentation: Data(base64Encoded: "AQIDBAUGBwgJCgsMDQ4PEBESExQVFhcYGRobHB0eHyA=")!)
            let caja = Data(base64Encoded: "AAECAwQFBgcICQoLDA0ODxAREhMUFRYXCzHRsLV8slsG12cO78fUXXFzYAY1t+D4x9szaY5+WPVlCC22juGA91l4as7cWTEcdcwIbs+TcwFDQho3s1eLAWcDbqMnpGG/Q9MV0mhr3ZOI5/U903kaKGQccobFxn6DfSOg9QL71iFje03mcpDKKoXyJgw3BXWYm2Mm2/VE0YHyGc1NxU72Zq1bzvXxyBCMyjGh4Vs2buHDoQ2Op6PCAg==")!
            var rota = caja; rota[60] ^= 1
            let abierta = Caja.abrir(caja, de: "VxR2nRFr92Q2rnS8eT0sMK0ZA8WaxSc4BcfiaYtBDDY=", para: llave)
            apunta("caja cifrada de Cloudflare", abierta.map { String(decoding: $0, as: UTF8.self).hasPrefix("{\"app_token\":\"aaa.bbb.ccc\"") } == true && Caja.abrir(rota, de: "VxR2nRFr92Q2rnS8eT0sMK0ZA8WaxSc4BcfiaYtBDDY=", para: llave) == nil)
            let du = Entrada.direccion(app: URL(string: "https://ejemplo.org/")!, aud: "abc", publica: "a-_=").absoluteString
            apunta("dirección de entrada", du.hasPrefix("https://ejemplo.org/cdn-cgi/access/cli?aud=abc&token=a-_%3D&redirect_url=https://ejemplo.org?aud%3Dabc%26token%3Da-_%253D&"), du)
            apunta("reconoce la página de entrada", p.pideEntrada(URL(string: dentro[0])) && !p.pideEntrada(p.datos.url) && !c0.pideEntrada(URL(string: dentro[0])))
            p.verPortada(true); await foto("17-entrada")
            apunta("portada de entrada", p.portada != nil && p.web.isHidden)
            p.verPortada(false)
            apunta("la portada se quita", p.portada == nil && !p.web.isHidden)

            // Aviso de confirmar de Promultis
            let t = Task { await js("promultis", "return confirm('¿Borrar esta ficha?')") }
            await espera(1.5)
            let hoja = panel("promultis").ventana.attachedSheet
            apunta("aviso de confirmar", hoja != nil)
            await foto("5-confirmar")
            if let hoja { panel("promultis").ventana.endSheet(hoja, returnCode: .alertFirstButtonReturn) }
            let c = await t.value
            apunta("confirmar devuelve sí", c as? Bool == true, c ?? "nada")

            // Imprimir una página (recibo de Promultis)
            _ = await js("promultis", "window.print()")
            await espera(4)
            apunta("imprimir recibo", panel("promultis").ventana.attachedSheet != nil)
            await foto("6-recibo")
            if let s = panel("promultis").ventana.attachedSheet { panel("promultis").ventana.endSheet(s, returnCode: .cancel); s.orderOut(nil) }
            await espera(1)

            panel("certificados").alternarAmpliada()
            await foto("8-ampliada")
            panel("certificados").alternarAmpliada()
            App.uno.estado.transparencia = 1
            await foto("10-transparente")
            App.uno.estado.transparencia = 0.55
            Memoria.aspecto = "dia"; NSApp.appearance = NSAppearance(named: .aqua)
            await foto("9-dia")
            apunta("FIN", true)
            NSApp.terminate(nil)
        }
    }
}
