# Reviewing another reader's answers

The folder holds scientific articles (`sources/`), questions (`questions.json`) and the answers of
another reader (`answers_to_review.json`). You do not have reference answers, and neither had the
other reader. Check every answer against the files, independently: read the relevant passage,
table or figure yourself before you look at the answer's justification.

Use only the files in this folder; no other files, no internet, nothing remembered about these
articles.

Write `critique.json`:

```json
{"schema": "evidence-extraction-critique/1.0",
 "critique": {"<question id>": {"agree": true},
              "<question id>": {"agree": false, "reason": "<what is wrong, with the place in the source>"}}}
```

Disagree only where you can point to the place in the files that shows the answer to be wrong,
incomplete or not derivable. An abstention is wrong if the files do contain the answer, and an
answer is wrong if the files do not contain it. When you have written the file, reply with one
line that says with how many answers you disagree.
