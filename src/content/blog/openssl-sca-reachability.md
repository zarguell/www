---
title: "Your scanner flags OpenSSL. What is actually reachable?"
description: "Auditing psqlODBC's bundled OpenSSL for four CVEs, testing the triage tool against PostgreSQL 18 Windows, and separating file-based findings from callable paths."
pubDate: 2026-12-15
pubTime: "14:35"
tags: ["security", "openssl", "sca", "supply-chain", "cve", "reachability"]
draft: false
image: "/assets/images/post-openssl-sca-triage.jpg"
---

If you run a software composition scanner over a Windows install of psqlODBC, it will point at `libssl-3-x64.dll` and `libcrypto-3-x64.dll` and list OpenSSL CVEs. The scanner is right about what is in the files. It is not answering whether anything in that ODBC driver actually calls the affected code.

I built a small tool to answer that narrower question for four OpenSSL CVEs, ran it over psqlODBC 18.00.0009 for x64 and x86, and then ran the same profiles against the PostgreSQL 18.0 Windows binaries from EDB as an acceptance gate. The tool and reports are public: [openssl-sca-triage](https://github.com/zarguell/openssl-sca-triage), with the full writeup in [docs/psqlodbc-openssl-audit.md](https://github.com/zarguell/openssl-sca-triage/blob/main/docs/psqlodbc-openssl-audit.md).

The short version:

- psqlODBC 18.00.0009 bundles OpenSSL 3.5.10. All four CVEs are fixed in that bundle.
- Independently of the version, `libpq.dll` imports 41 symbols from `libssl` and 59 from `libcrypto`, and none of them are the trigger APIs. `SSL_free` is imported. `SSL_free_buffers` is not.
- PostgreSQL 18.0 from EDB bundles OpenSSL 3.5.3. Three of the four fixes are missing there, but the same consumer-import gates are absent.
- The one CVE that lives inside an OpenSSL primitive, CVE-2026-75803, shows two direct `EVP_Cipher` call sites in `libssl-3-x64.dll`. Both are on legacy record-layer paths that default `libpq` TLS connections do not enter.

## Why this work

The findings are not hard to understand. `libcrypto` exports the CMS family, so a scanner flags it for two CMS CVEs. `libssl` exports `SSL_free_buffers`, so a scanner flags it for that CVE. A version string or an export table is easy to detect and nearly useless for prioritization on its own. A patched build still exports the function. An application that never calls CMS still carries the library.

That gap produces CVE fatigue: a queue where a file that happens to ship old OpenSSL and a path an attacker can actually reach look the same. Reachability is the question that turns the list into a decision:

1. Does the bundled library export the vulnerable API?
2. Does a consumer binary import that exact API?
3. If the bug sits inside an OpenSSL internal call path, where does the library itself call it?
4. Does the bundled version predate the fix for its release branch?

I wanted the answers from the binaries, not from a vendor's version range.

There is also a policy reason these four CVEs are worth the effort. [CISA BOD 26-04](https://www.cisa.gov/news-events/directives/bod-26-04-prioritizing-security-updates-based-risk), published June 10, 2026, directs federal civilian agencies to prioritize security updates on risk timelines informed by Stakeholder-Specific Vulnerability Categorization (SSVC). The directive's remediation table uses exploitation status, asset exposure, exploit automation, and technical impact. CISA publishes KEV status, Automatable, and Technical Impact through its [Vulnrichment Program](https://github.com/cisagov/vulnrichment). I am not a federal agency and the directive does not apply to me, but the model is the right one: a vendor severity label is one input, not the answer.

As checked on 2026-12-15 in `cisagov/vulnrichment`, all four CVEs have high-impact CISA ADP signals, including three that OpenSSL's CNA rates Low or Moderate:

| CVE | OpenSSL CNA | CISA ADP CVSS 3.1 | Exploitation | Automatable | Technical Impact |
|---|---|---:|---|---|---|
| [CVE-2024-4741](https://openssl-library.org/news/secadv/20240528.txt) | Low | 9.8 | none | yes | total |
| [CVE-2025-9230](https://openssl-library.org/news/secadv/20250930.txt) | Moderate | 9.8 | none | yes | total |
| [CVE-2025-15467](https://openssl-library.org/news/secadv/20260127.txt) | High | 8.8 | poc | yes | total |
| [CVE-2026-75803](https://openssl-library.org/news/secadv/20260825.txt) | Low | 9.1 | none | yes | total |

The two producers disagree, and both records are in the same CVE entry. OpenSSL's severity comes from its security policy and is the rating in each advisory. CISA's ADP container carries its own CVSS base score and SSVC values. For CVE-2025-15467, Red Hat also publishes an ADP CVSS of 9.8 while CISA publishes 8.8. None of the four was in the KEV catalog as of December 15, 2026. The point is not that the CVSS numbers are right or wrong. It is that a scanner showing "Low" from the vendor advisory can sit next to `Automatable: yes` and `Technical Impact: total` in the same record, and reachability is what tells you whether either applies to your deployment.

## What the binaries show

The tool parses PE headers directly, so it sees exports and imports without `dumpbin` or `pefile`. For psqlODBC 18.00.0009 x64, the dependency chain is:

```
podbc35w.dll / podbc30a.dll  ->  libpq.dll
libpq.dll                    ->  libssl-3-x64.dll, libcrypto-3-x64.dll
libssl-3-x64.dll             ->  libcrypto-3-x64.dll
```

The ODBC drivers link `libpq` only. `libpq` is where TLS lives. Its import table is small enough to read: 41 symbols from `libssl` and 59 from `libcrypto`, with zero `CMS_*` entries and no `SSL_free_buffers`. It does import `SSL_free`. Exact symbol matching matters here; a prefix check would turn `SSL_free` into a false positive for CVE-2024-4741.

The published reports are [psqlODBC 18.00.0009 x64](https://github.com/zarguell/openssl-sca-triage/blob/main/reports/psqlodbc-18.00.0009-x64.md), [x86](https://github.com/zarguell/openssl-sca-triage/blob/main/reports/psqlodbc-18.00.0009-x86.md), and [PostgreSQL 18.0 Windows x64](https://github.com/zarguell/openssl-sca-triage/blob/main/reports/postgresql-18.0-windows-x64.md). The historical psqlODBC x64 releases in the audit (17.00.0005 with OpenSSL 3.3.3, 17.00.0007 with 3.3.5, 18.00.0002 with 3.5.7) show the same import gate: the trigger APIs are exported by `libssl`/`libcrypto` and imported by no consumer.

CVE-2026-75803 needs a different check. `EVP_Cipher` is the API that could finalize a ChaCha20-Poly1305 or AES-OCB decryption with an empty ciphertext without checking the tag. `libssl` imports `EVP_Cipher` from `libcrypto`. Resolving the IAT slot to its jump thunk and scanning `objdump -d` finds exactly two direct calls: `tls1_cipher()` under `ssl/record/methods/tls1_meth.c:433` and `ssl3_cipher()` under `ssl3_meth.c:180`. On x64 those are `0x1800a80f0` and `0x1800aa8d0`; on x86, `0x1009850a` and `0x1009a79d`.

Both call sites are in legacy branches. In OpenSSL 3.x, built-in TLS ciphers are provider ciphers, and `tls1_cipher()` takes the `provided` path (`EVP_CIPHER_get0_provider(enc) != NULL`) with `EVP_CipherUpdate` and provider TLS parameters. The `EVP_Cipher` call is in the `else /* Legacy cipher */` branch, reachable only when an ENGINE supplies a legacy `EVP_CIPHER`. `libpq` only touches an ENGINE if someone configures `sslkey` with the `engine:key` syntax; it does not load one by default. `ssl3_cipher()` is the SSLv3 record method, and `libpq` sets `SSL_OP_NO_SSLv2 | SSL_OP_NO_SSLv3` with a default minimum of TLSv1.2.

`LIBSSL_INTERNAL_CALLSITES=2` is the tool's evidence label for that count. It does not say "vulnerable." It says there are two direct calls in the library, and the source and configuration analysis decide what that means for `libpq`.

## The PostgreSQL 18 acceptance gate

I ran the same four profiles against the EDB PostgreSQL 18.0 Windows x64 bundle as a check that the tool was not just tuned to psqlODBC. That bundle ships OpenSSL 3.5.3. The 3.5 branch fixes are 3.5.0 for CVE-2024-4741, 3.5.4 for CVE-2025-9230, 3.5.5 for CVE-2025-15467, and 3.5.8 for CVE-2026-75803. So three of the four fixes are missing, and the source tags confirm the pre-fix code in `crypto/cms/cms_pwri.c` and `crypto/evp/evp_lib.c`.

The import gate still holds. No binary in the 67-file `pgsql/bin/` directory imports a `CMS_*` symbol or contains a `CMS_` string literal. `postgres.exe` and `libpq.dll` link `libssl`/`libcrypto`, and `libpq` imports 41 symbols from `libssl` and 58 from `libcrypto`, with no trigger APIs. `libssl-3-x64.dll` has the same two `EVP_Cipher` call sites (`0x1800aa436`, `0x1800acc70`). The tool gives the same verdicts on a different product.

## The tool and its limits

[openssl-sca-triage](https://github.com/zarguell/openssl-sca-triage) is stdlib-only Python 3. Point it at a directory of binaries and it reads PE headers, finds the `OpenSSL x.y.z <date>` string, compares the version against the branch-specific fix in the profile, resolves imports and exports, runs the `objdump` thunk xref count when asked, and checks consumer string tables for trigger API names. `OPENSSL_SCA_PSQLODBC_X64`, `OPENSSL_SCA_PSQLODBC_X86`, and `OPENSSL_SCA_PG18` point the integration tests at extracted artifacts; the [fixtures README](https://github.com/zarguell/openssl-sca-triage/blob/main/fixtures/README.md) lists the official download URLs, SHA-256 hashes, and extraction layout. Nothing from the vendor packages is committed.

I am treating the output as evidence, not proof. The limits are real:

- PE is the primary path. ELF and Mach-O support is dynamic-symbol presence only. Call-site xrefs are direct PE `call <thunk>` counts from disassembly, not a full reachability proof.
- "No consumer imports the trigger API" means no non-OpenSSL binary in the scanned directory imports it in its static import table. It does not cover obfuscated dynamic lookup beyond the literal-string check, static linking, custom OpenSSL providers or ENGINE modules outside the scan set, vendor patches that keep the upstream version string, or binaries you did not scan.
- `GetProcAddress` imported plus a literal API name is a signal to inspect. Neither its presence nor the absence of a literal name is proof by itself.
- The four profiles cover these CVEs. Version comparison assumes the branch map in the profile, and an untracked branch renders as `not tracked`, not as a guessed fix.

The useful part for me is not the four verdicts. It is that the same check runs in seconds on a fresh clone, with synthetic PE tests that exercise the parser and verdict logic and optional integration tests against the real DLLs. The next time a scanner flags an OpenSSL file in something I ship, I can point this at it and get the import gate, the branch fix, and the call-site count instead of a version match.
