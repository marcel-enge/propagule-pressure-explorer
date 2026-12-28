## Form of the answers

Give each answer as a small JSON object that fits the question:

- a single number or name: `{"value": ...}` (numbers as numbers, not as text);
- a count out of a total: `{"numerator": ..., "denominator": ...}`;
- yes or no: `{"value": true}` or `{"value": false}`;
- a list: `{"items": [...]}`;
- several linked values (a table): `{"rows": [{...}, {...}]}`, one object per row, with field names of your choice that say what each value is.
