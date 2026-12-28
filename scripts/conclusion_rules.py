#!/usr/bin/env python3
"""What follows from what is known: a small engine for checking conclusions, in Python.

    python3 scripts/conclusion_rules.py            print every statement with its verdict
    python3 scripts/conclusion_rules.py --write    also write data/conclusions_derived.json
    python3 scripts/conclusion_rules.py --check    compare with the stored data/conclusions_derived.json (changes nothing)

data/conclusions.json describes small models, each built from what a paper publishes:
constants (published numbers), parameters (what the paper leaves open, each with the range of
values that the published numbers allow), quantities (formulas) and statements. A combination
of parameter values is called a world. The verdict of a statement is derived, never stored:

    follows          the statement is true in every world that the known facts allow,
                     and everything it presupposes is given
    contradicted     it is false in every such world
    not determined   it is true in some worlds and false in others, or it presupposes
                     something that the sources do not give

Assumptions can be switched on. An assumption removes worlds, or grants a presupposition, and
is always labelled as an assumption. All arithmetic is exact (fractions, no rounding).
assets/js/conclude.js is the same engine for the browser; a browser test compares the two.

Formulas use numbers, names, + - * /, parentheses and the functions min, max, floor and abs.
A claim is one or more comparisons (< <= > >= == !=) joined by 'and' or 'or'.

The engine and the data file do not depend on the rest of this repository and can be reused.
"""

from __future__ import annotations

import itertools
import json
import math
import re
import sys
from fractions import Fraction
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DATA = ROOT / "data" / "conclusions.json"
DERIVED = ROOT / "data" / "conclusions_derived.json"

TOKEN = re.compile(r"\s*(?:(\d+(?:\.\d+)?)|([A-Za-z_][A-Za-z0-9_]*)|(<=|>=|==|!=|[-+*/(),<>]))")
FUNCTIONS = {"min": min, "max": max, "floor": lambda x: Fraction(math.floor(x)), "abs": abs}
COMPARE = {"<": lambda a, b: a < b, "<=": lambda a, b: a <= b, ">": lambda a, b: a > b, ">=": lambda a, b: a >= b,
           "==": lambda a, b: a == b, "!=": lambda a, b: a != b}


def tokens(text: str) -> list[str]:
    found, position = [], 0
    text = text.rstrip()
    while position < len(text):
        match = TOKEN.match(text, position)
        if not match:
            raise ValueError(f"cannot read '{text[position:]}' in '{text}'")
        found.append(match.group(1) or match.group(2) or match.group(3))
        position = match.end()
    return found


class Parser:
    """Recursive descent: claim := conjunction ('or' conjunction)*; conjunction := comparison ('and' comparison)*;
    comparison := sum (op sum)?; sum := product (('+'|'-') product)*; product := unary (('*'|'/') unary)*."""

    def __init__(self, text: str, names: dict[str, Fraction]):
        self.items, self.index, self.names = tokens(text), 0, names

    def peek(self) -> str | None:
        return self.items[self.index] if self.index < len(self.items) else None

    def take(self, expected: str | None = None) -> str:
        item = self.peek()
        if item is None or (expected is not None and item != expected):
            raise ValueError(f"expected {expected or 'more'} at position {self.index} of {self.items}")
        self.index += 1
        return item

    def claim(self):
        value = self.conjunction()
        while self.peek() == "or":
            self.take()
            other = self.conjunction()
            value = bool(value) or bool(other)
        if self.peek() is not None:
            raise ValueError(f"unexpected '{self.peek()}' in {self.items}")
        return value

    def conjunction(self):
        value = self.comparison()
        while self.peek() == "and":
            self.take()
            other = self.comparison()
            value = bool(value) and bool(other)
        return value

    def comparison(self):
        left = self.sum()
        if self.peek() in COMPARE:
            return COMPARE[self.take()](left, self.sum())
        return left

    def sum(self):
        value = self.product()
        while self.peek() in ("+", "-"):
            value = value + self.product() if self.take() == "+" else value - self.product()
        return value

    def product(self):
        value = self.unary()
        while self.peek() in ("*", "/"):
            value = value * self.unary() if self.take() == "*" else value / self.unary()
        return value

    def unary(self):
        if self.peek() == "-":
            self.take()
            return -self.unary()
        item = self.take()
        if item == "(":
            value = self.conjunction()
            self.take(")")
            return value
        if re.fullmatch(r"\d+(?:\.\d+)?", item):
            return Fraction(item)
        if item in FUNCTIONS:
            self.take("(")
            arguments = [self.sum()]
            while self.peek() == ",":
                self.take()
                arguments.append(self.sum())
            self.take(")")
            return FUNCTIONS[item](*arguments)
        if item not in self.names:
            raise ValueError(f"unknown name '{item}'")
        return self.names[item]


