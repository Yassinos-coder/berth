# Backups and restore

The **Backups** page covers every database (PostgreSQL, MySQL, MariaDB, MongoDB, Redis), service volumes, and Berth
itself. It does not matter how a database was deployed: Berth detects the engine and port, and you can change both.

## Set the backup password

Do this first. Every backup is encrypted, and the password cannot be recovered. Store it somewhere that is not the
server, such as a password manager. A lost password means the backups cannot be opened.

The server keeps only the public key, plus the private key locked with your password. Restoring on a server is the
exception: that server receives the private key that opens all of your backups, so only restore on servers you trust.

## Schedule backups

Under **Schedules**, pick what to back up and set:

- how often: hourly, daily, weekly, or only when you ask
- how many to keep: the last days, weeks and months. The last good backup and manual ones are never removed.
- the restore test: each backup is loaded into a throwaway copy to prove it restores
- **continuous backup** (PostgreSQL): every change is recorded, so you can go back to any minute
- where copies go

Schedules run on the server that holds the data, also while the panel is down. A failed backup raises an alert.

Schedule **Berth** too. Without its backup you can still open your database backups, but you have to set the panel up
again by hand.

## Keep a copy somewhere else

A backup that only exists on the server it came from is lost with that server. Under **Destinations**, add:

- **Another server (SFTP).** Berth makes a key for it. Add the public key to `~/.ssh/authorized_keys` on that server,
  press **Test**, then tick the destination in each schedule.
- **An S3 compatible bucket.**

Copies arrive already encrypted. Removing a destination does not delete the files on it.

## Download and open a backup

Download from the **Backups** tab. To turn the `.berth.tar` into a plain dump, use any of:

- **Backups → Encryption → Open an encrypted file**, which decrypts in your browser
- `berth backup open FILE.berth.tar` ([CLI](cli.md)), which works without the panel or the server
- the [`age`](https://github.com/FiloSottile/age) tool, version 1.3 or later:

```bash
tar -xf FILE.berth.tar
age -d -o key.txt key.age          # asks for the backup password
age -d -i key.txt -o dump.gz data.age
rm key.txt
```

## Restore

Press **Restore** on a backup and enter the password. What is there now is replaced, and a safety backup is taken first.
For a continuous backup you can also choose the moment to go back to.

A backup can only be restored on the server that holds its file. To move it, download it and use **Import a file** on the
other one. Import also takes plain dumps from elsewhere (`.sql`, `.sql.gz`, PostgreSQL custom format, mongo archive).

## Rebuild a lost server

You need the newest Berth backup (`.berth.tar`), your database backups, and the backup password. Both kinds come from
your computer or from a destination.

1. Install Berth on the new server with the [install script](../installation.md). Do not create the admin account.
2. Copy the Berth backup to the server and run:

   ```bash
   sudo berth-backup restore FILE.berth.tar --with-config
   ```

   It asks for the backup password, restores the panel, its secrets and certificates, and reconnects the local agent.
3. Sign in with your old account. Your services deploy again, with empty databases.
4. For each database and volume, **Import a file**, then **Restore**.

The backup history still lists files that were on the lost server. Those entries cannot be restored; import your copies.

If the address of the panel changed, point your domain at the new server. A remote agent that used an IP address needs
the new one in `BERTH_PANEL_URL` in `/etc/berth/agent.env`, then `sudo systemctl restart berth-agent`. If it still does
not connect, use **Regenerate token** on the server and run the install command again.

## The nightly panel backup

The installer also sets up a plain archive of the panel every night in `/var/backups/berth`. It is separate from the
Backups page and it is **not encrypted**: it holds the database and the master key, and only root can read it.

```bash
sudo berth-backup            # write one now
sudo berth-backup list
sudo berth-backup restore /var/backups/berth/berth-YYYYMMDD-HHMMSS.tar.gz
```
