# Security Policy

## Security Issues

Veilcrypt is an open-source security project. We take security vulnerabilities seriously.

If you discover a vulnerability, please avoid opening a public GitHub issue with sensitive security details.

A private reporting destination has not yet been published. The maintainer must configure a private contact before this reporting process is complete. Do not post vulnerability details in a public issue.

Once a private destination is available, include:

- A clear description of the vulnerability
- Steps to reproduce
- Security impact
- Proof-of-concept, if available
- Suggested mitigation, if known

## Supported Versions

| Version | Supported |
|---------|-----------|
| 1.x     | Yes       |
| < 1.0   | No        |

## Security Architecture

Veilcrypt currently uses:

- AES-256-GCM authenticated encryption
- PBKDF2-HMAC-SHA256 password-based key derivation
- Random salts
- Random IVs/nonces
- Authentication tags
- VLT1 `.veil` output; readers also accept existing VLT2 files
- VLT1 filenames are plaintext, unauthenticated metadata; they are validated and confined to the input directory
- Native C/OpenSSL cryptographic operations
- Temporary processing directories

## Security Scope

Veilcrypt is designed to provide:

- File confidentiality
- Ciphertext integrity
- Authentication of encrypted data
- Protection against incorrect passwords
- Detection of ciphertext tampering

## Limitations

Veilcrypt cannot protect against:

- A compromised user's device
- Malware or keyloggers
- Weak or compromised passwords
- A compromised server or hosting environment
- Vulnerabilities in OpenSSL or other dependencies
- Vulnerabilities in the operating system
- Malicious browser extensions

## Data Processing

In the current server-side architecture, files may be temporarily processed on the server during encryption or decryption.

Temporary processing data is intended to be removed after the operation completes.

The web server receives the file and password during processing. The password is passed to the C engine through stdin, not process arguments. Application errors use fixed messages; analytics events do not include file names or passwords. Temporary files currently use filesystem storage, and cleanup is attempted on completion, error, cancellation, and by a stale-directory sweeper. RAM-backed storage is not yet guaranteed.

An absolute request deadline (three minutes by default) bounds admitted uploads, engine processing, and downloads. Expiry closes the connection and cancels active work; cleanup waits for pending writes and child processes to close before releasing the processing slot. Deploy each server process with a separate private upload root. Configure trusted proxy hops explicitly; forwarded IP headers are not trusted by default.

Filesystem deletion is not secure erasure. Crashes can leave temporary files until a subsequent sweep, and storage snapshots or backups may retain data. The web app is not zero-knowledge: the operator can access plaintext files and passwords during processing. When configured, the frontend uses Google Analytics for usage events.

The standalone CLI performs no network requests. Prefer its hidden terminal prompt or byte-exact `--password-stdin` input. Legacy password arguments remain accepted but can expose passwords in shell history and process listings.

## Security Audit

Veilcrypt has not yet undergone an independent professional security audit.

Therefore, the project should not be considered a replacement for professionally audited cryptographic software.

## Responsible Disclosure

Please give the maintainers reasonable time to investigate and address security vulnerabilities before publicly disclosing them.

Security researchers should avoid accessing, modifying, or deleting data that does not belong to them during security testing.

## Open Source

Veilcrypt is released under the MIT License.

Contributions that improve the security, reliability, testing, and maintainability of the project are welcome.
