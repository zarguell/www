---
title: "Boring cron, agents only when there is work"
description: "How Tia N. List is scheduled: a plain cron entry, deterministic ingest and merge steps, and an agent that wakes up only after the boring parts find something worth judging."
pubDate: 2026-12-14
pubTime: "21:10"
tags: ["security", "automation", "agents", "cron", "static-sites"]
draft: false
image: "/assets/images/post-boring-cronman.jpg"
---

[Tia N. List](https://zarguell.github.io/tia-n-list/) is a cybersecurity news tracker I run. It polls a
curated set of publication feeds every hour, clusters articles into stories, writes analysis for the
ones that matter, enriches every CISA KEV entry, and publishes all of it as a static site. The
[source is public](https://github.com/zarguell/tia-n-list), and the schedule that drives it now lives in
a framework I call [cronman](https://github.com/zarguell/cronman-core).

The interesting part of that sentence is not the agent. It is that almost none of the pipeline uses one.
The schedule is a cron entry, the collection is Python that reads feeds and writes JSON, and an agent is
invoked only where a decision needs judgment, after the deterministic steps have established that there
is a decision to make. I arrived at that design because the alternative kept breaking.

## It starts with one cron line

The entry is unremarkable:

```cron
0 * * * * zarguell /opt/cronman/bin/cronman run tia-kev
```

`cronman` is a small Python package that wraps a job with the things cron does not give you: a lock,
date-stamped logs, config loading, and a failure record. The job itself is a sequence of stages, and
nothing about the schedule depends on an agent being available.

Overlapping runs are the first problem you hit with hourly work that talks to the network. A run that
starts at 13:00 and is still going at 14:00 will fight the next one over the same git checkout and the
same temp files. So every job takes an exclusive `flock` before it does anything else. A run that cannot
get the lock logs that it was skipped and exits zero. The lock file records the holder's PID and start
time, so a lock held for hours gets reported instead of silently starving every later run. That is
about thirty lines of the standard library, and I have not had to touch it since.

## Deterministic work first

The first phase is ingest. It polls the feeds in `engine/feeds/cyber.opml`, pulls the r/cybersecurity
hot feed, and writes one markdown file and one JSON file per article. A bounded seen-list of feed IDs
prevents re-ingesting the same article or replaying an old backlog. A feed that is down logs an error
and the run continues.

The second phase is merge. New articles are clustered into stories by URL match, then by the CVE they
name, then by title similarity. That produces a summary line:

```
new events: 7 | merged: 4 | created: 3 | needs analysis: 2
```

The wrapper parses those numbers. If all three counts are zero, the agent is never started. That is the
whole gate. Most quiet hours end there: no new articles, no model call, a rebuild, and a commit.

When the counts are non-zero, the agent gets a markdown file from `prompts/tia-hourly.md` as its
instructions. The prompt lives in git and is reviewed like code. It asks for three things: keep or drop
each new event, assign kept events to the right story, and write a two-to-four paragraph analysis for
queued stories. Precision over recall, a lean store over coverage. None of that is a rule I could
express as a deterministic filter, which is exactly why that step is an agent and the steps around it
are not.

## Skip the work that has not changed

The KEV side of the run follows the same shape. CISA's Known Exploited Vulnerabilities catalog is a
single JSON document with a version and a count. `cronman` keeps a fingerprint of the last revision it
evaluated. If the fingerprint has not changed, the pipeline does not start, the agent does not run, and
the run moves on to publishing.

When the catalog changes, the pipeline rebuilds the per-CVE records and only then invokes the agent to
research the new entries. Each gets a written page: proof-of-concept status, exploitation
preconditions, SSVC, remediation timeline, hunting hypotheses. A validator runs as a hard gate, and a
failure reverts the working tree, so a bad record never becomes a URL. On the TIA side, if the agent
deletes a tracked story file, the run restores it before the build. A missing file would break a
published URL.

## Publish once, at the end

The last stage is the same for both halves. The run builds the site in lint-only mode, which resolves
every internal link and fails on a dangling reference, then makes one commit and one push for everything
the hour produced. CI renders the site from that data and GitHub Pages serves it.

One commit per run is not a stylistic preference. Two crons writing to the same repository produce
rebase conflicts and half-published states. One job means one lock, one commit, one push, and one place
to look when something did not ship. A failed build aborts before the push and pages me with the first
failing lint line.

## Bound the agent, or it bounds you

An agent that can run for an hour will eventually run for an hour at the wrong time. Early on, a hung
model call held the job's lock past the next scheduled run, so the following hour was skipped too. Now
every agent invocation has a timeout, and the judgment pass has a budget for the whole run, not just
per attempt. A timeout is a normal non-zero exit and the next hour retries. A skipped hour costs an
hour of coverage, which is recoverable. A wedged lock costs whatever the holder keeps doing.

Output is bounded for the same reason: the runner drains stdout and stderr into a fixed-size tail
instead of accumulating them in memory. A chatty agent costs constant memory, and the log keeps the end
of the output, where the answer is.

And failures are recorded. Each stage leaves a marker before it starts. If a run is killed by an OOM or
a reboot, the marker survives and the next run converts it into a failure record. Crashes, failed
verification, failed publishes, and stuck locks all land in a `failures.jsonl` record with a stage and
an error class. Notifications are sparse: failures and new KEV enrichment page me, a normal hourly
ingest does not. A system that pages on success trains you to ignore it.

## Why this is boring on purpose

Cron, `flock`, append-only logs, markdown files, git commits, and a static site generator are all
decades old and all well understood. None of them need a dashboard, a queue, a database, or an API
token. If the agent is down, ingest still runs and the failure still gets logged. If the model is
swapped, nothing in the schedule changes. If I am away for a week, the worst case is stale analysis,
not a wedged pipeline.

That is the trade I keep making. Deterministic code owns facts: what was published, when, which
catalog revision was processed, what was committed. Agents own judgment: whether an article is worth
keeping, which story it belongs to, what to say about it. Judgment changes when the model changes.
Facts are the part I want to replay a year from now.

The private scheduler is specific to my host and feeds, so I sanitized it into
[cronman-core](https://github.com/zarguell/cronman-core): a generic core with the lock, logging,
config, failure record, and bounded agent runner, plus one example job. It is not a platform. It is the
smallest thing that lets cron run a job safely, call an agent when there is work, and tell me when
something broke.

If you are building something similar, the useful move is not a better agent. It is deciding which
parts do not need one, and then making those parts boring enough that you stop thinking about them.
