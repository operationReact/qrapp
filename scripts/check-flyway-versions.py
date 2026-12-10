#!/usr/bin/env python3
"""Fail CI when multiple SQL migrations share a Flyway version."""
import pathlib
import re
from collections import defaultdict

root = pathlib.Path(__file__).resolve().parents[1] / "backend/src/main/resources/db/migration"
versions = defaultdict(list)
for path in root.glob("V*__*.sql"):
    match = re.fullmatch(r"V([0-9]+(?:[._][0-9]+)*)__.+\.sql", path.name)
    if not match:
        raise SystemExit(f"Invalid versioned migration filename: {path.name}")
    version = [int(part) for part in re.split(r"[._]", match.group(1))]
    while len(version) > 1 and version[-1] == 0:
        version.pop()
    versions[tuple(version)].append(path.name)
duplicates = [names for names in versions.values() if len(names) > 1]
if duplicates:
    raise SystemExit("Duplicate Flyway migration versions:\n" + "\n".join(", ".join(sorted(names)) for names in duplicates))
if not versions:
    raise SystemExit("No migrations found")
print(f"Verified {len(versions)} unique Flyway migration versions")
