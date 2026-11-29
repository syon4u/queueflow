"""Install checksum-pinned amd64 test binaries without a daemon or system installation."""
import hashlib
import json
from pathlib import Path
import platform
import subprocess
import sys
import tarfile
from tempfile import TemporaryDirectory


def fetch(url, path, digest, token=None):
    args = ['curl', '--fail', '--silent', '--show-error', '--location', '--retry', '3',
            '--max-time', '180', '--proto', '=https', '--proto-redir', '=https', '--output', str(path)]
    config = None
    if token:
        args.extend(['--config', '-'])
        config = f'header = "Authorization: Bearer {token}"\n'
    subprocess.run([*args, url], input=config, text=True, check=True)
    with path.open('rb') as stream:
        if hashlib.file_digest(stream, 'sha256').hexdigest() != digest:
            raise ValueError(f'{path.name} checksum mismatch')


def install(target):
    if platform.system() != 'Linux' or platform.machine() != 'x86_64':
        raise SystemExit('The native gate requires Linux amd64.')
    if target.exists():
        raise SystemExit('Choose a new native tools directory.')
    with TemporaryDirectory(dir=target.parent) as work:
        scratch = Path(work)
        binaries = scratch / 'tools'
        binaries.mkdir()
        # /app release layer of supabase/realtime:v2.177.1, linux/amd64 manifest
        # sha256:2474004957321cafbb5fb879590fec7f31b11047c9d509466f790dbf55884cdc.
        layer = 'bbe3feea143641fe9abeaadeba392ef85a00ed75ee8d1a95b1143523f9106177'
        auth_url = 'https://auth.docker.io/token?service=registry.docker.io&scope=repository:supabase/realtime:pull'
        response = subprocess.check_output(['curl', '-fsSL', '--retry', '3', '--max-time', '40', '--proto', '=https', auth_url])
        pull = json.loads(response)['token']
        fetch('https://registry-1.docker.io/v2/supabase/realtime/blobs/sha256:' + layer, scratch/'release.tgz', layer, pull)
        with tarfile.open(scratch/'release.tgz') as release:
            release.extractall(binaries, filter='data')
        fetch('https://github.com/axllent/mailpit/releases/download/v1.34.0/mailpit-linux-amd64.tar.gz',
              scratch/'mail.tgz', 'af236b42f171b1c74f0ac5ff444f44d36f2f2ecc0134f5a2f1d4e307e56a0d2c')
        with tarfile.open(scratch/'mail.tgz') as mail:
            mail.extract('mailpit', binaries, filter='data')
        fetch('https://deb.debian.org/debian/pool/main/w/wal2json/postgresql-15-wal2json_2.5-1+b1_amd64.deb',
              scratch/'wal.deb', 'b404a1d22a87bf716ea5dbb3c5d94a6e294ca2fd14321179ff9afe3948278132')
        subprocess.run(['dpkg-deb', '-x', scratch/'wal.deb', binaries/'plugin'], check=True)
        binaries.rename(target)


if __name__ == '__main__':
    if len(sys.argv) != 2:
        raise SystemExit('Usage: python3 install-native.py NEW_TOOLS_DIRECTORY')
    install(Path(sys.argv[1]).resolve())
