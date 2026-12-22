"""Re-split the dataset so that whole stretches of footage are held out.

The Roboflow split drew photos at random, so a test photo often has its neighbours, and
sometimes a copy of itself, in training. Here photos are grouped into blocks of consecutive
numbers within a source, blocks that contain copies of the same photo are merged, and whole
groups go to the test or validation part. Training keeps nothing from those blocks, nor
anything within ``--guard`` numbers of them.

Held-out photos come only from the original validation and test folders, because the
training folder holds augmented versions. The other photos of a held-out block are dropped.
Original validation and test photos outside the held-out blocks are used for training.

Writes train.txt, valid.txt, test.txt and data.yaml (absolute paths, for Ultralytics) to
``--lists-dir``, which should be outside the repository, and a summary without images to
``--out``. Run find_duplicates.py first.

Example:
    python make_strict_split.py --data-dir path/to/data --lists-dir path/to/lists
"""

import argparse
import json
import random
from collections import Counter, defaultdict
from collections.abc import Iterable
from pathlib import Path

from dataset import CLASS_NAMES, Frame, count_instances, label_path, list_frames, load_labels

Block = tuple[str, int]


def block_of(source: str, number: int, size: int) -> Block:
    return source, number // size


def group_blocks(blocks: Iterable[Block], copies: Iterable[tuple[Block, Block]]) -> dict[Block, Block]:
    """Map every block to its group's first block; blocks sharing a copy end up together."""
    parent = {block: block for block in blocks}

    def find(block: Block) -> Block:
        while parent[block] != block:
            block = parent[block]
        return block

    for a, b in copies:
        first, second = sorted((find(a), find(b)))
        parent[second] = first
    return {block: find(block) for block in parent}


