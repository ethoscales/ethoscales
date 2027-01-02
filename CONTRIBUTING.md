# Contributing to EthosScales

The most useful things you can send are corrections and missing ideologies or parties. Each has an issue form:

* [Correct a definition or a placement](https://github.com/ethoscales/ethoscales/issues/new?template=correct-placement.yml)
* [Request an ideology](https://github.com/ethoscales/ethoscales/issues/new?template=request-ideology.yml)
* [Request a party](https://github.com/ethoscales/ethoscales/issues/new?template=request-party.yml)

## The rules the data follows

* An ideology is defined from its own founding text, and the text is named. A description that leans on how the word is used online will be rewritten.
* A party is placed from one named document, such as a manifesto or founding programme, and not from how it governed.
* Scores are editorial estimates from 0 to 100 on each of the thirteen axes. A change needs a reason from the text.
* A country or state is placed from one named document, such as its constitution, as written in that year and not as the state behaved. Where the text and the declared doctrine disagree, the declared doctrine is scored and the entry says so.
* Hateful and violent extremist ideologies may be described, with no emblem and no page of their own. Parties whose main programme is racial hatred are not listed.

## Changing the data yourself

Ideologies live in `ideologies.js`, parties in `extras.js` and countries in `countries.js`. After a change, run:

```bash
node tools/build_pages.js
```

That rebuilds the ideology pages, the indexes, the changelog, `llms.txt` and the sitemap. Open a pull request with the reason for each score you moved.
