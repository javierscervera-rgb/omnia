import AppKit
import SwiftUI
import WebKit

@main
@MainActor
final class App: NSObject, NSApplicationDelegate, NSMenuItemValidation {
    static let uno = App()
    static func main() {
        let a = NSApplication.shared
        a.delegate = uno
        a.setActivationPolicy(.regular)
        a.run()
    }

    private(set) var paneles: [Panel] = []
    let estado = Estado()
    private var barra: VentanaLibre!
    private let cristalBarra = Cristal(radio: 31)
    private var icono: NSStatusItem?
    private var observador: NSKeyValueObservation?
    static let altoBarra: CGFloat = 62
    static let hueco: CGFloat = 14

    func applicationDidFinishLaunching(_ n: Notification) {
        #if PRUEBAS
        Pruebas.preparar()
        #endif
        aplicarAspecto()
        menus()
        montarBarra()
        for v in Ventana.todas {
            let p = Panel(v, marco: Memoria.marco(v.id).flatMap(dentro) ?? sitio(de: v))
            paneles.append(p)
            if Memoria.plegada(v.id) { p.plegar(true, animado: false) }
        }
        NotificationCenter.default.addObserver(self, selector: #selector(refrescar), name: .cambio, object: nil)
        observador = NSApp.observe(\.effectiveAppearance) { [weak self] _, _ in Task { @MainActor in self?.pintarBarra() } }
        refrescar()
        ir(a: Memoria.pantalla)
        NSApp.activate(ignoringOtherApps: true)
        #if PRUEBAS
        Pruebas.empezar()
        #endif
    }

    func applicationShouldTerminateAfterLastWindowClosed(_ s: NSApplication) -> Bool { false }
    func applicationShouldHandleReopen(_ s: NSApplication, hasVisibleWindows v: Bool) -> Bool { mostrar(); return true }
    func applicationSupportsSecureRestorableState(_ app: NSApplication) -> Bool { true }

    // MARK: Colocar

    private var pantallaMac: NSRect { (NSScreen.main ?? NSScreen.screens[0]).visibleFrame }
    /// Todo lo que queda debajo de la barra.
    func zonaLibre(en s: NSScreen?) -> NSRect {
        let p = s?.visibleFrame ?? pantallaMac, h = App.hueco
        return NSRect(x: p.minX + h, y: p.minY + h, width: p.width - 2 * h, height: p.height - App.altoBarra - 3 * h)
    }
    private func sitio(de v: Ventana) -> NSRect {
        let z = zonaLibre(en: nil), h = App.hueco, s = v.sitio
        var r = NSRect(x: z.minX + s.minX * (z.width + h), y: 0, width: s.width * (z.width + h) - h, height: s.height * (z.height + h) - h)
        if let l = v.lienzo {
            r.size.height = (r.width - 12) * l.height / l.width + Panel.altoTitulo + 6
            let tope = s.height * (z.height + h) - h
            if r.height > tope { r.size = NSSize(width: (tope - Panel.altoTitulo - 6) * l.width / l.height + 12, height: tope) }
        }
        r.origin.y = z.maxY - s.minY * (z.height + h) - r.height
        return r
    }
    /// Si el sitio guardado ya no se ve (se quitó una pantalla), se usa el de siempre.
    private func dentro(_ r: NSRect) -> NSRect? {
        NSScreen.screens.contains { $0.visibleFrame.insetBy(dx: 40, dy: 40).intersects(NSRect(x: r.minX, y: r.maxY - 46, width: r.width, height: 46)) } ? r : nil
    }
    @objc func colocarTodo() {
        Memoria.olvidarSitios()
        barra.setFrame(marcoBarra, display: true)
        for p in paneles { p.colocar(sitio(de: p.datos)) }
        mostrar()
    }

    // MARK: Barra

    private var marcoBarra: NSRect {
        let p = pantallaMac
        return NSRect(x: p.minX + App.hueco, y: p.maxY - App.hueco - App.altoBarra, width: p.width - 2 * App.hueco, height: App.altoBarra)
    }
    private func montarBarra() {
        barra = VentanaLibre(marco: marcoBarra, redimensionable: false)
        barra.title = "OMNIA"
        barra.isMovableByWindowBackground = true
        let raiz = NSView(frame: NSRect(origin: .zero, size: barra.frame.size))
        barra.contentView = raiz
        let contenido = NSHostingView(rootView: Barra(e: estado))
        for v in [cristalBarra, contenido] as [NSView] {
            v.frame = raiz.bounds
            v.autoresizingMask = [.width, .height]
            raiz.addSubview(v)
        }
        pintarBarra()
    }
    private func pintarBarra() { cristalBarra.poner(claro: NSApp.effectiveAppearance.bestMatch(from: [.aqua, .darkAqua]) == .aqua) }
    @objc private func refrescar() { estado.plegadas = Set(paneles.filter(\.plegada).map(\.datos.id)) }

    private var visibles: [Panel] { paneles.filter { $0.datos.pantalla == estado.pantalla } }

    func ir(a p: Pantalla) {
        estado.pantalla = p
        Memoria.pantalla = p
        for x in paneles where x.datos.pantalla != p { x.ventana.orderOut(nil) }
        mostrar()
    }
    func pulsar(_ id: String) {
        guard let p = paneles.first(where: { $0.datos.id == id }) else { return }
        p.alternarPliegue()
        if !p.plegada { p.ventana.makeKeyAndOrderFront(nil) }
    }
    func plegarTodo() {
        let si = !visibles.allSatisfy(\.plegada)
        for p in visibles { p.plegar(si) }
    }
    private func mostrar() {
        barra.level = Memoria.encima ? .floating : .normal
        barra.orderFront(nil)
        for p in visibles { p.subirNivel(); p.ventana.orderFront(nil) }
        visibles.first { !$0.plegada }?.ventana.makeKey()
    }

    // MARK: Menús

    private func menu(_ titulo: String, _ cosas: [NSMenuItem]) -> NSMenuItem {
        let i = NSMenuItem(), m = NSMenu(title: titulo)
        for c in cosas { m.addItem(c) }
        i.submenu = m
        return i
    }
    private func cosa(_ t: String, _ s: Selector?, _ k: String = "", _ mod: NSEvent.ModifierFlags = .command, _ destino: AnyObject? = nil, _ marca: String? = nil) -> NSMenuItem {
        let i = NSMenuItem(title: t, action: s, keyEquivalent: k)
        i.keyEquivalentModifierMask = mod
        i.target = destino
        i.representedObject = marca
        return i
    }
    private func menus() {
        let b = NSMenu()
        b.addItem(menu("OMNIA", [
            cosa("Acerca de OMNIA", #selector(NSApplication.orderFrontStandardAboutPanel(_:))), .separator(),
            cosa("Ocultar OMNIA", #selector(NSApplication.hide(_:)), "h"),
            cosa("Ocultar otros", #selector(NSApplication.hideOtherApplications(_:)), "h", [.command, .option]), .separator(),
            cosa("Salir de OMNIA", #selector(NSApplication.terminate(_:)), "q"),
        ]))
        b.addItem(menu("Archivo", [cosa("Imprimir…", #selector(VistaPDF.imprimirVentana(_:)), "p"), cosa("Cerrar", #selector(NSWindow.performClose(_:)), "w")]))
        // Sin este menú no funcionan copiar y pegar dentro de las webs.
        b.addItem(menu("Edición", [
            cosa("Deshacer", Selector(("undo:")), "z"), cosa("Rehacer", Selector(("redo:")), "z", [.command, .shift]), .separator(),
            cosa("Cortar", #selector(NSText.cut(_:)), "x"), cosa("Copiar", #selector(NSText.copy(_:)), "c"),
            cosa("Pegar", #selector(NSText.paste(_:)), "v"), cosa("Seleccionar todo", #selector(NSText.selectAll(_:)), "a"),
        ]))
        b.addItem(menu("Ver", [
            cosa("Templo", #selector(verTemplo), "1", .command, self), cosa("Despacho", #selector(verDespacho), "2", .command, self), .separator(),
            cosa("Plegar o desplegar todo", #selector(menuPlegar), "0", .command, self),
            cosa("Recargar ventana", #selector(menuRecargar), "r", .command, self),
            cosa("Letra más grande", #selector(menuMas), "+", .command, self), cosa("Letra más pequeña", #selector(menuMenos), "-", .command, self), .separator(),
            cosa("Noche", #selector(menuAspecto(_:)), "", .command, self, "noche"), cosa("Día", #selector(menuAspecto(_:)), "", .command, self, "dia"),
            cosa("Como el Mac", #selector(menuAspecto(_:)), "", .command, self, "mac"), .separator(),
            cosa("Siempre por encima de otras apps", #selector(menuEncima), "", .command, self),
            cosa("Volver a colocar las ventanas", #selector(colocarTodo), "", .command, self),
        ]))
        NSApp.mainMenu = b

        // Icono arriba a la derecha, para traer las ventanas desde cualquier app.
        let s = NSStatusBar.system.statusItem(withLength: NSStatusItem.squareLength)
        s.button?.image = NSImage(systemSymbolName: "square.stack.3d.up.fill", accessibilityDescription: "OMNIA")
        let m = NSMenu()
        for i in [cosa("Templo", #selector(traerTemplo), "", .command, self), cosa("Despacho", #selector(traerDespacho), "", .command, self),
                  cosa("Ocultar las ventanas", #selector(NSApplication.hide(_:)), "", .command, NSApp), .separator(), cosa("Salir de OMNIA", #selector(NSApplication.terminate(_:)))] { m.addItem(i) }
        s.menu = m
        icono = s
    }
    func validateMenuItem(_ i: NSMenuItem) -> Bool {
        if i.action == #selector(menuEncima) { i.state = Memoria.encima ? .on : .off }
        if i.action == #selector(menuAspecto(_:)) { i.state = Memoria.aspecto == i.representedObject as? String ? .on : .off }
        if [#selector(menuMas), #selector(menuMenos)].contains(i.action) { return activo?.datos.lienzo == nil && activo != nil }
        return true
    }
    private var activo: Panel? { paneles.first { $0.ventana.isKeyWindow } }
    @objc private func verTemplo() { ir(a: .templo) }
    @objc private func verDespacho() { ir(a: .despacho) }
    @objc private func traerTemplo() { NSApp.activate(ignoringOtherApps: true); ir(a: .templo) }
    @objc private func traerDespacho() { NSApp.activate(ignoringOtherApps: true); ir(a: .despacho) }
    @objc private func menuPlegar() { plegarTodo() }
    @objc private func menuRecargar() { activo?.recargar() }
    @objc private func menuMas() { if let w = activo?.web { w.pageZoom = min(2, w.pageZoom + 0.1) } }
    @objc private func menuMenos() { if let w = activo?.web { w.pageZoom = max(0.6, w.pageZoom - 0.1) } }
    @objc private func menuEncima() { Memoria.encima.toggle(); mostrar() }
    @objc private func menuAspecto(_ i: NSMenuItem) { Memoria.aspecto = i.representedObject as? String ?? "noche"; aplicarAspecto() }
    private func aplicarAspecto() {
        NSApp.appearance = Memoria.aspecto == "mac" ? nil : NSAppearance(named: Memoria.aspecto == "dia" ? .aqua : .darkAqua)
    }
}