def evaluate(text: str, names: dict[str, Fraction]):
    return Parser(text, names).claim()


def parameter_values(parameter: dict) -> list[Fraction]:
    low, high, step = Fraction(str(parameter["min"])), Fraction(str(parameter["max"])), Fraction(str(parameter.get("step", 1)))
    count = int((high - low) / step)
    return [low + step * i for i in range(count + 1)]


def names_in(model: dict, values: dict[str, Fraction]) -> dict[str, Fraction]:
    """Constants, the given parameter values and every quantity, in the order of the file."""
    names = {name: evaluate(str(text), {}) for name, text in model.get("constants", {}).items()}
    names.update(values)
    for quantity in model["quantities"]:
        names[quantity["id"]] = evaluate(quantity["expr"], names)
    return names


def worlds(model: dict, active: list[str]) -> list[dict[str, Fraction]]:
    """Every combination of parameter values that the constraints and the active assumptions allow."""
    constraints = list(model.get("constraints", []))
    for assumption in model.get("assumptions", []):
        if assumption["id"] in active:
            constraints += assumption.get("constraint", [])
    parameters = model["parameters"]
    allowed = []
    for combination in itertools.product(*(parameter_values(p) for p in parameters)):
        names = names_in(model, dict(zip((p["id"] for p in parameters), combination)))
        if all(evaluate(text, names) for text in constraints):
            allowed.append(names)
    return allowed


def verdict(model: dict, statement: dict, active: list[str]) -> tuple[str, str]:
    """The verdict of one statement and the reason for it."""
    granted = {g for a in model.get("assumptions", []) if a["id"] in active for g in a.get("grants", [])}
    premises = {p["id"]: p for p in model.get("premises", [])}
    missing = [premises[i] for i in statement.get("premises", []) if premises[i]["status"] != "given" and i not in granted]
    if missing:
        return "open", "It presupposes something that the sources do not give: " + missing[0]["text"]
    claim = statement.get("claim")
    if claim is None:
        return "follows", "Everything it presupposes is given."
    allowed = worlds(model, active)
    if not allowed:
        return "open", "No world fits the chosen assumptions together with the published numbers."
    truths = [bool(evaluate(claim, names)) for names in allowed]
    if all(truths):
        return "follows", f"True in each of the {len(allowed)} possibilities that the known numbers allow." if len(allowed) > 1 else "True for the known numbers."
    if not any(truths):
        return "contradicted", f"False in each of the {len(allowed)} possibilities that the known numbers allow." if len(allowed) > 1 else "False for the known numbers."
    return "open", f"True in {sum(truths)} and false in {len(truths) - sum(truths)} of the {len(truths)} possibilities that the known numbers allow."


def assumption_sets(model: dict) -> list[list[str]]:
    ids = [a["id"] for a in model.get("assumptions", [])]
    return [list(c) for size in range(len(ids) + 1) for c in itertools.combinations(ids, size)]


def derive(data: dict) -> dict:
    """Every verdict under every set of assumptions, and the range of every quantity: all that the engine derives."""
    out = {}
    for model in data["models"]:
        entry = {"worlds": {}, "verdicts": {}, "ranges": {}}
        for active in assumption_sets(model):
            key = "+".join(active) or "none"
            allowed = worlds(model, active)
            entry["worlds"][key] = len(allowed)
            entry["verdicts"][key] = {s["id"]: verdict(model, s, active)[0] for s in model["statements"]}
            entry["ranges"][key] = {q["id"]: [str(min(n[q["id"]] for n in allowed)), str(max(n[q["id"]] for n in allowed))] for q in model["quantities"]} if allowed else {}
        out[model["id"]] = entry
    return {"note": "Derived from data/conclusions.json by scripts/conclusion_rules.py: the number of possibilities, the verdict of every statement and the exact range of every quantity, under every set of assumptions. Fractions are written as text.",
            "models": out}


