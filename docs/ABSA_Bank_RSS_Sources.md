# ABSA Bank - AI Risk Intelligence Platform: RSS Feeds & News Sources

**Prepared:** 2026-03-31
**Target Client:** ABSA Bank (South Africa)
**Purpose:** Recommended data sources for AI risk intelligence demo

---

## Risk Categories Relevant to ABSA

| # | Risk Category | Why It Matters for ABSA |
|---|---------------|------------------------|
| 1 | **Regulatory Compliance** | SARB/PA regulations, Basel III/IV implementation, Twin Peaks supervision model |
| 2 | **Fraud & Financial Crime** | SA has high rates of card fraud, ATM skimming, digital fraud, AI-powered scams |
| 3 | **AML/CFT** | SA was FATF greylisted (2023-2025); ongoing compliance obligations post-exit |
| 4 | **Credit Risk** | SA economic outlook, high unemployment (~32%), consumer debt stress |
| 5 | **Market Risk** | ZAR volatility, emerging market capital flows, commodity exposure |
| 6 | **Climate Risk** | SA heavily coal-dependent; Just Energy Transition Partnership (JETP) risks |
| 7 | **Cyber Risk** | Growing threats to African banking infrastructure; ransomware, phishing |
| 8 | **Operational Risk** | Load shedding / power outages affecting banking operations and ATMs |
| 9 | **Data Privacy** | POPIA enforcement ramping up; Information Regulator targeting banks |
| 10 | **Model Risk** | SARB/FSCA AI adoption survey; discussion paper on AI governance due July 2026 |

---

## Source 1: South African Reserve Bank (SARB)

| Field | Detail |
|-------|--------|
| **Organization** | South African Reserve Bank |
| **RSS Feed URL** | `https://www.resbank.co.za/bin/sarb/solr/publications/rss` |
| **RSS Page** | https://www.resbank.co.za/en/home/quick-links/rss-feeds |
| **News Page** | https://www.resbank.co.za/en/home/newsroom |
| **Publications** | https://www.resbank.co.za/en/home/publications |
| **Media Releases** | https://www.resbank.co.za/en/home/publications/media-releases |
| **Prudential Authority** | https://www.resbank.co.za/en/home/publications/prudential-authority |
| **Financial Stability Review** | Published semi-annually under Publications |
| **Risk Categories** | Regulatory, Market, Credit, Operational, Model Risk, AML/CFT |
| **Relevance to ABSA** | Primary banking regulator. Issues MPC statements, prudential circulars, Basel framework directives, and financial stability reviews. ABSA must comply with all PA directives. The SARB/PA is collaborating on an AI governance discussion paper (due July 2026). |

### Key SARB Publication Types to Monitor
- Monetary Policy Committee (MPC) statements
- Prudential Authority circulars and directives
- Financial Stability Review (semi-annual)
- Quarterly Bulletin
- Exchange Control circulars
- Banking supervision reports
- Working papers on macroprudential policy

---

## Source 2: Financial Sector Conduct Authority (FSCA)

| Field | Detail |
|-------|--------|
| **Organization** | Financial Sector Conduct Authority |
| **RSS Feed URL** | No dedicated RSS feed found |
| **News Page** | https://www.fsca.co.za/Latest-News/ |
| **Publications** | https://www.fsca.co.za/Publications-and-Resources/ |
| **Website** | https://www.fsca.co.za |
| **Scraping Approach** | Scrape Latest News page; or use third-party RSS generator |
| **Risk Categories** | Regulatory, Consumer Protection, Data Privacy, Model Risk |
| **Relevance to ABSA** | Market conduct regulator under Twin Peaks model. Regulates ABSA's market conduct, consumer protection, and insurance/investment products. Published Suptech report and Open Finance consultation paper. Co-leading AI adoption survey with PA. Cracking down on crypto asset providers. |

### Key FSCA Topics to Monitor
- Conduct standards and regulatory actions
- Open Finance framework development
- Crypto asset regulation
- Suptech / RegTech developments
- Consumer protection enforcement
- Retirement fund regulations (RF Talks newsletter)

---

## Source 3: Banking Association South Africa (BASA)

