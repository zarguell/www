---
title: "RHEL 10: CIS Benchmark vs DISA STIG, control by control"
description: "A full crosswalk of the 328 CIS RHEL 10 controls and 435 DISA RHEL 10 STIG rules: where the baselines overlap, where they diverge, and how to choose."
pubDate: 2026-12-04
tags: ["rhel", "stig", "cis", "compliance", "linux", "security"]
image: "/assets/images/post-rhel10.jpg"
draft: false
---

# RHEL 10: CIS Benchmark vs DISA STIG, control by control

RHEL 10 is new enough that both baselines are still moving. The CIS Red Hat Enterprise Linux 10 Benchmark is at v1.0.1, benchmark date 2025-09-30. DISA published the RHEL 10 STIG V1R1 in 2026, then V1R2 in July and V1R3 on 2026-09-30. I mapped the current versions against each other: all 328 CIS controls and all 435 STIG rules, with every control getting a disposition.

The short version: these are not two sizes of the same checklist. About two thirds of each document has a counterpart in the other, but the overlap is uneven. CIS fully covers only 10 of the 31 STIG CAT I rules. The STIG says nothing about 103 CIS controls. If you treat one as a substitute for the other, you will make a predictable set of mistakes.

I built an [interactive crosswalk](/tools/rhel10-baselines/) to go with this post: it lets you filter both documents, open any pair side by side, and answer a short questionnaire about your environment. The full mapping is also available from the tool as JSON and CSV.

## What I compared

| | CIS | DISA STIG |
|---|---|---|
| Document | CIS Red Hat Enterprise Linux 10 Benchmark | Red Hat Enterprise Linux 10 Security Technical Implementation Guide |
| Version | 1.0.1 | V1R3 |
| Date | 2025-09-30 | 2026-09-30 |
| Controls | 328 recommendations | 435 rules |
| Structure | Sections 1–7, Level 1/2, Server/Workstation | Families by RHEL-10-xxxxxx, CAT I/II/III, 800-53/CCI |
| Profiles | 12 combinations of level and platform | 9 MAC profiles; all 435 rules selected in each |
| Assessment | 307 automated, 21 manual | Check/fix text per rule; SCAP content published separately |

Both are configuration baselines, not vulnerability scanners. Passing every check in either one does not mean the system is patched, monitored, or authorized. It means the listed settings match.

One naming trap: CIS also publishes a separate **CIS Red Hat Enterprise Linux 10 STIG Benchmark** (v1.0.0, 2026-04-30). It has 99 controls, reformats a subset of STIG requirements in CIS style, and is not the 328-control CIS RHEL 10 Benchmark. I used the 328-control benchmark here. If you go looking for the PDF, make sure you have the right one.

The CIS file is also a year older than the STIG: 2025-09-30 versus 2026-09-30. That is not an old-file mistake. As of 2026-12-04, **1.0.1 is the current public RHEL 10 CIS release**. CIS's benchmark page and the CIS-CAT coverage guide both list 1.0.1, and there is no 1.0.2 or 1.1.0 in the public download. CIS and DISA run on different cadences: DISA has shipped three RHEL 10 STIG releases in 2026; CIS has not shipped a second RHEL 10 benchmark. I would rather compare the latest public CIS baseline to the latest STIG than force the dates to match by using an older STIG. If CIS publishes a newer benchmark, the mapping should be re-run; the structural differences are unlikely to disappear, but the control IDs and thresholds may move.

## How the documents are built

CIS is a consensus benchmark. It is organized for adoption: Level 1 is the practical baseline, Level 2 adds controls that are more likely to affect operations, and Server/Workstation profiles remove controls that do not apply. Each recommendation has a description, rationale, audit procedure, remediation, references, and a CIS Controls v8 mapping. The PDF appendix also lists CCI and legacy STIG references for many controls, which is useful context but not a RHEL 10 crosswalk.

The STIG is an authorization document. It derives from NIST 800-53 through CCIs, assigns CAT I/II/III severity, and is written as "must" requirements with a check and a fix. It assumes a DoD environment: FIPS cryptography, smart-card identity, central audit handling, and a system owner who can document exceptions. The MAC profiles (Mission Critical, Mission Support, Administrative; Classified, Public, Sensitive) all select the same 435 rules in this release.

