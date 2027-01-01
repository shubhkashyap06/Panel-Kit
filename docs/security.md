# Security

- **All writes go through the API.** Firestore and Storage rules deny every client write; members can only read their own site's data.
- **Tenant isolation.** Every admin route checks membership of `:siteId`; non-members get 404, not 403, so sites can't be enumerated. Roles: owner > editor; platform admins.
- **Auth.** Firebase ID tokens are verified server-side with revocation checks. Admin routes accept only dashboard origins via CORS.
- **XSS.** Rich text is sanitized on save (allowlist). Links are restricted to http(s), mailto, tel and relative URLs. The embed escapes everything except sanitized rich text.
- **Uploads.** Direct-to-Storage signed URLs with a size cap, an allowlist of MIME types (no SVG), verification after upload, and per-site paths. Nothing touches API disk.
- **Hardening.** Helmet, rate limits, JSON body limits, zod validation on every input, strict CSP on the dashboard, `no-store` on admin responses.
- **First-run setup.** The `/setup` screen needs `SETUP_TOKEN` (compared in constant time, rate-limited) and closes once an owner exists. Public sign-up is switched off; everyone else joins by invitation.
- **No secrets in the repo.** Credentials come from env vars or Application Default Credentials only.
