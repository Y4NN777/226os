# ADR-0020: « À suivre », reading what the industry publishes

- **Status:** PROPOSED (for the owner `Y4NN777` to accept)
- **Date:** 2026-12-19
- **Approver:** `Y4NN777`, repository owner
- **Scope:** three separate parts of one page under Apprendre: an automatic list of links, links shared by members, and a list of good places to read. The automatic part contacts other sites, so it is off in every environment until `INDUSTRY_FEED=true` is set there.
- **Evidence:** the pages linked below, read on 2026-12-19, and the feeds themselves.
- **Related:** migration `00020_industry_links.sql`; `db/queries/industry.sql`; `src/api/internal/industry`; [`AUTHORIZATION_MATRIX.md`](../spec-kit/AUTHORIZATION_MATRIX.md); [ADR-0016](0016-connect-github-developers.md) (the other scheduled fetch); [ADR-0018](0018-no-real-name-without-an-account.md) (no name of a person without an account).

## Context

The approved mockup shows « À suivre »: recent titles from elsewhere, each opening at its author's. It makes the site useful on a quiet day and sends readers to people who publish. The best-known sites rarely allow an automatic reuse, even of a title. So what a machine may do, what a member may do and what a plain link may do are three different things.

| Part | Who chooses | What is shown | Permission needed | Server contacts the site |
|---|---|---|---|---|
| A. Automatic links | the code, from a fixed list | title, source, licence, date | an explicit open licence | yes, when switched on |
| B. Shared links | a verified member | the member's own title and sentence, and the address | none: a person cites a page in their own words | never |
| C. Where to read | the code, a curated list | name of a site and one sentence of ours | none: a link to a home page | never |

daily.dev was looked at and is excluded: its terms (section 18.3) forbid serving data obtained with one token to other people.

## Decision A: automatic links

1. **Open RSS and Atom feeds only,** from a fixed list in the code. Nobody can give the server an address to read.
2. **A source needs an explicit permission.** Its own pages or its public repository must state a licence that lets others reuse its content. Terms that forbid it, cannot be read, or say nothing leave the source out.
3. **What is kept:** title, address, source and publication date. Never the text, the summary, an image or the author's name (ADR-0018).
4. **Credit on every line.** The source and its licence, with a link to the licence, are shown beside the title, not only in a notice.
5. **The reader's browser contacts a source only after a click.** Links carry `rel="noopener noreferrer"`. Nobody records who clicked.
6. **Refresh** every six hours plus up to one random hour, with conditional requests. The database remembers the last try of each source, so restarts and several processes do not ask more often.
7. **No source covers the others:** at most three links a day and 20 in all per source. A link goes 90 days after its publication. Removing a source from the list hides its links at once and deletes them at the next refresh.
8. **Themes follow the professions,** plus « Numérique en Afrique », « Open source » and « Langages et outils ». A link has the theme of its source: nothing is guessed from a title. The page offers only the themes that have a link.
9. **Switch.** `INDUSTRY_FEED` is `false` unless set to `true`, in every environment. While it is off the job does not start and the operation answers an empty list without reading the table.

### Sources kept

The first cell is the key in `industry/domain/sources.go`. A test fails when the code and this table differ.

| Key | Source | Language | Theme | Licence | Stated at |
|---|---|---|---|---|---|
| `cipesa` | CIPESA | EN | africa | CC BY 4.0 | https://cipesa.org/ (footer) |
| `global-voices` | Global Voices | FR | africa | CC BY 3.0 | https://globalvoices.org/about/global-voices-attribution-policy/; technology section, posts filed under « Afrique Sub-Saharienne » |
| `mcp` | Model Context Protocol | EN | ai | CC BY 4.0 | https://github.com/modelcontextprotocol/modelcontextprotocol/blob/main/LICENSE (documentation; the repository holds the blog) |
| `ropensci` | rOpenSci | EN | data | CC BY | https://ropensci.org/blog/ (footer, no version given) |
| `okfn` | Open Knowledge | EN | data | CC BY 4.0 | https://okfn.org/en/ (footer) |
| `web-dev` | web.dev | EN | web | CC BY 4.0 | https://web.dev/blog/web-platform-11-2026 (footer of each post) |
| `android` | Android Developers | EN | mobile | CC BY 2.5 | https://developer.android.com/license |
| `react-native` | React Native | EN | mobile | CC BY 4.0 | https://github.com/facebook/react-native-website/blob/main/LICENSE-docs |
| `espressif` | Espressif | EN | embedded | MIT | https://github.com/espressif/developer-portal/blob/main/LICENSE (the repository holds the articles) |
| `solidity` | Solidity | EN | blockchain | CC BY-SA 4.0 | https://github.com/ethereum/solidity-website/blob/main/LICENSE (the repository holds the blog) |
| `cert-fr` | CERT-FR | FR | security | Licence Ouverte 2.0 | https://cert.cyber.gouv.fr/mentions-legales/ |
| `eff` | EFF | EN | security | CC BY 4.0 | https://www.eff.org/copyright |
| `kubernetes` | Kubernetes | EN | infrastructure | CC BY 4.0 | https://github.com/kubernetes/website/blob/main/LICENSE |
| `debian` | Debian | FR | infrastructure | MIT | https://www.debian.org/license (material since 2012) |
| `linuxfr` | LinuxFr.org | FR | open-source | CC BY-SA 4.0 | https://linuxfr.org/news.atom (`rights` element) |
| `framablog` | Framablog | FR | open-source | CC BY-SA 4.0 | https://framablog.org/ (footer) |
| `osi` | Open Source Initiative | EN | open-source | CC BY 4.0 | https://opensource.org/ (footer) |
| `go` | Go | EN | tools | CC BY 4.0 | https://go.dev/copyright |
| `rust` | Rust | EN | tools | MIT | https://github.com/rust-lang/blog.rust-lang.org/blob/master/README.md |

