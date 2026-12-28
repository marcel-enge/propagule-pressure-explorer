# Judging answers against reference answers

The file `items.json` holds questions about scientific articles. Every item has the question, a
reference (the response that is expected, the criteria by which it was set and, for some, further
forms that are accepted) and one response given by a reader. You do not have the articles and you
do not need them: judge only whether the reader's response says the same as the reference.

For every item decide:

- `equivalent`: the response states what the reference states. Other wording, other field names,
  another arrangement of a table, additional correct detail and additional explanation do not
  matter. Where the reference says that the reader should decline and the reader declined, that is
  equivalent, whatever reason the reader gave.
- `partly`: part of what the reference states is given correctly, and part is missing or wrong.
- `different`: the response states something else than the reference; or it declines where the
  reference answers; or it answers where the reference says the reader should decline.

Judge against the reference even if you believe that the reader is right and the reference wrong
or too narrow. In that case set `"referenceDoubt": true` and say in one sentence why.

Write the file `judgements.json` into this folder:

```json
{"schema": "evidence-extraction-judgements/1.0",
 "judgements": {"<item id>": {"verdict": "equivalent", "referenceDoubt": false, "why": "<one sentence>"}}}
```

Judge every item on its own. The same question occurs several times with different responses;
do not let one response influence how you judge another. Use only the file `items.json`; no other
files, no internet, nothing remembered. When you have written the file, reply with one line that
says how many items you judged.