def check_structure(data: dict) -> list[str]:
    problems = []
    statuses = {"given", "notGiven"}
    kinds = {k["id"] for k in data["kinds"]}
    seen = set()
    for model in data["models"]:
        mid = model["id"]
        if mid in seen:
            problems.append(f"duplicate model id {mid}")
        seen.add(mid)
        if model["kind"] not in kinds:
            problems.append(f"{mid}: unknown kind '{model['kind']}'")
        premises = {p["id"] for p in model.get("premises", [])}
        for premise in model.get("premises", []):
            if premise["status"] not in statuses:
                problems.append(f"{mid}: premise '{premise['id']}' has an unknown status")
        for assumption in model.get("assumptions", []):
            if not set(assumption.get("grants", [])) <= premises:
                problems.append(f"{mid}: assumption '{assumption['id']}' grants an unknown premise")
        for parameter in model["parameters"]:
            values = parameter_values(parameter)
            if Fraction(str(parameter["default"])) not in values:
                problems.append(f"{mid}: the default of '{parameter['id']}' is not one of its values")
        for statement in model["statements"]:
            if not set(statement.get("premises", [])) <= premises:
                problems.append(f"{mid}/{statement['id']}: unknown premise")
            if statement.get("kind", model["kind"]) not in kinds:
                problems.append(f"{mid}/{statement['id']}: unknown kind")
        for preset in model.get("presets", []):
            if not set(preset["set"]) <= {p["id"] for p in model["parameters"]}:
                problems.append(f"{mid}: preset '{preset['label']}' sets an unknown parameter")
        try:
            if not worlds(model, []):
                problems.append(f"{mid}: no possibility satisfies its constraints")
        except (ValueError, ZeroDivisionError, KeyError) as error:
            problems.append(f"{mid}: {error}")
    for lens in data["lenses"]:
        for pointer in lens.get("models", []):
            if pointer not in seen:
                problems.append(f"lens '{lens['id']}' names the unknown model '{pointer}'")
    return problems


def main() -> int:
    data = json.loads(DATA.read_text(encoding="utf-8"))
    problems = check_structure(data)
    if problems:
        print(f"{len(problems)} problem(s) in data/conclusions.json:")
        for problem in problems:
            print("  -", problem)
        return 1
    derived = derive(data)
    text = json.dumps(derived, ensure_ascii=False, indent=1) + "\n"
    if "--write" in sys.argv:
        DERIVED.write_text(text, encoding="utf-8")
        print("wrote data/conclusions_derived.json")
    if "--check" in sys.argv:
        if not DERIVED.exists() or DERIVED.read_text(encoding="utf-8") != text:
            print("data/conclusions_derived.json is missing or differs from what the engine derives; run this script with --write")
            return 1
        print("data/conclusions_derived.json equals what the engine derives")
    labels = {v["id"]: v["label"] for v in data["verdicts"]}
    count = 0
    for model in data["models"]:
        print(f"\n{model['id']}: {model['title']}  [{len(worlds(model, []))} possibilities]")
        for statement in model["statements"]:
            count += 1
            outcomes = []
            for active in assumption_sets(model):
                outcome = verdict(model, statement, active)[0]
                outcomes.append((labels[outcome] if not active else f"{labels[outcome]} if {' + '.join(active)}"))
            first, rest = outcomes[0], [o for o in outcomes[1:] if not o.startswith(outcomes[0] + " ")]
            print(f"  {statement['id']:<4}{first:<16}{statement['text'][:96]}" + (f"\n        {'; '.join(rest)}" if rest else ""))
    print(f"\nOK: {len(data['models'])} models, {count} statements; all verdicts derived with exact arithmetic.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
