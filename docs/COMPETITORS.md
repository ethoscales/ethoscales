# How EthosScales compares with other political tests

A gap table used to decide what to build next. Checked on 20 December 2026.

Rows marked "checked" were read from the rival's own site on that date (8values, 9Axes, PolitiScales, the Political Compass FAQ and the Pew Political Typology quiz). SapplyValues, IDRlabs and LeftValues / RightValues could not be opened from the build machine, so their columns come from general knowledge of those tests and should be rechecked before being quoted anywhere.

No question text, artwork or code from any of these tests is used in EthosScales.

## The tests

| Test | Axes | Statements | Notes |
| --- | --- | --- | --- |
| Political Compass | 2 | not stated on its FAQ | Four answers with no neutral option. Scoring is not published. Offers a certificate and charts of politicians. (checked) |
| 8values | 4 | not stated on its front page | Eight values and a closest match. Open source. (checked) |
| 9Axes | 9 | 216, or 45 in the short version | Based on 8values. A Russian version is linked. (checked) |
| PolitiScales | several, plus bonus traits | not stated on its front page | Six languages. Any question can be skipped. Based on 8values. (checked) |
| Pew Political Typology | 9 groups, not axes | 21 screens | Compares you with a national survey of American adults. Group quiz for classes and friends. Some features need an email sign in. (checked) |
| SapplyValues | 3 | not rechecked | A compass with a third, cultural axis. |
| IDRlabs political tests | varies by test | varies | Many separate tests, widely translated, supported by adverts. |
| LeftValues / RightValues | several, one side of politics each | not rechecked | Spin offs of 8values that place people within the left or within the right. |
| EthosScales | 13 | 26, 65 or 130 | 242 ideologies and 268 parties, each placed from a named text. |

## Feature gaps

| Feature | Rivals that have it | EthosScales before | EthosScales now |
| --- | --- | --- | --- |
| Short version of the test | 9Axes, Pew | Yes, Quick 26 | Yes |
| Go back and change the last answer | most | Yes | Yes |
| Review and edit every answer before and after the result | none found | No | Yes |
| See which answers moved each score | Pew shows how your group answered each question | No | Yes, in points per answer |
| Published scoring | 8values family is open source. Political Compass withholds it | In the README only | Yes, a How it works page with the formula and every statement |
| Result history over time | none found without an account | No | Yes, on the device only |
| Resume an unfinished test | rare | Yes | Yes |
| Printable result or certificate | Political Compass | No | Yes, print or save as PDF |
| Share image | PolitiScales, 8values family | Yes, a 1080 x 1350 card. The 1080 x 1920 story image only through a phone share sheet | Yes, both can be downloaded on any device |
| One tap native share | few | Yes | Yes |
| Compare with a friend | Pew group quiz, Political Compass crowd chart | Yes, plus dares | Yes |
| Topic tests | IDRlabs (many separate tests), LeftValues / RightValues | No | Yes, four short tests |
| Parties and politicians chart | Political Compass | Yes, 268 parties | Yes |
| Comparison with a population sample | Pew | No | No. Needs survey data the project does not have |
| Translations | PolitiScales (six languages), IDRlabs, 9Axes (Russian) | No | No. See below |
| Skip a question | PolitiScales | Neutral / Unsure only | Neutral / Unsure only |
| Importance weighting per issue | none of the above | No | No |
| No account, no adverts | 8values family | Yes | Yes |
| Search and social previews, structured data | varies | Open Graph, FAQ and app data | Adds Twitter titles on every page and Quiz data |

## Still open

* **Translations.** This is the largest remaining gap. The statements, 242 ideology descriptions and the interface text live in JavaScript and HTML with no string table. A first step would be moving the interface text and the 130 statements into one file per language.
* **Population comparison.** Only Pew can say how common a view is. EthosScales could publish totals from its optional anonymous survey if collection is ever switched on.
* **Importance weighting.** Letting people mark which axes matter most to them would change how the closest match is found, so it needs a decision about the method first.
