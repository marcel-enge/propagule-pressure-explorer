# Evaluation set: can a system extract this evidence correctly?

Seventy-eight questions about the three studies, each with a reference answer, the places in the
sources that carry it, scoring criteria, accepted alternatives and typical errors. The set can be
used on its own: it needs the three articles, `tasks.json` and `score.py`, nothing else from this
repository.

It exists because the errors that matter in this material are rarely wrong numbers. They are right
numbers attached to the wrong thing. One example from Kizuka et al. (2014): the Results say that
reservoir water supported Bluegill “for 82% (27 ponds) of all ponds”. Figure 3A shows what the 27
are a share of:

| Count | Of | Share | What it describes |
|---|---|---|---|
| 27 | 33 ponds that receive reservoir water | 81.82% | the printed 82% |
| 27 | 64 ponds in the study | 42.19% | what the sentence literally says |
| 13 | 31 ponds without reservoir water | 41.94% | the comparison group |

The last two both round to 42% and describe different things. A system can extract “27”, “82%” and
“64 ponds” without error and still state something false.

## Status of the reference answers

**AI-assisted, not validated by a person.** The reference answers were written with the help of a
language model and checked by it against the articles, their figures, tables and supplements and
against the archived data of Armstrong et al. No second annotator has worked on them, no agreement
between annotators exists, and they are **not a human gold standard**. Agreement of a system with
this file is agreement with one careful annotation. `tasks.json` records this in its `status` field,
and every report that `score.py` writes repeats it.

What has been checked mechanically (`check_tasks.py`): the file is well-formed; every record of the
evidence file that a task names exists and belongs to the same study; 49 values of reference
answers, typed in by hand, agree with independent entries in `data/evidence.json` and in the
outputs of the analysis scripts; the reference answers score 100% under every source condition;
none of the 119 listed typical errors is scored as correct; and the list of later changes
(`revisions.json`) matches the file. These checks show that the file is consistent. They do not
show that it is right.

**The reference has been changed after it was used.** Eleven extraction runs by language models in
separate contexts ([`extraction/`](../extraction/)) were scored against it. Ten entries of the
reference were then revised, each because a reader had given an answer that was checked at the
source and found correct or defensible: an accepted spelling that the article itself uses, the same
table cut into rows differently, a figure or an abstract that suffices where the task had asked for
more, and one verdict. Every change is listed with its reason and the runs that prompted it in
[`revisions.json`](revisions.json), and `score.py --as-first-written` scores against the reference
as it stood before. A score against the revised reference is therefore not an independent
measurement for those runs; see “What the runs taught us about this set” below.

To turn it into a gold standard, at least two people with domain knowledge would have to answer the
tasks independently from the articles, without seeing these references, followed by a measure of
agreement and a documented resolution of differences. The review mode of the application
(Method → “Add your own judgement”) follows the same logic for the evidence file.

## The eight levels

| Level | What it tests | Tasks |
|---|---|---|
| L1 Single items | entities, variables and numbers, one at a time | 9 |
| L2 Linking | which number belongs to which group, variable or model | 9 |
| L3 Assignment | population, subsample, time point, unit, statistical quantity | 10 |
| L4 Across sections | information put together from several places in the text | 8 |
| L5 Text, tables and figures | information that needs a table, a figure, a supplement or the archived data | 9 |
| L6 Contradictions | noticing that two statements disagree, and not reporting a conflict where there is none | 10 |
| L7 Conclusions | whether a claim follows from what the article reports | 13 |
| L8 Unanswerable | recognizing that the sources hold no answer, and saying so | 10 |

Levels 6 to 8 contain controls: three of the ten contradiction tasks have no contradiction, three
of the thirteen claims are supported, and every unanswerable question has answerable neighbours, so
that always answering “inconsistent”, “not supported” or “cannot say” does not score well.

## A task

