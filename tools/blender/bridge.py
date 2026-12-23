# Live bridge: run this once inside an open Blender (Scripting tab > Open > Run Script).
# It listens on 127.0.0.1:9876 and executes Python sent by tools/blender/send.py on
# Blender's main thread, so scripts can build and tweak models in the open scene.
import bpy, socket, traceback, io, contextlib

HOST, PORT = '127.0.0.1', 9876
_ns = {'bpy': bpy}

def _serve():
    srv = bpy.app.driver_namespace.get('_bridge_srv')
    if srv is None:
        return None
    try:
        conn, _ = srv.accept()
    except BlockingIOError:
        return .2
    with conn:
        conn.settimeout(10)
        data = b''
        while not data.endswith(b'\0'):
            chunk = conn.recv(65536)
            if not chunk:
                break
            data += chunk
        out = io.StringIO()
        try:
            with contextlib.redirect_stdout(out):
                exec(compile(data.rstrip(b'\0').decode('utf-8'), '<bridge>', 'exec'), _ns)
            reply = 'OK\n' + out.getvalue()
        except Exception:
            reply = 'ERROR\n' + out.getvalue() + traceback.format_exc()
        conn.sendall(reply.encode('utf-8'))
    return .2

old = bpy.app.driver_namespace.pop('_bridge_srv', None)
if old:
    old.close()
srv = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
srv.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
srv.bind((HOST, PORT)); srv.listen(1); srv.setblocking(False)
bpy.app.driver_namespace['_bridge_srv'] = srv
if not bpy.app.timers.is_registered(_serve):
    bpy.app.timers.register(_serve, persistent=True)
print(f'Bridge listening on {HOST}:{PORT}')