The biggest structural difference is granularity. CIS groups related settings into one recommendation and gives you a script that checks the group. The STIG often splits the same area into one rule per command, syscall, file, or service. Auditing is the clearest example: CIS has event-class controls such as "actions as another user are always logged," while the STIG has separate rules for `su`, `sudo`, `sudoedit`, `useradd`, `usermod`, `passwd`, `chage`, `crontab`, and dozens more.

## The crosswalk by the numbers

| Measure | CIS | STIG |
|---|---:|---:|
| Controls in the document | 328 | 435 |
| Fully covered by the other document | 167 | 190 |
| Partially covered | 58 | 116 |
| No counterpart at all | 103 | 129 |
| Level 1 / CAT I | 251 L1 | 31 CAT I |
| Level 2 / CAT II | 86 L2 | 399 CAT II |
| — | — | 5 CAT III |

The 354 mapped edges break down as 187 equivalent requirements, 29 where the STIG is broader or stricter, 9 where CIS is broader or stricter, and 129 partial overlaps. "Equivalent" means same requirement, same scope, at least the same strength. It does not mean the audit commands are textually identical or that one scanner satisfies both.

The CAT I number is the one to remember:

- **10 of 31** CAT I rules are fully mirrored by a CIS control.
- **11** are partial.
- **10** have no CIS counterpart.

The ten with no counterpart are concentrated in areas CIS does not try to cover: at-rest encryption (`RHEL-10-000510`), FIPS algorithms for IP tunnels and specific packages (`300070`, `300080`, `300085`), SSH rekeying (`700650`), automatic graphical login (`700720`), the Ctrl-Alt-Delete sequences (`700950`, `700960`), kexec loading (`701050`), and vendor support (`001000`).

That is not a defect in CIS. It is a scope difference. CIS is a general-purpose Linux benchmark; the STIG is a DoD authorization baseline. The mistake is assuming a CIS pass is an acceptable substitute for those ten requirements.

## Where they agree

Most of the operating-system hardening overlaps cleanly. These are useful because they are the controls you can implement once and evidence twice.

| Area | CIS | STIG |
|---|---|---|
| /tmp mount options | 1.1.2.1.2–1.1.2.1.4 | RHEL-10-700150, 700155, 700160 |
| /dev/shm mount options | 1.1.2.2.2–1.1.2.2.4 | RHEL-10-700135, 700140, 700145 |
| Separate /home, /var, /var/log, /var/tmp, audit path | 1.1.2.3.1, 1.1.2.4.1, 1.1.2.5.1, 1.1.2.6.1, 1.1.2.7.1 | RHEL-10-000520–000570 |
| firewalld installed and active | 4.1.1, 4.1.3 | RHEL-10-200530, 200531 |
| Default deny firewall policy | 4.1.4 | RHEL-10-200532 |
| SSH root login disabled | 5.1.20 | RHEL-10-700620 |
| SSH empty passwords disabled | 5.1.19 | RHEL-10-700610 |
| AIDE installed and scheduled | 6.1.1, 6.1.2 | RHEL-10-200630, 200633 |
| auditd installed and active | 6.3.1.1, 6.3.1.4 | RHEL-10-200660, 200661 |
| audit rules immutable | 6.3.3.36 | RHEL-10-900100 |
| /etc/passwd, group, shadow ownership and modes | 7.1.1–7.1.8 | RHEL-10-400000–400295 |
| IPv4/IPv6 sysctl hardening | 3.3.1.x, 3.3.2.x | RHEL-10-800080–800280 |
| Bluetooth and wireless disabled | 3.1.2, 3.1.3 | RHEL-10-700870, 700860 |
| USB mass storage disabled | 1.1.1.10 | RHEL-10-700850 |

The agreement is deep enough that a combined implementation is practical. It is not deep enough that one document's scanner output can be filed as evidence for the other.

## Where they diverge

### 1. Cryptography: FIPS is a different requirement

CIS 1.6.1 checks that the system-wide crypto policy is not `LEGACY`. CIS 1.6.2 and 1.6.4 additionally remove SHA1 signatures and CBC ciphers for SSH. That is a sensible baseline, and it is not FIPS.

The STIG requires the FIPS 140-3 policy (`RHEL-10-300010`), FIPS mode (`000500`), DoW-approved SSH ciphers and MACs for both client and server (`300030`, `300040`, `300050`, `300060`), FIPS algorithms for IP tunnels (`300070`), and package-specific crypto enforcement for BIND and OpenSSL (`300080`, `300085`). It also forbids overriding the crypto policy (`300090`). CIS checks only the server side of SSH, and it rejects named weak algorithms rather than requiring an approved list.

