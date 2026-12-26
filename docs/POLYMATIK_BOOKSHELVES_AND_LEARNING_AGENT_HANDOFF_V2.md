# Polymatik AI | Digital bookshelves and the learning journey

**Agent handoff • V2 • 26 December 2026 • Proposed extension to v6 and the current implementation backlog**

## 1. Start here

Work in [Oreolion/Polymatik-AI](https://github.com/Oreolion/Polymatik-AI). Preserve existing work and follow the repository's instructions. This note records product intent and suggested sequencing. Reconcile it with current code, accepted decisions and newer owner instructions. Keep the independent Mercor capstone outside this work.

**First assignment when implementation is requested** — Trace one signed-in learner from a saved resource to a later study session. Reproduce the journey against local fixtures, add a regression test for the first missing transition, and deliver the smallest fix that makes it work. If the path passes, trace the remaining steps in §2 and implement the first missing step using existing components. Record the evidence. Avoid a broad rewrite.

The question to answer is simple. Can a curious person come back tomorrow, find the question they were pursuing, and pick up where they stopped?

### What changed after checking the original assessment

This version supersedes the earlier standalone handoff. The pasted assessment §5.1 supplies the learning sequence, seven candidate features, deferrals and nine measures. Bookshelves are a separate owner request. The order below is a proposed engineering decision. Preserve existing approved release obligations.

**Discover → ask → connect to prior knowledge → demonstrate understanding → review a memory update → choose the next exploration.**

For the first demonstration use one existing resource, one question, one independent explanation and one follow-up. A learner who declines memory should still receive a useful session-based suggestion. Test resumption in a second session. Use the current Library until a named shelf solves an observed problem or the owner selects that work explicitly.

### Inspect before editing

1. Record the branch, HEAD, working tree and any applicable AGENTS.md. Preserve unrelated edits.
2. Read README.md, docs/01_PRODUCT_PRD.md, docs/04_ARCHITECTURE.md, docs/09_MEMORY_AND_PERSONAL_INTELLECTUAL_MODEL.md, docs/20_IMPLEMENTATION_BACKLOG.md and the newest entries in docs/24_IMPLEMENTATION_LOG.md. Locate replacements if paths moved.
3. Trace the web and Expo Library screens, shared resource types, account and browser save paths, Watch later queue, Learn revisions, memory controls, API authorization and database policies. Identify which records own identity, position and progress.
4. Write a short mapping of existing capability, gap, owning file, test and proposed change. Distinguish local code, merged code, shared development, preview and production. Correct stale status documentation when verified.
5. Use repository scripts and existing migration conventions. This note grants no permission to deploy, change shared data, enable tracking, publish collections or purchase external services.

### Evidence available at handoff

The [December 24 checkpoint](https://github.com/Oreolion/Polymatik-AI/commit/e7f555a5b171667f6fa218a619e8375e676e74fa) is a historical baseline. Verify current HEAD before planning around it.

| Area | Recorded evidence | Verify next |
|---|---|---|
| Discovery | 149 public resources in shared development, interest-aware ranking, 14 selectable interests with up to five choices | Check current taxonomy, browse-only subjects, skip and subsequent Profile edits |
| Library | Separate browser and account saves, explicit copy, Continue learning and Watch later | Determine which formats can resume and whether links survive reload |
| Learn | Web and Expo workspaces, account synchronization and conflict handling | Test two clients editing the same item |
| Memory | M3-01 and M3-01m, migration 0013 recorded in child and shared development, correction and per-item controls | Verify deployed versions and rendered Profile experience separately |
| Research | Evidence lookup and agent context exist | Establish actual source coverage and unavailable-source behavior |
| Quality | Ledger recorded 34 mobile tests passing and deterministic memory fixtures at 7/7 versus 4/7 without memory | Rerun relevant checks. Zero model calls means these results cannot establish learner benefit |

The README previously described mobile as parked. Check the newer ledger and source before repeating that claim.

## 2. Product outcome and pilot

Polymatik serves philomaths who discover more resources than they can study. The Library should help people turn a collection into a sequence of questions, explanations and applications. Preserve casual browsing and give motivated learners a clear next action.

**Pilot question — Why can a system that corrects errors still oscillate?**

Use the owner's reading list as illustrative metadata. Use original teaching examples or permitted excerpts for content tests. Never fabricate passages, reading percentages or citations.

| Step | Learner action | Observable result |
|---|---|---|
| Discover | Save an introduction to feedback and a short lecture | Both appear in the correct Library |
| Organize | Create “Feedback across systems” and add both | One shelf holds multiple formats |
| Read | Add Thinking in Systems and Feedback Systems, record a chapter and question | Resume shows the right edition and question |
| Connect | Bring in The Systems View of Life and Designing Data-Intensive Applications | Learner can compare regulation and load management with evidence and limits |
| Explain | Close hints and describe negative feedback independently | Attempt is preserved with assistance level |
| Apply | Predict what happens when a thermostat receives delayed readings | Learner explains the prediction and an analogy limit |
| Remember | Inspect a proposed memory and correct or decline it | Future context respects the choice |
| Return | Reopen on another day and apply the idea to a queue | Retrieve the prior work and offer a specific next activity |

For the first demonstration skip shelf creation and external book imports. Give the learner a short authorized explanation of feedback, ask what they already know about a thermostat, then invite an explanation without hints. If they explain error correction but overlook timing, suggest an exercise on delayed readings. If they explain both, offer a queue example. Show why each suggestion was selected.

A passing product walkthrough means the learner can finish or retry, review what will be remembered, open a relevant follow-up and resume later. A learner giving an incorrect answer is a valid test case. Check that the system responds helpfully and preserves uncertainty.

## 3. Library experience

Keep Library in existing navigation. Use the current Living Atlas typography, spacing, color tokens, light and dark modes and native controls. Make the next unfinished activity the most prominent item.

### Proposed screen order

1. **Library** with search, New shelf and Add book. Keep account versus device scope visible.
2. **Continue learning** with the last real location, a one-line question if supplied, and Resume. Preserve current queue ordering and explicit loading behavior. Never start media automatically.
3. **My shelves** with a small cover group, title, item count and most recent activity. Open a shelf to sort, search or switch between covers and a compact list.
4. **All saved** with filters for format, status and subject. Leave unfiled saves easy to find.
5. **Suggested next** only when a relevant candidate exists. Give a reason, dismissal and a way to adjust interests.

Example of a populated card using fictional session data:

> **Feedback across systems** · 4 books · 1 lecture  
> Feedback Systems · Chapter 3  
> “What happens when the correction arrives too late?”  
> **Resume** · Open shelf · Edit question

On desktop, use a responsive cover grid and optional detail panel. On mobile, use a short Continue row, a vertical list of shelves and a full-screen detail view. Allow touch, keyboard and screen-reader users to perform every action without dragging. Restore focus after dialogs. Support large text, reduced motion, visible focus and clearly named actions. Test narrow screens, long titles and missing covers. Reserve cover dimensions to prevent layout jumps. Use a designed title-and-author fallback.

### Interaction rules

- Saving stays quick. Offer “Add to shelf” after a successful save. Do not force classification.
- A resource may belong to many shelves. Removing a membership preserves the resource, other memberships, annotations and progress.
- Deleting a shelf explains exactly what will disappear. Confirm and preserve the underlying saves. Keep removal from Library a separate action with explicit consequences.
- Empty Library offers Discover and Add book when supported. Empty shelves offer Add from Library. Distinguish a failed fetch from a genuinely empty collection.
- Guest saves remain local. Offer explicit copy after sign-in, preview duplicate handling and report partial failures. Never silently merge accounts.
- On sign-out or account change, clear account views, cancel pending requests and discard late responses. Preserve the existing browser-only scope.
- For stale revisions offer Reload and preserve unsent text where safe. Give the learner a chance to reconcile before overwriting.
- A title without readable content offers “Record where I stopped” or “Open source”. Only display “Read here” when a working reader and authorized content exist.

## 4. Data and service design

Keep the current Next.js and Expo clients, Cloudflare delivery, PostgreSQL/Neon persistence and existing agent boundaries. Use the repository's actual contracts. The following are conceptual records, not instructions to create duplicate tables.

| Record | Minimum information | Invariant |
|---|---|---|
| Shelf | ID, owner, name, revision, timestamps | Private by default, authorized on every read and mutation |
| Membership | Shelf ID, saved resource identity, position, added date | Unique per shelf and resource, same owner |
| Book work | Title, contributors, optional source identifiers | A title alone cannot uniquely identify a work |
| Edition | Work ID, language, format, ISBN when available, optional page count | Keep distinct editions and their locations separate |
| Reading state | Owner, edition, state, locator, updated time, revision | Unknown totals stay unknown |
| Annotation | Owner, resource, locator, text, timestamps | Private and independently editable |
| Learning evidence | Concept, attempt, assistance, rubric version, feedback, time | Reading completion never awards mastery |
| Connection | Concepts, relation, evidence references, limitations, review status | Distinguish a learner hypothesis from a verified link |

**Proposed reading states** — Want to read, Reading, Paused, Finished. Permit corrections. Use pages, chapters, timestamps or reader-native locations appropriate to the format. Show percentages only with a valid denominator in matching units. Changing editions must never silently transfer page numbers.

For a manual book, allow title plus optional author and edition details. Keep private additions outside the reviewed public catalog. Offer possible matches for confirmation. Avoid automatic merges on similar titles. An unavailable metadata provider must leave manual entry usable.

Derive the owner from the authenticated principal. Enforce isolation at service and database boundaries consistent with existing policies. Use revision checks for edits, unique constraints for duplicate adds and transactional ordering updates. Use bounded pagination and batched metadata retrieval. Keep AI, embedding and metadata-provider requests out of the save and resume paths.

## 5. Ordered implementation backlog

Ticket names below are local labels for this note. Map them into the current backlog without overwriting existing IDs.

| Order | Deliverable | Acceptance evidence |
|---|---|---|
| 0 | Reproduce current save → study → return flow | One passing or failing browser test, exact gaps, deployment status |
| 1 | Explanation and application | Preserve independent attempt, feedback, learner correction and follow-up |
| 2 | Memory and next recommendation | Approved context changes the next suggestion, disabled context stays excluded |
| 3 | Private named shelf for already saved items | Create, add, reopen after reload, remove membership and retain save |
| 4 | Shelf management and Expo parity | Rename, delete, multiple memberships, second-device read and stale-write recovery |
| 5 | Manual books and reading states | Physical book without ISBN, two editions, unknown total, corrected location |
| 6 | Resume with a question and private annotations | Return to the same item and question across supported devices |
| 7 | Evidence-backed comparisons | Two accessible sources, one defensible comparison, limits and source links |

**First shelf implementation sequence**

1. Add failing contract tests for an owned saved item, duplicate add and another user's item.
2. Extend the existing persistence layer with the smallest additive schema change needed. Rehearse locally with disposable accounts and check indexes and rollback behavior.
3. Implement list, create, add and remove through current API patterns. Use the existing conflict and error envelope. Never expose another owner's resource through error details.
4. Add the web Library controls and test browser reload. Use existing authentication and typed clients.
5. Run keyboard and mobile-width checks. Verify that a disabled feature leaves every existing save accessible.
6. Record tests, limitations and any platform parity gap before moving to ticket 4. Avoid coupling this release to a book provider, reader, graph database or agent.

For rollback, disable the new surface through existing release controls. Preserve data and older clients. Do not drop user collections as part of a routine code revert.

## 6. Learning, memory and recommendation policy

Show activity and evidence separately. A learner can finish four books and still be unsure about a concept. A knowledgeable beginner can demonstrate understanding without completing a prescribed reading list.

| Progress signal | Evidence |
|---|---|
| Encountered | Opened a relevant resource |
| Explored | Recorded a question, note or study activity |
| Understood | Independently explained the concept against a visible rubric |
| Applied | Used it in a different problem and justified the reasoning |
| Due for review | A scheduled retrieval opportunity, independent of achievement level |

For objective questions store an answer key and rationale. For open explanations assess accuracy, reasoning, relevant evidence and limits. Give criterion-level feedback, allow disagreement and retry, and retain the original attempt. In philosophy and literature accept multiple evidence-supported interpretations. Ask a specialist or human reviewer when evidence conflicts or the judgment is consequential. Keep confidence self-reported and separate.

Award milestones for an independent explanation, a justified unfamiliar application and a supported cross-disciplinary connection. Avoid rewarding sheer scroll volume. Keep ranking opt-in and favor improvement or collaborative contribution.

The agent may retrieve permitted sources, compare them, ask a follow-up and propose a memory. Show provenance and whether the memory was inferred. Respect pause, correction, deletion and per-item exclusion across future retrieval. Never infer competence from bookmarks. Keep source text untrusted and separate from tool instructions. Keep a usable path with memory disabled.

Start with explainable suggestions based on declared interests, unfinished work, learning gaps and a small amount of exploration. Give “Why this?”, “Too advanced”, “Already know this” and “Less like this” controls. Keep general Discover balanced. Treat optional X bookmarks as private interest signals with explicit permission and revocation. Require corroboration before treating a post as educational evidence.

## 7. Assessment ideas to test individually

The seven candidates below come from the pasted assessment. Test each independently.

| Idea | Smallest useful experiment | Main failure to guard against |
|---|---|---|
| Personal knowledge graph | Show five related concepts from one shelf with inspectable links | Attractive but unexplained connections |
| Intellectual history | Compare two dated explanations and let the learner describe what changed | AI invents a change in belief |
| Learning through contradiction | Compare two credible explanations of inequality. Show assumptions, evidence, limitations and what could distinguish them | False balance or reinforcing an echo chamber |
| Cross-domain transfer | Move from thermostat to queue control and identify a limit | Repeating the original answer |
| Knowledge decay and revision | Schedule a new retrieval prompt after a weak attempt | Treating inactivity as failure |
| Learning through building | Build a small queue simulation and explain a prediction | Rewarding submission alone |
| Intellectual genealogy | Verify one documented influence and label uncertain similarities | Mistaking chronology for influence |
 
**Agent Chronometry experiment.** Compare a simple fixed review interval with timing informed by retrieval performance, elapsed time since demonstrated understanding, confidence, past errors, practical application and prerequisite dependencies. Measure delayed recall and review burden at comparable difficulty. Treat inactivity as missing evidence. Let learners snooze or decline. Keep this research optional.

**Scope boundary.** The interactive laboratory is one possible learning-through-building experiment. Start with a small temperature controller, a rate limiter or a probability simulation. Ask for a prediction, a working artifact, a test and a short explanation of any surprising result.

### Defer until evidence supports expansion

- Complex multi-agent orchestration, specialist AI interviewers and elaborate autonomous research. First document a recurring failure that the simpler workflow cannot resolve.
- Advanced social networking, large competitive rankings and extensive gamification. First verify sustained individual learning and demand for collaboration.
- Full 3D simulations across subjects. First test whether a small interactive exercise improves explanation or transfer.
- Costly infrastructure optimization ahead of demand. Profile actual bottlenecks and keep ordinary reliability checks in place.

Later experiments can include a curiosity queue, learning journal, weekly digest, smart shelves, reading clubs, public collections and expert interviews. For Anatomy, pair an inspectable structure with a validated behavior model and an accessible alternative. Public sharing needs explicit selection, a preview of exposed fields and revocation. Keep personal memory and annotations private.

### Optional integrations

Evaluate one metadata provider such as Open Library or Google Books after manual entry works. Investigate Crossref or OpenAlex for scholarly identifiers, Zotero for imports, EPUB.js or PDF.js for permitted documents and FSRS for review scheduling. Check licensing, provider limitations, provenance, accessibility, operating cost and fallback behavior before adopting any dependency. Use existing LangGraph and LangSmith facilities where configured. Store no private reading text in third-party traces by default.

### Free experience

Keep the complete pilot journey available free, including shelves, progress, personal notes, a meaningful explanation exercise, feedback, memory controls and a useful follow-up. Test paid demand for larger research runs, extensive multi-book comparisons, deeper specialist interviews and collaborative workspaces. Keep accessibility, corrections, deletion and export available to all.

## 8. Verification and measurement

Write deterministic tests before implementation. Keep model evaluations separate from integration tests. Record model, prompt, rubric and fixture versions for evaluated runs. Include a no-memory comparison and review disagreements manually.

| Scenario | Expected result |
|---|---|
| Duplicate request after network interruption | One membership and stable counts |
| Concurrent edits on two devices | Conflict surfaced with recovery, no silent overwrite |
| A signs out while a request is pending and B signs in | No A data renders for B |
| One book on two shelves | Removing one membership preserves the other and all work |
| Missing cover, long title, offline metadata provider | Readable fallback and manual entry |
| Browser save copied twice | No duplicate account item or unrequested synchronization |
| Source offers metadata only | No invented excerpt, page number or claim of reading the text |
| Unrelated sources | Agent can say no defensible connection was found |
| Memory corrected, disabled or deleted | Old content absent from subsequent agent context |
| Learner requests hints | Assisted work recorded accurately |
| Feature disabled or migration unavailable | Existing Library and Learn remain usable |

Compare Library load time, request count and transferred bytes before and after the change with small and large fixtures. Check for one request per card, unbounded queries and heavy reader code on initial load. Record measurements and use existing performance budgets.

### Proposed measurement plan

Use existing analytics if present. Confirm configuration before assuming PostHog is active. Keep session replay off for private learning surfaces. Exclude titles, raw queries, notes, prompts, interests and memory text. Prefer first-party aggregate computation for resource matching. Respect consent and deletion controls.

- Record successful actions such as shelf_created, shelf_item_added, study_started, study_resumed, explanation_submitted, application_reviewed and recommendation_rated. Deduplicate retried writes.
- **First release metric** — Among learners with a first account save at least seven days old, report the count and percentage who studied that same resource in a later session within seven days. Separate opening a detail page from a study action.
- **Longer-term outcome** — Count weekly learners who independently demonstrate understanding and return in a later session that week for review, application or continued study.
- Track day-7 and day-30 meaningful returns for mature signup cohorts, delayed recall, transfer quality, usefulness ratings, citation accuracy, memory corrections and cost per active learner. Show numerator, denominator and observation window. A correction may indicate healthy user control.
- Observe a learner without coaching. Ask them to save a resource, organize it, leave, return and explain what they would do next. Record the first confusing step and fix it before adding another experiment.

### Feed design and assessment scorecard

At a natural pause after a resource, offer “Ask a question”, “Try explaining it”, “Save for later” and “Finish for today”. Keep browsing optional and preserve position. Compare this with today's feed using similar cohorts. Track independent attempts and delayed recall alongside session length. A shorter session with stronger learning is a success. Avoid rewarding scroll depth.

| Assessment measure | Operational definition for the pilot |
|---|---|
| Seven-day retention | Eligible signups with a study action on day 7 divided by signups observed through day 7 |
| Thirty-day retention | Same rule on day 30 with its own eligible cohort |
| Recommendation relevance | Helpful votes divided by rated suggestions. Also report response coverage |
| Demonstrated knowledge retention | Correct independent delayed responses divided by attempted delayed checks. Report missing follow-ups separately |
| Cross-domain application | Attempts meeting a transfer rubric divided by assessed unfamiliar tasks. Require a justified mapping and one limit |
| Memory accuracy | Correct items divided by items explicitly audited against learner feedback. Unreviewed items remain unknown |
| Citation accuracy | Audited claims supported by their cited passages divided by audited cited claims. Count missing citations separately |
| Cost per active learner | Attributable operating costs divided by unique learners with a study action in the same period |
| Learning session completion | Started goal-based sessions reaching the declared endpoint divided by such sessions started. Exclude casual browsing |

Use a consistent reporting timezone, exclude test traffic and publish sample sizes. The saved-to-studied metric applies specifically to the Library experiment.

## 9. Completion report for the owner

Return a concise report with the following details.

- HEAD inspected, existing behavior confirmed and the specific learner problem addressed.
- Files changed, API or schema changes, migrations rehearsed and compatibility considerations.
- Commands run, results, screenshots or walkthrough evidence and checks still outstanding.
- Privacy, accessibility and performance findings, including failures.
- Separate local, preview, shared-development and production status.
- Rollback procedure and the next smallest useful ticket.

**Definition of success for the first shelf increment** — A learner can organize an existing saved resource, leave, find it again and continue studying without losing prior work. A second account cannot access that collection. The next increment should follow observed learner friction.
