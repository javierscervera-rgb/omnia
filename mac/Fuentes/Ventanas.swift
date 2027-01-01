import AppKit

/// Las dos pantallas del panel y las ventanas de cada una.
enum Pantalla: String, CaseIterable {
    case templo = "Templo", despacho = "Despacho"
}

struct Ventana {
    let id: String
    let titulo: String
    let pantalla: Pantalla
    var url: URL
    /// Hoja de cristal (vidrio/<nombre>.css). Sin hoja, la web se ve tal cual.
    var css: String?
    /// Ancho al que se dibuja la web antes de reducirla (la tele y el kiosco).
    var lienzo: NSSize?
    /// Posición inicial: fracciones de la zona libre (x, y desde arriba, ancho, alto).
    let sitio: NSRect

    static var todas: [Ventana] = [
        Ventana(id: "misas", titulo: "Misas", pantalla: .templo, url: URL(string: "https://omnia.sansebastianmartir.es/misas/")!, css: "misas",
                sitio: NSRect(x: 0, y: 0, width: 0.36, height: 1)),
        Ventana(id: "camaras", titulo: "Cámaras", pantalla: .templo, url: URL(string: "https://omnia.sansebastianmartir.es/")!, css: "omnia",
                sitio: NSRect(x: 0.36, y: 0, width: 0.38, height: 0.52)),
        Ventana(id: "kiosco", titulo: "Kiosco", pantalla: .templo, url: URL(string: "https://www.sansebastianmartir.es/kiosk/")!, lienzo: NSSize(width: 1280, height: 720),
                sitio: NSRect(x: 0.36, y: 0.52, width: 0.38, height: 0.48)),
        Ventana(id: "pantalla", titulo: "Pantalla", pantalla: .templo, url: URL(string: "https://www.sansebastianmartir.es/pantalla/")!, lienzo: NSSize(width: 1080, height: 1920),
                sitio: NSRect(x: 0.74, y: 0, width: 0.26, height: 0.8)),
        Ventana(id: "promultis", titulo: "Promultis", pantalla: .despacho, url: URL(string: "https://promultis.sansebastianmartir.es/")!, css: "promultis",
                sitio: NSRect(x: 0, y: 0, width: 0.56, height: 1)),
        Ventana(id: "certificados", titulo: "Certificados", pantalla: .despacho, url: URL(string: "https://certificados.herramientasacerdotal.es/")!, css: "certificados",
                sitio: NSRect(x: 0.56, y: 0, width: 0.44, height: 1)),
    ]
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
    static var pantalla: Pantalla {
        get { Pantalla(rawValue: d.string(forKey: "pantalla") ?? "") ?? .templo }
        set { d.set(newValue.rawValue, forKey: "pantalla") }
    }
    static var encima: Bool { get { d.bool(forKey: "encima") } set { d.set(newValue, forKey: "encima") } }
    /// noche, dia o mac
    static var aspecto: String { get { d.string(forKey: "aspecto") ?? "noche" } set { d.set(newValue, forKey: "aspecto") } }
    static func marco(_ id: String) -> NSRect? { d.string(forKey: "marco." + id).map(NSRectFromString) }
    static func guardar(marco: NSRect, _ id: String) { d.set(NSStringFromRect(marco), forKey: "marco." + id) }
    static func plegada(_ id: String) -> Bool { d.bool(forKey: "plegada." + id) }
    static func guardar(plegada: Bool, _ id: String) { d.set(plegada, forKey: "plegada." + id) }
    static func olvidarSitios() { for v in Ventana.todas { d.removeObject(forKey: "marco." + v.id); d.removeObject(forKey: "plegada." + v.id) } }
}
