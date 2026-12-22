import random
from collections import Counter
from pathlib import Path

import pytest
from dataset import Frame, parse_name
from make_strict_split import assign, block_of, check_blocks, choose_split, group_blocks, near_held_out

SIZE, GUARD = 10, 2


def make_frames(seed: int = 0) -> tuple[list[Frame], dict[Path, list[int]]]:
    """Two sources of 300 numbers each; a third of the photos sit in valid or test."""
    rng = random.Random(seed)
    frames, classes = [], {}
    for source in ("a", "b"):
        for number in range(300):
            split = rng.choice(["train"] * 4 + ["valid", "test"])
            label = rng.randrange(4)
            for copy in range(3 if split == "train" else 1):
                frame = Frame(split, source, number, Path(f"{split}/{source}_{number}_{copy}.jpg"))
                frames.append(frame)
                classes[frame.path] = [label]
    return frames, classes


def split_synthetic(seed: int = 0):
    frames, classes = make_frames()
    # Photo a_15 is a copy of b_205, so blocks a1 and b20 must stay together.
    group = group_blocks({block_of(f.source, f.number, SIZE) for f in frames}, [(("a", 1), ("b", 20))])
    minimum = dict.fromkeys(range(4), 6)
    test, valid = choose_split(
        frames, classes, group, SIZE, GUARD, minimum, dict.fromkeys(range(4), 3), (20, 60), tries=200, seed=seed
    )
    return frames, classes, group, test, valid


def test_parse_name():
    assert parse_name("Sn_43_jpg.rf.12291325.jpg") == ("Sn", 43)
    with pytest.raises(ValueError):
        parse_name("photo.jpg")


def test_groups_follow_chains_of_copies():
    blocks = [("a", 0), ("a", 1), ("b", 0), ("b", 1), ("c", 0)]
    group = group_blocks(blocks, [(("a", 0), ("b", 0)), (("b", 0), ("b", 1))])
    assert group["a", 0] == group["b", 0] == group["b", 1]
    assert len({group["a", 1], group["c", 0], group["a", 0]}) == 3


def test_parts_share_no_block_and_keep_every_class():
    frames, classes, group, test, valid = split_synthetic()
    parts = assign(frames, test, valid, [], SIZE, GUARD)
    check_blocks(parts, group, SIZE)

    counts = Counter(c for f in parts["test"] for c in classes[f.path])
    assert all(counts[c] >= 6 for c in range(4))
    assert parts["train"]
    assert all(f.split != "train" for f in parts["test"] + parts["valid"])
    # Blocks linked by a copy land in the same part.
    for blocks in (test, valid):
        assert (("a", 1) in blocks) == (("b", 20) in blocks)


def test_guard_keeps_training_away_from_held_out_blocks():
    frames, _, _, test, valid = split_synthetic()
    parts = assign(frames, test, valid, [], SIZE, GUARD)
    for source in ("a", "b"):
        train = {f.number for f in parts["train"] if f.source == source}
        held = {f.number for part in ("test", "valid") for f in parts[part] if f.source == source}
        assert min(abs(t - h) for t in train for h in held) > GUARD
    assert near_held_out("a", 18, {("a", 2)}, SIZE, GUARD)
    assert not near_held_out("a", 17, {("a", 2)}, SIZE, GUARD)


def test_a_photo_repeated_in_the_test_part_is_kept_once():
    frames, _, _, test, valid = split_synthetic()
    in_test = [f for f in assign(frames, test, valid, [], SIZE, GUARD)["test"]]
    first, second = in_test[0], in_test[1]
    parts = assign(frames, test, valid, [(first.path.name, second.path.name)], SIZE, GUARD)
    assert first in parts["test"]
    assert second not in parts["test"]


def test_same_seed_same_split():
    assert split_synthetic(3)[3:] == split_synthetic(3)[3:]


def test_check_blocks_reports_a_shared_block():
    group = {("a", 0): ("a", 0)}
    frame = Frame("test", "a", 1, Path("x.jpg"))
    with pytest.raises(AssertionError):
        check_blocks({"train": [frame], "valid": [], "test": [frame]}, group, SIZE)