def near_held_out(source: str, number: int, held_out: set[Block], size: int, guard: int) -> bool:
    """Inside a held-out block, or within ``guard`` numbers of one."""
    return any((source, (number + offset) // size) in held_out for offset in (-guard, 0, guard))


def draw_groups(
    counts: dict[Block, Counter], available: list[Block], minimum: dict[int, int], cost: dict[Block, float]
) -> list[Block] | None:
    """Take groups in order of cost until every class has enough instances."""
    chosen, total = [], Counter()
    for group in sorted(available, key=cost.__getitem__):
        if any(counts[group][c] and total[c] < needed for c, needed in minimum.items()):
            chosen.append(group)
            total += counts[group]
        if all(total[c] >= needed for c, needed in minimum.items()):
            return chosen
    return None


def choose_split(
    frames: list[Frame],
    classes: dict[Path, list[int]],
    group: dict[Block, Block],
    size: int,
    guard: int,
    test_minimum: dict[int, int],
    valid_minimum: dict[int, int],
    test_range: tuple[int, int],
    tries: int,
    seed: int,
) -> tuple[set[Block], set[Block]]:
    """Random search for the held-out blocks that leave the most training images.

    Only image counts guide the search, never an image's content or a model's output.
    """
    counts: dict[Block, Counter] = defaultdict(Counter)
    held_out_images: Counter = Counter()
    training_images: Counter = Counter()
    for frame in frames:
        root = group[block_of(frame.source, frame.number, size)]
        if frame.split == "train":
            training_images[root] += 1
        else:
            held_out_images[root] += 1
            counts[root].update(classes[frame.path])
    candidates = sorted(counts)
    members = defaultdict(set)
    for block, root in group.items():
        members[root].add(block)

    rng = random.Random(seed)
    best: tuple[int, set[Block], set[Block]] | None = None
    for _ in range(tries):
        cost = {g: training_images[g] / held_out_images[g] + rng.random() * 6 for g in candidates}
        test = draw_groups(counts, candidates, test_minimum, cost)
        if test is None or not test_range[0] <= sum(held_out_images[g] for g in test) <= test_range[1]:
            continue
        valid = draw_groups(counts, [g for g in candidates if g not in test], valid_minimum, cost)
        if valid is None:
            continue
        test_blocks = set().union(*(members[g] for g in test))
        valid_blocks = set().union(*(members[g] for g in valid))
        held_out = test_blocks | valid_blocks
        kept = sum(not near_held_out(f.source, f.number, held_out, size, guard) for f in frames)
        if best is None or kept > best[0]:
            best = kept, test_blocks, valid_blocks
    if best is None:
        raise SystemExit("No split satisfies the class minimums; lower them or raise --tries")
    return best[1], best[2]


def assign(
    frames: list[Frame],
    test_blocks: set[Block],
    valid_blocks: set[Block],
    copies: list[tuple[str, str]],
    size: int,
    guard: int,
) -> dict[str, list[Frame]]:
    """Split the frames; ``copies`` are pairs of held-out file names showing the same photo."""
    parts: dict[str, list[Frame]] = {"train": [], "valid": [], "test": []}
    repeated = {second for _, second in copies}
    for frame in frames:
        block = block_of(frame.source, frame.number, size)
        if block in test_blocks or block in valid_blocks:
            if frame.split == "train" or frame.path.name in repeated:
                continue
            if block in test_blocks:
                parts["test"].append(frame)
            elif not near_held_out(frame.source, frame.number, test_blocks, size, guard):
                parts["valid"].append(frame)
        elif not near_held_out(frame.source, frame.number, test_blocks | valid_blocks, size, guard):
            parts["train"].append(frame)
    return parts


def check_blocks(parts: dict[str, list[Frame]], group: dict[Block, Block], size: int) -> None:
    groups = {part: {group[block_of(f.source, f.number, size)] for f in frames} for part, frames in parts.items()}
    for a, b in (("train", "valid"), ("train", "test"), ("valid", "test")):
        shared = groups[a] & groups[b]
        assert not shared, f"{a} and {b} share blocks {sorted(shared)}"


def highest_similarity(parts: dict[str, list[Frame]]) -> dict[str, float]:
    """Compare pixels between the parts, independently of the duplicate list used above."""
    from find_duplicates import load, similarity_to_augmented

    images = {part: [load(f.path) for f in frames] for part, frames in parts.items()}
    return {
        f"{a}_vs_{b}": round(float(similarity_to_augmented(images[a], images[b]).max()), 4)
        for a, b in (("test", "train"), ("valid", "train"), ("test", "valid"))
    }


def block_name(block: Block, size: int) -> str:
    source, index = block
    return f"{source}:{index * size}-{index * size + size - 1}"


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--data-dir", type=Path, required=True, help="Folder containing train/, valid/ and test/")
    parser.add_argument("--lists-dir", type=Path, required=True, help="Where to write the YOLO file lists")
    parser.add_argument("--duplicates", type=Path, default=Path("results/duplicates.json"))
    parser.add_argument("--block-size", type=int, default=25)
    parser.add_argument("--guard", type=int, default=5)
    parser.add_argument("--tries", type=int, default=3000)
    parser.add_argument("--seed", type=int, default=0)
    parser.add_argument("--out", type=Path, default=Path("results/strict-split.json"))
    args = parser.parse_args()

    # Instances wanted per class, in CLASS_NAMES order (Healthy, Joint, SSquats, Squats).
    test_minimum, valid_minimum = dict(enumerate((48, 35, 35, 50))), dict(enumerate((22, 18, 18, 24)))
    test_range = (150, 185)

    size = args.block_size
    duplicates = json.loads(args.duplicates.read_text(encoding="utf-8"))
    frames = list_frames(args.data_dir.resolve())
    classes = {f.path: load_labels(label_path(f.path), 1, 1)[0].tolist() for f in frames}

    def block_of_photo(photo: str) -> Block:
        source, number = photo.split("/")[-1].rsplit("_", 1)
        return block_of(source, int(number), size)

    in_train = [pair for split in ("test", "valid") for pair in duplicates["copies_in_train"][split]]
    among = duplicates["copies_among_held_out"]
    links = [(block_of_photo(p["photo"]), block_of_photo(p["train_photo"])) for p in in_train]
    links += [tuple(block_of_photo(photo) for photo in p["photos"]) for p in among]
    group = group_blocks({block_of(f.source, f.number, size) for f in frames}, links)

    test_blocks, valid_blocks = choose_split(
        frames, classes, group, size, args.guard, test_minimum, valid_minimum, test_range, args.tries, args.seed
    )
    parts = assign(frames, test_blocks, valid_blocks, [tuple(p["images"]) for p in among], size, args.guard)

    check_blocks(parts, group, size)
    assert all(f.split != "train" for part in ("valid", "test") for f in parts[part]), "augmented image held out"
    similarity = highest_similarity(parts)
    assert max(similarity.values()) < duplicates["threshold"], f"a photo appears in two parts: {similarity}"

    args.lists_dir.mkdir(parents=True, exist_ok=True)
    for part, members in parts.items():
        lines = "".join(f"{f.path.as_posix()}\n" for f in members)
        (args.lists_dir / f"{part}.txt").write_text(lines, encoding="utf-8", newline="\n")
    names = "".join(f"  {i}: {name}\n" for i, name in CLASS_NAMES.items())
    root = args.lists_dir.resolve().as_posix()
    (args.lists_dir / "data.yaml").write_text(
        f'path: "{root}"\ntrain: train.txt\nval: valid.txt\ntest: test.txt\nnames:\n{names}',
        encoding="utf-8",
        newline="\n",
    )

    summary = {
        "block_size": size,
        "guard": args.guard,
        "seed": args.seed,
        "tries": args.tries,
        "parts": {
            part: {
                "images": len(members),
                "distinct_file_names": len({f.key for f in members}),
                "from_original_split": dict(Counter(f.split for f in members)),
                "instances": count_instances([f.path for f in members]),
            }
            for part, members in parts.items()
        },
        "dropped_images": len(frames) - sum(len(members) for members in parts.values()),
        "highest_similarity_between_parts": similarity,
        "test_blocks": [block_name(b, size) for b in sorted(test_blocks)],
        "valid_blocks": [block_name(b, size) for b in sorted(valid_blocks)],
        "merged_blocks": [
            [block_name(b, size) for b in sorted(b for b, r in group.items() if r == root)]
            for root in sorted({r for b, r in group.items() if b != r})
        ],
    }
    args.out.write_text(json.dumps(summary, indent=2) + "\n", encoding="utf-8", newline="\n")
    print(json.dumps({k: v for k, v in summary.items() if not k.endswith("_blocks")}, indent=2))


if __name__ == "__main__":
    main()
