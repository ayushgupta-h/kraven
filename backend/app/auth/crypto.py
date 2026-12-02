import hashlib
import hmac
import os
from cryptography.hazmat.primitives.ciphers.aead import AESGCM

_SCRYPT_KEYLEN = 64


def _get_app_secret_key() -> bytes:
    raw = os.getenv("APP_SECRET") or "internops-dev-fallback-secret-change-in-prod"
    return hashlib.sha256(raw.encode("utf-8")).digest()


def hash_password(password: str) -> str:
    salt = os.urandom(16).hex()
    derived = hashlib.scrypt(
        password.encode("utf-8"),
        salt=salt.encode("utf-8"),
        n=16384,
        r=8,
        p=1,
        dklen=_SCRYPT_KEYLEN,
    ).hex()
    return f"{salt}:{derived}"


def verify_password(password: str, stored_hash: str) -> bool:
    parts = stored_hash.split(":")
    if len(parts) != 2:
        return False
    salt, key_hex = parts
    if not salt or not key_hex:
        return False
    try:
        expected = bytes.fromhex(key_hex)
        actual = hashlib.scrypt(
            password.encode("utf-8"),
            salt=salt.encode("utf-8"),
            n=16384,
            r=8,
            p=1,
            dklen=_SCRYPT_KEYLEN,
        )
        if len(expected) != len(actual):
            return False
        return hmac.compare_digest(expected, actual)
    except Exception:
        return False


def hash_session_token(token: str) -> str:
    return hashlib.sha256(token.encode("utf-8")).hexdigest()


def generate_opaque_token(num_bytes: int = 32) -> str:
    return os.urandom(num_bytes).hex()


def encrypt_secret(plaintext: str) -> str:
    if not plaintext:
        return ""
    key = _get_app_secret_key()
    iv = os.urandom(12)
    encrypted_with_tag = AESGCM(key).encrypt(iv, plaintext.encode("utf-8"), None)
    ciphertext = encrypted_with_tag[:-16]
    tag = encrypted_with_tag[-16:]
    return f"{iv.hex()}:{tag.hex()}:{ciphertext.hex()}"


def decrypt_secret(ciphertext: str) -> str:
    if not ciphertext:
        return ""
    parts = ciphertext.split(":")
    if len(parts) != 3:
        return ""
    iv_hex, tag_hex, data_hex = parts
    key = _get_app_secret_key()
    iv = bytes.fromhex(iv_hex)
    tag = bytes.fromhex(tag_hex)
    data = bytes.fromhex(data_hex)
    decrypted = AESGCM(key).decrypt(iv, data + tag, None)
    return decrypted.decode("utf-8")
