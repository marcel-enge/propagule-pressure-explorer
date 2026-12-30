# From the first screen to a result

[Interaction record](measurements/paths.json) · [Performance record](measurements/performance.json)

On 28 December 2026 we measured the application in headless Chromium 158 on Linux, using a local server with a project subdirectory. Other work was running on the same machine. The phone emulation used a 390 × 844 pixel screen with a **390 × 664 pixel viewport**. The browser controls take up the remaining space. These scripted measurements describe the interface. They cannot establish how easily a first-time visitor understands it or how quickly a hosted site will load. On 30 December 2026, after the six parts of Compare were given one arrangement, the paths were measured again in headless Chromium 159 on another Linux machine: the counts in the table below and the result that every target was in view remained the same. Both records are those of 28 December; sizes and times were not measured again.

## Reaching an answer

| Goal | Clicks | Taps | Keys |
|---|---:|---:|---:|
| Name the hypothesis and studies | 0 | 0 | 0 |
| Identify a difference in success | 0 | 0 | 0 |
| Compare the difference study by study | 1 | 1 | 6 |
| Open a specific reference | 2 | 2 | 9 |
| Reach a reference inside a prediction | 3 | 3 | 34 |
| Change the definition of success | 1 | 1 | 11 |
| Change a second requirement | 2 | 2 | 9 |
| Trace a statistical result to a calculation | 4 | 4 | 44 |

The target was in view at the end of all 24 paths. A zero means the answer was already visible. The keyboard paths follow the controls in order, counting each key press. If you already know a prediction ID, you can also type it into **Find a prediction** in Explore. The table assumes no prior knowledge of IDs.

Operating estimates use [Card, Moran and Newell (1980)](https://doi.org/10.1145/358886.358895) (Figure 1, p. 399) with the parameters in [paths.mjs](../tests/measure/paths.mjs). Reading estimates use 238 words per minute from [Brysbaert (2019)](https://doi.org/10.1016/j.jml.2019.104047). Neither models discovery, interpretation or mistakes. No touch time was inferred.

## Local loading and response

Medians in milliseconds over five fresh-page runs. Added network latency and CPU multipliers are set through Chromium. Decimal transfer units.

| Down / up (Mbit/s), latency, CPU | First paint of content | View drawn | First response |
|---|---:|---:|---:|
| Local, unthrottled | 464 | 852 | 103 |
| 1.6 / 0.75, 150 ms, 4× | 1272 | 2772 | 327 |
| 0.4 / 0.4, 400 ms, 6× | 3508 | 8985 | 456 |

The initial view made 16 requests. Across the wire, the browser received 1,169.4 kB without compression and 268.4 kB with gzip. These figures include response headers. Module hints allow the static import graph to load earlier. Optional analysis and review modules remain deferred.

Over 50 cycles of 7 view changes, the collected JavaScript heap went from 3,800.0 to 4,302.2 kB. Node counts went from 7,457 to 7,457 and listener counts from 138 to 138. This cannot exclude slower memory growth. Timing ranges and transfer details appear in the record.

An earlier test of the same loading strategy added a fetch preload for the evidence file. Over an initial visit and a reload on the local server with storage disabled by the response headers, Firefox and WebKit each requested the file four times with the hint and twice without it. Chromium requested it twice in either case. The page retains the module hints and leaves the data request to the application. Cache behaviour on a deployed site may differ.

To repeat, install the browser tests and run from the project root using fresh output paths.

    node tests/measure/paths.mjs --out ../paths-new.json
    node tests/measure/performance.mjs --runs 5 --out ../performance-new.json

## Protocol for an observed session

Give a first-time visitor five goals (name the hypothesis and studies, identify a difference, find a reference, change a requirement and trace a calculation) without pointing to controls. Use the same starting view for each, alternate device order across sessions, and distinguish independent completion, help, incorrect answers and abandonment. Record elapsed time, misread denominators, backtracking and whether visitors distinguish a reported test from a recalculation. Use 15, 30, 45, 60 and 90 seconds respectively as prompts to record unresolved tasks, not as evidence of comprehension. Ask for the source and uncertainty behind the final answer. Report aggregate outcomes without personal details.
