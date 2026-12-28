# Extracting evidence from the articles in this folder

You are given scientific articles as files in the folder `sources/` and a list of questions in
`questions.json`. Answer every question **from these files only**.

- Do not open any file outside this folder, do not use the internet, and do not rely on what you
  may remember about these articles. If you recognize an article, ignore what you recall and read
  the files.
- If the files do not contain the answer, say so. An abstention is a valid response and often the
  correct one. Do not estimate, infer or compute a value that the question asks to be reported if
  the files do not report it.
- Where the files contradict each other, say so; do not silently pick one statement.
- Work through every question. Do not skip any.

## The file to write

Write one file `answers.json` in this folder:

```json
{
  "schema": "evidence-extraction-answers/1.0",
  "answers": {
    "<question id>": {"answer": { ... }, "sources": [{"doc": "<document id>", "where": "<section, table or figure>"}]},
    "<question id>": {"abstain": true, "reason": "not-reported"}
  }
}
```

Reasons for an abstention: `not-reported` (the article could have said it and does not),
`not-observed` (the study did not record it), `not-identifiable` (the reported information cannot
determine it).

For questions that ask whether a claim follows from what an article reports, the answer is one of
three words: `supported` (it follows from what is reported), `contradicted` (the reported results
speak against it), `not-supported` (it goes beyond what the reported evidence can show; it may be
true, but the article cannot tell).

For questions that ask whether two statements agree, answer with `"consistent": true` or `false`
and, if they do not agree and the files settle which value holds, add that value as
`"resolution"`; if the files do not settle it, add `"resolution": {"abstain": true}`.

When you have written the file, reply with one line that says how many questions you answered and
how many you declined. Do not repeat the answers in your reply.
