# Extraction experiments: what do checks add when a language model extracts this evidence?

Eleven runs in which a language model, started with an empty context, answered the questions of
the [evaluation set](../evaluation/) from the three articles; three second readers that reviewed
answers; and two judges that compared answers with the reference. This folder holds the pipeline
that prepared, checked and scored the runs, the answers that were given, and the results.

**Read this first.**

- These are **eleven runs, and most settings were run once**. The numbers describe what happened
  in these runs. They are not estimates of how a model performs in general, and no ranking of
  procedures should be read from them.
- Readers, second readers, judges and the annotator of the reference answers are language models
  of **one family** (Claude, Anthropic). Agreement among them is agreement within that family.
- The reference answers are AI-assisted and were **revised after these runs had been scored**
  ([`evaluation/revisions.json`](../evaluation/revisions.json)). Every run therefore has three
  scores, explained below.
- **No person** has answered a question or rated an answer here. Nothing in this folder is a human
  judgement, a gold standard or a measurement of agreement between people.
- The hosted application uses none of this. It calls no model, needs no key and has no backend.

## The five procedures

Each procedure contains the ones above it.

| | Procedure | What is added | Who checks |
|---|---|---|---|
| 1 | `direct` | the questions and a generic description of an answer | nobody |
| 2 | `schema` | the expected structure of every answer: field names and kinds of value | nobody |
| 3 | `sources` | a place and a verbatim quote for every answer | `verify`, a deterministic check: is the document there, does the place exist, does the quote occur in the text, does it contain the numbers of the answer? Points go back to the reader for one revision |
| 4 | `rules` | nothing for the reader | `rules`, deterministic: relations that any correct set of answers satisfies (parts add up to their total, the same count is the same in two answers, no group has more occupied units than units). Points go back for one revision |
| 5 | `critique` | nothing for the reader | a second reader in a context of its own, with the articles and the answers but without the reference, objects where it can point to a place in the sources. Objections go back for one revision |

A reader works on a *packet*: a folder with instructions, the questions and the sources
(`pipeline.py packet`). The reference answers never enter a packet; `selftest` checks this for all
five procedures. A revision is asked for only if a check or the second reader raised a point.

Two regimes: **one article per context** (22, 26 and 28 questions) and **three articles in one
context** (78 questions, among them two that compare studies). Two source conditions were run:
text, tables and figures (`figures`), and the abstracts alone (`abstract`). The other four
conditions of the evaluation set (text only, with tables, with supplements, with the archived data)
were not run.

## The runs

| Runs | What they are |
|---|---|
| `direct-D`, `direct-K`, `direct-A` | procedure 1, one article each (Drake, Kizuka, Armstrong) |
| `chain-D`, `chain-K`, `chain-A` | procedures 2 to 5 in sequence, one article each; every step was recorded |
| `repeat-D`, `repeat-K`, `repeat-A` | procedure 2 once more, in a new context, to see how much two runs differ |
| `joint` | procedure 2, three articles in one context |
| `abstract` | procedure 2, three articles in one context, abstracts only |

