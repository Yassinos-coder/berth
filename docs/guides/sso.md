# Single sign-on

Let people sign in to the panel with your own identity provider over OpenID Connect (Google, Microsoft Entra, Okta, Keycloak, or an app of your own). The panel owner sets it up under **Settings → Single sign-on**.

## What the provider needs

| Setting | Value |
| --- | --- |
| Grant type | Authorization code with PKCE (S256) |
| Scopes | `openid email profile` |
| Redirect URI | `https://<panel domain>/sso/callback` |
| Sign-in link from its app | `https://<panel domain>/sso/start?iss=<issuer>` |
| Back-channel logout URI | `https://<panel domain>/api/auth/sso/backchannel-logout` |

The ID token must carry `sub`, `email`, `email_verified: true` and a claim listing the person's roles or groups (default name `roles`).

## Who can sign in

- The email address must be verified and belong to an allowed domain.
- The role claim is mapped to admin, deployer or viewer. Anyone matching none is refused. Single sign-on never grants owner.
- A first sign-in creates an account (unless turned off) or links the existing account with the same address, which keeps its role.
- Accounts created this way follow the provider's role at each sign-in and have no password.
- An account with Berth two-factor turned on is still asked for its code.

## How long access lasts

A single sign-on session lasts 12 hours. A provider that sends back-channel logout ends it as soon as the person signs out there.

## Network

The panel's server calls the provider's discovery, key and token endpoints, and the provider calls the logout URI. An IP allowlist or an origin secret in front of either side must let these through.

## Not supported

SAML and SCIM provisioning.
