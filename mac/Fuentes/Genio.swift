import AppKit

/// Efecto Aladino: la ventana se estrecha y se cuela en su botón de la barra, o sale de él.
/// El del sistema solo sabe ir al Dock. Aquí se corta una imagen de la ventana en tiras y se mueve cada una.
@MainActor
enum Genio {
    static var duracion = 0.45
    private static let tiras = 90
    private static var vivas: [NSWindow] = []

    private static func suave(_ x: CGFloat) -> CGFloat { let c = min(1, max(0, x)); return c * c * (3 - 2 * c) }

    /// Sitio de la tira i (0 = la más cercana al botón) en el momento t: 0 es la ventana entera y 1, el botón.
    nonisolated static func tira(_ i: Int, de n: Int, t: CGFloat, ventana v: NSRect, boton b: NSRect) -> NSRect? {
        func suave(_ x: CGFloat) -> CGFloat { let c = min(1, max(0, x)); return c * c * (3 - 2 * c) }
        let sube = b.midY >= v.midY
        // Distancias medidas desde el botón hacia la ventana.
        let cerca = sube ? b.midY - v.maxY : v.minY - b.midY
        let lejos = cerca + v.height
        guard lejos > 1 else { return nil }
        let forma = suave(t / 0.45), viaje = suave((t - 0.15) / 0.85) * lejos
        func borde(_ s: CGFloat) -> (CGFloat, CGFloat) {
            let k = suave(s / lejos)
            return (v.minX + (b.minX + (v.minX - b.minX) * k - v.minX) * forma, v.maxX + (b.maxX + (v.maxX - b.maxX) * k - v.maxX) * forma)
        }
        let alto = v.height / CGFloat(n)
        let s0 = cerca + CGFloat(i) * alto - viaje, s1 = s0 + alto
        // Lo que ya ha llegado al botón desaparece (al empezar, nada se recorta).
        if t > 0, s1 <= min(0, cerca) { return nil }
        let (x0, x1) = borde(max(0, (s0 + s1) / 2))
        return NSRect(x: x0, y: sube ? b.midY - s1 : b.midY + s0, width: max(1, x1 - x0), height: alto + 0.6)
    }

    /// salir: true si la ventana aparece desde el botón.
    static func animar(_ imagen: CGImage, ventana v: NSRect, boton b: NSRect, salir: Bool, nivel: NSWindow.Level, fin: @escaping @MainActor () -> Void) {
        let marco = v.union(b).insetBy(dx: -4, dy: -4)
        let w = NSWindow(contentRect: marco, styleMask: .borderless, backing: .buffered, defer: false)
        w.isOpaque = false
        w.backgroundColor = .clear
        w.hasShadow = false
        w.ignoresMouseEvents = true
        w.isReleasedWhenClosed = false
        w.animationBehavior = .none
        w.level = nivel
        let vista = NSView(frame: NSRect(origin: .zero, size: marco.size))
        vista.wantsLayer = true
        w.contentView = vista
        let n = tiras, sube = b.midY >= v.midY
        let capas: [CALayer] = (0..<n).map { i in
            let c = CALayer()
            c.contents = imagen
            c.contentsGravity = .resize
            let y = CGFloat(sube ? n - 1 - i : i) / CGFloat(n)
            c.contentsRect = CGRect(x: 0, y: y, width: 1, height: 1 / CGFloat(n))
            vista.layer?.addSublayer(c)
            return c
        }
        func pintar(_ t: CGFloat) {
            CATransaction.begin()
            CATransaction.setDisableActions(true)
            for (i, c) in capas.enumerated() {
                if let r = tira(i, de: n, t: t, ventana: v, boton: b) {
                    c.isHidden = false
                    c.frame = r.offsetBy(dx: -marco.minX, dy: -marco.minY)
                } else { c.isHidden = true }
            }
            CATransaction.commit()
        }
        pintar(salir ? 1 : 0)
        vivas.append(w)
        w.orderFront(nil)
        let inicio = CACurrentMediaTime(), dura = duracion
        let reloj = Timer(timeInterval: 1 / 60, repeats: true) { r in
            MainActor.assumeIsolated {
                let p = CGFloat(min(1, (CACurrentMediaTime() - inicio) / dura))
                pintar(salir ? 1 - p : p)
                guard p >= 1 else { return }
                r.invalidate()
                fin()
                w.orderOut(nil)
                vivas.removeAll { $0 === w }
            }
        }
        RunLoop.main.add(reloj, forMode: .common)
    }
}