This is the single biggest reason a CIS-hardened system can still fail a DoD assessment. It is also the change most likely to break things: FIPS mode changes which providers and algorithms applications can use, and third-party software that ships its own crypto may stop working.

### 2. Identity: smart cards and PKI are STIG-only

The STIG requires the smart-card stack: `pcsc-lite`, `pcscd`, `pcsc-lite-ccid`, `opensc`, a CAC driver (`RHEL-10-200610`–`200621`), certificate-based authentication (`701220`), certificate status checking (`701230`), private-key access control (`701240`), certificate path validation (`701270`), and identity mapping (`701280`). It also requires the PAM interface for sshd and FIPS-approved password hashing.

CIS has no smart-card or PKI baseline. That is not an oversight; it is outside the scope of a general Linux benchmark. If your environment uses CAC/PIV, the STIG is the only one of the two that tells you how to configure it. If it does not, the STIG creates work you may not need.

### 3. Auditing: same intent, very different depth

Both require auditd, an immutable configuration, and audit records for privilege changes, account changes, file permission changes, mounts, and kernel module operations. The similarity stops at the event class.

CIS has 37 controls in section 6.3.3. The STIG has 70 rules in the 5000 family. The STIG enumerates individual commands and syscalls: `chage`, `chsh`, `crontab`, `gpasswd`, `kmod`, `newgrp`, `pam_timestamp_check`, `passwd`, `postdrop`, `postqueue`, `ssh-agent`, `ssh-keysign`, `unix_chkpwd`, `unix_update`, `userhelper`, `useradd`, `init`, `poweroff`, `reboot`, `shutdown`, `umount`, `umount2`, and more. CIS groups the same objective into controls such as "actions as another user are always logged" (6.3.3.2) and "use of privileged commands are collected" (6.3.3.10).

There are also audit areas where CIS is deeper. CIS requires audit rules for date/time changes, `sethostname`, `/etc/issue`, `/etc/hosts`, `/etc/nsswitch.conf`, `/etc/pam.d`, and session files (`utmp`, `wtmp`, `btmp`). The STIG does not state those rules in this release.

The practical consequence: the STIG produces more audit volume and more rule files; CIS produces broader coverage of configuration-change events. If you run both, merge the rule sets rather than maintaining two stacks.

### 4. Passwords and accounts: the STIG numbers are stricter

| Policy | CIS | STIG | Who is stricter |
|---|---|---|---|
| Minimum length | 14 (`5.3.2.2.2`) | 15 (`600220`) | STIG |
| Maximum age | 365 days (`5.4.1.1`) | 180 days (`600100`, `600110`) | STIG |
| Minimum age | 1 day (`5.4.1.2`) | 1 day (`600210`, `600270`) | Same |
| Changed characters | 2 (`5.3.2.2.1`) | 8 (`600260`) | STIG |
| Failed attempts | 5 (`5.3.2.1.1`) | 3 (`600410`, `600420`) | STIG |
| Unlock | 0 (never) or ≥900s (`5.3.2.1.2`) | 0, permanent (`600425`) | CIS allows more |
| Inactive lock | 45 days (`5.4.1.5`) | 35 days (`600160`) | STIG |
| Umask | 027 (`5.4.3.3`) | 077 (`400310`) | STIG |
| Shell timeout | 900s (`5.4.3.2`) | 600s (`700920`) | STIG |
| Password history | 24 remembered (`5.3.2.3.1`) | No requirement | CIS only |

The STIG values satisfy the CIS checks in every row where the STIG is stricter. The reverse is not true. If you have to satisfy both, use the STIG numbers and you get the CIS pass for free.

There are two exceptions worth planning for. CIS requires password history (`pam_pwhistory`, 24 remembered passwords); the STIG has no history requirement at all. And CIS's `027` umask permits group read access, while the STIG's `077` does not. The `077` value can break shared-group workflows, so treat it as an application-compatibility decision, not just a hardening toggle.

### 5. Service and package surface: CIS removes more

CIS tells you to remove a long list of services and clients: avahi, cockpit, dnsmasq, rpcbind, rsync, Samba, SNMP, web servers, web proxies, IMAP/POP, X, and several filesystem kernel modules (cramfs, freevxfs, hfs, hfsplus, jffs2, overlay, squashfs, udf, firewire-core, atm, dccp, rds). The STIG does not name most of those. It removes `nfs-utils`, `telnet-server`, `gssproxy`, `tuned`, `unbound`, `tftp`, `gdm`, and FTP servers, and it disables CAN, SCTP, TIPC, and USB mass storage.

