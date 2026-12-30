"""Copy selected photos from one directory to a new directory, on request."""
import argparse
import json
import shutil
from pathlib import Path


def plan(manifest, source):
    if manifest.get("version") != 1 or not manifest.get("groups"):
        raise ValueError("Expected a nonempty BurstSort v1 file")
    selected, seen = [], set()
    for group in manifest["groups"]:
        matches = [f for f in group["files"] if f["id"] == group["selected"]]
        if len(matches) != 1:
            raise ValueError("Each group needs exactly one matching pick")
        item = matches[0]
        name = item["name"]
        if (not name or any(c in name for c in "/\\:\0") or Path(name).name != name
                or Path(name).suffix.lower() not in (".jpg", ".jpeg", ".png", ".webp")):
            raise ValueError("Expected a plain image filename")
        if name.casefold() in seen:
            raise ValueError(f"Duplicate filename {name!r}. Review a single folder at a time.")
        seen.add(name.casefold())
        path = source / name
        if path.is_symlink() or not path.is_file() or path.stat().st_size != item["bytes"]:
            raise ValueError(f"Missing or changed file {name!r}")
        selected.append(path)
    return selected


def collect(paths, destination):
    destination.mkdir(exist_ok=False)
    for path in paths:
        with path.open("rb") as src, (destination / path.name).open("xb") as dest:
            shutil.copyfileobj(src, dest)


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("manifest", type=Path)
    cli.add_argument("source", type=Path)
    cli.add_argument("--copy-to", type=Path, help="New output folder. Omit to preview.")
    args = cli.parse_args()
    try:
        picks = plan(json.loads(args.manifest.read_text(encoding="utf-8")), args.source)
        for file in picks:
            print(repr(file.name))
        if args.copy_to:
            collect(picks, args.copy_to)
            print(f"Copied {len(picks)} picks.")
        else:
            print(f"Preview only. {len(picks)} picks.")
    except (AttributeError, ValueError, OSError, TypeError, KeyError) as error:
        cli.error(str(error))
