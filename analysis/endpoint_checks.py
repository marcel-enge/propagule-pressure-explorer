#!/usr/bin/env python3
"""Independent counts and identification checks. Print exact values, never update reference files.
Data: Joshua9280 (2026), Zenodo, version Publish, https://doi.org/10.5281/zenodo.21266684
CC BY 4.0, https://creativecommons.org/licenses/by/4.0/ . See ATTRIBUTION.md.
Run without an argument on the published extract or give the folder of the original archive.
"""
import csv
import json
import sys
from dataclasses import dataclass
from fractions import Fraction as F
from math import comb
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
DAYS = (14, 28, 42, 56, 70, 84)


def read(path):
    with path.open(encoding="utf-8-sig", newline="") as stream:
        return list(csv.DictReader(stream))


def require(condition, message):
    if not condition:
        raise ValueError(message)


@dataclass(frozen=True)
class Count:
    source: str
    event: str
    number: int


def retained(before, lost):
    require(before.source == lost.source and before.event == "before" and lost.event == "lost",
            "Counts must describe the same series and the right events")
    require(0 <= lost.number <= before.number, "Impossible loss")
    return Count(before.source, "retained", before.number - lost.number)


def join_transition(remain, added):
    require(remain.event == "retained" and added.event == "new" and remain.source == added.source,
            "The same total can represent different events")
    return Count(remain.source, "after", remain.number + added.number)


def pond_checks():
    # Kizuka et al., Results and Figure 3A. Gain up to a common positive multiplier.
    def gain(x, n):
        return F(x*x, n) + F((40-x)**2, 64-n) - F(40**2, 64)
    feasible = []
    for direct in range(20):
        indirect = 27-direct
        if not 0 <= indirect <= 14:
            continue
        compatible = gain(27, 33) >= max(gain(direct, 19), gain(indirect, 14))
        feasible.append((direct, indirect, F(direct, 19)-F(indirect, 14), compatible))
    require([d for d, i, v, ok in feasible] == list(range(13, 20)), "Pond margins")
    require([d for d, i, v, ok in feasible if ok] == list(range(13, 18)), "Gini restriction")
    for group in [feasible, [r for r in feasible if r[-1]]]:
        require(min(r[2] for r in group) < 0 < max(r[2] for r in group), "Sign not identified")
    print("Direct | indirect | difference of detection fractions | root compatible under stated assumptions")
    for line in feasible:
        print(*line, sep=" | ")


def mark(row, day, field="present"):
    v = row[f"{field}_day_{day}"]
    if v == "":
        return None
    if field == "present":
        require(v in ("0", "1"), "Presence is binary")
    return int(F(v)>0)


def bounds(group, day, field):
    values = [mark(row, day, field) for row in group]
    return F(values.count(1), len(values)), F(len(group)-values.count(0), len(group))


def minus(first, second):
    return first[0]-second[1], first[1]-second[0]


def check(rows):
    groups = {i: [r for r in rows if int(r["introductions_assigned"]) == i] for i in [1, 2, 3]}
    require(len(rows) == len({row["pool_id"] for row in rows}) == 90, "Unique treated pools")
    require(all(len(g) == 30 for g in groups.values()), "Assigned groups")
    for field in ("present", "cover_percent"):
        gaps = []
        for day in DAYS[:3]:
            gap = minus(bounds(groups[2]+groups[3], day, field), bounds(groups[1], day, field))
            gaps.append(gap)
            print(field, day, "two or three minus one, bounded", *gap)
        pre = minus(gaps[1], gaps[0])
        change = minus(gaps[2], gaps[1])
        print("14 to 28", *pre, "28 to 42", *change)
        require(gaps[2] == (F(3, 20),)*2, "Day 42")
        require(gaps[0] == (-F(3, 20), -F(1, 12)), "Day 14")
        require(change == ((F(1, 5),)*2 if field == "present" else (F(1, 6), F(1, 5))), "Schedule comparison")
    transition = {(x, y):sum((mark(row, 42), mark(row, 56)) == (x,y) for row in rows)
                  for x in range(2) for y in range(2)}
    print("Before and after the flood", transition)
    before = Count("archive", "before", sum(mark(row, 42) for row in rows))
    kept = retained(before, Count("archive", "lost", transition[1, 0]))
    after = join_transition(kept, Count("archive", "new", transition[0, 1]))
    implied = retained(Count("article", "before", 62), Count("article", "lost", 51))
    require((before.number, kept.number, after.number) == (60, 9, 11) and transition[1, 1]==9, "Transitions")
    require(implied.number == after.number and implied != after, "Equal numbers with different meanings")
    try:
        join_transition(implied, Count("archive", "new", 2))
    except ValueError:
        pass
    else:
        raise ValueError("Mixed-source substitution accepted")
    # Two-sided, fixed marginal probabilities no greater than the observed table.
    yes = [sum(mark(row,84) for row in group) for group in (groups[3], groups[1]+groups[2])]
    require(yes == [28, 13], "Final detection")
    weights = [comb(41, x)*comb(49, 30-x) for x in range(31)]
    p = F(sum(w for w in weights if w <= weights[yes[0]]), sum(weights))
    print("Own check only, day 84, 28/30 and 13/60, two-sided Fisher", p, f"({float(p):.9g})")
    data = json.loads((ROOT/"data/evidence.json").read_text())
    findings = {f["id"]: f for p in data["predictions"] for f in p["findings"]}
    for key in ["A-E9.1", "A-E2.3"]:
        require(findings[key]["classification"]["test"]["value"] == "descriptive", key)
    print("A-E9.1 and A-E2.3 remain descriptive")


def original(folder, rows):
    raw = read(folder/"Rockpool_Prop_Press.csv")
    controls = [r for r in raw if int(r["Prop_Num"]) == 0]
    positives = [(d, r[f"Per_Cover_{d}"]) for d in DAYS for r in controls if r[f"Occ_{d}"] == "1"]
    require(len(raw)==100 and len(controls)==10 and positives==[(56,"2.026")], "Control records")
    print("Controls positive", positives, "among ten controls")
    treated = {r["Pool_ID"]:r for r in raw if int(r["Prop_Num"])>0}
    require(len(treated)==90, "Archive keys")
    for row in rows:
        rec=treated[row["pool_id"]]
        for field, column in [("introductions_assigned","Prop_Num"), ("fragments_per_event","Prop_Size")]:
            require(int(row[field])==int(rec[column]),"Treatment assignment")
        for day in DAYS:
            for field,column in [("present","Occ"),("cover_percent","Per_Cover")]:
                x = rec[f"{column}_{day}"]
                y = row[f"{field}_day_{day}"]
                require((x in ("NA","") and y=="") or (x not in ("NA","") and y!="" and F(x)==F(y)),
                        f"Different {field} on day {day}")
    print("OK: 90 assignments and 1080 presence and cover entries agree with the archive")


if __name__ == "__main__":
    records = read(ROOT/"data/armstrong_pools.csv")
    pond_checks()
    check(records)
    if len(sys.argv)>1:
        original(Path(sys.argv[1]), records)
