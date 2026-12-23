# Backup and restore

Local dumps use the Compose PostgreSQL container. Production should use the same logical dump, stored outside the application host, with a restore drill before launch.

## Local backup

```bash
node scripts/backup-local.mjs
```

The script writes `backups/hey_pm-<timestamp>.sql`. Keep dumps off the application disk in any shared environment.

## Local restore

```bash
node scripts/restore-local.mjs backups/hey_pm-<timestamp>.sql
```

Restore replaces objects because the dump is created with `--clean --if-exists`. Stop the API first so it does not write during restore.

## What to back up

| Store | Local | Notes |
| --- | --- | --- |
| PostgreSQL | `pg_dump` via the script | Source of truth for tickets, chat, worklogs, audit |
| Redis | Not required for correctness | Sessions live in PostgreSQL; Redis is cache, rate limits and queues |
| Object storage | Copy the SeaweedFS volume or bucket | Attachments and chat files |
| `.env` | Store separately | Never put secrets in the dump notes |

## Restore drill

1. Take a backup.
2. Create a ticket or worklog.
3. Restore the dump.
4. Confirm the later record is gone and earlier records remain.
5. Sign in and open a ticket to confirm the API still authorizes against restored data.

A production restore uses the same steps against the staging database first.