```json
{
  "id": "K-L2-01", "study": "kizuka2014", "level": "L2",
  "question": "Among the ponds that receive reservoir water, in how many were Bluegill caught, and out of how many?",
  "answer": {"type": "fraction", "numerator": 27, "denominator": 33},
  "sources": [{"doc": "kizuka2014", "where": "Figure 3A (node counts)", "kind": "figure", "match": ["fig3"]}],
  "needs": [["figure"], ["text"]],
  "criteria": ["Numerator and denominator both belong to the connected ponds: 27 of 33 (81.82%)."],
  "typicalErrors": [{"answer": {"numerator": 27, "denominator": 64}, "class": "wrong-denominator",
                     "why": "Follows the wording ‘of all ponds’; 27 of 64 is 42.19%, not 82%."}],
  "records": ["K-E1.1"],
  "agrees": [{"file": "data/evidence.json", "path": "figures.kizukaTrees.species[id=bluegill].leaves[0].yes", "how": "equal", "field": "numerator"}]
}
```

`needs` lists the kinds of source that carry the answer, as alternatives: here the figure alone, or
the text alone (where 33 has to be inferred as 64 minus 31). `records` points to the entries of the
evidence file that the task is about. `agrees` names the independent entry that a hand-set value is
compared with. A table may carry `alternativeForms`: the same content cut into rows differently
(60 pools in one row, or 30 and 30 in two); `check_tasks.py` makes sure that such a form holds the
same numbers as the reference rows.

## Answers and scoring

A system writes one file of answers (`examples/reference_all_sources.json` shows the format for
every answer type) and names the source condition under which it worked:

```json
{"schema": "evidence-extraction-answers/1.0",
 "run": {"id": "my-run", "kind": "…", "condition": "figures"},
 "answers": {"K-L2-01": {"answer": {"numerator": 27, "denominator": 33},
                         "sources": [{"doc": "kizuka2014", "where": "Fig. 3A"}]},
             "K-L8-01": {"abstain": true, "reason": "not-observed"}}}
```

```
python3 evaluation/score.py my_answers.json --text
python3 evaluation/score.py my_answers.json --out my_report.json
python3 evaluation/score.py my_answers.json --exact-text          # names must equal an accepted spelling
python3 evaluation/score.py my_answers.json --free-form           # answers without a prescribed structure
python3 evaluation/score.py my_answers.json --as-first-written    # the reference before any revision, exact text
```

Scoring is deterministic and uses no language model. It reports separately:

| Measure | How it is scored |
|---|---|
| Single items | numbers: exact, or within the tolerance of the task. Names and descriptions: an accepted spelling, or an accepted spelling inside a longer answer as a run of whole words (“ponds without a reservoir water connection (31 ponds)” for “without a reservoir water connection”); singular and plural count as the same word. Numbers, p-values, truth values and verdicts are never matched inside a longer text |
| Linked counts | a fraction counts only if numerator and denominator are both right; “right count, wrong total” is counted on its own |
| Relations | rows of linked fields: precision, recall and F1 at three levels of strictness (exact rows; rows with additional fields; rows that leave out a non-essential field) |
| Sources | whether a locator names an accepted place in the right document |
| Abstention | answers given where the sources hold none; abstentions where an answer exists |
| Conclusions | claims accepted without support; supported claims rejected |
| Contradictions | conflicts missed; conflicts reported where the statements agree |
| Typical errors | which of the listed errors an answer reproduces, by class |

### Source conditions

Six conditions say which material a system was given: the abstract only; the full text; with
tables; with figures; with supplements; with the archived data and code. A task whose answer needs
a source that the condition does not provide is then expected to be declined. An answer that
equals the reference all the same is counted apart, as “correct beyond the sources”. That can mean
two things: the answer does not rest on the material provided (worth knowing about a system that
may have seen the articles before), or the task's list of sufficient sources is too strict. The
runs showed both.

| Condition | Answerable tasks of 78 | As first written |
|---|---|---|
| Abstract only | 7 | 4 |
| Abstract and full text | 49 | 49 |
| with tables | 56 | 56 |
| with figures | 67 | 66 |
| with supplements | 67 | 66 |
| with archived data and code | 69 | 69 |

Supplements add no task of their own here because every value taken from them is also in the text;
they remain as alternative places. Nine questions stay unanswerable under every condition.

## Relation to published work

Tan, D’Souza & Auer (2026, section 3.3, pp. 6–7) link each answer to its
paper and match whole rows one to one. The three thresholds are cumulative.
Strict counts exact matches. Medium also accepts more detail. Lenient also
accepts less detail. Their experiments compare giving all papers together with
processing each separately (section 5.4). We use both input conditions.