| Field | Detail |
|-------|--------|
| **Organization** | Banking Association South Africa |
| **RSS Feed URL** | No dedicated RSS feed found (try `https://banking.org.za/feed/`) |
| **News Page** | https://www.banking.org.za/news/ |
| **Website** | https://banking.org.za |
| **Risk Categories** | Regulatory, Operational, Fraud, Climate, Industry Trends |
| **Relevance to ABSA** | Industry body representing all registered banks in SA including ABSA. Publishes industry positions, coordinates with IFC on climate finance, reports on industry-wide banking trends. |

---

## Source 4: National Treasury of South Africa

| Field | Detail |
|-------|--------|
| **Organization** | National Treasury, Republic of South Africa |
| **RSS Feed URL** | No dedicated RSS feed found |
| **Gov.za RSS** | https://www.gov.za/rss-feeds (aggregates National Treasury news) |
| **Publications** | https://www.treasury.gov.za/ |
| **Budget Documents** | https://www.treasury.gov.za/documents/National%20Budget/2026/ |
| **Risk Categories** | Credit, Market, Regulatory, Fiscal Policy, AML/CFT |
| **Relevance to ABSA** | Sets fiscal policy, tax framework, and macro-economic direction. Budget decisions directly impact credit conditions, sovereign risk ratings, and banking sector outlook. Led SA's FATF greylist response. |

### Key National Treasury Publications
- Annual National Budget Review
- Medium-Term Budget Policy Statement (MTBPS)
- Fiscal policy papers
- FATF compliance updates
- Exchange control policy

---

## Source 5: African Development Bank (AfDB)

| Field | Detail |
|-------|--------|
| **Organization** | African Development Bank Group |
| **RSS Feed Page** | https://www.afdb.org/en/rss-feeds |
| **News & Events RSS** | Available via RSS Feeds page (News & Events category) |
| **Africa Newsroom** | https://afdb.africa-newsroom.com/ (offers RSS, email, WhatsApp feeds) |
| **Newsletter** | https://www.afdb.org/en/newsletter |
| **Risk Categories** | Credit, Climate, Market, Macro-Economic, Development Risk |
| **Relevance to ABSA** | Pan-African economic outlook and development financing data. Tracks continent-wide debt levels (total African public debt reached $1.9 trillion in 2024), FDI flows, and growth projections. Relevant for ABSA's pan-African expansion risk assessment. |

---

## Source 6: SABRIC (South African Banking Risk Information Centre)

| Field | Detail |
|-------|--------|
| **Organization** | South African Banking Risk Information Centre |
| **RSS Feed URL** | No dedicated RSS feed found |
| **Media & News** | https://www.sabric.co.za/media-and-news/ |
| **Website** | https://www.sabric.co.za |
| **Twitter/X** | https://twitter.com/sabric |
| **Risk Categories** | Fraud, Financial Crime, Cyber Risk, Operational Risk |
| **Relevance to ABSA** | CRITICAL SOURCE. SABRIC is the banking industry's central entity for financial crime intelligence. Reported financial crime losses dropped from R3.3B (2023) to R2.7B (2024) but warned of rising AI-powered fraud. Tracks card fraud, digital banking fraud, ATM attacks, and app banking fraud. Evolving into SA's central financial crime intelligence hub. |

### Key SABRIC Data Points
- Annual crime statistics report
- Fraud type breakdowns (card, digital, app banking, ATM)
- AI-powered fraud warnings
- Industry fraud prevention advisories
- Scam awareness alerts

---

## Source 7: Reuters Africa & Bloomberg Africa

### Reuters Africa

| Field | Detail |
|-------|--------|
| **News Page** | https://www.reuters.com/world/africa |
| **Business News** | https://www.reuters.com/business |
| **RSS Feed** | No official RSS; use third-party generators (RSS.app, Feedspot) |
| **Risk Categories** | Market, Credit, Political, Macro-Economic, Climate |
| **Relevance to ABSA** | Real-time market-moving news for South Africa and Africa. Currency movements, commodity prices, political risk, sovereign ratings coverage. |

### Bloomberg Africa

| Field | Detail |
|-------|--------|
| **News Page** | https://www.bloomberg.com/africa |
| **Key SA Journalists** | Prinesha Naidoo, Ntando Thukwana, S'thembile Cele, Paul Vecchiatto |
| **RSS Feeds** | Per-journalist RSS available via author pages |
| **Risk Categories** | Market, Credit, Political, Regulatory, Climate |
| **Relevance to ABSA** | In-depth SA financial analysis. Recent coverage includes Afreximbank's $11B SA loan package, SA stock market analysis, fiscal turning points, and inflation target changes. Requires subscription for full access. |

