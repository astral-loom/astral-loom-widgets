# Security Policy

## Supported Versions

Security updates are applied to the latest release of `astral-loom-widgets`.

## Reporting a Vulnerability

Please do not disclose security vulnerabilities in public GitHub issues.

`astral-loom-widgets` renders read-only Stellar data, SEP-0007 payment URIs, and Soroban read simulations in the browser. If you discover a security issue (such as URI injection, XSS, address spoofing, or dependency vulnerabilities), please report it privately via GitHub Security Advisories on this repository so we can verify and patch it promptly.

## Content Security Policy

The widgets run under a strict CSP with no `'unsafe-eval'` and no `'unsafe-inline'`. See [docs/SECURITY.md](docs/SECURITY.md) for an example policy and the `connect-src` and `img-src` hosts to allow.