So the two documents are not additive on package removal; they are different opinions about what a RHEL 10 system is for. CIS assumes a general-purpose server where unused services should go away. The STIG assumes a DoD endpoint where specific services are either required or explicitly removed, and leaves the rest to the system owner's PPSM review.

The STIG's removal of `nfs-utils` is the sharpest example. CIS disables the NFS server; the STIG removes the client package too. If the host mounts NFS shares, the STIG requirement is an operational exception, not a configuration detail.

### 6. GUI: the documents point in opposite directions

The STIG requires the `gdm` package to be absent (`RHEL-10-200080`). CIS has a whole GDM section: banner (`1.8.1`), disable user list (`1.8.2`), screen lock (`1.8.3`), automount (`1.8.4`), autorun (`1.8.5`), and Xwayland (`1.8.6`). On a graphical workstation you cannot satisfy both literally.

This is a real conflict, not a mapping artifact. If the STIG applies, the correct answer is usually a headless build or a documented exception. If the workstation must have a GUI, apply the CIS GDM controls and record why the GDM removal does not apply. Do not pretend the two are compatible.

### 7. Logging and audit resilience: STIG is more prescriptive

CIS covers journald and rsyslog configuration: one logging system, journald storage and compression, rsyslog file mode, remote log host, and log rotation. The STIG covers the same area but adds requirements CIS does not: forward audit records over TCP (`200642`), authenticate the remote logging server (`200644`), encrypt the transfer (`200645`), use TLS via the gtls driver (`200646`), label offloaded logs (`500045`), and notify the SA/ISSO on audit failure (`500210`). It also requires panic-on-failure (`500035`) and specific space thresholds (`500040`, `500105`, `500205`).

If you only run CIS, you can have a remote log host without authenticated, encrypted transport. If you only run the STIG, you can have encrypted audit offload but not the journald/rsyslog hygiene CIS describes.

### 8. Kernel and boot: different depth

Both cover ASLR, ptrace scope, dmesg and kptr restrictions, protected hardlinks/symlinks, core dump limits, and the common network sysctls. The STIG goes further into boot and memory protections: kexec loading (`701050`), vsyscall (`700990`), page-allocator and free-memory clearing (`701000`, `701010`), CPU mitigations (`701020`), kdump (`701200`), the debug-shell service (`700970`), and both Ctrl-Alt-Delete paths (`700950`, `700960`). CIS does not cover most of those.

CIS goes further on some module blacklists and on bootloader configuration permissions. The overlap is real but not a substitute.

## The tensions you have to decide

| Decision | CIS says | STIG says | What I would do |
|---|---|---|---|
| Graphical workstation | Harden GDM | Remove GDM | Headless if the STIG is mandatory; otherwise document the GDM exception and apply CIS 1.8.x |
| NFS client | Disable NFS server | Remove `nfs-utils` (client too) | Treat the STIG removal as an exception if the host must mount NFS; record the share and the business need |
| USB peripherals | Disable `usb-storage` | Install USBGuard and block unauthorized devices | USBGuard if the STIG applies; it is a larger operational change than a module blacklist |
| FIPS | Not required | Required | Test early; FIPS changes provider and algorithm availability and can break third-party crypto |
| Password history | 24 remembered | No requirement | Use CIS history even on a STIG build if you want the control; it does not conflict with the STIG values |
| Shared-group workflows | Umask 027 | Umask 077 | Use 077 if the STIG applies and fix the workflow, or document the exception; do not silently run 027 |
| Audit rule changes | Not specified | Immutable (`-e 2`) | Load all rules first, then set immutable; changing rules requires a reboot |
| Performance tuning | Not specified | Remove `tuned` | If `tuned` is part of the platform standard, it is a STIG exception; do not remove it blindly |
| Vendor support | Not specified | Supported release required | Align the build with the supported lifecycle; a CIS-hardened unsupported release still fails the STIG |

## Choosing a baseline

There is no universal right answer. The decision depends on who will assess the system and what the system must do. This is how I would frame it.

