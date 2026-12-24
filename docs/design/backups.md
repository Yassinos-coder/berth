# Backups and data viewer (approved 2026-12-24)

Built in one go and pushed in **one** push. Decisions: continuous Postgres backup is in this release; no second
server yet, so SFTP destinations must be addable from the UI; the data viewer is read-only.

## Requirements

- Sidebar page **Backups**: overview, backups (download, restore), schedules, destinations, import, encryption.
- Every database (Postgres with roles, MySQL, MariaDB, MongoDB, Redis), file volumes, and Berth itself.
  Works however the database was deployed (template, image or Git): the engine and port are detected, editable.
- Backups stay on the server, downloadable to a PC, optionally copied to other servers by SFTP on a schedule.
- One master password. Server keeps only the public key; the private key is stored locked with the password.
  A downloaded file opens with `berth backup open` or the standard `age` tool. Importing an encrypted file
  asks for the password.
- Restore as a copy or in place (safety backup first). A dead server rebuilds from the Berth backup.
- Continuous Postgres backup (WAL) with restore to a point in time.
- Data tab on database services: tables/rows (Redis keys, Mongo collections), read-only, owner/admin, audited.
- Database templates accept startup scripts and server settings.
- Tested against real databases, including destroy-and-restore.

## Shape

- Agent runs schedules from desired state (works with the panel down): dump, test-restore into a throwaway
  container, encrypt (age, post-quantum hybrid keys), store under /var/lib/berth/backups (0700), copy by SFTP.
- Download bundle: tar of `manifest.json`, `data.age`, `key.age` (scrypt-locked identity).
- Files move panel <-> agent over a second mTLS WebSocket, `/transfer`, with one-time tickets, never through the
  command channel.

## Later: restore tests on another server

Asked on 2026-12-24, to keep the data server from being loaded by verification. Not built yet;
`BackupPolicy.verifyServerId` (null = same server) and the setting in the UI are reserved for it.
Plan: encrypt each backup to two recipients, the user's key and the verifying agent's own key, send
it there, let it restore-test and report pass or fail. The verifying server can read the backups, so
it must be a trusted one. The password never leaves the panel.

## Progress

- [x] 1. Engine, encryption, Backups page, download, `berth backup open`
- [x] 2. Schedules, restore verification, alerts
- [x] 3. Import and restore
- [x] 4. SFTP destinations
- [x] 5. Berth self-backup and full server recovery
- [x] 6. Data viewer
- [x] 7. Template startup scripts/settings, continuous Postgres backup
