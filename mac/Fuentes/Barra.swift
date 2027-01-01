import AppKit
import SwiftUI

/// Barra como el Dock: las seis ventanas con su icono, la transparencia y minimizar todo.
/// Se puede estrechar hasta quedarse solo en los iconos.
@MainActor
final class Estado: ObservableObject {
    @Published var minimizadas: Set<String> = []
    @Published var transparencia = Memoria.transparencia {
        didSet { Memoria.transparencia = transparencia; NotificationCenter.default.post(name: .transparencia, object: nil) }
    }
    /// Posición del ratón sobre los iconos, desde el borde izquierdo del primero.
    @Published var raton: CGFloat?
    /// Con la barra arriba los iconos crecen hacia abajo; con la barra abajo, hacia arriba.
    @Published var haciaArriba = false
    /// Dónde está cada icono dentro de la ventana de la barra, medido desde arriba a la izquierda.
    var botones: [String: CGRect] = [:]
}

private struct Sitios: PreferenceKey {
    static let defaultValue: [String: CGRect] = [:]
    static func reduce(value: inout [String: CGRect], nextValue: () -> [String: CGRect]) { value.merge(nextValue()) { _, b in b } }
}

struct Barra: View {
    @ObservedObject var e: Estado
    @Environment(\.colorScheme) private var modo
    private var tinta: Color { modo == .dark ? .white : Color(red: 0.12, green: 0.09, blue: 0.22) }

    private enum Ancho: CaseIterable { case entera, sinRotulo, sinMando, justa, minima }

    var body: some View {
        HStack(spacing: 6) {
            // La primera versión que cabe en el ancho que tenga la barra.
            ViewThatFits(in: .horizontal) {
                ForEach(Ancho.allCases, id: \.self) { fila($0) }
            }
            .frame(maxWidth: .infinity)
            Tirador().frame(width: 14, height: 40).help("Arrastra para estrechar o ensanchar la barra")
        }
        .foregroundColor(tinta)
        .padding(.leading, 14).padding(.trailing, 6)
        .frame(height: App.altoBarra)
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .onPreferenceChange(Sitios.self) { s in MainActor.assumeIsolated { e.botones = s } }
    }

    private func fila(_ a: Ancho) -> some View {
        let todas = Ventana.todas.allSatisfy { e.minimizadas.contains($0.id) }
        return HStack(spacing: 10) {
            if a != .justa && a != .minima {
                Text("OMNIA").font(.system(size: 17, weight: .bold)).kerning(2.5).fixedSize().accessibilityAddTraits(.isHeader)
                Spacer(minLength: 0)
            }
            Iconos(e: e, hueco: a == .entera || a == .sinRotulo ? 82 : (a == .minima ? 48 : 52), nombres: a == .entera || a == .sinRotulo)
                // Con los iconos juntos hace falta sitio a los lados para que crezcan sin salirse.
                .padding(.horizontal, a == .entera || a == .sinRotulo ? 0 : 20)
                .zIndex(1)
            if a != .justa && a != .minima { Spacer(minLength: 0) }
            if a == .entera { Text("Transparencia").font(.system(size: 13)).fixedSize() }
            if a == .entera || a == .sinRotulo { Slider(value: $e.transparencia, in: 0...1).frame(width: 100).controlSize(.small).accessibilityLabel("Transparencia") }
            if a != .minima {
                Pastilla(texto: todas ? "Mostrar todo" : "Minimizar todo", simbolo: a == .entera ? nil : (todas ? "rectangle.stack" : "minus"), tinta: tinta) { App.uno.minimizarTodo() }
                    .help(todas ? "Mostrar todo" : "Minimizar todo")
            }
        }
    }
}

/// Los seis iconos, que crecen al pasar el ratón como en el Dock.
private struct Iconos: View {
    @ObservedObject var e: Estado
    let hueco: CGFloat
    let nombres: Bool
    private static let lado: CGFloat = 42
    private static let crece: CGFloat = 0.55

    private func centro(_ i: Int) -> CGFloat { (CGFloat(i) + 0.5) * hueco }
    private func escala(_ i: Int) -> CGFloat {
        guard let x = e.raton, !App.quieto else { return 1 }
        let d = abs(x - centro(i)) / 105
        return d >= 1 ? 1 : 1 + Iconos.crece * (cos(.pi * d) + 1) / 2
    }
    /// Los vecinos se apartan lo justo, repartido a los dos lados, para que los iconos no se pisen.
    private func aparta(_ i: Int) -> CGFloat {
        let libre = hueco - Iconos.lado - 6
        let extra = (0..<Ventana.todas.count).map { max(0, Iconos.lado * (escala($0) - 1) - libre) }
        let total = extra.reduce(0, +)
        return extra[..<i].reduce(0, +) + extra[i] / 2 - total / 2
    }
    private var elegido: Int? {
        guard let x = e.raton else { return nil }
        return min(Ventana.todas.count - 1, max(0, Int(x / hueco)))
    }

