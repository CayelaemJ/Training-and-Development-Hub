"""Compare downloaded CABO release archives to the exact source checkout."""

import argparse
import hashlib
import json
from pathlib import Path, PurePosixPath
import re
from stat import S_IFMT, S_IFREG
import subprocess
import sys
from zipfile import BadZipFile, ZipFile


def require(condition, message):
    if not condition:
        raise ValueError(message)


def check_file(file, record):
    digest = hashlib.sha256()
    size = 0
    for block in iter(lambda: file.read(64 * 1024), b""):
        size += len(block)
        require(size <= record["bytes"], "File exceeds its declared length")
        digest.update(block)
    require(size == record["bytes"], "Incorrect file length")
    require(digest.hexdigest() == record["sha256"], "Incorrect file checksum")


def verify(checkout, evidence_zip, candidate_zip):
    commit = subprocess.check_output(
        ["git", "-C", checkout, "rev-parse", "HEAD"], text=True
    ).strip()
    with ZipFile(evidence_zip) as archive:
        require(archive.namelist() == ["cabo-release-evidence.json"], "Unexpected evidence files")
        member = archive.getinfo("cabo-release-evidence.json")
        require(member.file_size <= 1024 * 1024, "Evidence manifest exceeds one MiB")
        with archive.open(member) as file:
            evidence = json.load(file)
    require(evidence["schemaVersion"] == 1, "Unsupported evidence version")
    require(evidence["source"]["commit"] == commit, "Checkout does not match the CI build")

    migrations = evidence["reviewedMigrations"]
    order_path = "lib/db/migrations/ORDER"
    versions = [
        line for line in (checkout / order_path).read_text().splitlines()
        if line and not line.startswith("#")
    ]
    require(
        versions and len(set(versions)) == len(versions)
        and all(re.fullmatch(r"20[0-9]{6}_[a-z][a-z0-9_]*", version) for version in versions),
        "Invalid reviewed migration order",
    )
    inputs = [evidence["lockfile"], migrations["order"], *migrations["files"]]
    expected = ["pnpm-lock.yaml", order_path, *[f"lib/db/migrations/{v}.sql" for v in versions]]
    require([record["path"] for record in inputs] == expected, "Source file list differs")
    for record in inputs:
        with (checkout / record["path"]).open("rb") as file:
            check_file(file, record)

    members = {}
    for component, prefix, entry_point in (
        ("api", "artifacts/api-server/dist/", "index.mjs"),
        ("web", "artifacts/training-platform/dist/public/", "index.html"),
    ):
        records = evidence["builds"][component]
        require(any(row["path"] == prefix + entry_point for row in records), "Missing build entry point")
        for record in records:
            path = record["path"]
            require(path.startswith(prefix), "Unexpected build path")
            require(
                path == PurePosixPath(path).as_posix()
                and not any(part.startswith(".") for part in PurePosixPath(path).parts)
                and "\\" not in path and ":" not in path,
                "Unsafe build path",
            )
            name = path.removeprefix("artifacts/")
            require(name not in members, "Duplicate build path")
            members[name] = record

    with ZipFile(candidate_zip) as archive:
        names = archive.namelist()
        require(len(names) == len(members) and set(names) == set(members), "Archive file list differs")
        for name, record in members.items():
            member = archive.getinfo(name)
            require(
                S_IFMT(member.external_attr >> 16) in (0, S_IFREG) and not member.is_dir(),
                "Expected a regular archived file",
            )
            require(member.file_size == record["bytes"], "Incorrect archived file length")
            with archive.open(member) as file:
                check_file(file, record)

    print(f"Verified checkout {commit}, {len(versions)} reviewed migrations and {len(members)} archived build files.")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("checkout", type=Path)
    parser.add_argument("evidence_zip", type=Path)
    parser.add_argument("candidate_zip", type=Path)
    args = parser.parse_args()
    try:
        verify(args.checkout, args.evidence_zip, args.candidate_zip)
    except (BadZipFile, KeyError, OSError, subprocess.CalledProcessError, TypeError, ValueError) as error:
        print(f"Candidate verification failed: {error}", file=sys.stderr)
        sys.exit(1)
