# Security

Relorum holds read access to people's bank accounts, so security reports are
taken seriously.

Please report vulnerabilities privately through GitHub's
[security advisories](https://github.com/devnyxie/relorum/security/advisories/new)
rather than in a public issue. Expect a reply within a week.

Running your own instance:

- Serve it over HTTPS. Session cookies are only marked `Secure` when
  `PUBLIC_URL` starts with `https://`.
- Keep `secrets/enablebanking.pem` readable only by you. Anyone holding it
  and your app ID can act as your Enable Banking application.
- Only the web container needs to be reachable. The API and database are
  internal to the compose network.
- Pin `RELORUM_VERSION` if you want to review releases before taking them.
