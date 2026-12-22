#!/usr/bin/env python3
"""Encrypt books.json into books.enc.json with the gallery password.

The password is read from the macOS Keychain (service "book-gallery"). Set or change it with:
    security add-generic-password -U -a "$USER" -s book-gallery -w
(it asks for the password twice and never shows it).

Encryption: PBKDF2-SHA256 (600,000 rounds) derives 64 bytes from the password and a random salt;
the first 32 are an AES-256-CBC key, the last 32 an HMAC-SHA256 key (encrypt-then-MAC).
The website (app.js) reverses this with the browser's Web Crypto API.
Only the Python standard library and the openssl command are used.
"""
import base64, hashlib, hmac, json, os, subprocess, sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PLAIN = os.path.join(ROOT, 'books.json')
ENC = os.path.join(ROOT, 'books.enc.json')
ITER = 600_000
b64 = lambda b: base64.b64encode(b).decode()


def password():
    if os.environ.get('BOOKS_PASSWORD'):  # for testing only
        return os.environ['BOOKS_PASSWORD']
    r = subprocess.run(['security', 'find-generic-password', '-s', 'book-gallery', '-w'], capture_output=True, text=True)
    if r.returncode != 0:
        sys.exit('No gallery password in the Keychain yet. Set one with:\n'
                 '  security add-generic-password -U -a "$USER" -s book-gallery -w')
    return r.stdout.rstrip('\n')


def derive(pw, salt):
    k = hashlib.pbkdf2_hmac('sha256', pw.encode(), salt, ITER, 64)
    return k[:32], k[32:]


def main():
    pw = password()
    data = json.load(open(PLAIN, encoding='utf-8'))  # check it parses before encrypting
    plain = json.dumps(data, ensure_ascii=False, separators=(',', ':')).encode()

    # Keep the old salt while the password is unchanged, so devices that remember it stay unlocked.
    salt = None
    if os.path.exists(ENC):
        old = json.load(open(ENC))
        s = base64.b64decode(old['salt'])
        _, mk = derive(pw, s)
        if hmac.compare_digest(hmac.new(mk, base64.b64decode(old['iv']) + base64.b64decode(old['ct']), 'sha256').digest(),
                               base64.b64decode(old['mac'])):
            salt = s
    if salt is None:
        salt = os.urandom(16)
    ek, mk = derive(pw, salt)
    iv = os.urandom(16)
    ct = subprocess.run(['openssl', 'enc', '-aes-256-cbc', '-K', ek.hex(), '-iv', iv.hex()],
                        input=plain, capture_output=True, check=True).stdout
    mac = hmac.new(mk, iv + ct, 'sha256').digest()
    out = {'v': 1, 'kdf': 'PBKDF2-SHA256', 'iter': ITER, 'salt': b64(salt), 'iv': b64(iv), 'ct': b64(ct), 'mac': b64(mac)}
    with open(ENC, 'w') as f:
        json.dump(out, f, indent=1)
        f.write('\n')
    print(f'Encrypted {len(data)} books into books.enc.json')


if __name__ == '__main__':
    main()
