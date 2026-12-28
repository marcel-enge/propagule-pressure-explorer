# The evidence file as RDF, following templates of the Open Research Knowledge Graph

The Hi Knowledge initiative and the Open Research Knowledge Graph (ORKG) have defined templates
for describing studies in ecology and invasion biology. This folder maps the evidence file of this
project onto six of them, exports it as RDF, and records what the templates can carry and what
they cannot.

**Nothing here has been submitted to the ORKG, and nothing in the ORKG was created or changed.**
The export is a set of local files.

| File | Content |
|---|---|
| `evidence.ttl`, `evidence.jsonld` | the export in Turtle and in JSON-LD: the same 1,263 statements |
| `vocab.ttl` | 16 terms of our own, with definitions; proposals, not part of the ORKG |
| `mapping.json` | every template property, what fills it and how well it fits; the ORKG identifiers that were read; what is lost |
| `drake_comparison.md` | the existing ORKG annotation of Drake et al. (2005) next to our predictions |
| `export.py`, `check_export.py` | the generator and its checks |

```
python3 exports/orkg/export.py           # regenerate
python3 exports/orkg/check_export.py     # check
```

## What was read from the ORKG

The six templates, their properties, value ranges and cardinalities, and the resources they point
to, were read from the ORKG's public interface on 24 December 2026. The form of the identifiers
(`http://orkg.org/orkg/resource/…`, `…/predicate/…`, `…/class/…`) was taken from the ORKG's own RDF
dump of 23 December 2026. `mapping.json` lists all 48 properties, the classes and the 10 resources
that the export uses, with their labels as read; `check_export.py` fails if the export contains an
ORKG identifier that is not on that list. No ORKG property or resource is made up.

| Template | Describes | Properties | Filled as they are | Reduced | Value assigned | Not filled |
|---|---|---|---|---|---|---|
| R593657 Study in Ecology & Evolution | the study | 14 | 7 | 2 | 2 | 3 |
| R593670 Ecological study system description | the system | 9 | 5 | 0 | 2 | 2 |
| R593806 Ecological study design description | the design | 9 | 7 | 0 | 0 | 2 |
| R593830 Invasion biology study research question | theme, question, hypothesis | 6 | 3 | 0 | 2 | 1 |
| R646660 Hypothesis test in invasion biology | one test of the hypothesis | 4 | 0 | 4 | 0 | 0 |
| R602693 Hypotheses in invasion biology | the hypothesis itself | 7 | referenced, not redefined | | | |

“Value assigned” marks the six places where a value is not a field of our file: the habitat
category and the continent (for Drake et al. taken from the existing ORKG annotation, for the other
two derived from the location stated in the article), and the theme and the research question,
which the template asks to be chosen from a list. `mapping.json` names the basis of each.

The hypothesis is not exported. It exists in the ORKG as resource R642833, “Propagule pressure
hypothesis”, with a description, sources and a link to Wikidata, and every test points to it.

One required property cannot be met: the study-system template requires a location, and our file
records none for the laboratory study. It is left empty and declared in `mapping.json`.

## How records map to the hypothesis test template

A template instance can record the absence of a test. In `A-E8.1` the study does not
compare flood survival by prior introductions. The record carries `none` for the
statistical basis. Neither a direction of support nor conclusiveness is asserted.
Counting instances therefore gives a record count, not a count of statistical tests.

The template for a hypothesis test has two truth values, *supports hypothesis* and *is conclusive*.
Our file classifies every evidence record into one of six outcomes. The export uses this
convention, which is ours and not defined by the ORKG:

| Our outcome | supports hypothesis | is conclusive |
|---|---|---|
| Supports (a test backs the predicted direction) | true | true |
| In line, not tested | true | false |
| Not clear | not stated | false |
| Against, not tested | false | false |
| Contradicts | false | true |
| Nothing reported | not stated | not stated |

With it the six outcomes can be read back from the two values without loss, and the check does so
for all 48 evidence records. Without knowing the convention, a reader of the two values cannot
tell “in line, not tested” from a test that was inconclusive for other reasons.

## What is lost

The decisive loss is below the level of the hypothesis. A hypothesis test in the template names
the hypothesis and a verdict. It does not say which prediction was tested, for which component of
propagule pressure, on which outcome, in which direction, or on what kind of evidence. Left to the
templates alone, the evidence records of a study collapse to a handful of indistinguishable
descriptions:

