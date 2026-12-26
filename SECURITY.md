# Security Policy

## Reporting a Vulnerability

If you discover a security vulnerability in Twelfthman (Krikbuzz Live), please **do not** open a public GitHub issue.

On the [Security page](https://github.com/sujalkamble007/Krikbuzz/security), use **Report a vulnerability** if available. Otherwise contact the maintainer privately using the address below. Do not include credentials or personal data.

- **Email:** kamblesujal000@gmail.com

Please include:

- A clear description of the vulnerability and potential impact
- Steps to reproduce (or a minimal proof of concept)
- Affected files, endpoints, or versions if known

You can expect an acknowledgment as soon as possible. Please give reasonable time to investigate and fix the issue before disclosing it publicly.

## Security Expectations for Contributors

- Never commit `.env` files, API keys, JWT secrets, VAPID private keys, database URLs with credentials, or personal data.
- Validate all external inputs at API and WebSocket boundaries.
- Do not bypass authentication, role guards, chat moderation, or rate limiting.
- Keep `SECURITY.md` and dependency updates current.