| Situation | Baseline | Why |
|---|---|---|
| DoD/DoW system going through RMF/ATO | STIG V1R3 as the mandatory baseline | The STIG is the authorization document; CAT I gaps in CIS are not defensible |
| DoD system with a commercial operations team | STIG + CIS L1 as supplementary operations | The STIG covers authorization; CIS closes service-removal and logging hygiene the STIG leaves to policy |
| Federal civilian, agency does not mandate STIG | CIS L2 plus agency-specific controls | CIS L2 is a defensible general baseline; confirm whether the agency flows down any STIG requirements |
| Commercial or regulated customer | CIS L2 | Broad, automatable, and mapped to CIS Controls v8; no DoD identity or FIPS mandate |
| Commercial baseline, low compliance burden | CIS L1 | Lower operational impact; accept that it is not a DoD baseline |
| Contract requires selected CAT I items only | CIS L1/L2 + STIG CAT I | Covers the flowed-down items; do not claim full STIG compliance |
| Container host | CIS L1/L2 plus host-specific STIG items | Both documents are host-centric; container runtime policy is a separate layer |
| Air-gapped or change-constrained | CIS L1, or STIG with a planned exception window | STIG has more controls that require reboot or service interruption |

The pattern is consistent: the STIG is the right choice when a DoD authorizing official will ask for evidence. CIS is the right choice when the requirement is a general secure configuration baseline and the operational cost matters. The hybrid is not a compromise for its own sake; it is what you get when the STIG is mandatory but incomplete for operations.

## If you run both

Do not run two scanners and reconcile the output by hand. Pick a primary baseline, map the secondary controls you actually need, and keep one exception register.

1. **Decide the authority first.** If the STIG is mandatory, it wins on conflicts. If CIS is the contract, the STIG CAT I items are additions, not a second baseline.
2. **Deduplicate by artifact, not by title.** The crosswalk groups 354 edges; many are the same sysctl, file mode, or service under different names. Implement the setting once and cite both controls.
3. **Implement in dependency order.** Crypto policy/FIPS, then packages and services, then authentication/PAM, then SSH, then audit rules, then file permissions, then the immutable audit flag last.
4. **Test FIPS before the rest.** It changes algorithm and provider behavior; finding out after the build is expensive.
5. **Keep the audit rules in one stack.** The STIG's per-command rules and CIS's event-class rules can coexist, but they must be merged and loaded once.
6. **Treat the exception register as a deliverable.** GDM, NFS, USBGuard, `tuned`, third-party crypto, and shared-group umask are the likely entries. Write the operational reason and the compensating control.
7. **Use the vendor content where it exists.** DISA publishes SCAP content for the STIG; CIS publishes CIS-CAT content and Build Kits; ComplianceAsCode and the Red Hat roles cover a lot of the same settings. Check the content version against the benchmark version before you trust a pass.
8. **Verify the effective configuration, not the file.** `sshd -T`, `sysctl --system`, `auditctl -l`, `gsettings get`, `faillock`, and `systemctl is-active` catch drift that a file-presence check misses.

## Method and caveats

The crosswalk is analytical, not a scanner. I extracted the CIS controls from the published PDF and the STIG rules from the official XCCDF. I generated candidate pairs from shared artifacts (sysctls, paths, services, packages, PAM modules, audit keys, syscalls, commands, configuration keys), reviewed each pair, and assigned one relation. Every CIS control and every STIG rule has either at least one edge or an explicit "no counterpart" note.

A few limits are worth stating plainly:

- This compares requirement text and scope. It does not execute either benchmark or verify a host.
- One-to-many mappings are common, especially in auditing. A count of mapped controls is not a count of equivalent checks.
- Where a document defers to site policy or ISSO approval, the crosswalk records only what is written.
- The STIG's nine MAC profiles all select the same 435 rules in V1R3; the crosswalk does not differentiate them. CIS levels are differentiated.
- This is not legal or accreditation advice. A DoD ATO still requires the authoritative STIG and the assessor's evidence.

The interactive tool lets you filter by section, family, coverage, severity, and level, open any pair side by side, and run the selection questionnaire. It also exports the full control-level dispositions and edge list as JSON or CSV.

## Links

- Interactive crosswalk: [RHEL 10 baseline crosswalk](/tools/rhel10-baselines/)
- Offline copy: [download the self-contained HTML](/downloads/rhel10-baselines.html.txt) (or use the **Download HTML** button in the tool header)
- Sources: CIS RHEL 10 Benchmark v1.0.1 (2025-09-30) and DISA RHEL 10 STIG V1R3 (2026-09-30, XCCDF)

If you find a mapping you disagree with, the note and the pair are in the data. The right way to settle it is to read the two requirements and change the relation, not to add a scanner exception.
