from http.server import BaseHTTPRequestHandler, HTTPServer
import base64, json, os
OUT='/Users/momo/Documents/projects/bubblegum-kingdom/output/v1.0/e2e-evidence'
os.makedirs(OUT, exist_ok=True)
class H(BaseHTTPRequestHandler):
    def _cors(self):
        self.send_header('Access-Control-Allow-Origin','*')
        self.send_header('Access-Control-Allow-Methods','POST,OPTIONS')
        self.send_header('Access-Control-Allow-Headers','Content-Type')
    def do_OPTIONS(self):
        self.send_response(204); self._cors(); self.end_headers()
    def do_POST(self):
        n=int(self.headers.get('Content-Length','0'))
        body=self.rfile.read(n)
        try:
            data=json.loads(body)
            name=data['name']
            b64=data['png'].split(',')[-1]
            path=os.path.join(OUT, name)
            open(path,'wb').write(base64.b64decode(b64))
            self.send_response(200); self._cors(); self.end_headers(); self.wfile.write(('ok:'+name).encode())
        except Exception as e:
            self.send_response(500); self._cors(); self.end_headers(); self.wfile.write(str(e).encode())
    def log_message(self,*a):
        pass
HTTPServer(('127.0.0.1',8799), H).serve_forever()
