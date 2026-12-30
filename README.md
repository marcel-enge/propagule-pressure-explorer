# What counts as a successful invasion?

AI-generated text, analysis and code. [Use of AI tools](#use-of-ai-tools) · [Sources and attribution](ATTRIBUTION.md)

An interactive evidence explorer comparing how three freshwater studies interpret, operationalize and test the propagule pressure hypothesis.

## [Open the application](https://marcel-enge.github.io/propagule-pressure-explorer/)

**Marcel Enge** · [GitHub](https://github.com/marcel-enge)

[Impressum & Datenschutz · Legal notice and privacy](https://marcel-enge.github.io/propagule-pressure-explorer/impressum/)

**In the repository:** [methodology](#methodology) · [evidence data](#extracted-and-processed-material) · [source code](#source-code) · [tests](#tests) · [reproduce every number](#verify-and-reproduce) · [references](#references)

[Compare the three studies](https://marcel-enge.github.io/propagule-pressure-explorer/#view=compare&part=O) · [Trace a result to its source](https://marcel-enge.github.io/propagule-pressure-explorer/#view=explore&test=A-E9&result=A-E9.1) · [Inspect the historical evidence](https://marcel-enge.github.io/propagule-pressure-explorer/#view=method&section=base)

The links open the application on GitHub Pages. To explore locally, [start the server](#source-code) and append the part starting with # to the local URL.

[![Compare the three studies side by side, including their outcomes, measures of propagule pressure and limits](docs/screenshots/07-compare-operationalization.png)](https://marcel-enge.github.io/propagule-pressure-explorer/#view=compare&part=O)

**Follow the evidence from 48 to 2 to 0.** [The 48 records](https://marcel-enge.github.io/propagule-pressure-explorer/#view=explore) comprise 47 reported comparisons and [one missing comparison after a flood](https://marcel-enge.github.io/propagule-pressure-explorer/#view=explore&test=A-E8&result=A-E8.1). [Require presence after introductions stop](https://marcel-enge.github.io/propagule-pressure-explorer/#view=explore&success=unsupplied). Open either of the two remaining records to see the day 84 counts. [Require a statistical test as well](https://marcel-enge.github.io/propagule-pressure-explorer/#view=explore&success=unsupplied&tested=tested). Neither count was tested. The study did test **cover** on that day, a different outcome.

## Start with a question

In Explore, use **Find a prediction** to search by author, species, topic, day, study DOI or ID. Try `Daphnia magna` for the laboratory experiment or `A-E9.1` for one result. Opening an excluded result keeps your settings. Press Escape to return.

| Question | Opens |
|---|---|
| What did each study measure and find? | [Overview](https://marcel-enge.github.io/propagule-pressure-explorer/) |
| Do the studies measure the same thing in different ways or make different claims? | [Ten differences](https://marcel-enge.github.io/propagule-pressure-explorer/#view=compare&part=X) |
| Why do two findings on plant cover get different labels? | [The rule and a worked example](https://marcel-enge.github.io/propagule-pressure-explorer/#view=method&section=rule) |
| Which tested comparisons isolate the cause? | [Explorer with two requirements](https://marcel-enge.github.io/propagule-pressure-explorer/#view=explore&tested=tested&identification=separable) |
| Why is the list empty when we also require presence after introductions stop? | [An empty result, explained](https://marcel-enge.github.io/propagule-pressure-explorer/#view=explore&tested=tested&identification=separable&success=unsupplied) |
| Where is the source for one classification? | [One evidence record](https://marcel-enge.github.io/propagule-pressure-explorer/#view=explore&test=A-E9&result=A-E9.1) |
| How do the three studies differ under Hypothesis, Operationalization, Context and Evidence? | [Side by side](https://marcel-enge.github.io/propagule-pressure-explorer/#view=compare&part=O) |
| Is one event of many fragments the same as two events of half as many? | [A comparison at the same total](https://marcel-enge.github.io/propagule-pressure-explorer/#view=compare&part=Q&lens=constant&model=sameTotal) |
| Does “caught” mean “present”? | [Detection in a single survey](https://marcel-enge.github.io/propagule-pressure-explorer/#view=compare&part=Q&model=detection) |
| How long did the populations actually persist? | [Survival to day 41](https://marcel-enge.github.io/propagule-pressure-explorer/#view=numbers&figure=design&more=survival) |
| Could more chances alone explain the result? | [A reference model](https://marcel-enge.github.io/propagule-pressure-explorer/#view=numbers&more=chances) |
| Which questions can be examined at all? | [All 25 questions](https://marcel-enge.github.io/propagule-pressure-explorer/#view=compare&part=Q&more=questions) |

## The three studies

| | Drake et al. 2005 | Kizuka et al. 2014 | Armstrong et al. 2027 |
|---|---|---|---|
| Kind of study | Laboratory experiment | Field survey, nothing manipulated | Field experiment with a natural flood |
| System | Water fleas (*Daphnia magna*), 112 populations, 41 days | Bluegill and Largemouth bass in 64 farm ponds in Japan | The water plant *Hydrilla verticillata* in 90 river rock pools, 84 days |
| Propagule pressure | Set: animals per event, events per day, and their product | Arrivals were not tracked. Landscape features gave indirect clues. | Set: one to three events of 4, 8 or 16 stem fragments |
| Success | Alive on day 41, population size, time to extinction, while animals kept arriving | Caught in a one-night survey | Present at a survey, cover, rate of change in cover |
| Predictions, evidence records | 8, 15 | 4, 9 | 17, 24 |
| Outcomes of the results | 4 support, 2 in line without a test, 9 not clear | 3 in line without a test, 6 not clear | 4 support, 8 in line without a test, 11 not clear, 1 prediction with nothing reported |

Under the default rule no evidence record is classified as contradicting the hypothesis. The results that a test supports are about different things in different studies, so they are counted per study and never pooled.

## What the application does

The **Overview** compares the studies. In **Explore**, change a requirement, save a selection for comparison or see which single change would bring a record back. **Compare** separates differences in measurement from changes in meaning. **Numbers** shows the designs, observations and recalculations. Choose **Assess a result yourself** in **Overview**, **Explore** or **Method** to rate a result before comparing your answers with ours. The review uses all results regardless of your filters. Leave the optional priority table closed until you have finished rating, as it reveals classifications. The address tracks the view and filters, so you can share a question or return to it with Back.

[Overview](docs/screenshots/01-overview.png) · [Explore](docs/screenshots/02-explorer.png) · [One prediction](docs/screenshots/04-one-prediction.png) · [Pools](docs/screenshots/05-numbers-pools.png) · [Phone](docs/screenshots/10-phone-overview.png). More screenshots, including phone-sized screens: [`docs/screenshots/`](docs/screenshots/).

## What the comparison finds

- **“Success” is three different things.** Persistence while animals keep arriving, presence in one survey, and presence, cover or growth at a survey. None established self-sustaining persistence after supply ceased.
- **Two studies controlled the assigned inputs.** The pond survey inferred pressure from landscape features. An assigned input need not equal actual arrival or survival.
- **What a result supports depends on what is held constant.** In the field experiment more introductions also mean a more recent one; at the same total number of fragments, the two available comparisons point in different directions.
- **The answer depends on what is required.** Under the defaults 48 evidence records remain. Requiring a test or interval leaves 25, from the two experiments. Requiring presence after introductions had ended leaves two, neither of them tested. Half of the 54 combinations of requirements leave nothing, and the application says why in each case.
- **A non-significant result alone does not count against the hypothesis.** The default rule leaves it “not clear”. The rule that turns classified properties into outcomes is stored in the data, shown in the application and can be exchanged for three alternatives.

For the one study with archived data, the authors' models were run again. Some estimates agree with the reported ones. Others depend on how introductions are counted over time or on which coefficient is compared. Details: [statistical audit](docs/statistical-audit.md).

## Methodology

**Question and sources.** Do the studies measure the same kind of success? The Hi Knowledge network supplies the hypothesis. Its workbook contains 119 expert-annotated tests. We checked coverage of the three studies and examined their articles, figures, tables and available supplements. For Armstrong et al. we also used the separately archived data and code.

**Extraction.** We recorded 65 statements under Hypothesis, Operationalization, Context and Evidence (H-O-C-E) and added 28 notes on our checks. We distinguished the authors’ claims from our interpretations and recalculations. Each entry links to its source. Separating causes, outcomes, expected directions and conditions gave 29 predictions.

**Counting.** The 48 records include 25 comparisons with a test or interval, 12 based on models, 10 descriptive comparisons and one missing comparison. Multiple records can use the same observations. A prediction survives the filters only if one record meets all requirements together.

**Classification.** We recorded how pressure was measured, what the design separates, the expected and observed directions, uncertainty and whether introductions continued. A rule stored with the data maps these properties to six outcomes. A missing comparison supplies no direction. Under the default rule, a non-significant difference alone leaves the prediction unresolved.

**Checks and limits.** We reconstructed the pond tree counts and laboratory design and reran field models against archived inputs. Recalculations remain separate from reported findings. Python and JavaScript implementations are compared across settings and against fixed examples. The three studies cannot represent the literature. AI-assisted extraction and classification have not been independently reviewed by a second person.

## Extracted and processed material

| File | Content |
|---|---|
| [`data/evidence.json`](data/evidence.json) | The central evidence record: hypothesis, studies, 65 H-O-C-E statements and 28 notes on our checks, 19 variables, 29 predictions with 48 evidence records and their classified properties, the rules, the requirements, ten differences, 20 sources |
| [`data/evidence.schema.json`](data/evidence.schema.json) | JSON Schema of the evidence file |
| [`data/predictions.csv`](data/predictions.csv), [`findings.csv`](data/findings.csv), [`classification.csv`](data/classification.csv), [`relations.csv`](data/relations.csv), [`variables.csv`](data/variables.csv), [`statements.csv`](data/statements.csv) | The same content as tables |
| [`data/conclusions.json`](data/conclusions.json), [`data/deeper.json`](data/deeper.json) | The small worked examples and the numbers behind the optional parts |
| [`data/trace.json`](data/trace.json) | For every evidence record: place in the source, place in the data, the functions that judge and show it, the tests that name it |
| [`data/armstrong_pools.csv`](data/armstrong_pools.csv) | 90 pools at six surveys, derived from the authors' archive (CC BY 4.0) |
| [`analysis/`](analysis/) | Our own calculations: every script with its stored output |
| [`exports/orkg/`](exports/orkg/) | The evidence as RDF, following six templates of the Open Research Knowledge Graph, with an account of what the templates cannot carry |
| [`evaluation/`](evaluation/) | 78 questions with reference answers for testing whether a system extracts this evidence correctly |
| [`extraction/`](extraction/) | A pipeline for running and scoring extraction procedures, with the runs made so far |

The data model: [docs/data-model.md](docs/data-model.md). The articles, original figures and network workbook are not distributed. [Additional endpoint checks](docs/endpoint-checks.md) separate survey counts from published tests.

## Source code

From the repository root, run `python3 -m http.server 8000 --bind 127.0.0.1` and open `http://127.0.0.1:8000/`. The application loads local HTML, CSS, JavaScript and data. It requires no build step.

**Follow `A-E9.1` through the code**

1. Find `A-E9.1` in [the flat table](data/findings.csv). The [evidence file](data/evidence.json) stores this presence count under `A-E9`, separately from cover.
2. In [rules.js](assets/js/rules.js), `valuesOf` reads the properties, `judge` assigns the outcome and `failedRequirements` checks the filters. `evaluate` combines them without borrowing a test from another record.
3. [views.js](assets/js/views.js) displays the count and opens the source. [store.js](assets/js/store.js) keeps the selection in the URL.
4. Compare the [Python implementation](scripts/evidence_rules.py), [fixed cases](tests/domain/hand_cases.json) and [browser checks](tests/specs/03-detail.spec.mjs). The [trace](data/trace.json) gives the code and tests for each record.

[Analysis](analysis/) contains the calculations, inputs manifest and tolerances. [Scripts](scripts/) validate the data and rebuild the exports. [Tests](tests/) include unit, browser and mutation checks.

## Verify and reproduce

For the complete science run, set `ARCHIVE` to the unpacked research folder, `WORKBOOK` to the downloaded spreadsheet and `FIGURE` to the Kizuka figure. Install the [Python packages for the workbook and image checks](scripts/requirements.txt) first. See [inputs and setup](docs/reproduce.md#requirements) for the full environment. Results go to a new folder outside the repository.

```bash
python3 scripts/verify.py quick                         # data, rules, links, unit tests, checks using local inputs
python3 scripts/verify.py full                          # in addition the browser tests in three engines
python3 scripts/verify.py science --archive "$ARCHIVE" --workbook "$WORKBOOK" --kizuka-figure "$FIGURE"
```

Requirements, the versions used, tolerances and what was run where: [docs/reproduce.md](docs/reproduce.md).

## Tests

Check an evidence record against its source, change the requirements and follow the count back to the rule. Automated tests cover the 648 combinations, constructed counterexamples, a synthetic fourth study and keyboard, layout and accessibility checks. [Measured paths and loading times](docs/measurements.md) describe local runs.

What the tests cover, how they were themselves tested with seeded defects, the scientific invariants they rely on, and what was not tested: [docs/testing.md](docs/testing.md) and [docs/invariants.md](docs/invariants.md).

## Limitations

- Three studies cannot represent the literature on this hypothesis; Hi Knowledge alone lists 92 publications up to 2014.
- Predictions, properties and the sorting of differences rest on one reading, made with AI assistance and without a second coder. The review mode and the evaluation set are there so that this can be checked; neither has been used by an independent person yet.
- The requirements and the meanings of success are a reading aid for these three studies, not an established classification.
- The recalculation of the field experiment uses the archive deposited when the manuscript was submitted, keeps the authors' model family, and is a sensitivity analysis, not a better model.
- Browser automation covers three engines. An informal walkthrough during development informed changes to the interface. In a guided walkthrough on one physical phone (Google Pixel 9 Pro, Android 16, Chrome 159.0.8154.112, portrait), the author checked the preceding published version (commit `f730092`): access from the repository, the first screen, the comparison of the studies, the evidence filters, left-out results, source references, tables, the switch between research archive and article, the detail views and the legibility of the figures. Operation succeeded without difficulty; the tables and figures checked needed neither zooming nor sideways scrolling. Further use on that phone showed that the parts of Compare did not share one navigation layout, which this version corrects. The walkthrough was the author's own and has not been repeated on this version. Independent usability testing and a human screen-reader session remain outstanding.
- The three study articles were available in full. The references and the source table in Method specify which parts of the supporting literature were checked. The original Drake Lab data files could not be retrieved.

## Privacy

GitHub Pages [logs visiting IP addresses for security](https://docs.github.com/en/pages/getting-started-with-github-pages/what-is-github-pages#data-collection). The explorer has no analytics. External websites receive a request when you follow their links. The review mode offers a temporary session or the option to read and save ratings on this device. The latter uses browser storage until cleared. Both modes allow file export. The explorer does not send ratings, notes or imported files to a server. Use non-personal labels and keep confidential information out of notes and files.

## Use of AI tools

I used ChatGPT (OpenAI) for project planning, task specification, methodological and licensing review, source verification, additional scientific calculations, application development, documentation, automated testing, quality assurance and preparation of the licensing documentation. This included generating and revising application code, analysis scripts and build and verification tools.

Claude (Anthropic), including Claude Science, was used for literature analysis, evidence extraction and classification, statistical reanalysis, application development, documentation and automated testing. This included generating the application source code and analysis scripts.

I coordinated the development process, established priorities and requested revisions throughout the project.

AI-assisted extraction, classification and analysis can contain errors. Source references, analytical scripts and reproducibility materials are provided to facilitate independent verification.

## Licence and third-party material

The software developed for this project, including the application,
analysis scripts and automated tests, is available under the
[MIT License](LICENSE).

Original project documentation, evidence annotations, tables and
visualizations are available under the
[Creative Commons Attribution 4.0 International licence (CC BY 4.0)](https://creativecommons.org/licenses/by/4.0/),
to the extent that the corresponding rights are held by the project
contributor.

Third-party materials remain subject to their respective licences
and terms of use.

These permissions apply only to rights that the project contributor
is entitled to grant. The project makes no exclusive copyright claim
over scientific facts, methods, public-domain material or unprotected
AI-generated output.

Pool data and any reproduced or adapted portions of the analysis code
from [Joshua9280 (2026)](https://doi.org/10.5281/zenodo.21266684)
remain subject to [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).

Atkinson Hyperlegible Next is distributed under the
[SIL Open Font License 1.1](assets/fonts/OFL.txt).

See [Sources and attribution](ATTRIBUTION.md) for publication credits,
source links, modifications and licensing exclusions.


## References

### Studies and data

- Drake, J. M., Baggenstos, P. & Lodge, D. M. (2005). Propagule pressure and persistence in experimental populations. Biology Letters, 1(4), 480–483. [Source](https://doi.org/10.1098/rsbl.2005.0375)
- Kizuka, T., Akasaka, M., Kadoya, T. & Takamura, N. (2014). Visibility from roads predict the distribution of invasive fishes in agricultural ponds. PLoS ONE, 9(6), e99709. [Source](https://doi.org/10.1371/journal.pone.0099709)
- Armstrong, J. T., Kuebbing, S. E., LaMountain, P. & Vonesh, J. R. (2027). Disentangling the effects of propagule pressure and disturbance on invasive plant establishment and invasion rate in a dynamic aquatic ecosystem. Biological Invasions, 29, 19. Published online 14 December 2026. [Source](https://doi.org/10.1007/s10530-026-04002-2)
- Supplementary file 1 (DOCX, Figures S1–S6) to Armstrong et al. (2027), Biological Invasions, 29, 19. [Source](https://doi.org/10.1007/s10530-026-04002-2)
- Joshua9280 (2026). Joshua9280/2026_BiolInv_ArmstrongEtAl_InReview: Zenodo_BiolInv_ArmstrongEtAl (version ‘Publish’, 8 July 2026) [data and R Markdown script, registered as software]. Zenodo. The record names the account ‘Joshua9280’ as its creator; the article by Armstrong et al. gives this record as the place of its data. [Source](https://doi.org/10.5281/zenodo.21266684)
### Network, context and methods

- Jeschke, J. M., Enders, M., Bagni, M., Aumann, D., Jeschke, P., Zimmermann, M. & Heger, T. (2020). Hi-Knowledge.org, version 2.0. Invasion biology, PP. For context on the current portal: Hi Knowledge, version 3.0. 2024. https://hi-knowledge.org [Source](https://v2020.hi-knowledge.org/invasion-biology/)
- Hi Knowledge. Hi-K_Propagule_pressure.xlsx: relevant papers testing the propagule pressure hypothesis (file last modified 31 October 2017). [Source](https://v2020.hi-knowledge.org/invasion-biology/excel/Hi-K_Propagule_pressure.xlsx)
- Jeschke, J. M. & Starzer, J. (2018). Propagule pressure hypothesis. In J. M. Jeschke & T. Heger (eds), Invasion Biology: Hypotheses and Evidence (pp. 147–153). CAB International. [Source](https://doi.org/10.1079/9781780647647.0147) — Chapter 16, pp. 147–153. Definition on p. 147, search and scoring on pp. 148–149, hierarchy in Fig. 16.1 and subgroup sizes in Fig. 16.2. The mapping of individual workbook entries is a reconstruction.
- Blackburn, T. M., Pyšek, P., Bacher, S. et al. (2011). A proposed unified framework for biological invasions. Trends in Ecology & Evolution, 26, 333–339. [Source](https://doi.org/10.1016/j.tree.2011.03.023) — Figure 1 and Table 1 distinguish transport, introduction, establishment and spread. Our four readings of success are separate.
- Lockwood, J. L., Cassey, P. & Blackburn, T. (2005). The role of propagule pressure in explaining species invasions. Trends in Ecology & Evolution, 20, 223–228. [Source](https://doi.org/10.1016/j.tree.2005.02.004) — The introduction (p. 223) distinguishes how many individuals arrive at a time from the number of releases. Drake and Armstrong both cite this paper.
- Drake Lab, University of Georgia. Publications (web page with links to data and code of individual articles). [Source](https://daphnia.ecology.uga.edu/drakelab/?page_id=12) — Entry for the 2005 article and the note on use and attribution. Retrieved 24 December 2026; the three file addresses returned ‘not found’.
- Frangakis, C. E. & Rubin, D. B. (2002). Principal stratification in causal inference. Biometrics 58(1), 21–29. [Source](https://doi.org/10.1111/j.0006-341X.2002.00021.x) — Section 3 defines groups by what would happen under each treatment. Our bounds for the pools are derived and checked in this project.
- Zhang, J. L. & Rubin, D. B. (2003). Estimation of causal effects via principal stratification when some outcomes are truncated by “death”. Journal of Educational and Behavioral Statistics 28(4), 353–368. [Source](https://doi.org/10.3102/10769986028004353) — Section 3 (pp. 359–360) and Table 6 (p. 363). We adapt two assumptions to the pools. Neither assumption is established by the data.
- Leung, B., Drake, J. M. & Lodge, D. M. (2004). Predicting invasions: propagule pressure and the gravity of Allee effects. Ecology, 85(6), 1651–1660. [Source](https://doi.org/10.1890/02-0571) — Equations 1–3 (p. 1652) give the model for independent chances and an extension that changes the shape of the curve.
- Wonham, M. J., Byers, J. E., Grosholz, E. D. & Leung, B. (2013). Modeling the relationship between propagule pressure and invasion risk to inform policy and management. Ecological Applications, 23(7), 1691–1706. [Source](https://doi.org/10.1890/12-1985.1) — Equation 2 (p. 1698) treats repeated releases as independent. Our reference model sets the shape parameter to one for each release.
- Blackburn, T. M., Cassey, P. & Duncan, R. P. (2020). Colonization pressure: a second null model for invasion biology. Biological Invasions, 22, 1221–1233. [Source](https://doi.org/10.1007/s10530-019-02183-7) — Equation 3 (p. 1224) gives the probability of establishment across introductions. Checked against the published article after an initial summary.
- Blackburn, T. M., Lockwood, J. L. & Cassey, P. (2015). The influence of numbers on invasion success. Molecular Ecology, 24(9), 1942–1953. [Source](https://doi.org/10.1111/mec.13075) — The accepted manuscript explains the site differences model in “Numbers and Establishment Success”. We also checked the original model in Duncan et al. (2014).
- Duncan, R. P., Blackburn, T. M., Rossinelli, S. & Bacher, S. (2014). Quantifying invasion risk: the relationship between establishment probability and founding population size. Methods in Ecology and Evolution, 5(11), 1255–1263. [Source](https://doi.org/10.1111/2041-210X.12288) — Equations 9–10 let the chance of establishment vary among populations. We checked the beta distribution calculation against the original derivation.
- Cassey, P., Delean, S., Lockwood, J. L., Sadowski, J. S. & Blackburn, T. M. (2018). Dissecting the null model for biological invasions: A meta-analysis of the propagule pressure effect. PLOS Biology, 16(4), e2005987. [Source](https://doi.org/10.1371/journal.pbio.2005987) — Introduction, Results, Discussion and the section on the shape of the relationship were read in the publisher's full text (24 December 2026). The DOI was checked against Crossref.

[Further methodological references for extraction](evaluation/README.md) · [Vocabulary and identifier sources](exports/orkg/README.md)
