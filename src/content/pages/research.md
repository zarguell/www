---
title: Research
tagline: What I work on and what I can do.
description: Vulnerability research, detection engineering, exposure management, and security tools by Zach Arguelles.
---
I'm a cybersecurity engineer. I work across vulnerability research, detection engineering, exposure management, and AI/agentic security tooling. This page is a snapshot of what I work on and what I can do, with representative examples.

I publish as I go rather than on a fixed schedule. Recent public work spans vulnerability research, detection tooling, and lifecycle/compliance data, and I try to keep each writeup clear about what was proven and what was not.

## What I work on

### Vulnerability research across layers

I'm comfortable reading patches, reproducing bugs, and mapping detection coverage across C/C++/asm, managed runtimes, web servers, and frameworks.

- **Native and managed runtimes:** [Java4Shell: four lines in the patch](https://www.arguelles.me/blog/java4shell/) (CVE-2026-114938, OpenJDK AVX-512 Base64 decoder out-of-bounds write; patch reconstruction, repro under Intel SDE, primitive scope, no code-execution chain) and [Ruby2Shell: the one-byte overflow that runs before Rails authentication](https://www.arguelles.me/blog/ruby2shell/) (CVE-2026-132825, one-byte heap overflow in Ruby string case conversion; pre-auth path through Rack::MethodOverride confirmed with ASan on Ruby 3.4.12, no RCE chain).
- **Web servers and frameworks:** [nginx2root: the 128 GB exploit and the six-line fix](https://www.arguelles.me/blog/nginx2root/) (CVE-2026-123007, nginx HTTP/2 flow-control underflow; accounting proof, worker crash near 60 GiB, and the arithmetic behind the 128 GB path, RCE not run) and [NemesIIS: six parses of one GET request](https://www.arguelles.me/blog/nemesiis/) (CVE-2026-142748, classic ASP.NET pre-auth RCE; request walkthrough and what the logs actually keep for detection).
- **AI tooling:** [ARTEX: an AI pentest framework, its copies, and what defenders should do](https://www.arguelles.me/blog/artex-ai-pentesting/) (static analysis of surviving copies and forks, a removed authorization guard, one backdoored Docker image, and defender hunts; static analysis only, no execution or host probing).

### Detection engineering and threat intelligence

- **[Tia N. List](https://zarguell.github.io/tia-n-list/)** ([source](https://github.com/zarguell/tia-n-list)): live cybersecurity news and remediation tracker. Story timelines, hot ranking, KEV deadline board and enrichment, vendor patch trackers, ATT&CK coverage, Sigma/SPL/KQL/YARA detections, and daily STIX snapshots, built from a curated 48-outlet source list and updated hourly behind an agent harness and static generator.

### Exposure and lifecycle management

- **[EOL Tracker](https://zarguell.github.io/eoltracker/)** ([source](https://github.com/zarguell/eoltracker)): static software and hardware lifecycle catalog published as JSON, Atom/RSS/iCal, and OpenEoX records with provenance on every milestone, built and published by scheduled GitHub Actions.
- **[STIGUI](https://zarguell.github.io/stigui/)** ([source](https://github.com/zarguell/stigui)): browser-based DISA STIG viewer and checklist editor with CKL/CKLB import/export, eMASS legacy CKL export, release diffs, and STIG, CIS, and CISA ScubaGear baseline libraries. Maintained fork of Neal Fennimore's STIGUI.
- **[RHEL 10: CIS Benchmark vs DISA STIG, control by control](https://www.arguelles.me/blog/rhel10-cis-vs-stig/)**: full crosswalk of 328 CIS RHEL 10 controls and 435 DISA STIG rules, with an interactive comparison tool and JSON/CSV export.

### Application security and tools

- **[php2shell-scanner](https://github.com/zarguell/php2shell-scanner)**: non-destructive scanner for php2shell (CVE-2026-109618 / CVE-2026-109619). Version fingerprinting, a session-write oracle, safe GET probes, a Docker lab, and a test suite. Scanner, not exploiter.
- **[Polyglot](https://github.com/zarguell/polyglot)**: secure application starter with FastAPI, Postgres, OIDC SSO, RBAC, a background worker, a component system, and a test suite.
- **[Phish Monger](https://phishmonger.useast01.workers.dev/)** ([source](https://github.com/zarguell/phishmonger)): client-side phishing training tool. Annotate emails with MITRE ATT&CK techniques, generate numbered visual slides, and score difficulty with the NIST Phish Scale.

## Prototypes and other work

- [open-easm](https://github.com/zarguell/open-easm) and [openexposuremanagement](https://github.com/zarguell/openexposuremanagement) are early prototypes. They are not production-ready platforms or adopted products.
- Other writeups, including a piece on five 2026 native memory-safety bugs, are on the [blog](https://www.arguelles.me/blog/). Code and experiments live on [GitHub](https://github.com/zarguell).
