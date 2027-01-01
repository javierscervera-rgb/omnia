import AppKit

/// Fondo de cristal: el de Liquid Glass en macOS 26 o posterior, y un desenfoque translúcido en los anteriores.
final class Cristal: NSView {
    private let tinte = NSView()
    private let radio: CGFloat
    private var claro = false
    private var vidrio: NSView!

    init(radio: CGFloat) {
        self.radio = radio
        super.init(frame: .zero)
        wantsLayer = true
        vidrio = Cristal.fondo(radio: radio)
        for v in [vidrio!, tinte] {
            v.frame = bounds
            v.autoresizingMask = [.width, .height]
            addSubview(v)
        }
        tinte.wantsLayer = true
        tinte.layer?.cornerRadius = radio
        tinte.layer?.cornerCurve = .continuous
        tinte.layer?.borderWidth = 1
        pintar()
        NotificationCenter.default.addObserver(self, selector: #selector(pintar), name: .transparencia, object: nil)
    }
    required init?(coder: NSCoder) { fatalError() }

    private static func fondo(radio: CGFloat) -> NSView {
        #if compiler(>=6.2)
        if #available(macOS 26.0, *) {
            let g = NSGlassEffectView()
            g.cornerRadius = radio
            g.style = .clear
            return g
        }
        #endif
        let e = NSVisualEffectView()
        e.material = .hudWindow
        e.blendingMode = .behindWindow
        e.state = .active
        e.wantsLayer = true
        e.layer?.cornerRadius = radio
        e.layer?.cornerCurve = .continuous
        e.layer?.masksToBounds = true
        return e
    }

    func poner(claro: Bool) {
        self.claro = claro
        vidrio.appearance = NSAppearance(named: claro ? .aqua : .darkAqua)
        pintar()
    }

    @objc private func pintar() {
        // Con la transparencia al máximo queda el tinte justo para que el texto se lea.
        tinte.layer?.backgroundColor = color.cgColor
        tinte.layer?.borderColor = NSColor(white: 1, alpha: claro ? 0.7 : 0.28).cgColor
    }

    var color: NSColor {
        let alfa = 0.88 - 0.70 * Memoria.transparencia
        return claro ? NSColor(srgbRed: 0.96, green: 0.94, blue: 1, alpha: alfa) : NSColor(srgbRed: 0.16, green: 0.10, blue: 0.34, alpha: alfa)
    }
}

extension Notification.Name {
    static let transparencia = Notification.Name("omnia.transparencia")
    static let cambio = Notification.Name("omnia.cambio")
}