    var body: some View {
        HStack(spacing: 0) {
            ForEach(Array(Ventana.todas.enumerated()), id: \.element.id) { i, v in
                let abierta = !e.minimizadas.contains(v.id)
                Button { App.uno.pulsar(v.id) } label: {
                    VStack(spacing: 3) {
                        Icono(v: v, lado: Iconos.lado)
                            .background(GeometryReader { g in Color.clear.preference(key: Sitios.self, value: [v.id: g.frame(in: .global)]) })
                            .scaleEffect(escala(i), anchor: e.haciaArriba ? .bottom : .top)
                            .overlay(alignment: e.haciaArriba ? .top : .bottom) { if elegido == i { etiqueta(v.titulo, i) } }
                            .offset(x: aparta(i))
                        if nombres { Text(v.titulo).font(.system(size: 11, weight: .medium)).fixedSize().opacity(e.raton == nil ? 1 : 0) }
                        // Como en el Dock: un punto si la ventana está abierta.
                        Circle().frame(width: 4, height: 4).opacity(abierta && e.raton == nil ? 0.9 : 0)
                    }
                    .frame(width: hueco, height: App.altoBarra)
                    .contentShape(Rectangle())
                }
                .buttonStyle(.plain)
                .zIndex(elegido == i ? 2 : 1)
                .accessibilityLabel(v.titulo)
                .accessibilityValue(abierta ? "abierta" : "minimizada")
            }
        }
        .contentShape(Rectangle())
        .onContinuousHover { f in
            switch f {
            case .active(let p):
                if e.raton == nil { App.uno.barraDelante() }
                withAnimation(e.raton == nil ? .easeOut(duration: 0.14) : nil) { e.raton = p.x }
            case .ended: withAnimation(.easeOut(duration: 0.18)) { e.raton = nil }
            }
        }
    }

    private func etiqueta(_ t: String, _ i: Int) -> some View {
        let fuera = Iconos.lado * (escala(i) - 1) + 27
        return Text(t).font(.system(size: 12, weight: .semibold)).fixedSize().foregroundColor(.white)
            .padding(.horizontal, 9).frame(height: 22)
            .background(Capsule().fill(Color(red: 0.12, green: 0.09, blue: 0.22).opacity(0.94)))
            .offset(y: e.haciaArriba ? -fuera : fuera)
            .allowsHitTesting(false)
            .accessibilityHidden(true)
    }
}

private struct Icono: View {
    let v: Ventana
    let lado: CGFloat
    var body: some View {
        let forma = RoundedRectangle(cornerRadius: lado * 0.24, style: .continuous)
        Image(systemName: v.simbolo)
            // Dibujado grande y reducido, para que siga nítido al crecer.
            .resizable().aspectRatio(contentMode: .fit).font(.system(size: 40, weight: .medium))
            .frame(width: lado * 0.54, height: lado * 0.50)
            .foregroundColor(.white)
            .frame(width: lado, height: lado)
            .background(forma.fill(LinearGradient(colors: [Color(nsColor: v.colores.0), Color(nsColor: v.colores.1)], startPoint: .top, endPoint: .bottom)))
            .overlay(forma.strokeBorder(LinearGradient(colors: [.white.opacity(0.65), .white.opacity(0.12)], startPoint: .top, endPoint: .bottom), lineWidth: 1))
            .shadow(color: .black.opacity(0.25), radius: 3, y: 1.5)
    }
}

private struct Pastilla: View {
    let texto: String
    var simbolo: String?
    let tinta: Color
    let accion: () -> Void

    var body: some View {
        Button(action: accion) {
            Group {
                if let simbolo { Image(systemName: simbolo).font(.system(size: 14, weight: .semibold)).frame(width: 36) }
                else { Text(texto).font(.system(size: 13, weight: .semibold)).fixedSize().padding(.horizontal, 13) }
            }
            .frame(height: 34)
            .background(Capsule().fill(.white.opacity(0.10)))
            .overlay(Capsule().strokeBorder(tinta.opacity(0.35), lineWidth: 1))
            .contentShape(Capsule())
        }
        .buttonStyle(.plain)
        .accessibilityLabel(texto)
    }
}

/// Asidero del extremo derecho para cambiar el ancho de la barra.
private struct Tirador: NSViewRepresentable {
    func makeNSView(context: Context) -> Vista { Vista() }
    func updateNSView(_ v: Vista, context: Context) { v.needsDisplay = true }

    final class Vista: NSView {
        private var desde: (raton: CGFloat, ancho: CGFloat)?
        override var mouseDownCanMoveWindow: Bool { false }
        override func acceptsFirstMouse(for event: NSEvent?) -> Bool { true }
        override func resetCursorRects() { addCursorRect(bounds, cursor: .resizeLeftRight) }
        override func draw(_ r: NSRect) {
            NSColor.labelColor.withAlphaComponent(0.55).setFill()
            for x in [4.5, 8.5] { NSBezierPath(roundedRect: NSRect(x: x, y: bounds.midY - 9, width: 1.5, height: 18), xRadius: 0.75, yRadius: 0.75).fill() }
        }
        override func mouseDown(with e: NSEvent) { desde = (NSEvent.mouseLocation.x, window?.frame.width ?? 0) }
        override func mouseDragged(with e: NSEvent) {
            guard let desde else { return }
            App.uno.anchoBarra(desde.ancho + NSEvent.mouseLocation.x - desde.raton)
        }
        override func mouseUp(with e: NSEvent) { desde = nil }
    }
}