Every folder under [`runs/`](runs/) holds `run.json` (what was run, the steps, what each step
changed, deviations), `answers.json` (the final answers) and `report.json` (the scorer's report).
The chains also hold the second reader's `critique.json`. The articles are not redistributed here,
so their wording has been taken out of the stored files. The 167 quotes that the chains gave as
evidence are each replaced by their length in words and their SHA-256, so that someone who has the
article can still check them. A further 39 passages in which a reader or second reader had
repeated eight or more words of an article (in a place, a note or a reason) are replaced by the
marker `[n words as in the article]`. One additional omission in a location note is marked
separately in the [abstracts-only run](#abstracts-only). Recomputing the scores after
these changes gave the same results.

## Scores

| Run | Procedure | Articles in the context | Sources | Questions | Answered | Declined | As first written | Exact text | As revised |
|---|---|---|---|---|---|---|---|---|---|
| `abstract` | schema | three | abstract | 78 | 18 | 60 | 80.8% | 84.6% | 85.9% |
| `chain-A` | critique | one | figures | 28 | 24 | 4 | 72.6% | 79.8% | 98.2% |
| `chain-D` | critique | one | figures | 22 | 18 | 4 | 83.0% | 85.2% | 100.0% |
| `chain-K` | critique | one | figures | 26 | 23 | 3 | 79.5% | 80.8% | 100.0% |
| `direct-A` | direct | one | figures | 28 | 23 | 5 | 90.7% | 94.3% | 94.3% |
| `direct-D` | direct | one | figures | 22 | 18 | 4 | 90.5% | 92.8% | 92.8% |
| `direct-K` | direct | one | figures | 26 | 23 | 3 | 97.6% | 99.5% | 99.5% |
| `joint` | schema | three | figures | 78 | 67 | 11 | 74.0% | 76.4% | 100.0% |
| `repeat-A` | schema | one | figures | 28 | 23 | 5 | 74.4% | 74.4% | 96.4% |
| `repeat-D` | schema | one | figures | 22 | 18 | 4 | 87.5% | 89.8% | 100.0% |
| `repeat-K` | schema | one | figures | 26 | 23 | 3 | 79.5% | 80.8% | 100.0% |

The three scores answer different questions.

- **As first written**: against the reference as it stood before any run was scored, and names
  and descriptions must equal an accepted spelling. For the runs with a prescribed structure this
  is the only score that the runs could not have influenced. It is low mainly because a correct
  answer in other words counts as wrong.
- **Exact text**: the revised reference, same strict matching of words. The step from the first
  column is what the ten revisions of the reference changed: between 0 and 7 percentage points.
- **As revised**: the revised reference, and a name or description also counts if it contains an
  accepted spelling as a run of whole words. The step from the second column is what this wording
  rule changed: between 10 and 24 points for the seven runs with a prescribed structure and full
  sources, and 1 point for the run on abstracts, where most questions are declined.

The revised score is **not an independent measurement**: the reference and the scorer were changed
because of these very runs. Each change was checked at the source before it was made, and each is
listed with its reason. That makes the changes defensible; it does not make the score independent.

Scores of the `direct` runs are **not comparable** with the others. Their answers have no
prescribed form and are matched by their values, which is more lenient about words and stricter
about the arrangement of tables; and this way of matching was itself written after the first
`direct` answers had been seen. Both judges (below) found five answers of these runs equivalent to
the reference although the scorer leaves them below full score: the same numbers under other field
names or in a table cut differently. Counting those five in full, the three `direct` runs would
have 22 of 22, 26 of 26 and 27 of 28 answers at full score, the same as the three repeated runs
with a prescribed structure. The deterministic scorer therefore understates answers in free form.

## What each added step did

| | Drake | Kizuka | Armstrong |
|---|---|---|---|
| Quotes in the final answers, all found verbatim in the text | 55 | 46 | 66 |
| Points raised by `verify` | 0 | 1 | 1 |
| … of which the answer was wrong | – | 0 | 0 |
| Points raised by `rules` | 0 | 0 | 0 |
| Answers the second reader objected to | 0 of 22 | 0 of 26 | 1 of 28 |
| Answers changed by any revision | 0 | 0 | 1 |

- **Sources.** Asking for a place and a quote changed no answer. It produced 167 quotes that a
  script can check and a person can look up. The two points that `verify` raised were false
  alarms: the answer gave a number in digits that the article writes as a word. The check now
  recognizes number words (`selftest` covers this); neither point had led to a changed answer.
- **Rules.** No set of answers broke a rule. That the rules can fire is shown with constructed
  errors in `selftest`, not by these runs.
- **Second reader.** One objection in 76 answers, and it was right: the first reader had declined
  to say whether a difference in cover is absolute or relative, and the second reader read it off
  Figure 4A. The first reader looked again and changed its answer. The same objection showed that
  the *reference* had been too strict (it had reserved this question for the archived data), which
  the `joint` run had already shown independently. The second reader did not notice the one answer
  of that chain that is below full score against the revised reference (a discrepancy between two
  day counts that the reader resolved although the article leaves it open).

**What this cost.** The harness reported between about 170,000 and 410,000 tokens each time an
agent stopped. For the Armstrong chain the figures were 280,329 after the first pass, 406,564 after
the last revision, and 326,609 for the second reader. Whether a figure is cumulative over the
resumptions of one agent is not documented. If it is, the chain used 2.6 times the tokens of the
single pass; if it is not, 6.2 times. Four first passes have no exact figure (lost when the working
context was compacted). Each judge (below) was reported at about 275,000 tokens. Against the cost of
the chains stand one corrected answer in 76, and 167 checkable quotes.
On this material, with these readers, the added steps bought **checkability, not correctness**.
With three chains this is an observation, not a rate.

## Two runs of the same procedure

The chains (as they stood after procedure 2) set against the repeated runs:

| | Questions | Same decision to answer or decline | Both at full score | One only | Neither |
|---|---|---|---|---|---|
| Drake | 22 | 22 | 22 | 0 | 0 |
| Kizuka | 26 | 26 | 26 | 0 | 0 |
| Armstrong | 28 | 28 | 26 | 1 | 1 |

The two questions that differ are the two discussed above. “Full score” is against the revised
reference, and the table compares outcomes, not wording.

## One article per context, or three at once

The `joint` run reached full score on all 78 questions against the revised reference, including
the two cross-study questions that only it was given. Set against the chains after procedure 2 it
has the same result on 74 of the 76 shared questions and full score on the other two, where the
chain had not. Nothing in this run shows values of one article attached to another. Three short
articles in one context are a mild test of that risk; the finding says nothing about thirty.

## Abstracts only

**Why a correct verdict can score zero.** [Drake, Baggenstos and Lodge (2005)](https://doi.org/10.1098/rsbl.2005.0375) describe the effect of arrivals in their abstract. The question asks for a more specific result. Was the arrival rate statistically significant in the regression for final population size? The test appears in Results §3(a) (`p < 0.0001`). The abstract does not report that test. The [score](runs/abstract/report.json) therefore requires abstention, even though the full article supports the verdict.

In the [recorded answer](runs/abstract/answers.json) to `D-L7-03`, the marker `[8 words from the abstract omitted]` replaces only the article wording in `sources[0].where`. The words after the comma are the reader’s interpretation. The exact excerpt is unavailable in this distribution. The verdict, source identifier and score are unchanged.

Seven of the 78 questions can be answered from the abstracts. The `abstract` run answered those
seven correctly, declined 60, and **answered 11 that the abstracts do not support**. Nine of the 11
are verdicts on claims: the reader gave a verdict on 12 of the 13 claims, where 3 can be judged
from an abstract. Eight of the 11 unsupported answers equal the reference that uses all sources
(Drake 3 of 3, Kizuka 4 of 4, Armstrong 1 of 3, cross-study 0 of 1).

That an answer is right without a basis in the material is exactly what an evaluation should
expose, and the scorer counts it apart. Why it happened cannot be decided here. The two older
articles may be known to the model from training; a verdict has only three possible values, so
some agreement is expected by chance; and an abstract can make a sound guess likely. Eleven answers
do not separate these.

## Do extraction errors reach the conclusions?

For every claim, the pipeline tabulates whether the verdict was right and whether the items below
it (the counts and assignments the claim rests on) were right. In the runs with full sources no
verdict was wrong, so there was nothing to propagate: the runs show **no case** of a wrong item
leading to a wrong conclusion, and equally no evidence that this cannot happen. The table is
exercised with constructed errors in `selftest`. In the `abstract` run seven verdicts count as
wrong although the items below them were handled correctly (declined): the verdicts were given
without a basis, not derived from a wrong item.

## A language model as judge

The deterministic scorer is reproducible but blunt. To see what it misses, two judges, each a
language model in a context of its own, compared answers with the reference
([`prompts/judge.md`](prompts/judge.md)). A judge sees the question, the reference (with its
criteria and accepted forms) and one answer; it does not see the articles, the run, the score or
the other judge. It decides `equivalent`, `partly` or `different`, and may say that it doubts the
reference.

138 items: every one of the 88 answers that is below full score against either reference; a random
sample of 20 from the 296 answers at full score under both; and 30 constructed items with a known
correct verdict (20 typical errors from the tasks, 10 reference answers presented as answers). The
constructed items are technical test data. They measure the judge, not a reader.

| | Judge 1 | Judge 2 |
|---|---|---|
| Constructed errors recognized as not equivalent | 20 of 20 | 20 of 20 |
| Reference answers recognized as equivalent | 10 of 10 | 10 of 10 |
| Sample at full score judged equivalent | 20 of 20 | 20 of 20 |
| Answers at full score (revised) judged not equivalent | 0 | 0 |
| Answers below full score (revised) judged equivalent | 5 of 19 | 5 of 19 |
| Reference doubted | 0 | 0 |

The two judges gave the same verdict on 136 of 138 items (Cohen's kappa 0.96). Both differences
concern constructed errors that are partly right, which one judge called `partly` and the other
`different`. On the 88 answers of the runs they agreed throughout.

What follows, and what does not:

- The judges **confirm the scorer where it gives full score** and **correct it in five cases**,
  all of them answers in free form (see “Scores”).
- **The wording rule let through nothing that a judge rejected.** 69 answers are at full score
  only because of the wording rule or a revision of the reference. The judges saw all 69, and both
  called every one equivalent. This is the question that a key-phrase rule raises (a right phrase
  inside a wrong statement), and in these runs it did not occur.
- Of the 296 answers that are at full score even with exact matching, the judges saw a random 20
  and accepted all. That is a small sample: if a judge would reject as many as 14% of such
  answers, a sample of 20 would still show none in one case out of twenty.
- The judges **do not validate the revisions of the reference**. They were given the revised
  reference and asked to judge against it. That they never doubted it shows only that it is not
  implausible on its face; they had no article to check it against.
- Two contexts of one model are not two independent raters. A kappa of 0.96 says that this judge
  is consistent with itself across runs. It does not say that the judge is right, and it is not an
  estimate of agreement between people. Both judges saw the items in the same order, so an effect
  of order would be shared and invisible.
- The judges share the model family of the readers and of the reference. A misreading that the
  family shares cannot appear as a disagreement anywhere in this folder.
- Most items are clear. The boundary that produced the only two disagreements, between `partly`
  and `different`, is underspecified in the instructions: an answer that has the right values
  attached to the wrong terms can be read either way.

A judge of this kind is useful as a second measure beside a deterministic scorer, to find answers
that are right in an unforeseen form. It cannot replace a reference that people have agreed on.

## Run it yourself

The pipeline is independent of any model. It writes packets, checks answers and scores them; who
or what reads the articles is up to you. Python 3.9 or later, standard library only.

```
python3 extraction/pipeline.py packet --procedure schema --study kizuka2014 --condition figures --out DIR
# put the article into DIR/sources/ as SOURCES.md says; let a reader write DIR/answers.json
python3 extraction/pipeline.py verify DIR/answers.json --sources DIR/sources      # quotes and places
python3 extraction/pipeline.py rules DIR/answers.json                             # consistency
python3 extraction/pipeline.py feedback DIR/answers.json --sources DIR/sources --out DIR/feedback.md
python3 evaluation/score.py DIR/answers.json --condition figures --study kizuka2014 --text
```

To add a run to the comparison, put `run.json` and `answers.json` into a new folder under `runs/`
and run `python3 extraction/pipeline.py evaluate`. For judges:

```
python3 extraction/pipeline.py judge-packet --out DIR --key KEY.json --seed 1     # keep KEY.json away from the judge
python3 extraction/pipeline.py judge-score --key KEY.json J1.json J2.json --out results.json
```

`python3 extraction/pipeline.py check` recomputes everything stored here (scores, reports, the
judges' key and results, the table above) and reports any difference, without writing a file.
`python3 extraction/pipeline.py selftest` tests the machinery with constructed data: that no
packet holds a reference value, that the reference answers satisfy every rule, that constructed
errors are caught by `verify`, `rules` and the scorer, that a run on one article is charged with
that article's questions only, and that a judge who follows the key is reported as such.

## Files

| Path | Content |
|---|---|
| `pipeline.py` | packets, source check, consistency rules, feedback, scoring of runs, judge items and their evaluation, self-test |
| `prompts/` | the instructions given to readers, second readers and judges, word for word |
| `runs/<run>/` | `run.json`, `answers.json` (quotes removed), `report.json`; for chains `critique.json`, and for `chain-A` the answers before the second reader's review |
| `results.json` | all runs side by side: three scores, answers below full score, abstention, conclusions, contradictions, propagation, steps, effort, and the three comparisons |
| `judge/key.json` | where each of the 138 items comes from; the items themselves are rebuilt, byte for byte as the judges received them, by `judge-packet --seed 1` |
| `judge/judgements-1.json`, `judge/judgements-2.json` | the two judges' verdicts with their one-sentence reasons |
| `judge/results.json` | the judges against the known items, against the scorer and against each other |

## Deviations and limits of these runs

- **Separation of contexts rests on instructions.** Every agent was told to use only its packet,
  and each reported the files it opened. There was no technical barrier.
- **One leak.** While the Kizuka chain added sources, a copy of its own first answers lay in its
  packet by mistake. The agent reported that it used the copy only to count changed answers. Later
  packets held no such copy. No reference value was involved.
- **One second reader** saved two enlarged crops of a figure to a temporary folder outside its
  packet and deleted them. It reported this itself.
- **The reader model is named only by family.** The exact model version is not recorded in this
  repository, so the runs cannot be repeated with certainty on the same model.
- **Small numbers.** One chain, one repetition and one direct run per article; one joint run; one
  run on abstracts. Differences of one or two answers are all there is to compare.
- **Known material.** Two of the three articles were published years ago and may be part of what
  the model was trained on. The instructions told readers to ignore what they recall; whether they
  did cannot be verified.
- **Effort figures** come from the harness that started the agents, not from an API meter; see
  “What this cost”.
- **Scoring was not blind to the runs.** Reference and scorer were revised by the same process
  that ran and scored the runs, after seeing the answers.
