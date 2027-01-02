import AppKit

struct Ventana {
    let id: String
    let titulo: String
    /// Icono de la barra y sus colores, de arriba abajo.
    let simbolo: String
    let colores: (NSColor, NSColor)
    var url: URL
    /// Hoja de cristal (vidrio/<nombre>.css). Sin hoja, la web se ve tal cual.
    var css: String?
    /// Ancho al que se dibuja la web antes de reducirla (la tele y el kiosco).
    var lienzo: NSSize?
    /// Posición inicial: fracciones de la zona libre (x, y desde arriba, ancho, alto).
    let sitio: NSRect

    static var todas: [Ventana] = [
        Ventana(id: "misas", titulo: "Misas", simbolo: "calendar", colores: (color(0xC4303A), color(0x7A0006)), url: URL(string: "https://omnia.sansebastianmartir.es/misas/")!, css: "misas",
                sitio: NSRect(x: 0, y: 0.6, width: 0.28, height: 0.4)),
        Ventana(id: "camaras", titulo: "Cámaras", simbolo: "video.fill", colores: (color(0x5B9BE8), color(0x1F4FA3)), url: URL(string: "https://omnia.sansebastianmartir.es/")!, css: "omnia",
                sitio: NSRect(x: 0.28, y: 0.6, width: 0.28, height: 0.4)),
        Ventana(id: "kiosco", titulo: "Kiosco", simbolo: "hand.tap.fill", colores: (color(0xFFA24D), color(0xD45F10)), url: URL(string: "https://www.sansebastianmartir.es/kiosk/")!, lienzo: NSSize(width: 1280, height: 720),
                sitio: NSRect(x: 0.56, y: 0.6, width: 0.28, height: 0.4)),
        Ventana(id: "pantalla", titulo: "Pantalla", simbolo: "tv.fill", colores: (color(0x8F7BEA), color(0x4A33A8)), url: URL(string: "https://www.sansebastianmartir.es/pantalla/")!, lienzo: NSSize(width: 1080, height: 1920),
                sitio: NSRect(x: 0.84, y: 0.6, width: 0.16, height: 0.4)),
        Ventana(id: "promultis", titulo: "Promultis", simbolo: "person.2.fill", colores: (color(0x3CC2A4), color(0x0E7564)), url: URL(string: "https://promultis.sansebastianmartir.es/")!, css: "promultis",
                sitio: NSRect(x: 0, y: 0, width: 0.56, height: 0.6)),
        Ventana(id: "certificados", titulo: "Certificados", simbolo: "doc.text.fill", colores: (color(0xE0B04C), color(0x96690F)), url: URL(string: "https://certificados.herramientasacerdotal.es/")!, css: "certificados",
                sitio: NSRect(x: 0.56, y: 0, width: 0.44, height: 0.6)),
    ]
}

private func color(_ h: Int) -> NSColor {
    NSColor(srgbRed: CGFloat(h >> 16 & 255) / 255, green: CGFloat(h >> 8 & 255) / 255, blue: CGFloat(h & 255) / 255, alpha: 1)
}

extension URL {
    var origen: String {
        let puerto = port.map { ":\($0)" } ?? ""
        return "\(scheme ?? "")://\(host ?? "")\(puerto)"
    }
}

/// Lo que se recuerda entre una vez y otra. Nunca datos de las webs.
enum Memoria {
    static let d = UserDefaults.standard
    static var transparencia: Double {
        get { d.object(forKey: "transparencia") as? Double ?? 0.55 }
        set { d.set(newValue, forKey: "transparencia") }
    }
    static var encima: Bool { get { d.bool(forKey: "encima") } set { d.set(newValue, forKey: "encima") } }
    /// noche, dia o mac
    static var aspecto: String { get { d.string(forKey: "aspecto") ?? "noche" } set { d.set(newValue, forKey: "aspecto") } }
    static func marco(_ id: String) -> NSRect? { d.string(forKey: "marco." + id).map(NSRectFromString) }
    static func guardar(marco: NSRect, _ id: String) { d.set(NSStringFromRect(marco), forKey: "marco." + id) }
    static func minimizada(_ id: String) -> Bool { d.bool(forKey: "minimizada." + id) }
    /// Los sitios de cuando había dos pantallas se pisarían entre sí: la primera vez se reparten las seis.
    static func estrenarReparto() {
        guard d.integer(forKey: "reparto") < 2 else { return }
        olvidarSitios()
        d.set(2, forKey: "reparto")
    }
    static func guardar(minimizada: Bool, _ id: String) { d.set(minimizada, forKey: "minimizada." + id) }
    /// Tamaño de la letra de Misas, sobre el de la web.
    static var letra: Double {
        get { d.object(forKey: "letra.misas") as? Double ?? 0.85 }
        set { d.set(newValue, forKey: "letra.misas") }
    }
    static func olvidarSitios() { for id in Ventana.todas.map(\.id) + ["barra"] { d.removeObject(forKey: "marco." + id) } }
}
