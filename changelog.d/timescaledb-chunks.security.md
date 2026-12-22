Internal tables of TimescaleDB and CockroachDB are no longer scanned, listed or queryable. TimescaleDB keeps a second copy of each row in them, where masks and row filters did not apply.
