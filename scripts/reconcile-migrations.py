"""Compare a supplied version list and two schema-only dumps entirely offline."""
import argparse
import hashlib
import re
import sys
from pathlib import Path


def versions(lines):
    result = set()
    for line in lines:
        version = line.strip()
        if not version:
            continue
        if not re.fullmatch(r"[0-9]{14}", version) or version in result:
            raise ValueError(f"Invalid or duplicate migration version: {version!r}")
        result.add(version)
    if not result:
        raise ValueError("Empty migration manifest")
    return result


def canonical_dump(path):
    # Same pg_dump version/options are required. Ignore only random pg_dump
    # session restriction tokens; preserve grants, comments, function bodies and RLS.
    return [line for line in path.read_text().splitlines(keepends=True)
            if not line.startswith(("\\restrict ", "\\unrestrict "))]


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("hosted_versions", type=Path, help="one version per line, no header")
    parser.add_argument("baseline_schema", type=Path)
    parser.add_argument("candidate_schema", type=Path)
    parser.add_argument("--migrations", type=Path, default=Path(__file__).resolve().parents[1] / "supabase/migrations")
    args = parser.parse_args()
    hosted = versions(args.hosted_versions.read_text().splitlines())
    local = versions(p.name[:14] for p in args.migrations.glob("*.sql"))
    for name, ids in [("both", hosted & local), ("hosted-only", hosted-local), ("repo-only", local-hosted)]:
        print(name, len(ids), *sorted(ids))
    before, after = [canonical_dump(path) for path in (args.baseline_schema, args.candidate_schema)]
    if not before or not after:
        raise ValueError("Empty schema dump")
    for label, content in [("baseline", before), ("candidate", after)]:
        print(label, hashlib.sha256("".join(content).encode()).hexdigest())
    if before != after:
        print("Schema differs. Inspect the two sanitized dumps locally with diff -u.")
    return int(hosted != local or before != after)


if __name__ == "__main__":
    try:
        sys.exit(main())
    except (OSError, ValueError) as error:
        sys.exit(str(error))
