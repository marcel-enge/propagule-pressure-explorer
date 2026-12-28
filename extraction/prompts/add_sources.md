# Second step: name the evidence for every answer

Keep working in this folder, under the same rules as before. For every answer in your file
`answers.json`, add where it comes from:

- `"sources"`: a list with the document id (`doc`), the place (`where`: section heading, table or
  figure) and, if the place is text or a table, a **verbatim quote of at most 25 words** (`quote`)
  that contains the value. Copy the quote exactly from the file. For a value read from a figure,
  give the figure and leave the quote out.

```json
{"answer": {"value": 112}, "sources": [{"doc": "drake2005", "where": "Abstract", "quote": "..."}]}
```

Abstentions need no source. If, while looking for the place, you find that the files say
something other than what you answered, correct the answer. Then write the complete file
`answers.json` again and reply with one line that says how many answers you changed while adding
the sources.
