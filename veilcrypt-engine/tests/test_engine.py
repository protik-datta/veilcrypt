"""Local-only regression tests; fixtures, credentials and outputs are synthetic."""
import base64
import os
from pathlib import Path
import struct
import subprocess
import tempfile
import unittest

BINARY = os.environ['VEILCRYPT_TEST_BINARY']
VLT2_FIXTURE = 'VkxUMkhHWFTHxZErq99m8+S3VI8tSvtESSMrIClBfly7Aejyn5gWIq5P9lA215Z1CwBmaXh0dXJlLnR4dAMO869FPULOSJlMJzBu90dfTMPr7qNkEKm3ASa+pvcQ'


class EngineTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory(prefix='veilcrypt-test-')
        self.root = Path(self.temp.name)
        self.source = self.root / 'fixture.txt'
        self.data = b'Veilcrypt compatibility fixture\n'
        self.source.write_bytes(self.data)

    def tearDown(self):
        self.temp.cleanup()

    def run_engine(self, command, source, password=b'compatibility-test', legacy=False):
        args = [BINARY, command, str(source)]
        args.append(password.decode() if legacy else '--password-stdin')
        result = subprocess.run(args, input=b'' if legacy else password, cwd=self.root,
                                capture_output=True, timeout=5)
        self.assertGreaterEqual(result.returncode, 0, 'Engine terminated by a signal')
        diagnostics = result.stdout + result.stderr
        self.assertFalse(any(marker in diagnostics for marker in
                             [b'AddressSanitizer', b'UndefinedBehaviorSanitizer', b'runtime error:']),
                         'Sanitizer detected an error')
        return result

    def encrypt(self, password=b'compatibility-test', legacy=False):
        result = self.run_engine('encrypt', self.source, password, legacy)
        self.assertEqual(result.returncode, 0)
        archive = self.source.with_suffix('.veil')
        self.assertEqual(archive.read_bytes()[:4], b'VLT1')
        self.source.unlink()
        return archive

    def replace_name(self, archive, name):
        data = archive.read_bytes()
        old = struct.unpack('<H', data[48:50])[0]
        archive.write_bytes(data[:48] + struct.pack('<H', len(name)) + name + data[50 + old:])

    def test_stdin_round_trip_and_wrong_password(self):
        archive = self.encrypt()
        self.assertNotEqual(self.run_engine('decrypt', archive, b'wrong').returncode, 0)
        self.assertFalse(self.source.exists())
        self.assertEqual(self.run_engine('decrypt', archive).returncode, 0)
        self.assertEqual(self.source.read_bytes(), self.data)

    def test_legacy_arguments(self):
        archive = self.encrypt(legacy=True)
        self.assertEqual(self.run_engine('decrypt', archive, legacy=True).returncode, 0)
        self.assertEqual(self.source.read_bytes(), self.data)

    def test_empty_file(self):
        self.source.write_bytes(b'')
        archive = self.encrypt()
        self.assertEqual(self.run_engine('decrypt', archive).returncode, 0)
        self.assertEqual(self.source.read_bytes(), b'')

    def test_binary_round_trip(self):
        data = bytes(range(256)) * 64
        self.source.write_bytes(data)
        archive = self.encrypt()
        self.assertEqual(self.run_engine('decrypt', archive).returncode, 0)
        self.assertEqual(self.source.read_bytes(), data)

    def test_ciphertext_tamper(self):
        archive = self.encrypt()
        data = bytearray(archive.read_bytes())
        data[-1] ^= 1
        archive.write_bytes(data)
        self.assertNotEqual(self.run_engine('decrypt', archive).returncode, 0)
        self.assertFalse(self.source.exists())

    def test_legacy_paths_are_confined(self):
        archive = self.encrypt()
        original = archive.read_bytes()
        outside = self.root.parent / (self.root.name + '-escape.txt')
        for name in [b'../escape.txt', str(outside).encode(), b'a/' * 150 + b'escape.txt']:
            with self.subTest(kind=len(name)):
                archive.write_bytes(original)
                self.replace_name(archive, name)
                self.assertEqual(self.run_engine('decrypt', archive).returncode, 0)
                local = self.root / name.decode().split('/')[-1]
                self.assertEqual(local.read_bytes(), self.data)
                local.unlink()
                self.assertFalse(outside.exists())

    def test_invalid_names(self):
        archive = self.encrypt()
        original = archive.read_bytes()
        for name in [b'', b'.', b'..', b'a' * 256, b'a\x00b', b'a\nb', b'a\x7fb', b'..\\escape']:
            with self.subTest(length=len(name)):
                archive.write_bytes(original)
                self.replace_name(archive, name)
                self.assertNotEqual(self.run_engine('decrypt', archive).returncode, 0)
                self.assertFalse(self.source.exists())

    def test_basename_storage_and_output_beside_input(self):
        nested = self.root / 'nested'
        nested.mkdir()
        self.source = nested / 'fixture.txt'
        self.source.write_bytes(self.data)
        archive = self.encrypt()
        data = archive.read_bytes()
        length = struct.unpack('<H', data[48:50])[0]
        self.assertEqual(data[50:50 + length], b'fixture.txt')
        self.assertEqual(self.run_engine('decrypt', archive).returncode, 0)
        self.assertEqual(self.source.read_bytes(), self.data)

    def test_vlt2_backward_compatibility_and_header_authentication(self):
        self.source.unlink()
        archive = self.root / 'old.veil'
        archive.write_bytes(base64.b64decode(VLT2_FIXTURE))
        self.assertEqual(self.run_engine('decrypt', archive).returncode, 0)
        self.assertEqual(self.source.read_bytes(), self.data)
        self.source.unlink()
        self.replace_name(archive, b'changed.txt')
        self.assertNotEqual(self.run_engine('decrypt', archive).returncode, 0)
        self.assertFalse((self.root / 'changed.txt').exists())

    def test_private_outputs(self):
        old = os.umask(0)
        try:
            archive = self.encrypt()
            self.assertEqual(archive.stat().st_mode & 0o777, 0o600)
            self.assertEqual(self.run_engine('decrypt', archive).returncode, 0)
            self.assertEqual(self.source.stat().st_mode & 0o777, 0o600)
        finally:
            os.umask(old)

    def test_symlink_not_followed(self):
        archive = self.encrypt()
        target = self.root / 'target'
        target.write_bytes(b'unchanged')
        self.source.symlink_to(target)
        self.assertNotEqual(self.run_engine('decrypt', archive).returncode, 0)
        self.assertEqual(target.read_bytes(), b'unchanged')

    def test_password_limits_and_byte_exact_input(self):
        for password in [b'a' * 1025, b'a\x00b', b'']:
            self.assertNotEqual(self.run_engine('encrypt', self.source, password).returncode, 0)
            self.assertFalse(self.source.with_suffix('.veil').exists())
        password = b'a' * 1022 + b'\r\n'
        archive = self.encrypt(password)
        self.assertNotEqual(self.run_engine('decrypt', archive, password.rstrip()).returncode, 0)
        self.assertEqual(self.run_engine('decrypt', archive, password).returncode, 0)

    def test_no_password_without_tty_fails_fast(self):
        result = subprocess.run([BINARY, 'encrypt', str(self.source)], stdin=subprocess.DEVNULL,
                                capture_output=True, timeout=2)
        self.assertNotEqual(result.returncode, 0)

    def test_invalid_file(self):
        self.source.write_bytes(b'bad archive')
        self.assertNotEqual(self.run_engine('decrypt', self.source).returncode, 0)

    def test_missing_input(self):
        self.source.unlink()
        self.assertNotEqual(self.run_engine('encrypt', self.source).returncode, 0)
        self.assertFalse(self.source.with_suffix('.veil').exists())

    def test_oversize_rejected_before_allocation(self):
        with self.source.open('wb') as file:
            file.truncate(2**31)
        self.assertNotEqual(self.run_engine('encrypt', self.source).returncode, 0)
        self.assertFalse(self.source.with_suffix('.veil').exists())

    def test_no_names_in_output(self):
        result = self.run_engine('encrypt', self.source)
        self.assertEqual(result.returncode, 0)
        self.assertNotIn(self.source.name.encode(), result.stdout + result.stderr)
        self.assertNotIn(str(self.root).encode(), result.stdout + result.stderr)


if __name__ == '__main__':
    unittest.main()