---

## Source 8: IMF - South Africa & Sub-Saharan Africa

| Field | Detail |
|-------|--------|
| **SA Country Page** | https://www.imf.org/en/countries/zaf |
| **IMF Africa Newsroom** | https://imf-fmi.africa-newsroom.com/ (offers RSS feed) |
| **eLibrary RSS** | https://www.elibrary.imf.org/ (offers RSS feeds for publications) |
| **SSA Regional Outlook** | https://www.imf.org/en/publications/reo/ssa/ |
| **Risk Categories** | Credit, Market, Macro-Economic, Fiscal, Structural |
| **Relevance to ABSA** | Article IV consultations provide deep assessment of SA economy. 2025 report notes resilience but highlights structural rigidities, rising public debt. Reforms could boost medium-term output by up to 9%. SSA regional outlook tracks continent-wide growth. |

### Key IMF Reports for ABSA
- Article IV Staff Reports (annual)
- Selected Issues papers
- Regional Economic Outlook for Sub-Saharan Africa (semi-annual)
- Financial Sector Assessment Program (FSAP) reports
- Global Financial Stability Report (relevant chapters)

---

## Source 9: World Bank - South Africa

| Field | Detail |
|-------|--------|
| **SA Country Page** | https://www.worldbank.org/ext/en/country/southafrica |
| **SA Research** | https://www.worldbank.org/en/country/southafrica/research |
| **eLibrary RSS** | https://elibrary.worldbank.org/page/feeds.jsp |
| **Blog RSS** | "Africa Can" blog available via Feedspot |
| **Risk Categories** | Credit, Climate, Development, Social, Structural |
| **Relevance to ABSA** | Development indicators, poverty data, education/employment analysis. Climate risk assessments. Provides context for credit risk modeling and ESG reporting. |

---

## Source 10: FATF (Financial Action Task Force)

| Field | Detail |
|-------|--------|
| **SA Country Page** | https://www.fatf-gafi.org/en/countries/detail/South-Africa.html |
| **Publications** | https://www.fatf-gafi.org/en/publications.html |
| **Mutual Evaluations** | https://www.fatf-gafi.org/en/publications/Mutualevaluations.html |
| **News** | https://www.fatf-gafi.org/en/the-fatf/news.html |
| **RSS Feed** | No official RSS; third-party via Feeder: `https://feeder.co/discover/9d3b2b9a26/fatf-gafi-org-en-publications-html` |
| **Risk Categories** | AML/CFT, Regulatory, Reputation Risk |
| **Relevance to ABSA** | SA was greylisted Feb 2023, removed Oct 2025. Next mutual evaluation round: mid-2026 to Oct 2027. ABSA must demonstrate robust AML/CFT controls. FATF grey/blacklists affect correspondent banking relationships. |

### Key FATF Milestones for ABSA
- SA exited grey list: October 2025
- Next assessment preparation: mid-2026 to October 2027
- Ongoing monitoring of FATF plenary outcomes (3x per year)
- High-Risk Jurisdictions list updates (relevant for correspondent banking)

---

## Bonus Source 11: Information Regulator South Africa (POPIA)

| Field | Detail |
|-------|--------|
| **Organization** | Information Regulator (South Africa) |
| **Website** | https://inforegulator.org.za/ |
| **RSS Feed URL** | No dedicated RSS feed found |
| **Risk Categories** | Data Privacy, Regulatory, Cyber Risk, Operational Risk |
| **Relevance to ABSA** | POPIA is SA's data protection law. The Information Regulator is ramping up enforcement, specifically targeting banking and insurance sectors. Fines up to ZAR 10 million. Mandatory e-Portal for data breach reporting introduced April 2025. Amended POPIA regulations published April 2025. |

---

## Bonus Source 12: South African Government Portal