| Study | Predictions | Evidence records | Different descriptions under the templates alone |
|---|---|---|---|
| Drake et al. 2005 | 8 | 15 | 3 |
| Kizuka et al. 2014 | 4 | 9 | 2 |
| Armstrong et al. 2027 | 17 | 24 | 4 |

`mapping.json` lists thirteen kinds of information that have no place in the six templates, among
them the predicted direction and where it comes from, the statistical basis of a result, whether
introductions were still going on when the outcome was read, the place in the article, and all
estimates. The sub-hypotheses that the Hi Knowledge network distinguishes (propagule size,
propagule frequency, total number released, proxies) have no resources among the hypotheses of the
ORKG. One reduction goes the other way: the ORKG counts the duration of a study in years and
prescribes the value 1 for anything shorter, so that 41 days, 84 days and a single survey become
the same number.

## Proposed extensions

`vocab.ttl` defines sixteen terms in a namespace of this project (`ppx:`), each with a definition
and the reason for it. The export uses them next to the ORKG's own properties, so that a reader who
ignores them still gets a description that conforms to the templates. The three that matter most:

- `ppx:prediction` links a test to the prediction it addresses. Several tests in one study usually test different predictions.
- `ppx:outcome` names one of six outcomes, so that “nothing reported” and “not clear” need no convention.
- `ppx:expectedSign` with `ppx:directionSource` records the direction a prediction expects and whether the authors stated it or we reconstructed it. “Supports” is undefined without a direction.

These are suggestions for discussion with the maintainers of the templates. They have not been
proposed to anyone.

## The existing annotation of Drake et al. (2005)

The ORKG already holds this article, as paper R55006 with two contributions whose values
correspond to two rows of the Hi Knowledge workbook. Both name the total number released as the
measure of propagule pressure and “Supported” as the verdict. `drake_comparison.md` sets them next
to the eight predictions and fifteen evidence records of our file. The single verdict is right for
the immigration rate; it cannot show that the separate terms for animals per event and for the
frequency of events mostly settle nothing. The older contributions use an earlier set of properties
with text values, not the six templates; the paper record there has no DOI and gives the year as
2000. The other two articles were not found in the ORKG by title.

## Checks

`check_export.py` verifies that the stored files are current; that Turtle and JSON-LD hold the same
statements (read back by the script itself, and by the package rdflib if it is installed); that
every ORKG identifier was read from the ORKG and every term of ours is defined; that every node
keeps to its template (only its properties, the prescribed kinds of value, no more values than
allowed, required properties present or declared as unmet); and that outcomes, study sizes and
replicates read back from the export equal the evidence file.

## Standards and limits

RDF 1.1 in Turtle and JSON-LD (expanded form), RDFS for labels and definitions, XML Schema
datatypes, SKOS for the six outcomes, Dublin Core terms for citations and sources.

- The export states outcomes under the default rule with every evidence requirement at its default. The other rules and settings of the explorer are not part of the graph.
- How the six templates are combined in one description (which property links a study to its design, its questions and its tests) follows the descriptions of the linking properties in the ORKG. No description of these three articles with the current templates exists in the ORKG to compare with.
- Conformance is checked against the templates as read on the date above. Templates in the ORKG can be edited by their maintainers at any time.
- Addresses in the namespaces of this project resolve only once the repository is published at the address they contain.

## Rights and provenance

[Hi Knowledge, Table 1](https://www.hi-knowledge.org/tools/ORKG) identifies the six templates in `mapping.json`. The [ORKG terms](https://orkg.org/page/terms-of-use) and [licence](https://orkg.org/page/license) distinguish the graph data from the platform software. ORKG generally publishes its data under CC0 1.0. Its exception for material from Papers With Code is CC BY-SA 4.0.

The two earlier [Drake contributions](https://orkg.org/paper/R55006) agree with the workbook on the coded outcomes and other shared study characteristics. We found no indication of a Papers With Code source in the records we used. The interface leaves the extraction method unspecified or reports it as unknown, so this check cannot establish the origin of every label.

The project-annotations identifier refers only to the project contribution. Its rights statement does not apply to the ORKG or external identifiers. See [credits](../../ATTRIBUTION.md). No material was submitted to the graph.
