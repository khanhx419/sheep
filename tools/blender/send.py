# Send a Python file (or -c code) to the Blender bridge and print its reply.
import socket, sys
code = sys.argv[2] if sys.argv[1] == '-c' else open(sys.argv[1], encoding='utf-8').read()
with socket.create_connection(('127.0.0.1', 9876), timeout=120) as s:
    s.sendall(code.encode('utf-8') + b'\0')
    s.shutdown(socket.SHUT_WR)
    reply = b''
    while chunk := s.recv(65536):
        reply += chunk
print(reply.decode('utf-8'))
sys.exit(0 if reply.startswith(b'OK') else 1)