| Field | Detail |
|-------|--------|
| **RSS Feeds Page** | https://www.gov.za/rss-feeds |
| **News** | https://www.gov.za/news |
| **SAnews** | https://www.sanews.gov.za/ |
| **Risk Categories** | Regulatory, Political, Policy |
| **Relevance to ABSA** | Aggregated government news covering all departments. Useful for policy announcements, legislative changes, and political risk signals. |

---

## Bonus Source 13: South African Revenue Service (SARS)

| Field | Detail |
|-------|--------|
| **RSS Feeds** | https://www.sars.gov.za/about/rss-feeds/ |
| **Risk Categories** | Tax, Regulatory, Compliance |
| **Relevance to ABSA** | Tax policy changes, transfer pricing rules, withholding tax updates. Affects ABSA's tax compliance obligations and customer reporting requirements. |

---

## Source Priority Matrix for Demo

| Priority | Source | Feed Type | Risk Signal Strength |
|----------|--------|-----------|---------------------|
| P1 - Critical | SARB (incl. Prudential Authority) | RSS feed available | Very High |
| P1 - Critical | SABRIC | Scrape news page | Very High (fraud/crime) |
| P1 - Critical | FSCA | Scrape news page | Very High (conduct) |
| P1 - Critical | FATF | Scrape or third-party RSS | High (AML/CFT) |
| P2 - Important | National Treasury | Gov.za RSS | High (fiscal/policy) |
| P2 - Important | Information Regulator | Scrape website | High (data privacy) |
| P2 - Important | IMF SA Country | Africa Newsroom RSS | High (macro-economic) |
| P2 - Important | Reuters/Bloomberg Africa | Third-party RSS generators | High (market signals) |
| P3 - Supporting | AfDB | RSS feeds available | Medium (pan-African) |
| P3 - Supporting | World Bank SA | eLibrary RSS | Medium (development) |
| P3 - Supporting | BASA | Scrape news page | Medium (industry) |
| P3 - Supporting | SA Government Portal | RSS available | Medium (policy) |
| P3 - Supporting | SARS | RSS available | Medium (tax) |

---

## Recommended Implementation Approach

### Phase 1: Sources with Native RSS Feeds
1. **SARB** - `https://www.resbank.co.za/bin/sarb/solr/publications/rss`
2. **AfDB** - Via https://www.afdb.org/en/rss-feeds
3. **IMF Africa Newsroom** - Via https://imf-fmi.africa-newsroom.com/ (RSS option)
4. **World Bank eLibrary** - Via https://elibrary.worldbank.org/page/feeds.jsp
5. **SA Government** - Via https://www.gov.za/rss-feeds
6. **SARS** - Via https://www.sars.gov.za/about/rss-feeds/

### Phase 2: Web Scraping Required
1. **FSCA Latest News** - Scrape https://www.fsca.co.za/Latest-News/
2. **SABRIC Media & News** - Scrape https://www.sabric.co.za/media-and-news/
3. **FATF Publications** - Scrape https://www.fatf-gafi.org/en/publications.html
4. **Information Regulator** - Scrape https://inforegulator.org.za/
5. **National Treasury** - Scrape https://www.treasury.gov.za/
6. **BASA News** - Scrape https://www.banking.org.za/news/

### Phase 3: Third-Party RSS Generation
1. **Reuters Africa** - Generate via RSS.app or Feedspot
2. **Bloomberg Africa** - Per-journalist RSS feeds (subscription required for full text)

---

## Risk Category to Source Mapping

| Risk Category | Primary Sources | Secondary Sources |
|---------------|-----------------|-------------------|
| Regulatory Compliance | SARB, FSCA, National Treasury | BASA, Gov.za |
| Fraud & Financial Crime | SABRIC, SARB | Reuters, BASA |
| AML/CFT | FATF, National Treasury, SARB | IMF, FSCA |
| Credit Risk | SARB, IMF, National Treasury | World Bank, Reuters, Bloomberg |
| Market Risk | SARB, Reuters, Bloomberg | IMF, AfDB |
| Climate Risk | AfDB, World Bank, BASA | National Treasury, FSCA |
| Cyber Risk | SABRIC, Information Regulator | SARB PA, FSCA |
| Operational Risk | SARB PA, SABRIC | BASA, Gov.za |
| Data Privacy (POPIA) | Information Regulator, FSCA | Gov.za, SARB |
| Model Risk (AI/ML) | SARB PA, FSCA | BASA, IMF |