Two of these say « All rights reserved » in a page template or in the feed (Espressif, Solidity) while their repository grants the licence. The written licence is taken as the decision of the project.

### Sources left out of the automatic list

They can still be read through part C, and cited by a member through part B.

| Source | Why | Read at |
|---|---|---|
| DEV | Terms, section 2: no use of the materials "for any public display" | https://dev.to/terms |
| GitHub blog | Acceptable use, section 7: information may be used for research and archiving | https://docs.github.com/en/site-policy/acceptable-use-policies/github-acceptable-use-policies |
| Burkina24 | Reproduction forbidden without written agreement | https://burkina24.com/mentions-legales/ |
| LeFaso.net | Reproduction rights reserved (footer) | https://lefaso.net/ |
| We Are Tech Africa | All rights reserved (footer) | https://www.wearetech.africa/ |
| TechCabal, Techpoint Africa | Terms not readable: the sites refuse the request, and we do not work around it | https://techcabal.com/terms-and-conditions/, https://techpoint.africa/terms/ |
| Benjamin Dada, now Condia | Terms not readable: no answer | https://thecondia.com/terms/ |
| Digital Magazine Burkina, CIO Mag | No terms found at the usual address | https://digitalmagazine.bf/, https://cio-mag.com/ |
| SciDev.Net | CC BY and a working French feed, but it covers health, climate and farming: « Numérique en Afrique » would not be true, and the feed has no category to filter on | https://www.scidev.net/afrique-sub-saharienne/ |
| The Conversation Africa | CC BY-ND, but its rules ask for a tracking pixel on reuse, and its technology feed is mostly natural science without categories | https://theconversation.com/africa/republishing-guidelines |
| Code for Africa (Medium) | No licence found on its site, and Medium's terms could not be read | https://codeforafrica.org/, https://policy.medium.com/medium-terms-of-service-9db0094a1e0f |
| PostgreSQL news, Simon Willison, Zephyr, Arduino, OpenStreetMap blog | A public feed, but no licence for its articles was found (Zephyr: all rights reserved) | https://www.postgresql.org/about/policies/, https://simonwillison.net/about/, https://www.zephyrproject.org/, https://blog.arduino.cc/, https://www.openstreetmap.org/copyright |
| Bitcoin Core | The only licence in the repository names the author of the page template, not the articles | https://github.com/bitcoin-core/bitcoincore.org/blob/master/LICENSE |
| Bitcoin Optech, Ethereum blog | Not reachable on the day, and no licence file in the public repository | https://bitcoinops.org/, https://blog.ethereum.org/ |
| arXiv | Metadata is CC0, but hundreds of papers a day: any short list would be an arbitrary choice | https://info.arxiv.org/help/api/tou.html |
| CNIL | CC BY-ND with the date of extraction to be shown on each reuse; CERT-FR already covers security in French | https://www.cnil.fr/fr/mentions-legales |
| Mozilla Hacks | Allowed (CC BY-SA 3.0); silent since August 2026 | https://hacks.mozilla.org/ |
| Stack Overflow | A later option: answers are published under CC BY-SA, but the current terms of the API could not be read. To check before any import: the terms of the API, the attribution they ask for, the quota, and how a deleted or edited post must be followed | https://stackoverflow.com/legal |

