// @ts-nocheck
(() => {
'use strict';

const D = window.CIS_STIG_DATA;
const CIS = D.cis, STIG = D.stig, EDGES = D.edges, STATS = D.stats;
const CIS_BY = new Map(CIS.map(x => [x.id, x]));
const STIG_BY = new Map(STIG.map(x => [x.stig_id, x]));
const EDGE_BY = new Map(EDGES.map(e => [e.cis + '|' + e.stig, e]));
const BY_CIS = new Map(), BY_STIG = new Map();
for (const e of EDGES) {
  if (!BY_CIS.has(e.cis)) BY_CIS.set(e.cis, []);
  if (!BY_STIG.has(e.stig)) BY_STIG.set(e.stig, []);
  BY_CIS.get(e.cis).push(e);
  BY_STIG.get(e.stig).push(e);
}

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const pct = (a, b) => b ? Math.round(100 * a / b) : 0;
const ni = n => n.toLocaleString('en-US');

const REL_LABEL = {
  eq: 'equivalent',
  cis_br: 'CIS broader',
  stig_br: 'STIG broader',
  partial: 'partial overlap',
  alt: 'alternative mechanism',
  conflict: 'conflict',
  unique: 'no counterpart'
};
const COV_LABEL = { full: 'full counterpart', partial: 'partial overlap', none: 'no counterpart' };
const SEV_ORDER = { high: 0, medium: 1, low: 2 };
const LEVEL_ORDER = { 'Level 1 - Server': 0, 'Level 1 - Workstation': 1, 'Level 2 - Server': 2, 'Level 2 - Workstation': 3 };

const state = {
  tab: 'overview',
  explore: { q: '', source: 'both', coverage: 'all', group: 'all', sev: 'all' },
  sel: { source: 'cis', id: '6.3.3.10' },
  compare: { cis: '5.3.2.2.2', stig: 'RHEL-10-600220' },
  answers: {},
  cell: null,
};

function badgeCoverage(cov, text) {
  if (!cov || cov === 'none') return `<span class="badge none">${esc(text || 'no counterpart')}</span>`;
  if (cov === 'partial') return `<span class="badge partial">${esc(text || 'partial')}</span>`;
  return `<span class="badge full">${esc(text || 'full')}</span>`;
}
function badgeSev(sev) {
  return `<span class="badge ${sev}">${esc(sev === 'high' ? 'CAT I' : sev === 'medium' ? 'CAT II' : 'CAT III')}</span>`;
}
function badgeRel(rel) {
  return `<span class="badge rel ${rel}">${esc(REL_LABEL[rel] || rel)}</span>`;
}
function levelBadges(levels) {
  return levels.map(l => {
    const n = l.includes('Level 1') ? 'L1' : 'L2';
    const s = l.includes('Workstation') ? 'W' : 'S';
    return `<span class="badge">${n}·${s}</span>`;
  }).join('');
}
function sourceChip(src) {
  return `<span class="badge ${src === 'cis' ? 'rel cis_br' : 'rel stig_br'}">${src === 'cis' ? 'CIS' : 'STIG'}</span>`;
}
function countBy(arr, f) {
  const m = new Map();
  for (const x of arr) m.set(f(x), (m.get(f(x)) || 0) + 1);
  return m;
}

function artifacts(text) {
  const out = new Set();
  const add = (v) => { if (v && out.size < 18) out.add(v); };
  for (const m of String(text).matchAll(/\b(?:net|kernel|fs|vm|dev|user|sunrpc|crypto)\.[a-z0-9_.-]{2,}/gi)) add(m[0]);
  for (const m of String(text).matchAll(/(?<![A-Za-z0-9_/])\/(?:etc|var|usr|boot|home|tmp|opt|root|dev|proc|sys)\/[A-Za-z0-9_.*/@-]{2,}/g)) add(m[0].replace(/[.,;:)]+$/, ''));
  for (const m of String(text).matchAll(/\b(pam_[a-z0-9_]+)\b/gi)) add(m[1]);
  for (const m of String(text).matchAll(/\b([a-z0-9@_.+-]{2,})\.(?:service|socket)\b/gi)) add(m[1]);
  for (const m of String(text).matchAll(/\b(?:execve|setxattr|fsetxattr|lsetxattr|removexattr|fremovexattr|lremovexattr|umount2?|chmod|fchmod|fchmodat|fchmodat2|chown|fchown|lchown|fchownat|rename|renameat2?|unlink|unlinkat|rmdir|init_module|finit_module|delete_module|query_module|truncate|ftruncate|creat|openat?|open_by_handle_at|mount)\b/g)) add(m[0]);
  for (const m of String(text).matchAll(/-k\s+([a-z0-9_-]+)/gi)) add('-k ' + m[1]);
  for (const m of String(text).matchAll(/\b([A-Za-z][A-Za-z0-9_]*)\s*=\s*([A-Za-z0-9_./:-]+)/g)) {
    if (/^(PASS_|UMASK|minlen|maxrepeat|maxsequence|difok|deny|unlock_time|space_left|admin_space_left|max_log_file|FirewallBackend|ClientAlive|PermitRootLogin|MaxAuthTries|Ciphers|MACs|KexAlgorithms)$/i.test(m[1])) add(m[1] + '=' + m[2]);
  }
  return [...out].slice(0, 14);
}

/* ---------------------------------------------------------------- Overview */
function renderOverview() {
  const c = STATS.coverage.cis, s = STATS.coverage.stig;
  const maxCell = Math.max(...STATS.matrix.flatMap(r => Object.values(r.cells)), 1);
  const findings = [
    ['Crypto', 'The STIG mandates FIPS; CIS does not.', 'CIS starts at “policy is not LEGACY” and separately trims SHA1 and CBC. The STIG requires the FIPS 140-3 policy and DoW-approved SSH algorithms. A CIS-only build can pass every CIS crypto check without enabling FIPS.', '#compare/1.6.1/RHEL-10-300010'],
    ['Passwords', 'The STIG is stricter on the numbers.', 'STIG: 15-character minimum, 180-day maximum age, 3-attempt lockout, 077 umask, 35-day inactive lock. CIS: 14 characters, 365 days, 5 attempts, 027 umask, 45 days. STIG values satisfy the CIS checks; the reverse is not true.', '#compare/5.3.2.2.2/RHEL-10-600220'],
    ['Audit', 'Same events, different granularity.', 'CIS groups audit coverage into event classes; the STIG enumerates individual commands and syscalls. The STIG has 129 rules with no CIS counterpart, most of them audit rules for specific commands such as chage, crontab, gpasswd, passwd and useradd.', '#compare/6.3.3.30/RHEL-10-500600'],
    ['Identity', 'Smart cards and PKI are STIG-only.', 'The STIG requires pcsc-lite, pcscd, opensc, a CAC driver, certificate-based authentication, status checking, path validation and identity mapping. CIS has no smart-card or PKI baseline.', '#explorer/stig/RHEL-10-701220'],
    ['Package hygiene', 'CIS removes more services.', 'CIS tells you to remove avahi, cockpit, dnsmasq, rpcbind, rsync, Samba, SNMP, web servers, web proxies, IMAP/POP and X. The STIG does not name most of those. If you only run the STIG, that surface remains your policy call.', '#explorer/cis/2.1.13'],
    ['GUI', 'The documents pull in opposite directions.', 'The STIG removes the gdm package on every system. CIS hardens GDM with banner, user-list, screen-lock, automount and autorun controls. On a graphical workstation you cannot satisfy both literally; you need a documented exception or a headless build.', '#compare/1.8.1/RHEL-10-200080'],
  ];

  $('#view-overview').innerHTML = `
    <div class="hero">
      <div class="hero-main">
        <div class="eyebrow">Control-by-control crosswalk</div>
        <h2 class="hero-title">CIS and the DISA STIG are not two sizes of the same baseline.</h2>
        <p>Both harden RHEL 10, but they optimize for different things. CIS is a broad operational baseline with levels for commercial adoption. The STIG is a DoD authorization baseline with mandatory cryptography, identity infrastructure, and a much deeper audit trail. This crosswalk maps every control in both documents and shows where the differences change a design decision.</p>
        <div class="hero-stats">
          <div class="stat"><div class="n">${ni(STATS.counts.cis)}</div><div class="l">CIS controls</div></div>
          <div class="stat"><div class="n">${ni(STATS.counts.stig)}</div><div class="l">STIG rules</div></div>
          <div class="stat"><div class="n">${ni(STATS.counts.edges)}</div><div class="l">mapped relationships</div></div>
          <div class="stat"><div class="n">${STATS.high.full}/${STATS.high.total}</div><div class="l">CAT I fully covered by CIS</div></div>
        </div>
      </div>
      <div class="hero-side">
        <div class="callout alert">
          <div class="eyebrow">The headline gap</div>
          <div class="big">${STATS.high.full} of ${STATS.high.total}</div>
          <h3>CAT I rules are fully mirrored by CIS</h3>
          <p>${STATS.high.partial} are partial and ${STATS.high.none} have no CIS counterpart. The gaps cluster in FIPS/crypto policy, at-rest encryption, SSH rekeying, vendor support, and boot-time protections. For a DoD ATO, CIS alone is not a substitute.</p>
        </div>
        <div class="callout">
          <div class="eyebrow">The reverse gap</div>
          <div class="big">${STATS.counts.cis_unique}</div>
          <h3>CIS controls the STIG does not state</h3>
          <p>Service removal, package hygiene, password history, journald specifics, and file-permission checks that the STIG leaves to policy or to other controls. A STIG-only build can be compliant and still carry surface CIS would have removed.</p>
        </div>
      </div>
    </div>

    <div class="grid-2" style="margin-bottom:18px">
      <div class="panel">
        <div class="panel-head"><h2>Coverage of each document</h2><p>Does the other document fully state the requirement?</p></div>
        <div class="cov-row">
          <div class="cov-label"><span>CIS controls covered by a STIG rule</span><b>${c.full} full · ${c.partial} partial · ${c.none} none</b></div>
          <div class="stacked" aria-label="CIS coverage">
            <span class="full" style="width:${pct(c.full, c.total)}%"></span>
            <span class="partial" style="width:${pct(c.partial, c.total)}%"></span>
            <span class="none" style="width:${pct(c.none, c.total)}%"></span>
          </div>
        </div>
        <div class="cov-row">
          <div class="cov-label"><span>STIG rules covered by a CIS control</span><b>${s.full} full · ${s.partial} partial · ${s.none} none</b></div>
          <div class="stacked" aria-label="STIG coverage">
            <span class="full" style="width:${pct(s.full, s.total)}%"></span>
            <span class="partial" style="width:${pct(s.partial, s.total)}%"></span>
            <span class="none" style="width:${pct(s.none, s.total)}%"></span>
          </div>
        </div>
        <div class="legend-row">
          <span><span class="dot full"></span>full</span>
          <span><span class="dot partial"></span>partial</span>
          <span><span class="dot none"></span>none</span>
        </div>
        <p class="fine" style="margin-top:12px">“Full” means the other document states the same requirement with the same scope and at least the same strength. It does not mean the checks are textually identical. See Method for the relation definitions.</p>
      </div>
      <div class="panel">
        <div class="panel-head"><h2>Where the mass sits</h2><p>Rules and controls by family, with the share that has no counterpart.</p></div>
        <h4 style="margin:2px 0 5px">CIS sections</h4>
        <div class="table-wrap">
          <table class="matrix" aria-label="CIS coverage by section">
            <thead><tr><th style="text-align:left">Section</th><th><span>controls</span></th><th><span>full</span></th><th><span>partial</span></th><th><span>none</span></th></tr></thead>
            <tbody>
              ${STATS.cis_sections.map(r => `<tr><th>${esc(r.id)} ${esc(r.name)}</th><td>${r.total}</td><td>${r.full}</td><td>${r.partial}</td><td>${r.none}</td></tr>`).join('')}
            </tbody>
          </table>
        </div>
        <h4 style="margin:14px 0 5px">STIG families</h4>
        <div class="table-wrap">
          <table class="matrix" aria-label="STIG coverage by family">
            <thead><tr><th style="text-align:left">Family</th><th><span>rules</span></th><th><span>full</span></th><th><span>partial</span></th><th><span>none</span></th></tr></thead>
            <tbody>
              ${STATS.stig_families.map(r => `<tr><th>${esc(r.id)} ${esc(r.name)}</th><td>${r.total}</td><td>${r.full}</td><td>${r.partial}</td><td>${r.none}</td></tr>`).join('')}
            </tbody>
          </table>
        </div>
      </div>
    </div>

    <div class="panel" style="margin-bottom:18px">
      <div class="panel-head">
        <h2>Crosswalk density</h2>
        <p>CIS section × STIG family. Click a cell to read the mapped pairs.</p>
      </div>
      <div class="table-wrap">
        <table class="matrix" aria-label="Crosswalk density heatmap">
          <thead><tr><th></th>${STATS.stig_families.map(f => `<th><span>${esc(f.id)} ${esc(f.name)}</span></th>`).join('')}<th><span>mapped</span></th></tr></thead>
          <tbody>
            ${STATS.matrix.map(row => {
              const total = Object.values(row.cells).reduce((a, b) => a + b, 0);
              return `<tr><th>${esc(row.section)} ${esc(row.name)}</th>${STATS.stig_families.map(f => {
                const n = row.cells[f.id] || 0;
                if (!n) return `<td class="zero">0</td>`;
                const k = 0.18 + 0.82 * (n / maxCell);
                return `<td data-cell="${esc(row.section)}|${esc(f.id)}" title="${esc(row.name)} × ${esc(f.name)}: ${n} mapped pair(s)" style="background:color-mix(in srgb, var(--accent) ${Math.round(k * 100)}%, transparent);color:${k > .62 ? '#fff' : 'var(--fg)'}">${n}</td>`;
              }).join('')}<td style="color:var(--muted)">${total}</td></tr>`;
            }).join('')}
          </tbody>
          <tfoot><tr><th>Rules in family</th>${STATS.stig_families.map(f => `<td>${f.total}</td>`).join('')}<td>${STATS.counts.stig}</td></tr></tfoot>
        </table>
      </div>
      <p class="fine">Cells are mapped pairs. Each row's final column is the mapped-pair count for that CIS section. The footer is the number of STIG rules in each family, not the number of mapped pairs. A control can map to more than one counterpart.</p>
    </div>

    <div class="panel">
      <div class="panel-head"><h2>Six differences that change decisions</h2><p>Open the pair to see the requirement text and the rationale.</p></div>
      <div class="findings">
        ${findings.map(([tag, title, body, href]) => `<div class="finding"><div class="tag">${esc(tag)}</div><h4>${esc(title)}</h4><p>${esc(body)}</p><a href="${href}">Inspect the pair →</a></div>`).join('')}
      </div>
    </div>`;

  $$('#view-overview td[data-cell]').forEach(td => td.addEventListener('click', () => {
    const [section, family] = td.dataset.cell.split('|');
    showCell(section, family);
  }));
}

function showCell(section, family) {
  const sec = STATS.cis_sections.find(x => x.id === section);
  const fam = STATS.stig_families.find(x => x.id === family);
  const pairs = EDGES.filter(e => CIS_BY.get(e.cis)?.section === section && STIG_BY.get(e.stig)?.family === family);
  $('#cell-title').textContent = `${sec ? sec.id + ' ' + sec.name : section} × ${fam ? fam.id + ' ' + fam.name : family} — ${pairs.length} pair${pairs.length === 1 ? '' : 's'}`;
  $('#cell-body').innerHTML = pairs.length ? pairs.map(e => {
    const c = CIS_BY.get(e.cis), s = STIG_BY.get(e.stig);
    return `<div class="map-item">
      <div class="map-top"><span class="map-id">${esc(c.id)} ↔ ${esc(s.stig_id)}</span>${badgeRel(e.relation)}</div>
      <div class="map-title">${esc(c.title)}</div>
      <div class="map-title" style="font-weight:500;color:var(--muted)">${esc(s.title)}</div>
      <div class="map-note">${esc(e.note)}</div>
      <div class="map-links"><a href="#compare/${encodeURIComponent(e.cis)}/${encodeURIComponent(e.stig)}">Open comparison →</a></div>
    </div>`;
  }).join('') : '<p class="fine">No mapped pairs in this cell.</p>';
  const dlg = $('#cell-dialog');
  if (typeof dlg.showModal === 'function') dlg.showModal(); else dlg.setAttribute('open', '');
}

/* ---------------------------------------------------------------- Explorer */
let ALL_ITEMS = [];
function buildItems() {
  ALL_ITEMS = [
    ...CIS.map(c => ({
      source: 'cis', id: c.id, title: c.title, coverage: c.coverage,
      group: c.section, groupName: c.section_name,
      sev: c.levels.some(l => l.includes('Level 1')) ? 'Level 1' : 'Level 2',
      hay: [c.id, c.title, c.section_name, ...(c.ccis || []), c.description, c.audit].join(' ').toLowerCase(),
    })),
    ...STIG.map(s => ({
      source: 'stig', id: s.stig_id, title: s.title, coverage: s.coverage,
      group: s.family, groupName: s.family_name,
      sev: s.severity,
      hay: [s.stig_id, s.vuln_id, s.title, s.family_name, ...(s.ccis || []), s.description, s.check].join(' ').toLowerCase(),
    })),
  ];
}
function groupOptions() {
  const src = state.explore.source;
  const opts = [['all', 'All sections and families']];
  if (src === 'cis' || src === 'both') for (const s of STATS.cis_sections) opts.push([`cis:${s.id}`, `CIS ${s.id} ${s.name}`]);
  if (src === 'stig' || src === 'both') for (const f of STATS.stig_families) opts.push([`stig:${f.id}`, `STIG ${f.id} ${f.name}`]);
  return opts;
}
function refreshSevSelect() {
  const src = state.explore.source;
  const opts = [['all', 'All severities / levels']];
  if (src === 'stig' || src === 'both') opts.push(['high', 'CAT I (high)'], ['medium', 'CAT II (medium)'], ['low', 'CAT III (low)']);
  if (src === 'cis' || src === 'both') opts.push(['Level 1', 'CIS Level 1'], ['Level 2', 'CIS Level 2']);
  const sel = $('#f-sev');
  const cur = state.explore.sev;
  sel.innerHTML = opts.map(([v, l]) => `<option value="${esc(v)}">${esc(l)}</option>`).join('');
  sel.value = [...sel.options].some(o => o.value === cur) ? cur : 'all';
  state.explore.sev = sel.value;
}

function refreshGroupSelect() {
  const sel = $('#f-group');
  const cur = state.explore.group;
  sel.innerHTML = groupOptions().map(([v, l]) => `<option value="${esc(v)}">${esc(l)}</option>`).join('');
  sel.value = [...sel.options].some(o => o.value === cur) ? cur : 'all';
  state.explore.group = sel.value;
}

function filteredItems() {
  const f = state.explore;
  const q = f.q.trim().toLowerCase();
  return ALL_ITEMS.filter(x => {
    if (f.source !== 'both' && x.source !== f.source) return false;
    if (f.coverage !== 'all' && x.coverage !== f.coverage) return false;
    if (f.group !== 'all') {
      const [src, g] = f.group.split(':');
      if (x.source !== src || x.group !== g) return false;
    }
    if (f.sev !== 'all') {
      if (x.source === 'cis' && x.sev !== f.sev) return false;
      if (x.source === 'stig' && x.sev !== f.sev) return false;
    }
    if (q && !x.hay.includes(q)) return false;
    return true;
  }).sort((a, b) => {
    if (a.source !== b.source) return a.source === 'cis' ? -1 : 1;
    if (a.source === 'cis') {
      const ac = a.id.split('.').map(Number), bc = b.id.split('.').map(Number);
      for (let i = 0; i < Math.max(ac.length, bc.length); i++) {
        if ((ac[i] || 0) !== (bc[i] || 0)) return (ac[i] || 0) - (bc[i] || 0);
      }
      return 0;
    }
    return a.id.localeCompare(b.id);
  });
}

function renderExplorerList() {
  const items = filteredItems();
  $('#explorer-count').textContent = `${items.length} shown`;
  const list = $('#control-list');
  if (!items.length) { list.innerHTML = '<div class="empty-state"><h3>No matches</h3><p>Clear a filter or search for a CCI, path or sysctl key.</p></div>'; return; }
  list.innerHTML = items.map(x => {
    const active = state.sel.source === x.source && state.sel.id === x.id;
    return `<button type="button" class="row ${active ? 'active' : ''}" data-source="${x.source}" data-id="${esc(x.id)}" role="option" aria-selected="${active}">
      <span><span class="src">${x.source === 'cis' ? 'CIS' : 'STIG'}</span><br><span class="id">${esc(x.id)}</span></span>
      <span class="title">${esc(x.title)}</span>
      <span class="meta"><span class="dot ${x.coverage}"></span><span class="group">${esc(x.groupName)}</span></span>
    </button>`;
  }).join('');
  $$('#control-list .row').forEach(b => b.addEventListener('click', () => {
    location.hash = `explorer/${b.dataset.source}/${encodeURIComponent(b.dataset.id)}`;
  }));
}

function renderExplorer() {
  refreshGroupSelect();
  refreshSevSelect();
  renderExplorerList();
  renderDetail(state.sel.source, state.sel.id);
}

function controlOf(source, id) {
  return source === 'cis' ? CIS_BY.get(id) : STIG_BY.get(id);
}
function coverageLine(source, c) {
  if (c.coverage === 'none') return 'No counterpart in the other document.';
  const rels = (source === 'cis' ? BY_CIS.get(c.id) : BY_STIG.get(c.stig_id)) || [];
  const counts = countBy(rels, e => e.relation);
  return `${rels.length} mapped counterpart${rels.length === 1 ? '' : 's'} · ${[...counts].map(([r, n]) => `${n} ${REL_LABEL[r]}`).join(', ')}.`;
}
function renderDetail(source, id) {
  const c = controlOf(source, id);
  const box = $('#control-detail');
  if (!c) { box.innerHTML = '<div class="empty-state"><h3>Select a control</h3><p>The list on the left covers every control in both documents.</p></div>'; return; }
  const isCis = source === 'cis';
  const rels = (isCis ? BY_CIS.get(id) : BY_STIG.get(id)) || [];
  const title = c.title;
  const meta = isCis ? c.levels.join(' · ') : `${c.family_name} · ${c.severity === 'high' ? 'CAT I' : c.severity === 'medium' ? 'CAT II' : 'CAT III'}`;
  const refs = [];
  if (c.ccis?.length) refs.push(`CCI: ${c.ccis.join(', ')}`);
  if (c.nist_800_53?.length) refs.push(`800-53: ${c.nist_800_53.slice(0, 8).join(', ')}${c.nist_800_53.length > 8 ? '…' : ''}`);
  const textSections = isCis
    ? [['Description', c.description], ['Rationale', c.rationale], ['Audit', c.audit], ['Remediation', c.remediation]]
    : [['Description', c.description], ['Check', c.check], ['Fix', c.fix]];
  const extra = isCis && c.legacy_stig_refs?.length
    ? `<details class="text"><summary>Legacy STIG references (CIS appendix)</summary><pre>${esc(c.legacy_stig_refs.map(r => `${r.stig_id} (${r.cat})`).join('\n'))}</pre></details>`
    : '';

  box.innerHTML = `
    <div class="detail-head">
      <div class="detail-kicker">${sourceChip(source)}<span class="id" style="font-family:var(--mono);font-size:11px">${esc(isCis ? c.id : c.stig_id)}${!isCis ? ' · ' + esc(c.vuln_id) : ''}</span></div>
      <h2>${esc(title)}</h2>
      <div class="sub">${esc(meta)}</div>
      <div class="badges">
        ${badgeCoverage(c.coverage)}
        ${isCis ? levelBadges(c.levels) + `<span class="badge">${esc(c.assessment)}</span>` : badgeSev(c.severity)}
      </div>
    </div>
    <div class="mapping-box">
      <h4>Disposition</h4>
      <p class="fine" style="font-size:12.5px;color:var(--fg-soft);margin:0 0 8px">${esc(coverageLine(source, c))}</p>
      ${rels.length ? rels.map(e => {
        const otherSource = isCis ? 'stig' : 'cis';
        const otherId = isCis ? e.stig : e.cis;
        const other = otherSource === 'stig' ? STIG_BY.get(otherId) : CIS_BY.get(otherId);
        return `<div class="map-item">
          <div class="map-top"><span class="map-id">${esc(otherSource === 'stig' ? otherId : otherId)}</span>${badgeRel(e.relation)}</div>
          <div class="map-title">${esc(other.title)}</div>
          <div class="map-note">${esc(e.note)}</div>
          <div class="map-links">
            <a href="#explorer/${otherSource}/${encodeURIComponent(otherId)}">Open ${otherSource === 'stig' ? 'STIG rule' : 'CIS control'} →</a>
            <a href="#compare/${encodeURIComponent(isCis ? c.id : e.cis)}/${encodeURIComponent(isCis ? otherId : c.stig_id)}">Compare →</a>
          </div>
        </div>`;
      }).join('') : `<div class="map-item"><div class="map-note">${esc(c.unique_note || 'No counterpart in the other document.')}</div></div>`}
    </div>
    ${refs.length ? `<div class="badges" style="margin:2px 0 8px">${refs.map(r => `<span class="badge">${esc(r)}</span>`).join('')}</div>` : ''}
    ${textSections.map(([h, t], i) => t ? `<details class="text" ${i === 0 ? 'open' : ''}><summary>${h}</summary><pre>${esc(t)}</pre></details>` : '').join('')}
    ${extra}
  `;
}

/* ---------------------------------------------------------------- Compare */
function fillCompareSelects() {
  const cisSel = $('#c-cis'), stigSel = $('#c-stig');
  cisSel.innerHTML = STATS.cis_sections.map(sec => {
    const items = CIS.filter(c => c.section === sec.id);
    return `<optgroup label="${esc(sec.id + ' ' + sec.name)}">${items.map(c => `<option value="${esc(c.id)}">${esc(c.id)} — ${esc(c.title)}</option>`).join('')}</optgroup>`;
  }).join('');
  stigSel.innerHTML = STATS.stig_families.map(f => {
    const items = STIG.filter(s => s.family === f.id);
    return `<optgroup label="${esc(f.id + ' ' + f.name)}">${items.map(s => `<option value="${esc(s.stig_id)}">${esc(s.stig_id)} — ${esc(s.title.slice(0, 95))}</option>`).join('')}</optgroup>`;
  }).join('');
  cisSel.value = state.compare.cis;
  stigSel.value = state.compare.stig;
  cisSel.onchange = () => { state.compare.cis = cisSel.value; location.hash = `compare/${encodeURIComponent(state.compare.cis)}/${encodeURIComponent(state.compare.stig)}`; };
  stigSel.onchange = () => { state.compare.stig = stigSel.value; location.hash = `compare/${encodeURIComponent(state.compare.cis)}/${encodeURIComponent(state.compare.stig)}`; };
}
function renderCompare(cisId, stigId) {
  const c = CIS_BY.get(cisId), s = STIG_BY.get(stigId);
  const box = $('#compare-body');
  if (!c || !s) { box.innerHTML = '<div class="empty-state"><h3>Select one control from each document</h3></div>'; return; }
  state.compare = { cis: cisId, stig: stigId };
  $('#c-cis').value = cisId; $('#c-stig').value = stigId;
  const e = EDGE_BY.get(cisId + '|' + stigId);
  const rel = e ? e.relation : 'unique';
  const ca = artifacts([c.title, c.description, c.audit, c.remediation].join('\n'));
  const sa = artifacts([s.title, s.description, s.check, s.fix].join('\n'));
  const shared = new Set(ca.filter(x => sa.includes(x)));
  const chip = (x, isShared) => `<span class="artifact ${isShared ? 'shared' : ''}">${esc(x)}</span>`;
  const relNote = e ? e.note : `No curated mapping between ${c.id} and ${s.stig_id}. CIS coverage is “${c.coverage}”, STIG coverage is “${s.coverage}”.`;
  const next = EDGES.filter(x => x.cis === cisId);
  const idx = next.findIndex(x => x.stig === stigId);
  box.innerHTML = `
    <div class="compare-grid">
      <div class="compare-card">
        <div class="detail-kicker">${sourceChip('cis')}<span class="id">${esc(c.id)}</span></div>
        <h3>${esc(c.title)}</h3>
        <div class="badges">${levelBadges(c.levels)}<span class="badge">${esc(c.assessment)}</span>${badgeCoverage(c.coverage)}</div>
        <div class="artifacts">${ca.length ? ca.map(x => chip(x, shared.has(x))).join('') : '<span class="fine">No extracted artifacts.</span>'}</div>
        <div class="compare-section"><h4>Requirement</h4><pre>${esc(c.description || '—')}</pre></div>
        <div class="compare-section"><h4>Audit</h4><pre>${esc(c.audit || '—')}</pre></div>
        <div class="compare-section"><h4>Remediation</h4><pre>${esc(c.remediation || '—')}</pre></div>
      </div>
      <div class="compare-mid">
        <div class="eyebrow">Relationship</div>
        ${badgeRel(rel)}
        <p>${esc(relNote)}</p>
        <p><b>CIS coverage:</b> ${esc(COV_LABEL[c.coverage])}<br><b>STIG coverage:</b> ${esc(COV_LABEL[s.coverage])}</p>
        ${shared.size ? `<p><b>Shared artifacts:</b> ${shared.size}</p>` : ''}
        <div class="compare-nav">
          <button class="ghost" type="button" id="cmp-prev" ${idx <= 0 ? 'disabled' : ''}>← Prev</button>
          <button class="ghost" type="button" id="cmp-next" ${idx < 0 || idx >= next.length - 1 ? 'disabled' : ''}>Next →</button>
        </div>
      </div>
      <div class="compare-card">
        <div class="detail-kicker">${sourceChip('stig')}<span class="id">${esc(s.stig_id)}</span></div>
        <h3>${esc(s.title)}</h3>
        <div class="badges">${badgeSev(s.severity)}<span class="badge">${esc(s.vuln_id)}</span>${badgeCoverage(s.coverage)}</div>
        <div class="artifacts">${sa.length ? sa.map(x => chip(x, shared.has(x))).join('') : '<span class="fine">No extracted artifacts.</span>'}</div>
        <div class="compare-section"><h4>Requirement</h4><pre>${esc(s.description || '—')}</pre></div>
        <div class="compare-section"><h4>Check</h4><pre>${esc(s.check || '—')}</pre></div>
        <div class="compare-section"><h4>Fix</h4><pre>${esc(s.fix || '—')}</pre></div>
      </div>
    </div>`;
  if (idx > 0) $('#cmp-prev').onclick = () => { location.hash = `compare/${encodeURIComponent(next[idx - 1].cis)}/${encodeURIComponent(next[idx - 1].stig)}`; };
  if (idx >= 0 && idx < next.length - 1) $('#cmp-next').onclick = () => { location.hash = `compare/${encodeURIComponent(next[idx + 1].cis)}/${encodeURIComponent(next[idx + 1].stig)}`; };
}

/* ---------------------------------------------------------- Questionnaire */
const STRATS = {
  stig: {
    name: 'STIG only',
    short: 'DISA RHEL 10 STIG V1R3',
    why: 'The STIG is written for DoD authorization and is the only one of the two that fully states every CAT I requirement in this comparison.',
    watch: 'It removes GDM on every system, mandates USBGuard, FIPS and smart cards, and leaves 103 CIS controls to your own policy. Expect more exceptions and more operational friction.',
  },
  stig_cis: {
    name: 'STIG + CIS L1',
    short: 'STIG baseline, CIS L1 as supplementary operations',
    why: 'Keeps the STIG as the authorization baseline and uses CIS L1 to close the operational hygiene the STIG does not state.',
    watch: 'You will run overlapping checks and need to deduplicate remediation. CIS L1 adds service removal and logging controls that may conflict with approved operational requirements.',
  },
  cis_l1: {
    name: 'CIS Level 1',
    short: 'CIS RHEL 10 v1.0.1, L1 profile',
    why: 'Broad, automation-friendly baseline sized for commercial adoption. Lower operating cost than the STIG and no DoD-specific identity or crypto mandates.',
    watch: 'Only 10 of 31 CAT I STIG rules are fully mirrored. No FIPS, no at-rest encryption, no smart-card/PKI, no remote audit offload. It is not a DoD ATO baseline.',
  },
  cis_l2: {
    name: 'CIS Level 2',
    short: 'CIS RHEL 10 v1.0.1, L2 profile',
    why: 'Adds the deeper CIS controls — password history, audit depth, additional hardening — while staying inside the CIS model.',
    watch: 'Still no CAT I crypto or identity coverage. 26 of the 86 L2 controls have no STIG counterpart, so it is a different baseline, not a stronger STIG.',
  },
  cis_stig_high: {
    name: 'CIS + STIG CAT I',
    short: 'CIS baseline, all 31 STIG CAT I rules layered on',
    why: 'A commercial baseline with the highest-severity DoD requirements added. Useful when a customer or contract flows down selected CAT I items without requiring a full STIG ATO.',
    watch: 'Leaves 399 CAT II and 5 CAT III STIG rules unaddressed. If the assessor uses the full STIG, this is not enough; if they only test CAT I, it is a defensible middle ground.',
  },
};
const STRAT_KEYS = Object.keys(STRATS);

const QUESTIONS = [
  { id: 'q1', title: 'What drives the requirement?', hint: 'The authority that will ask for evidence.', options: [
    ['dod', 'DoD / DoW authorization', { stig: 6, stig_cis: 5, cis_stig_high: 2 }],
    ['fed', 'Federal civilian / FISMA', { stig: 3, stig_cis: 4, cis_stig_high: 3, cis_l1: 1, cis_l2: 1 }],
    ['commercial', 'Commercial, customer, or contract', { stig_cis: 1, cis_stig_high: 2, cis_l1: 5, cis_l2: 4 }],
    ['none', 'Internal policy only', { cis_l1: 4, cis_l2: 2 }],
  ]},
  { id: 'q2', title: 'What data does the system handle?', hint: 'Sensitivity changes the cost of a gap more than the cost of a control.', options: [
    ['classified', 'Classified, CUI, or mission data', { stig: 5, stig_cis: 5, cis_stig_high: 3, cis_l2: 1 }],
    ['regulated', 'Regulated PII, financial, or health data', { stig: 2, stig_cis: 3, cis_stig_high: 4, cis_l1: 3, cis_l2: 5 }],
    ['internal', 'Internal business data', { stig_cis: 1, cis_stig_high: 1, cis_l1: 5, cis_l2: 3 }],
    ['public', 'Public or low-impact data', { cis_l1: 4, cis_l2: 2 }],
  ]},
  { id: 'q3', title: 'What is the deployment shape?', hint: 'STIG removes GDM on every system; CIS hardens it.', options: [
    ['server', 'Headless servers', { stig: 3, stig_cis: 3, cis_stig_high: 2, cis_l1: 3, cis_l2: 3 }],
    ['workstation', 'Workstations with a GUI', { stig: 1, stig_cis: 2, cis_stig_high: 2, cis_l1: 4, cis_l2: 3 }],
    ['cloud', 'Cloud images / golden images', { stig: 2, stig_cis: 3, cis_stig_high: 3, cis_l1: 3, cis_l2: 3 }],
    ['container', 'Container hosts', { stig_cis: 1, cis_stig_high: 1, cis_l1: 2, cis_l2: 2 }],
    ['mixed', 'Mixed fleet', { stig: 2, stig_cis: 4, cis_stig_high: 3, cis_l1: 3, cis_l2: 3 }],
  ]},
  { id: 'q4', title: 'How will the system be assessed?', hint: 'Tooling and assessor expectations decide which evidence is credible.', options: [
    ['disa_scap', 'DISA SCAP / STIG Viewer / eMASS', { stig: 5, stig_cis: 4, cis_stig_high: 2 }],
    ['cisa_scap', 'CIS-CAT or CISA SCAP', { stig_cis: 2, cis_stig_high: 2, cis_l1: 4, cis_l2: 4 }],
    ['third_party', 'Third-party auditor or customer scan', { stig_cis: 1, cis_stig_high: 1, cis_l1: 4, cis_l2: 4 }],
    ['internal', 'Internal assessment / self-attestation', { stig: 1, stig_cis: 2, cis_stig_high: 2, cis_l1: 3, cis_l2: 3 }],
  ]},
  { id: 'q5', title: 'How mature is the automation?', hint: 'Both have automation content, but the ecosystems differ.', options: [
    ['ansible', 'Ansible or equivalent configuration management', { stig: 4, stig_cis: 4, cis_stig_high: 3, cis_l1: 4, cis_l2: 4 }],
    ['pipeline', 'Image pipeline / immutable builds', { stig: 3, stig_cis: 4, cis_stig_high: 3, cis_l1: 4, cis_l2: 4 }],
    ['manual', 'Manual runbooks', { stig: 1, stig_cis: 1, cis_stig_high: 1, cis_l1: 2, cis_l2: 1 }],
    ['none', 'Little or no automation', { cis_l1: 1 }],
  ]},
  { id: 'q6', title: 'How much change can the system absorb?', hint: 'STIG has more controls that require reboot or service interruption.', options: [
    ['generous', 'Generous maintenance windows', { stig: 3, stig_cis: 3, cis_stig_high: 2, cis_l1: 2, cis_l2: 3 }],
    ['limited', 'Limited windows', { stig: 1, stig_cis: 2, cis_stig_high: 3, cis_l1: 3, cis_l2: 2 }],
    ['frozen', 'Effectively frozen', { stig_cis: 1, cis_stig_high: 1, cis_l1: 2, cis_l2: 1 }],
  ]},
  { id: 'q7', title: 'Do you need USB or peripheral control?', hint: 'STIG mandates USBGuard; CIS only disables usb-storage.', options: [
    ['required', 'Yes — block unauthorized peripherals', { stig: 3, stig_cis: 3, cis_stig_high: 2, cis_l1: 2, cis_l2: 2 }],
    ['restricted', 'Some control, mission-dependent', { stig: 1, stig_cis: 2, cis_stig_high: 1, cis_l1: 2, cis_l2: 2 }],
    ['open', 'No, peripherals are managed elsewhere', { cis_l1: 1, cis_l2: 1 }],
  ]},
  { id: 'q8', title: 'Is smart-card or PKI authentication required?', hint: 'This is the clearest STIG-only cluster in the crosswalk.', options: [
    ['required', 'Yes — CAC/PIV or enterprise PKI', { stig: 5, stig_cis: 4, cis_stig_high: 3 }],
    ['optional', 'Optional or future', { stig: 1, stig_cis: 2, cis_stig_high: 1, cis_l1: 1, cis_l2: 1 }],
    ['none', 'No', { cis_l1: 2, cis_l2: 1 }],
  ]},
  { id: 'q9', title: 'How are logs handled?', hint: 'STIG requires authenticated, encrypted offload of audit records.', options: [
    ['central', 'Central SIEM / log platform', { stig: 3, stig_cis: 3, cis_stig_high: 2, cis_l1: 1, cis_l2: 2 }],
    ['local', 'Local retention only', { stig_cis: 1, cis_stig_high: 1, cis_l1: 2, cis_l2: 1 }],
    ['none', 'Not established', { cis_l1: 1 }],
  ]},
  { id: 'q10', title: 'How much compliance capacity do you have?', hint: 'Be honest: STIG has more rules and more exception handling.', options: [
    ['dedicated', 'Dedicated security/compliance staff', { stig: 4, stig_cis: 4, cis_stig_high: 2, cis_l1: 2, cis_l2: 3 }],
    ['part', 'Part-time owner', { stig: 1, stig_cis: 2, cis_stig_high: 2, cis_l1: 4, cis_l2: 3 }],
    ['minimal', 'Minimal capacity', { stig_cis: 0, cis_stig_high: 1, cis_l1: 4, cis_l2: 1 }],
  ]},
  { id: 'q11', title: 'What baseline exists today?', hint: 'Switching costs are real; reuse what you already operate.', options: [
    ['none', 'None', { stig: 1, stig_cis: 1, cis_stig_high: 1, cis_l1: 2, cis_l2: 2 }],
    ['cis_l1', 'CIS L1', { stig_cis: 2, cis_stig_high: 1, cis_l1: 4, cis_l2: 1 }],
    ['cis_l2', 'CIS L2', { stig_cis: 2, cis_stig_high: 2, cis_l2: 4 }],
    ['stig', 'STIG', { stig: 4, stig_cis: 4, cis_stig_high: 1 }],
  ]},
];

function renderQuestions() {
  $('#q-questions').innerHTML = QUESTIONS.map((q, i) => `
    <fieldset class="q-block">
      <legend>${i + 1}. ${esc(q.title)}</legend>
      <div class="hint">${esc(q.hint)}</div>
      <div class="opts">
        ${q.options.map(([val, label]) => `<label class="opt"><input type="radio" name="${q.id}" value="${esc(val)}"><span>${esc(label)}</span></label>`).join('')}
      </div>
    </fieldset>`).join('');
  $('#q-form').addEventListener('change', () => {
    for (const q of QUESTIONS) {
      const v = $(`input[name="${q.id}"]:checked`);
      if (v) state.answers[q.id] = v.value;
    }
  });
}

function computeRecommendation() {
  const missing = QUESTIONS.filter(q => !state.answers[q.id]);
  if (missing.length) return { missing };
  const sums = Object.fromEntries(STRAT_KEYS.map(k => [k, 0]));
  const max = Object.fromEntries(STRAT_KEYS.map(k => [k, 0]));
  const drivers = Object.fromEntries(STRAT_KEYS.map(k => [k, []]));
  for (const q of QUESTIONS) {
    const chosen = q.options.find(o => o[0] === state.answers[q.id]);
    for (const k of STRAT_KEYS) {
      const best = Math.max(...q.options.map(o => (o[2] || {})[k] || 0));
      max[k] += best;
      const v = (chosen[2] || {})[k] || 0;
      sums[k] += v;
      if (v >= 3) drivers[k].push({ label: chosen[1], v });
    }
  }
  const ranked = STRAT_KEYS.map(k => ({
    key: k,
    ...STRATS[k],
    score: sums[k],
    pct: pct(sums[k], max[k]),
    drivers: drivers[k].sort((a, b) => b.v - a.v).slice(0, 3),
  })).sort((a, b) => b.pct - a.pct);
  return { ranked };
}

function renderResult() {
  const res = computeRecommendation();
  const box = $('#q-result');
  if (res.missing) {
    box.innerHTML = `<div class="empty-state"><h3>${res.missing.length} question${res.missing.length === 1 ? '' : 's'} left</h3><p>Answer ${res.missing.map(q => esc(q.title)).join(', ')}.</p></div>`;
    return;
  }
  const [top, ...rest] = res.ranked;
  const card = (r, isTop) => `
    <div class="rec ${isTop ? 'top' : ''}">
      <div class="rec-head"><h3>${esc(r.name)}${isTop ? ' <span class="badge full">best fit</span>' : ''}</h3><span class="score">${r.pct}%</span></div>
      <div class="fine">${esc(r.short)}</div>
      <div class="score-bar"><span style="width:${r.pct}%"></span></div>
      <p class="why"><b>Why:</b> ${esc(r.why)}</p>
      ${r.drivers.length ? `<ul>${r.drivers.map(d => `<li>${esc(d.label)}</li>`).join('')}</ul>` : ''}
      <p class="watch"><b>Watch:</b> ${esc(r.watch)}</p>
    </div>`;
  box.innerHTML = `
    <div class="eyebrow">Ranked fit</div>
    <h2 style="margin:4px 0 8px">${esc(top.name)} scores highest</h2>
    <p class="fine" style="margin-bottom:12px">This is a recommendation from your stated constraints, not a compliance decision. The score is normalized against the strongest possible answer for each strategy; it is a fit signal, not a risk score.</p>
    ${card(top, true)}
    <div style="height:6px"></div>
    ${rest.map(r => card(r, false)).join('')}
    <div class="disclaimer">
      <p class="fine"><b>Mapping facts used above.</b> CIS fully covers ${STATS.high.full} of ${STATS.high.total} CAT I STIG rules; ${STATS.high.partial} are partial and ${STATS.high.none} have no counterpart. ${STATS.counts.cis_unique} CIS controls and ${STATS.counts.stig_unique} STIG rules have no counterpart at all. The differences are concentrated in FIPS/crypto, smart-card identity, audit depth, service removal, and GUI policy.</p>
    </div>`;
}

/* ------------------------------------------------------------------ Method */
function renderMethod() {
  const rel = STATS.relations;
  $('#view-method').innerHTML = `
    <div class="method-grid">
      <article class="method">
        <div class="eyebrow">Method</div>
        <h2>How the crosswalk was built</h2>
        <p>This is a document-to-document mapping, not a scanner. It compares what each publication requires, not what a particular tool can check.</p>
        <h3>Sources and versions</h3>
        <ul>
          <li><b>CIS Red Hat Enterprise Linux 10 Benchmark v1.0.1</b>, benchmark date 2025-09-30. ${STATS.counts.cis} recommendations, extracted from the published PDF.</li>
          <li><b>DISA Red Hat Enterprise Linux 10 Security Technical Implementation Guide V1R3</b>, released 2026-09-30. ${STATS.counts.stig} rules, extracted from the official XCCDF.</li>
        </ul>
        <p>CIS also publishes a separate 99-control <b>CIS Red Hat Enterprise Linux 10 STIG Benchmark</b> (v1.0.0, 2026-04-30). It is a STIG-derived CIS-style companion, not the 328-control benchmark used here.</p>
        <p><b>Version age.</b> The CIS document is 12 months older than the STIG. That is a cadence difference, not a stale file: CIS 1.0.1 is the current public RHEL 10 release as of 2026-12-04 (CIS benchmark page and CIS-CAT coverage both list 1.0.1). DISA shipped V1R1, V1R2 and V1R3 in 2026. Re-run the extraction when CIS publishes a newer benchmark.</p>
        <p>The CIS PDF is parsed for profile applicability, assessment type, description, rationale, audit procedure, remediation, CCIs, legacy STIG references and CIS Controls mappings. The STIG XCCDF is parsed for rule ID, severity, CCI, check text, fix text and the MAC profiles. CCI-to-800-53 expansion uses the CCI list shipped with the STIGUI library.</p>
        <h3>Mapping procedure</h3>
        <ol>
          <li>Extract every control into a canonical record.</li>
          <li>Generate candidate pairs from shared artifacts: sysctl keys, file paths, services, packages, PAM modules, audit keys, syscalls, commands, configuration keys and dconf paths.</li>
          <li>Review each candidate pair and assign one relation. A control can have several counterparts when one document splits a requirement the other groups.</li>
          <li>Review every unmatched control and record why it has no counterpart.</li>
          <li>Validate that all 328 CIS controls and all 435 STIG rules have at least one disposition, and that no edge references a missing ID.</li>
        </ol>
        <h3>Relation vocabulary</h3>
        <table>
          <thead><tr><th>Relation</th><th>Meaning</th><th>Edges</th></tr></thead>
          <tbody>
            <tr><td>Equivalent</td><td>Same requirement, same scope, at least the same strength.</td><td>${rel.eq || 0}</td></tr>
            <tr><td>CIS broader</td><td>CIS states the requirement more broadly or strictly; the STIG covers only part.</td><td>${rel.cis_br || 0}</td></tr>
            <tr><td>STIG broader</td><td>The STIG states it more broadly or strictly; CIS covers only part.</td><td>${rel.stig_br || 0}</td></tr>
            <tr><td>Partial overlap</td><td>Material overlap, but neither document fully covers the other.</td><td>${rel.partial || 0}</td></tr>
            <tr><td>No counterpart</td><td>Only one document states the requirement.</td><td>${STATS.counts.cis_unique + STATS.counts.stig_unique}</td></tr>
          </tbody>
        </table>
        <p>“Broader” is about the requirement, not about security. A stricter password length is broader in this sense because satisfying it also satisfies the looser requirement. A different mechanism with the same objective is recorded as partial overlap and explained in the note.</p>
        <h3>Limitations</h3>
        <ul>
          <li>This compares requirement text. It does not execute either benchmark or verify a host.</li>
          <li>One-to-many mappings exist, especially in auditing. Counts of mapped controls are not counts of equivalent checks.</li>
          <li>Where a document references an external policy (site policy, ISSO approval, mission requirement), the crosswalk records the written requirement only.</li>
          <li>The STIG's MAC profiles are not differentiated here: all 435 rules are selected in all nine profiles. The CIS levels are differentiated.</li>
          <li>The questionnaire is a heuristic weighted fit model over the answers you give. It is not validated against assessment outcomes; it exists to make the tradeoffs explicit, not to produce a certification decision.</li>
          <li>This is not legal or accreditation advice. A DoD ATO still requires the authoritative STIG and the assessor's evidence.</li>
        </ul>
        <h3>Data export</h3>
        <p>Every control-level disposition and the full edge list are available from the JSON and CSV buttons in the header. The tool embeds all 763 records; there is no server-side query.</p>
        <h3>Build</h3>
        <p class="fine">Built from the published CIS PDF and the DISA XCCDF. The versions and dates are shown in the header. The questionnaire is a fit model, not an assessment.</p>
      </article>
      <aside class="side-notes">
        <div class="panel">
          <h3>At a glance</h3>
          <div class="cov-row"><div class="cov-label"><span>CIS controls</span><b>${STATS.counts.cis}</b></div></div>
          <div class="cov-row"><div class="cov-label"><span>STIG rules</span><b>${STATS.counts.stig}</b></div></div>
          <div class="cov-row"><div class="cov-label"><span>Mapped edges</span><b>${STATS.counts.edges}</b></div></div>
          <div class="cov-row"><div class="cov-label"><span>CIS with no STIG counterpart</span><b>${STATS.counts.cis_unique}</b></div></div>
          <div class="cov-row"><div class="cov-label"><span>STIG with no CIS counterpart</span><b>${STATS.counts.stig_unique}</b></div></div>
        </div>
        <div class="panel">
          <h3>What “full” does not mean</h3>
          <p class="fine">It does not mean the audit commands are identical or that one scanner satisfies both. It means the other document states the same requirement at the same scope and strength. The detail panel always shows the exact counterpart and the note.</p>
        </div>
        <div class="panel">
          <h3>Version hygiene</h3>
          <p class="fine">RHEL 10 content is young. DISA moved from V1R1 to V1R3 in under a year; CIS is at 1.0.1. Re-run the extraction when either changes; the crosswalk IDs are stable enough to diff.</p>
        </div>
      </aside>
    </div>`;
}

/* --------------------------------------------------------------- Downloads */
function download(name, text, type) {
  const blob = new Blob([text], { type });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
function csvCell(v) { return '"' + String(v ?? '').replace(/"/g, '""') + '"'; }
function downloadCsv() {
  const lines = ['source,id,title,family_or_section,severity_or_level,coverage,counterparts,note'];
  for (const c of CIS) lines.push(['CIS', c.id, c.title, c.section_name, c.levels.join('; '), c.coverage, c.stig_ids.join('; '), c.unique_note || ''].map(csvCell).join(','));
  for (const s of STIG) lines.push(['STIG', s.stig_id, s.title, s.family_name, s.severity, s.coverage, s.cis_ids.join('; '), s.unique_note || ''].map(csvCell).join(','));
  download('rhel10-cis-stig-crosswalk.csv', lines.join('\n'), 'text/csv');
}

/* ------------------------------------------------------------------ Router */
function setTab(tab) {
  state.tab = tab;
  $$('.tab').forEach(b => b.classList.toggle('active', b.dataset.tab === tab));
  $$('.view').forEach(v => v.hidden = v.id !== `view-${tab}`);
  if (tab === 'overview') renderOverview();
  if (tab === 'explorer') renderExplorer();
  if (tab === 'compare') { fillCompareSelects(); renderCompare(state.compare.cis, state.compare.stig); }
  if (tab === 'questionnaire') { if (!$('#q-questions').childElementCount) renderQuestions(); }
  if (tab === 'method') renderMethod();
}
function route() {
  const raw = location.hash.replace(/^#/, '') || 'overview';
  const parts = raw.split('/').map(decodeURIComponent);
  const tab = parts[0] || 'overview';
  if (tab === 'explorer') {
    if (parts[1] === 'cis' || parts[1] === 'stig') state.sel = { source: parts[1], id: parts[2] };
    setTab('explorer');
    return;
  }
  if (tab === 'compare') {
    if (parts[1] && parts[2]) state.compare = { cis: parts[1], stig: parts[2] };
    setTab('compare');
    return;
  }
  if (!['overview', 'questionnaire', 'method'].includes(tab)) { setTab('overview'); return; }
  setTab(tab);
}

/* -------------------------------------------------------------------- Init */
function init() {
  buildItems();
  $$('.tab').forEach(b => b.addEventListener('click', () => { location.hash = b.dataset.tab; }));
  $('#f-search').addEventListener('input', e => { state.explore.q = e.target.value; renderExplorerList(); });
  $('#f-source').addEventListener('change', e => {
    state.explore.source = e.target.value;
    refreshGroupSelect(); refreshSevSelect(); renderExplorerList();
  });
  $('#f-coverage').addEventListener('change', e => { state.explore.coverage = e.target.value; renderExplorerList(); });
  $('#f-group').addEventListener('change', e => { state.explore.group = e.target.value; renderExplorerList(); });
  $('#f-sev').addEventListener('change', e => { state.explore.sev = e.target.value; renderExplorerList(); });
  const htmlDl = $('#download-html');
  if (htmlDl && location.protocol === 'file:') {
    htmlDl.href = location.href.split('#')[0];
    const name = decodeURIComponent(location.pathname.split('/').pop() || 'rhel10-baselines.html');
    htmlDl.setAttribute('download', name);
  }
  $('#download-json').addEventListener('click', () => download('rhel10-cis-stig-crosswalk.json', JSON.stringify(D, null, 1), 'application/json'));
  $('#download-csv').addEventListener('click', downloadCsv);
  $('#cell-close').addEventListener('click', () => $('#cell-dialog').close());
  $('#q-run').addEventListener('click', renderResult);
  $('#q-reset').addEventListener('click', () => {
    state.answers = {};
    $('#q-form').reset();
    $('#q-result').innerHTML = '<div class="empty-state"><h3>No answers yet</h3><p>Answer the questions and the ranking appears here. The model weighs regulatory driver, data sensitivity, deployment shape, assessor tooling, and operating constraints.</p></div>';
  });
  renderQuestions();
  route();
  window.addEventListener('hashchange', route);
}
document.addEventListener('DOMContentLoaded', init);
})();
