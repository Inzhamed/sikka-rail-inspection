# 0007. Signed tokens with a version number

Status: accepted, 2026-12-22

## Context

Sessions must survive restarts of a server that sleeps, and a password change must end old sessions.

## Decision

Use signed tokens that carry the account's `token_version`. The account is read on every request anyway, so a changed version rejects old tokens. Changing a password or a role raises it.

## Other options

- **Sessions in the database.** Equally safe, with one more collection and clean-up.
- **Plain tokens.** Cannot be revoked before they expire.

## Consequences

- Password changes sign the person out everywhere, this browser included.
- Tokens are kept in the browser's local storage, so preventing script injection matters: the site has a content security policy and no third-party scripts.
