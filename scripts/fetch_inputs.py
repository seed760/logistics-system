"""Download and verify the course project's pinned public inputs."""

from argparse import ArgumentParser
import base64
from hashlib import file_digest
from pathlib import Path
from shutil import copyfileobj
from tarfile import open as open_tar
from tempfile import NamedTemporaryFile
from urllib.request import Request, urlopen


ROOT = Path(__file__).resolve().parents[1]
DATASET = (
    "https://huggingface.co/datasets/Dingdong-Inc/FreshRetailNet-50K/resolve/"
    "c374e85975c82816c495acfa904cc55ab14a47d3"
)
DOWNLOADS = {
    "data": (
        (
            "data/raw/freshretailnet-50k/train.parquet",
            f"{DATASET}/data/train.parquet",
            "sha256",
            "6706832db892bbae4969c19d87e07975d2543d2ba7d7d4756360654785de5a3d",
        ),
        (
            "data/raw/freshretailnet-50k/eval.parquet",
            f"{DATASET}/data/eval.parquet",
            "sha256",
            "1b118840664280c6b88bffc84c80ee1f54c05d911e354b7599e5da10995e960e",
        ),
    ),
    "frameworks": (
        (
            "vendor/stockpyl/stockpyl-1.0.2-py3-none-any.whl",
            "https://files.pythonhosted.org/packages/ec/61/"
            "7c5fba4743fc4fd95360e4ab8b3232e13815b68c24210183a38ea447f749/"
            "stockpyl-1.0.2-py3-none-any.whl",
            "sha256",
            "21010f20cd30ba317721fefcee3d016f69ddaf013509316427bc4cdc8b15c801",
        ),
        (
            "vendor/echarts/echarts-6.0.0.tgz",
            "https://registry.npmjs.org/echarts/-/echarts-6.0.0.tgz",
            "sha512",
            base64.b64decode(
                "Tte/grDQRiETQP4xz3iZWSvoHrkCQtwqd6hs+mifXcjrCuo2iKWbajFObuLJVBlDIJlOzgQPd1hsaKt/3+OMkQ=="
            ).hex(),
        ),
    ),
}


def checksum(path, algorithm):
    with path.open("rb") as stream:
        return file_digest(stream, algorithm).hexdigest()


def ensure_download(relative_path, url, algorithm, expected, verify_only):
    destination = ROOT / relative_path
    if destination.is_file() and checksum(destination, algorithm) == expected:
        print(f"Verified {relative_path}")
        return
    if verify_only:
        raise SystemExit(f"Missing file or invalid checksum: {relative_path}")

    destination.parent.mkdir(parents=True, exist_ok=True)
    with NamedTemporaryFile(dir=destination.parent, suffix=".part", delete=False) as temp:
        temporary_path = Path(temp.name)
    try:
        request = Request(url, headers={"User-Agent": "logistics-system-course/1.0"})
        with urlopen(request, timeout=120) as response, temporary_path.open("wb") as stream:
            copyfileobj(response, stream)
        if checksum(temporary_path, algorithm) != expected:
            raise SystemExit(f"Downloaded file has an invalid checksum: {relative_path}")
        temporary_path.replace(destination)
        print(f"Downloaded and verified {relative_path}")
    finally:
        temporary_path.unlink(missing_ok=True)


def prepare_echarts(verify_only):
    destination = ROOT / "vendor/echarts"
    with open_tar(destination / "echarts-6.0.0.tgz", "r:gz") as package:
        for source_path in ("dist/echarts.min.js", "LICENSE", "NOTICE"):
            with package.extractfile(f"package/{source_path}") as stream:
                content = stream.read()
            file_path = destination / Path(source_path).name
            if verify_only:
                if not file_path.is_file() or file_path.read_bytes() != content:
                    raise SystemExit(f"ECharts file does not match its package: {file_path.name}")
            else:
                file_path.write_bytes(content)
            print(f"Verified vendor/echarts/{file_path.name}")


def main():
    parser = ArgumentParser(description=__doc__)
    parser.add_argument("group", choices=("data", "frameworks", "all"), nargs="?", default="all")
    parser.add_argument("--verify-only", action="store_true", help="Check local files without networking")
    args = parser.parse_args()

    groups = DOWNLOADS if args.group == "all" else (args.group,)
    for group in groups:
        for download in DOWNLOADS[group]:
            ensure_download(*download, verify_only=args.verify_only)
    if "frameworks" in groups:
        prepare_echarts(args.verify_only)


if __name__ == "__main__":
    main()
