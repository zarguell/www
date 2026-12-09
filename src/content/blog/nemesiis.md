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

## "My app is ASP.NET Core, so I'm fine" — mostly true, and not enough

The bug lives in `System.Web.dll`, in the ASP.NET Framework page-compilation pipeline.
ASP.NET Core never loads that assembly and Microsoft scopes .NET 5+ out of the CVE, so a
Core app cannot be exploited through its own pipeline. Windows ships .NET Framework with
the OS, but ASP.NET on IIS is an optional role service; without it, nothing maps `*.aspx`
and there is no compilation to poison.

The catch is that the handler mapping is machine-level in `applicationHost.config`, and it
is inherited by every site. Enable the ASP.NET role service once — for Exchange, an old
app, a hosting panel — and `*.aspx` routes to the Framework pipeline server-wide. The
exploit does not need a page in your webroot; it traverses to `WinSxS` by absolute path. A
Core app pool is *supposed* to be No Managed Code, which fails closed, but that protects
that pool and nothing else on the box.

So the question is per host, not per app. Two commands answer it on Windows Server
(`Web-ASP-NET45`; the desktop equivalent is the `IIS-ASPNET45` optional feature):

```powershell
Get-WindowsFeature Web-ASP-Net45 | Select-Object Name, InstallState
Import-Module WebAdministration
Get-IISAppPool | Select-Object Name, ManagedRuntimeVersion
```

`ManagedRuntimeVersion` is `v4.0` for anything running ASP.NET Framework and empty for a
pool with No Managed Code.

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

## 4688 is the bottom line

ASP.NET compiles pages out of process. The first request for a page that is not already
compiled in the current app pool starts a compiler as a child of the worker, and for this
exploit it is `vbc.exe`, because the `WinSxS` page has no `Language` directive. That is a
process creation, and event 4688 records exactly the three things you need: who asked, what
started, and with what arguments.

```text
Event ID: 4688   Task Category: Process Creation   Keywords: Audit Success

Creator Subject:
  Account Name:      IIS APPPOOL\DefaultAppPool
  Logon ID:          0x3E7

Process Information:
  New Process ID:    0x2a1c
  New Process Name:  C:\Windows\Microsoft.NET\Framework64\v4.0.30319\vbc.exe
  Creator Process ID: 0x1f30
  Creator Process Name: C:\Windows\System32\inetsrv\w3wp.exe
  Process Command Line:
    ...\vbc.exe /noconfig /fullpaths @...\Temporary ASP.NET Files\root\...\abc.cmdline
```

Three facts, and they are the whole incident. The creator is the worker, so the request
that caused this is in the IIS log. The new process is a compiler, not a shell. The command
line points at a `.cmdline` file, and that file is the actual evidence: it names the source
being compiled, and here that source is the `WinSxS` page.

The `.cmdline` file, the generated `.vb`, and the output `.dll` all sit in the same folder,
so one 4688 leads you to the whole compilation. The server never unloads the assembly and
IIS holds a lock on it until the worker exits, so the artifact outlives any log cleanup.

**The command line is the part that is usually missing.** It stays blank unless two
policies are set: `Audit Process Creation` under Detailed Tracking, and `Include command
line in process creation events` under Administrative Templates → System → Audit Process
Creation. Neither is configured by default, so a stock server logs the event with the field
missing and the useful detail gone. CIS turns both on (17.3.2 and 18.9.3.1). Sysmon Event
ID 1 carries the same command line without the GPO.

**A compile is not a verdict.** Every first request after a deploy compiles a page, and the
event looks the same. The difference is the target: a deploy compiles your application's
pages, this compiles a `WinSxS` page from a path full of `...` segments. Join the 4688 to
the IIS log on timestamp and read the source path.

**The payload does not run in the compiler.** Injected VB goes into the generated page
assembly, which `w3wp.exe` loads and instantiates. `Shared Sub New` is a type initializer,
so it runs once per AppDomain in the worker: `vbc.exe` never spawns a shell, and repeats of
the same request reuse the cached assembly without recompiling. Post-exploitation shows up
as `w3wp.exe` → `cmd.exe` or `powershell.exe`, not as anything under `vbc.exe`.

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
