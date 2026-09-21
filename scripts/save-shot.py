from http.server import BaseHTTPRequestHandler, HTTPServer
import base64, json, os
OUT=os.environ.get('SHOT_OUT','/Users/momo/Documents/projects/bubblegum-kingdom/dev-docs/v1.0/evidence')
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
        data=json.loads(self.rfile.read(n))
        path=os.path.join(OUT, data['name'])
        open(path,'wb').write(base64.b64decode(data['png'].split(',')[-1]))
        self.send_response(200); self._cors(); self.end_headers(); self.wfile.write(('ok:'+data['name']).encode())
    def log_message(self,*a): pass
HTTPServer(('127.0.0.1',8799),H).serve_forever()