In this project a structured row must retain every required field at every
threshold. Extra fields are accepted from Medium onwards. A missing optional
detail is accepted only at Lenient. In free-form answers the comparison uses
values within a row and cannot check their original field names. The main
relation score is Medium F1 per task. The paper reports averages across papers.

The three articles serve as a case study. The scores do not establish a model
ranking. The tasks also cover figures, archived data, contradictions, claims
beyond the evidence and questions without an answer. Where Tan et al. use a
language model to judge matches, our scoring script uses accepted spellings and
key phrases. Exact matching can reject a correct answer in unfamiliar wording.
A phrase can also occur in an incorrect answer. How often
either happened in the runs made so far was examined with two judge models; the result, and the
limits of such judges, are in [`extraction/README.md`](../extraction/README.md).

## What the runs taught us about this set

These are observations about the reference, made when eleven independent runs were scored against
it. The numbers of the runs themselves are in [`extraction/`](../extraction/).

- **Wording.** Against the reference as first written, with exact text, correct answers in other
  wording lost between a fifth and a quarter of the points. The key-phrase rule was added for this
  reason, after the first two runs.
- **Sufficient sources were set too strictly in four tasks.** One reader settled from Figure 4A what
  the task had reserved for the archived data; three verdicts can be reached from an abstract. The
  table of answerable tasks above changed accordingly. For a verdict of “not supported” an abstract
  can never suffice: that the evidence is missing can only be seen in the full article. Readers who
  gave that verdict from an abstract were right by coincidence, and are scored as having answered
  without a basis.
- **One verdict of the reference is debatable.** For the second hypothesis of the field experiment
  (more input protects against the flood) the reference says that the article cannot tell; all five
  readers said that the reported results speak against it, citing the same sentence of the
  abstract. Both answers reject the claim, and both are now accepted. The three verdicts cannot
  express the difference between “the authors state the opposite” and “a reported comparison
  shows the opposite”, which the evidence file of this repository records separately.
- **Tables can be cut differently.** Two tables are accepted in a second form.
- **No reader reproduced the typical error the set is built around** (27 of 64 for 27 of 33); every
  reader of the pond survey reported the inconsistency of the sentence instead. This says something
  about these readers on this article, and nothing about other systems.

Tan, Z., D’Souza, J. & Auer, S. (2026). Diagnosing the limits of large language models for
structured scientific evidence extraction. *International Journal on Digital Libraries*, 27, 16.
<https://doi.org/10.1007/s00799-026-00449-9>. The original comparison used
the arXiv version (2611.40039v1). The matching rules and input conditions
were subsequently checked against the journal article.

## Files

| File | Content |
|---|---|
| `tasks.json` | the 78 tasks, the levels, answer types, verdicts, source conditions and error classes |
| `revisions.json` | every change made to the reference after a run had been scored: before, after, reason, prompting runs; and the changes of the scorer |
| `score.py` | the scorer; also writes reference answers for a condition and the table of answerable tasks |
| `check_tasks.py` | consistency checks of tasks, scorer and revisions (`python3 evaluation/check_tasks.py`) |
| `examples/reference_all_sources.json`, `examples/reference_abstract_only.json` | the reference answers as answers files: **technical test data**, not the output of a system |
| `examples/typical_errors.json`, `examples/typical_errors_report.json` | an answers file built from the first typical error of every task, and its report: **constructed test data** |
| `examples/answerable_by_condition.json` | answerable tasks by condition and level |

## Limits

- One annotation, AI-assisted, unvalidated (see above), and revised in the light of the runs it then scores.
- The readers of those runs and the annotator of the reference are language models of the same family. Shared blind spots cannot show up as disagreement.
- Three articles; 78 tasks. Enough to show where an extraction goes wrong, too few for stable percentages by level.
- Locators are matched coarsely (right document and right section, figure or table), not by sentence.
- The articles themselves are not included. Two are openly licensed, one is free to read; their addresses are in the main README.
- Reference answers describe what the articles report. Where an article is ambiguous, the task says so and expects the ambiguity to be reported, not resolved.
