"""Builds the app's signing key from a secret phrase, the same key every time.
The phrase lives only in the GitHub secret OVERHEAD_KEY_SEED, never in this repo."""
import sys, hashlib, datetime
from Crypto.PublicKey import RSA
from cryptography import x509
from cryptography.x509.oid import NameOID
from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.serialization import pkcs12

seed, out, password = sys.argv[1].encode(), sys.argv[2], sys.argv[3].encode()

class Stream:
    def __init__(self, seed): self.seed, self.n, self.buf = seed, 0, b''
    def __call__(self, k):
        while len(self.buf) < k:
            self.buf += hashlib.sha512(self.seed + self.n.to_bytes(8, 'big')).digest(); self.n += 1
        r, self.buf = self.buf[:k], self.buf[k:]
        return r

rsa = RSA.generate(2048, randfunc=Stream(hashlib.sha256(b'overhead-remote/' + seed).digest()))
key = serialization.load_pem_private_key(rsa.export_key('PEM'), password=None)
name = x509.Name([x509.NameAttribute(NameOID.COMMON_NAME, 'Overhead remote')])
cert = (x509.CertificateBuilder().subject_name(name).issuer_name(name).public_key(key.public_key()).serial_number(1)
        .not_valid_before(datetime.datetime(2026, 1, 1, tzinfo=datetime.timezone.utc))
        .not_valid_after(datetime.datetime(2076, 1, 1, tzinfo=datetime.timezone.utc))
        .sign(key, hashes.SHA256()))
open(out, 'wb').write(pkcs12.serialize_key_and_certificates(b'overhead', key, cert, None, serialization.BestAvailableEncryption(password)))
print('signing key fingerprint', cert.fingerprint(hashes.SHA256()).hex()[:16])
