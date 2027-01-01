# Security

Please don't report a vulnerability in a public issue. Use **Security → Report a vulnerability** on this repository's GitHub page, and include the steps to reproduce it.

The parts that matter most are the editor sign-in (`functions/api/auth.js`, `callback.js`, `2fa/`), the link importer (`functions/api/instagram.js`, `functions/_lib/webphoto.js`) and the forms (`functions/api/form.js`).

If you run a copy of this project, you are responsible for keeping it updated. Turn on Dependabot alerts.
