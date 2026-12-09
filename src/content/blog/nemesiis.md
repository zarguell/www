---
title: "NemesIIS: six parses of one GET request"
description: "CVE-2026-142748 is a pre-auth RCE in classic ASP.NET that needs no memory corruption. Annotated walkthrough of the request, then the part nobody patches: what your logs actually keep."
pubDate: 2026-12-09
pubTime: "09:40"
tags: ["security", "iis", "aspnet", "cve", "detection"]
draft: false
image: "/assets/images/post-nemesiis.jpg"
---

On a stock Windows box with IIS and ASP.NET Framework installed, one `GET` request returns
`X-Marker: hackedhacked`. No memory bug, no auth, no non-default setting. The bug is that
six different components parse the same URL and disagree about what it means.

Searchlight Cyber published the [full technical writeup](https://www.slcyber.io/research/nemesiis-writeup)
on December 9, after VulnCheck published PoC material and GreyNoise recorded exploitation
in the wild. Microsoft rates CVE-2026-142748 9.8 and fixed it in the December .NET
Framework updates.

This post is the short version: the request, part by part, and what a defender can
actually work with. The exploit details are public, so hiding them buys nothing.

## The request

Each highlighted span is a point where some layer decides what the same bytes mean, and
those decisions disagree. Hover or tab through them; the **Detect** switch swaps the
explanation for what that span looks like in a log, a WAF rule, or an HTTP.sys error
record.

```request
nemesiis-request
```

## Why it lands everywhere

Three properties make this worse than a typical IIS bug:

- **No memory corruption.** It is a logic flaw: string handling plus a compiler that
  pastes an unescaped filename into source. Exploitation is deterministic and OS
  mitigations are irrelevant.
- **It needs a file nobody deploys.** `WinSxS\...\default.aspx` ships with ASP.NET. It has
  no `Language` directive, so it compiles as VB.NET. You do not need a vulnerable page in
  your application; the runtime brings one.
- **It needs no configuration.** The legacy path handling that enables the triple-dot
  traversal is on by default whenever `httpRuntime targetFramework` is below 4.6.2, which
  is most apps — including apps running the newest .NET Framework. `WinSxS` paths barely
  change between builds, so the target list is short.

The affected set is big because it is inherited: Exchange (unauthenticated, SYSTEM),
SharePoint (needs content-edit rights), RD Web, Citrix Workspace, Symantec Enterprise
Vault, and anything else self-hosted on IIS.

## Is the WAF rule enough?

Microsoft shipped [custom rules for Azure Front Door and Application Gateway](https://techcommunity.microsoft.com/blog/azurenetworksecurityblog/addressing-cve-2026-142748-upgrade-guidance-and-azure-waf-mitigations/4580359)
and is explicit that they complement patching. They do. They are also narrow.

I took the published rule text and ran it against the PoC path and a few re-encodings of
it. This is Python's `re` over the decoded views the rules declare, not Azure's engine, so
treat the table as a shape check rather than an audit:

| Request | Front Door rule | App Gateway rule |
|---|---|---|
| Published PoC path | match | match (after both `UrlDecode`s) |
| Same, `%u` escapes instead of UTF-8 | match | match |
| Same, quote double-encoded | miss | match |
| Traversal + `WinSxS`, no payload | miss | miss |
| Source-disclosure shape (`*.aspx.js/...`) | miss | miss |
| Bare `.../.../` traversal | miss | miss |

Read the bottom three rows as the whole story. Both rules match the **payload**, so they
catch this exploit and not the class. Everything an attacker needs to do first — the
cookieless token, the traversal, the `WinSxS` target, the stale-query split — is allowed
through. That is a fine trade for a public-rules release; it is a bad thing to rely on.

The double-encoded row splits because the two engines decode differently: Front Door
applies one `UrlDecode`, Application Gateway two. A payload nested one level deeper than
the rule expects is the normal shape of a bypass.

Two caveats on the text itself. The Application Gateway JSON spells the field
`negationConditon`, while the Front Door one spells `negateCondition`; commenters on the
post flagged the same thing, along with portal strings whose parentheses got mangled in
pasting. Copy the JSON, not a reply, and check that the rule is enabled and matching
before you call it done.

## What each layer keeps

Each layer in the chain keeps something the one before it dropped, and loses something
else.

**HTTP.sys** is the first and the most lossy. Most breakout attempts die here with a 400
before IIS ever sees them:

```text
400 - URL - Bad Request
```

Encoded CR/LF/NUL and `%u` sequences are rejected at this layer, so they never reach the
W3C logs. In one toolkit's lab run, 12 of 19 attempts appeared **only** in
`C:\Windows\System32\LogFiles\HTTPERR`. A KQL rule over `W3CIISLog` alone is blind to
that majority. Collect HTTPERR too, or your hunt covers the successful requests and not
the probing.

**IIS** keeps what survives to the W3C logs. Three cheap signals:

| Signal | Field | Why it is rare |
|---|---|---|
| `[/\\][.]{3,}[/\\]` | `cs-uri-stem` | no application creates a directory named `...` |
| `Windows/WinSxS` | `cs-uri-stem` | no legitimate URL targets the component store |
| `#If`, `Shared Sub`, `HttpContext.Current` | `cs-uri-stem` (decoded once) | VB source does not appear in URLs |

The last one is the one worth alerting on. IIS logs the stem decoded once, so the payload
appears as `#If P=0`, `End Sub`, `HttpContext.Current` in plain text. There is no benign
traffic that looks like that.

**Windows** is the last boundary and the only one that proves something executed.

## 4688 is the bottom line, with three corrections

ASP.NET on .NET Framework compiles pages out of process by default. The first request for
a page that is not already compiled in the current app pool starts a compiler as a child
of the worker:

```text
"C:\Windows\Microsoft.NET\Framework64\v4.0.30319\csc.exe" /noconfig /fullpaths
  @"C:\Windows\Microsoft.NET\Framework64\v4.0.30319\Temporary ASP.NET Files\...\xxx.cmdline"
```

For this exploit it is `vbc.exe`, because the `WinSxS` page has no `Language` directive.
Either way, that is a process creation event, and 4688 is the right place to look. Three
things to get right first.

**It is off by default.** `Audit Process Creation` is *not configured* on a stock server,
and `Include command line in process creation events` is *not enabled*. Both are GPO
settings — Advanced Audit Configuration → Detailed Tracking, and Administrative
Templates → System → Audit Process Creation. CIS turns both on (17.3.2 for the audit
policy, 18.9.3.1 for the command line); a default build has neither. Sysmon Event ID 1
carries the command line without the GPO, which is why EDR telemetry is usually the better
bottom line than bare 4688.

**The process alone is ambiguous.** Every first request after a deploy or an app pool
recycle compiles a page. `w3wp.exe` → `vbc.exe` is routine, not malicious, and that is
exactly the trap. Two things disambiguate it. First, correlate the 4688 timestamp with the
W3C/HTTPERR request that triggered it. Second, read the `.cmdline` file the compiler was
handed; it names the source, and for this exploit that source is the `WinSxS` page. The
generated source tree in `Temporary ASP.NET Files` then shows the traversal in the
filename and the injected VB where `#ExternalSource` put it.

**The payload does not run in the compiler.** Injected VB lands in the generated page
assembly, which `w3wp.exe` loads and instantiates; `Shared Sub New` runs in the worker. So
`vbc.exe` never spawns `cmd.exe`. `w3wp.exe` spawning `cmd.exe`, `powershell.exe`, or
`net.exe` shortly after a compile is the post-exploitation signal, and it hangs off the
worker, not the compiler.

Two things matter when you hunt this after the fact. ASP.NET caches the compiled page, and
`Shared Sub New` is a type initializer, which the CLR runs once per AppDomain. The first
request compiles and executes; a repeat of the same page reuses the cached assembly and
the initializer does not run again. You get **one** loud compile and one `X-Marker`
response per app pool lifetime, not one per request. A recycle makes the next one loud
again.

The artifact itself is more durable than the log entry. The .NET Framework never unloads
an assembly, and IIS holds a lock on the `App_Web_*.dll` under `Temporary ASP.NET Files`
until the worker exits. If you reach a host mid-shift, the compiled page is still on disk
and still in the worker's address space even if someone cleaned up the request trail —
and `__Render__control1` in that assembly holds the page source.

Host checks that still work when the audit policy was never enabled: new files under
`Temporary ASP.NET Files` that no deploy produced, and the app pool identity writing
somewhere it should only read.

## Patch, then restart

The fix is the December .NET Framework security update. Applying it is not sufficient on
its own: a running `w3wp.exe` keeps the old `System.Web.dll` loaded, so the server is
patched on disk and vulnerable in memory until the worker recycles. Microsoft's guidance
says restart; that is the step people skip.

Windows Server 2012 and 2012 R2 have no fix listed against the CVE at all, per the
patch-tracking table in `offseq/nemesiis-check`. Those hosts need to leave
internet-facing service; a WAF rule is not a substitute for a build.

If you want tooling rather than hand-written rules, [offseq/nemesiis-check](https://github.com/offseq/nemesiis-check)
does the host patch check, the external ASP.NET exposure scan, and the log hunt including
HTTPERR, and ships the Sentinel/Splunk queries for the signals above.

The lesson I keep coming back to is not the AI part, or the gadget chain. It is that a
WAF rule written against one known payload tells you almost nothing about whether your
estate would have caught the research phase, which is the phase you get for free when
someone else is doing the work.
