import AppKit
import SwiftUI

/// Barra de arriba: pantallas, ventanas, transparencia y plegar todo.
@MainActor
final class Estado: ObservableObject {
    @Published var pantalla = Memoria.pantalla
    @Published var plegadas: Set<String> = []
    @Published var transparencia = Memoria.transparencia {
        didSet { Memoria.transparencia = transparencia; NotificationCenter.default.post(name: .transparencia, object: nil) }
    }
}

struct Barra: View {
    @ObservedObject var e: Estado
    @Environment(\.colorScheme) private var modo
    private var tinta: Color { modo == .dark ? .white : Color(red: 0.12, green: 0.09, blue: 0.22) }
    private var visibles: [Ventana] { Ventana.todas.filter { $0.pantalla == e.pantalla } }

    var body: some View {
        HStack(spacing: 14) {
            Text("OMNIA").font(.system(size: 17, weight: .bold)).kerning(2.5).fixedSize().accessibilityAddTraits(.isHeader)
            HStack(spacing: 2) {
                ForEach(Pantalla.allCases, id: \.self) { p in
                    Pastilla(texto: p.rawValue, puesta: e.pantalla == p, tinta: tinta) { App.uno.ir(a: p) }
                }
            }.padding(3).background(Capsule().fill(.black.opacity(modo == .dark ? 0.28 : 0.08)))
            HStack(spacing: 4) {
                ForEach(visibles, id: \.id) { v in
                    Pastilla(texto: v.titulo, puesta: !e.plegadas.contains(v.id), tinta: tinta) { App.uno.pulsar(v.id) }
                        .help("Plegar o desplegar \(v.titulo)")
                }
            }
            Spacer(minLength: 4)
            Text("Transparencia").font(.system(size: 13)).fixedSize()
            Slider(value: $e.transparencia, in: 0...1).frame(width: 110).controlSize(.small).accessibilityLabel("Transparencia")
            Pastilla(texto: visibles.allSatisfy { e.plegadas.contains($0.id) } ? "Desplegar todo" : "Plegar todo", puesta: false, tinta: tinta, borde: true) { App.uno.plegarTodo() }
        }
        .foregroundColor(tinta)
        .padding(.horizontal, 20)
        .frame(maxWidth: .infinity, maxHeight: .infinity)
    }
}

struct Pastilla: View {
    let texto: String
    let puesta: Bool
    let tinta: Color
    var borde = false
    let accion: () -> Void

    var body: some View {
        Button(action: accion) {
            Text(texto).font(.system(size: 13, weight: .semibold)).fixedSize().foregroundColor(tinta)
                .padding(.horizontal, 14).frame(height: 34)
                .background(Capsule().fill(.white.opacity(puesta ? 0.30 : 0.001)))
                .overlay(Capsule().strokeBorder(tinta.opacity(puesta || borde ? 0.35 : 0), lineWidth: 1))
                .contentShape(Capsule())
        }
        .buttonStyle(.plain)
        .accessibilityAddTraits(puesta ? .isSelected : [])
    }
}
