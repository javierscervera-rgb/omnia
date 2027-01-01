import AppKit
import SwiftUI
import WebKit

@main
@MainActor
final class App: NSObject, NSApplicationDelegate, NSMenuItemValidation, NSWindowDelegate {
    static let uno = App()
    static func main() {
        let a = NSApplication.shared
        a.delegate = uno
        a.setActivationPolicy(.regular)
        a.run()
    }

    private(set) var paneles: [Panel] = []
    let estado = Estado()
    private var barra: VentanaBarra!
    private let cristalBarra = Cristal(radio: 28)
    private var icono: NSStatusItem?
    private var observador: NSKeyValueObservation?
    static let altoBarra: CGFloat = 78
    /// Lo justo para los seis iconos.
    static let anchoMinimo: CGFloat = 336
    /// Aire transparente encima y debajo de la barra, para que los iconos puedan crecer fuera de ella.
    static let aire: CGFloat = 56
    static let hueco: CGFloat = 14

    func applicationDidFinishLaunching(_ n: Notification) {
        #if PRUEBAS
        Pruebas.preparar()
        #endif
        Memoria.estrenarReparto()
        aplicarAspecto()
        menus()
        montarBarra()
        for v in Ventana.todas {
            let p = Panel(v, marco: Memoria.marco(v.id).flatMap(dentro) ?? sitio(de: v))
            paneles.append(p)
            if Memoria.minimizada(v.id) { p.minimizar(true, animado: false) }
        }
        NotificationCenter.default.addObserver(self, selector: #selector(refrescar), name: .cambio, object: nil)
        observador = NSApp.observe(\.effectiveAppearance) { [weak self] _, _ in Task { @MainActor in self?.pintarBarra() } }
        refrescar()
        mostrar()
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
    /// Lo que deja libre la barra: si está arriba del todo, lo de debajo; si no, la pantalla entera.
    func zonaLibre(en s: NSScreen?) -> NSRect {
        let p = s?.visibleFrame ?? pantallaMac, h = App.hueco
        let b = vidrioBarra, arriba = b.intersects(p) && b.maxY > p.maxY - 90 ? App.altoBarra + h : 0
        return NSRect(x: p.minX + h, y: p.minY + h, width: p.width - 2 * h, height: p.height - 2 * h - arriba)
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
        barra.setFrame(conAire(marcoBarra), display: true)
        orientarBarra()
        for p in paneles { p.colocar(sitio(de: p.datos)) }
        mostrar()
    }

    // MARK: Barra

    private var marcoBarra: NSRect {
        let p = pantallaMac
        return NSRect(x: p.minX + App.hueco, y: p.maxY - App.hueco - App.altoBarra, width: p.width - 2 * App.hueco, height: App.altoBarra)
    }
    private func conAire(_ r: NSRect) -> NSRect { r.insetBy(dx: 0, dy: -App.aire) }
    /// La barra que se ve, sin el aire.
    private var vidrioBarra: NSRect { barra.frame.insetBy(dx: 0, dy: App.aire) }
    private func orientarBarra() {
        let p = barra.screen?.visibleFrame ?? pantallaMac, si = barra.frame.midY < p.midY
        if estado.haciaArriba != si { estado.haciaArriba = si }
    }
    private func montarBarra() {
        barra = VentanaBarra(marco: conAire(Memoria.marco("barra").flatMap(dentro) ?? marcoBarra), redimensionable: true)
        barra.title = "OMNIA"
        barra.isMovableByWindowBackground = true
        barra.minSize = NSSize(width: App.anchoMinimo, height: App.altoBarra + 2 * App.aire)
        barra.maxSize = NSSize(width: 10000, height: App.altoBarra + 2 * App.aire)
        barra.delegate = self
        let raiz = NSView(frame: NSRect(origin: .zero, size: barra.frame.size))
        barra.contentView = raiz
        let contenido = NSHostingView(rootView: Barra(e: estado))
        for v in [cristalBarra, contenido] as [NSView] {
            v.frame = raiz.bounds
            v.autoresizingMask = [.width, .height]
            raiz.addSubview(v)
        }
        cristalBarra.frame = raiz.bounds.insetBy(dx: 0, dy: App.aire)
        // La sombra la marcaría también alrededor del aire.
        barra.hasShadow = false
        orientarBarra()
        pintarBarra()
    }
    private func pintarBarra() { cristalBarra.poner(claro: NSApp.effectiveAppearance.bestMatch(from: [.aqua, .darkAqua]) == .aqua) }
    func anchoBarra(_ a: CGFloat) {
        var f = barra.frame
        f.size.width = min(max(App.anchoMinimo, a), (barra.screen?.visibleFrame.maxX ?? 10000) - App.hueco - f.minX)
        barra.setFrame(f, display: true)
        guardarBarra()
    }
    private func guardarBarra() { Memoria.guardar(marco: vidrioBarra, "barra") }
    func windowDidMove(_ n: Notification) { guardarBarra(); orientarBarra() }
    func windowDidEndLiveResize(_ n: Notification) { guardarBarra() }

    /// Dónde está en la pantalla del Mac el botón de una ventana.
    func boton(_ id: String) -> NSRect? {
        guard let r = estado.botones[id], r.width > 1, barra.isVisible else { return nil }
        return NSRect(x: barra.frame.minX + r.minX, y: barra.frame.maxY - r.maxY, width: r.width, height: r.height)
    }

    /// Los iconos crecen por encima de las ventanas.
    func barraDelante() { barra.orderFront(nil) }

    /// Quien pide al Mac «Reducir movimiento» no ve ni el efecto Aladino ni los iconos creciendo.
    static var quieto: Bool {
        #if PRUEBAS
        return false
        #else
        return NSWorkspace.shared.accessibilityDisplayShouldReduceMotion
        #endif
    }

    @objc private func refrescar() { estado.minimizadas = Set(paneles.filter(\.minimizada).map(\.datos.id)) }

    /// Como en el Dock: trae la ventana si no está delante y la minimiza si ya lo está.
    func pulsar(_ id: String) {
        guard let p = paneles.first(where: { $0.datos.id == id }) else { return }
        if p.minimizada { return p.minimizar(false) }
        let delante = NSApp.orderedWindows.first { w in paneles.contains { $0.ventana === w } }
        if delante === p.ventana { p.minimizar(true) } else { p.ventana.makeKeyAndOrderFront(nil) }
    }
    func minimizarTodo() {
        let si = !paneles.allSatisfy(\.minimizada)
        for p in paneles { p.minimizar(si) }
    }
    private func mostrar() {
        barra.level = Memoria.encima ? .floating : .normal
        for p in paneles { p.subirNivel() }
        for p in paneles where !p.minimizada { p.ventana.orderFront(nil) }
        barra.orderFront(nil)
        paneles.last { !$0.minimizada }?.ventana.makeKey()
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
            cosa("Minimizar o mostrar todo", #selector(menuTodo), "0", .command, self),
            cosa("Minimizar ventana", #selector(menuMinimizar), "m", .command, self),
            cosa("Recargar ventana", #selector(menuRecargar), "r", .command, self),
            cosa("Letra más grande", #selector(menuMas), "+", .command, self), cosa("Letra más pequeña", #selector(menuMenos), "-", .command, self), .separator(),
            cosa("Noche", #selector(menuAspecto(_:)), "", .command, self, "noche"), cosa("Día", #selector(menuAspecto(_:)), "", .command, self, "dia"),
            cosa("Como el Mac", #selector(menuAspecto(_:)), "", .command, self, "mac"), .separator(),
            cosa("Siempre por encima de otras apps", #selector(menuEncima), "", .command, self),
            cosa("Volver a colocar las ventanas", #selector(colocarTodo), "", .command, self),
        ]))
        b.addItem(menu("Ventanas", Ventana.todas.enumerated().map { i, v in cosa(v.titulo, #selector(menuVentana(_:)), "\(i + 1)", .command, self, v.id) }))
        NSApp.mainMenu = b

        // Icono arriba a la derecha, para traer las ventanas desde cualquier app.
        let s = NSStatusBar.system.statusItem(withLength: NSStatusItem.squareLength)
        s.button?.image = NSImage(systemSymbolName: "square.stack.3d.up.fill", accessibilityDescription: "OMNIA")
        let m = NSMenu()
        for i in [cosa("Mostrar OMNIA", #selector(traer), "", .command, self),
                  cosa("Ocultar las ventanas", #selector(NSApplication.hide(_:)), "", .command, NSApp), .separator(), cosa("Salir de OMNIA", #selector(NSApplication.terminate(_:)))] { m.addItem(i) }
        s.menu = m
        icono = s
    }
    func validateMenuItem(_ i: NSMenuItem) -> Bool {
        if i.action == #selector(menuEncima) { i.state = Memoria.encima ? .on : .off }
        if i.action == #selector(menuAspecto(_:)) { i.state = Memoria.aspecto == i.representedObject as? String ? .on : .off }
        if i.action == #selector(menuMinimizar) { return activo != nil }
        if [#selector(menuMas), #selector(menuMenos)].contains(i.action) { return activo?.datos.lienzo == nil && activo != nil }
        return true
    }
    private var activo: Panel? { paneles.first { $0.ventana.isKeyWindow } }
    @objc private func traer() { NSApp.activate(ignoringOtherApps: true); mostrar() }
    @objc private func menuVentana(_ i: NSMenuItem) { if let id = i.representedObject as? String { pulsar(id) } }
    @objc private func menuTodo() { minimizarTodo() }
    @objc private func menuMinimizar() { activo?.minimizar(true) }
    @objc private func menuRecargar() { activo?.recargar() }
    @objc private func menuMas() { if let w = activo?.web { w.pageZoom = min(2, w.pageZoom + 0.1) } }
    @objc private func menuMenos() { if let w = activo?.web { w.pageZoom = max(0.6, w.pageZoom - 0.1) } }
    @objc private func menuEncima() { Memoria.encima.toggle(); mostrar() }
    @objc private func menuAspecto(_ i: NSMenuItem) { Memoria.aspecto = i.representedObject as? String ?? "noche"; aplicarAspecto() }
    private func aplicarAspecto() {
        NSApp.appearance = Memoria.aspecto == "mac" ? nil : NSAppearance(named: Memoria.aspecto == "dia" ? .aqua : .darkAqua)
    }
}

/// La barra no se queda con el teclado: al pulsarla, se sigue escribiendo donde se estaba.
final class VentanaBarra: VentanaLibre {
    override var canBecomeKey: Bool { false }
    override var canBecomeMain: Bool { false }
    /// El aire transparente de arriba queda bajo la barra de menús: que el sistema no la empuje hacia abajo.
    override func constrainFrameRect(_ r: NSRect, to s: NSScreen?) -> NSRect { r }
}
