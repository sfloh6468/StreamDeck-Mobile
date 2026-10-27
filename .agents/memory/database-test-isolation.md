---
name: Database test isolation
description: Safety boundary for real storage integration tests
---
Real database tests must own a disposable PostgreSQL cluster, not merely a schema or set of rows in an existing database.

**Why:** The user explicitly requires never connecting tests to production or deleting pre-existing records. Storage includes raw SQL with unqualified table names, so a separately owned cluster gives a stronger isolation boundary.

**How to apply:** Keep real database coverage separate from mocked browser fixtures. Do not add an option to reuse the application's database URL for convenience.
