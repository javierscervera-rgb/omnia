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
        Memoria.pantalla = .templo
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
    static func empezar() {
        for p in App.uno.paneles { p.oyente = { t, d in vistos[t] = d } }
        Task {
            await espera(12)
            await foto("1-templo")
            for id in ["misas", "certificados", "promultis"] {
                let r = await js(id, "return document.adoptedStyleSheets.length + '|' + document.documentElement.dataset.vidrio + '|' + getComputedStyle(document.body).backgroundColor + '|' + document.body.innerText.length")
                apunta("cristal en \(id)", "\(r ?? "")".hasPrefix("1|oscuro|rgba(0, 0, 0, 0)"), r ?? "nada")
            }
            App.uno.ir(a: .despacho)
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
            apunta("Google contesta", "\(g ?? "")" == "fallo:sin_configurar", g ?? "nada")
            await espera(1)
            if let s = panel("certificados").ventana.attachedSheet { panel("certificados").ventana.endSheet(s, returnCode: .cancel) }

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

            // Plegar y ampliar
            App.uno.plegarTodo(); await espera(1)
            apunta("plegar todo", App.uno.paneles.filter { $0.datos.pantalla == .despacho }.allSatisfy { $0.plegada && $0.ventana.frame.height == Panel.altoTitulo })
            await foto("7-plegado")
            App.uno.plegarTodo(); await espera(1)
            apunta("desplegar todo", App.uno.paneles.allSatisfy { !$0.plegada && $0.ventana.frame.height > 200 })
            panel("certificados").alternarAmpliada()
            await foto("8-ampliada")
            panel("certificados").alternarAmpliada()
            Memoria.aspecto = "dia"; NSApp.appearance = NSAppearance(named: .aqua)
            await foto("9-dia")
            apunta("FIN", true)
            NSApp.terminate(nil)
        }
    }
}