« Numérique en Afrique » rests on two sources, one of them quiet, and no source from Burkina Faso qualifies today.

### Permission to ask

Nobody has been contacted. The owner decides whether to write, through each site's public contact page.

| Source | What to ask |
|---|---|
| TechCabal | May Open Stack show the title, the date and a link of recent articles read from the public RSS feed, with credit, and may its server read that feed four times a day? |
| Techpoint Africa | The same question |
| Condia | The same question |
| Burkina24 | The same question; its legal notice asks for the agreement of the publication director |
| LeFaso.net | The same question, for its technology section only |

### Threat model of part A

| Threat | Answer |
|---|---|
| The server is led to an internal address (SSRF) | Fixed https addresses; no redirect is followed; the address dialled must be public and on port 443, checked after name resolution; no proxy |
| A feed that exhausts memory or time | 20 s per request, 2 MiB per body, one source at a time, a bounded number of links |
| External entities, entity bombs | A document with a DOCTYPE is refused; the parser resolves no external entity |
| Script through a title or an address | Titles lose their markup and control characters and are shown as text; a link must be https, on the source's own host, without user, password or port |
| Trackers | Known tracking parameters and the fragment are removed; no image, no prefetch; no referrer is sent |
| One source breaks or turns hostile | Each source is handled alone; a failure keeps its previous links. Its links can only lead to its own host. Removing it from the list hides it at the next deployment |
| We overload a source | Conditional requests, hours between two tries, remembered in the database |
| Profiling of readers | No click is recorded. The optional personal order is computed in the browser, only with consent, and is a separate unit |

## Decision B: readings shared by members (« Lectures partagées »)

The sites people like best (ByteByteGo, LeadDev, InfoQ, Medium, Stack Overflow...) do not clearly allow an automatic list. Anybody may still recommend a page in their own words, as on any forum.

1. **What a member gives:** an https address, a title they type, one sentence of their own saying why it is worth reading (20 to 280 characters), a theme and the language. Nothing is copied from the page.
2. **The server never opens the address.** It applies the rule of the portfolio link (`platform/weburl`, one function for both): a domain name, no IP address, no password, no invisible character. Tracking parameters and the fragment are removed.
3. **Who:** a member with a verified e-mail, five a day.
4. **One page, one reading.** An address that is already there is refused and the first one stays. The answer says so, whoever shared it.
5. **Shown apart from part A,** as a recommendation of that person, with the domain name of the address in sight. Links carry `rel="noopener noreferrer nofollow ugc"`. The byline is that of an article: « Membre supprimé » once the person has left.
6. **Taking back.** A member removes their own: the row and its texts are deleted. Nobody else can; a moderator hides and restores one with a reason, in the audit log, like other content.
7. **Erasure and export (ADR-0019).** Readings are in the export. When an account is erased its published readings stay without a name and its hidden ones are deleted.
8. **No switch:** this is ordinary member content. It lives in its own package, table and operations, and works whether or not part A is on.

| Threat | Answer |
|---|---|
| Phishing or malware behind a friendly title | The domain name is always shown; a look-alike name in accented letters is refused unless written in its `xn--` form; moderators can hide |
| Advertising | One address once, five a day, `nofollow`, verified e-mail, moderation |
| The server used as a proxy | It never opens an address |
| Hidden or reordered text | Control and direction characters are removed, texts are kept on one line and shown as text |
| Sharing and taking back in a loop | Ten attempts an hour, whatever was removed |

**Not there yet:** a reader cannot report a reading. The only report the product has is on a catalogue entry (`error_reports`); messages of a channel wait for the same thing (ADR-0017). One report for all member content is the better next step than a third special case.

## Decision C: where to read (« Où s'informer »)

A list of good places to read, by profession, kept in the web code: the name of the site, its home page and one sentence of ours. Nothing is imported and no headline is shown, so it needs no feed, no licence and no server. It holds the sites that parts A and B cannot quote automatically.

## Consequences

- When the switch is on, the API process makes up to 19 more outgoing requests every six hours.
- A title is quoted in its own language and is not translated.
- The language is the source's: Framablog sometimes publishes in English and is still labelled French.
- A licence can change. Whoever edits the list reads the source's page again and updates the table above.
- The dial guard now exists three times (Connect import, Build, this job). Sharing it is a separate clean-up.

## Questions for the owner

- Accept the list of part A, with a thin African theme, or wait for the permissions above?
- PostgreSQL, Simon Willison and others offer their feeds to everybody without naming a licence. Is that enough for a title and a link? This ADR says no.
