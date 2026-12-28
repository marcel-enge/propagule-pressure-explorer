#!/usr/bin/env python3
"""Own check 7: what the published table of Kizuka et al. (2014) can and cannot say about a cause.

    python3 analysis/kizuka_causal_models.py > analysis/kizuka_causal_models_output.txt

The trees of Figures 3A and 3C split the 64 ponds by their connection to a reservoir:
Bluegill were caught in 27 of the 33 connected ponds and in 13 of the 31 others. This script
checks, with exact fractions, two hypothetical models that both reproduce this table, and
the range of causal effects that the table allows without any assumption. The models are
mathematical counterexamples. Neither is an estimate, and neither is claimed to be true.

Only the Python standard library is needed.
"""

from fractions import Fraction as F
from itertools import product

CONNECTED_YES, CONNECTED_NO, OTHER_YES, OTHER_NO = 27, 6, 13, 18
PONDS = CONNECTED_YES + CONNECTED_NO + OTHER_YES + OTHER_NO
OBSERVED = {(1, 1): F(CONNECTED_YES, PONDS), (1, 0): F(CONNECTED_NO, PONDS), (0, 1): F(OTHER_YES, PONDS), (0, 0): F(OTHER_NO, PONDS)}


def rule(title: str) -> None:
    print(f"\n{title}\n{'-' * len(title)}")


def show(table: dict) -> str:
    return ", ".join(f"P(connected = {x}, caught = {y}) = {table[(x, y)]}" for x, y in ((1, 1), (1, 0), (0, 1), (0, 0)))


print("Own check 7: seeing and making, for the reservoir connection in Kizuka et al. (2014)")
print("All numbers are exact fractions. X = pond receives reservoir water, Y = Bluegill caught.")

rule("1. The published table")
print(f"  connected: {CONNECTED_YES} of {CONNECTED_YES + CONNECTED_NO} with a catch; not connected: {OTHER_YES} of {OTHER_YES + OTHER_NO}; {PONDS} ponds")
print("  " + show(OBSERVED))
seen = F(CONNECTED_YES, CONNECTED_YES + CONNECTED_NO) - F(OTHER_YES, OTHER_YES + OTHER_NO)
print(f"  difference that was seen: {F(CONNECTED_YES, 33)} - {F(OTHER_YES, 31)} = {seen} = {float(seen):.4f}")

rule("2. Model 1: the connection acts directly, and nothing else links X and Y")
p_x = F(33, 64)
p_y = {1: F(27, 33), 0: F(13, 31)}
model1 = {(x, y): (p_x if x else 1 - p_x) * (p_y[x] if y else 1 - p_y[x]) for x, y in product((0, 1), repeat=2)}
print("  " + show(model1))
print(f"  reproduces the published table: {model1 == OBSERVED}")
effect1 = p_y[1] - p_y[0]
print(f"  effect of setting X: P(Y = 1 | do X = 1) - P(Y = 1 | do X = 0) = {effect1} = {float(effect1):.4f}")

rule("3. Model 2: a hidden common cause U; X and Y are independent given U; the connection does nothing")
p_u = F(1, 2)
p_x_u = {1: F(57, 64), 0: F(9, 64)}
p_y_u = {1: F(57, 64), 0: F(23, 64)}
model2 = {}
for x, y in product((0, 1), repeat=2):
    model2[(x, y)] = sum((p_u if u else 1 - p_u) * (p_x_u[u] if x else 1 - p_x_u[u]) * (p_y_u[u] if y else 1 - p_y_u[u]) for u in (0, 1))
print("  P(U = 1) = 1/2; P(X = 1 | U) = 57/64 or 9/64; P(Y = 1 | U) = 57/64 or 23/64")
print("  " + show(model2))
print(f"  reproduces the published table: {model2 == OBSERVED}")
do1 = sum((p_u if u else 1 - p_u) * p_y_u[u] for u in (0, 1))
print(f"  effect of setting X: Y does not depend on X in this model, so P(Y = 1 | do X = 1) = P(Y = 1 | do X = 0) = {do1}; effect = 0")
conditional = {x: model2[(x, 1)] / (model2[(x, 1)] + model2[(x, 0)]) for x in (0, 1)}
print(f"  seen in this model: P(Y = 1 | X = 1) = {conditional[1]}, P(Y = 1 | X = 0) = {conditional[0]}; difference {conditional[1] - conditional[0]}")
print("  Conditioning on X selects ponds with a different mix of U; setting X would leave that mix as it is.")

rule("4. Without any assumption: every effect that the table allows")
print("  a = connected ponds that would hold Bluegill without the connection (0 to 33; never observed)")
print("  b = unconnected ponds that would hold Bluegill with a connection (0 to 31; never observed)")
effects = {(a, b): F(CONNECTED_YES + b, PONDS) - F(a + OTHER_YES, PONDS) for a in range(34) for b in range(32)}
low, high = min(effects.values()), max(effects.values())
print(f"  effect = (27 + b)/64 - (a + 13)/64; smallest {low} = {float(low):.4f} (a = 33, b = 0); largest {high} = {float(high):.4f} (a = 0, b = 31)")
print(f"  width of the range: {high - low} (always 1 when nothing is assumed); combinations: {len(effects)}; with an effect of exactly zero: {sum(v == 0 for v in effects.values())}")
print(f"  the range contains the effect of model 1 ({effect1}): {low <= effect1 <= high}; no whole numbers a, b give exactly this value: {effect1 not in effects.values()}")
print(f"  'the connection changes nothing in any pond' is a = 27, b = 13: effect {effects[(27, 13)]}")

rule("5. What follows")
print("  The published table fixes what was seen. It does not fix what setting the connection would do: the two models")
print("  above agree on every observable number and disagree on the effect (136/341 against 0). The models are counterexamples")
print("  built for this purpose; the range in section 4 is the full set of effects compatible with the table. Narrowing it needs")
print("  an intervention, or knowledge about why some ponds are connected, which the article does not provide.")
