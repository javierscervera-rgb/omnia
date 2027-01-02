"""Omnia de mentira: la misma página de contraseña y las mismas webs, con cámaras y misas inventadas."""
import http.server, json, os, sys
entrada = open(sys.argv[2], 'rb').read()
os.chdir(sys.argv[1])
class H(http.server.SimpleHTTPRequestHandler):
    def manda(self, estado, tipo, cuerpo):
        self.send_response(estado); self.send_header('Content-Type', tipo); self.send_header('Content-Length', str(len(cuerpo))); self.end_headers(); self.wfile.write(cuerpo)
    def do_GET(self):
        if self.path in ('/logo.png', '/favicon.png'): return super().do_GET()
        if 'sesion=1' not in (self.headers.get('Cookie') or ''): return self.manda(401, 'text/html; charset=utf-8', entrada)
        if self.path == '/api/camaras': return self.manda(200, 'application/json', json.dumps({'camaras': ['Presbiterio', 'Coro', 'Capilla del Santísimo']}).encode())
        if self.path == '/api/enlaces': return self.manda(200, 'application/json', json.dumps({'pantalla': 'https://claude.ai/share/inventado'}).encode())
        return super().do_GET()
    def do_POST(self):
        self.rfile.read(int(self.headers.get('Content-Length') or 0))
        self.send_response(303); self.send_header('Location', '/'); self.send_header('Set-Cookie', 'sesion=1; Path=/; HttpOnly'); self.send_header('Content-Length', '0'); self.end_headers()
http.server.ThreadingHTTPServer(('127.0.0.1', 8802), H).serve_forever()
