"use strict";

// The app, the generated guides and this page all use the same resolver.
// Only selection, filtering and display belong here.
function comparison(catalog) {
  const {features, profiles, clients} = catalog;
  const releases = catalog.builds || catalog.releases;
  const statuses = {
    supported: "Supported", conditional: "Requires setup", console: "Local console",
    unavailable: "Unavailable", unknown: "Unknown"
  };
  const sources = {community: "Community", maintainer: "Maintainer", simulation: "Simulation"};
  const groups = [...new Set(features.map(f => f.group))];
  const profile = model => profiles.find(p => p.id === model);
  const normalize = text => text.toLowerCase().replace(/[._-]+/g, " ").trim();
  function version(value, model) {
    const text = value.trim();
    if (text === profile(model).baseline) return text;
    return /^v?\d{1,3}\.\d{1,3}\.\d{1,3}$/i.test(text) ? text.replace(/^v/i, "") : "";
  }
  const revision = raw => /^\d{1,3}(\.\d{1,3}){0,2}$/.test(raw.trim()) ? raw.trim() : "";
  function read(params) {
    let corrected = false;
    function choice(key, options, fallback) {
      if (!params.has(key)) return fallback;
      const value = params.get(key);
      if (options.includes(value)) return value;
      corrected = true;
      return fallback;
    }
    function setup(suffix, fallback) {
      const model = choice("model" + suffix, profiles.map(p => p.id), fallback.id);
      const raw = params.get("firmware" + suffix) ?? profile(model).baseline;
      const firmware = version(raw, model);
      if (raw && !firmware) corrected = true;
      const rev = params.get("revision" + suffix) || "";
      if (rev && !revision(rev)) corrected = true;
      return {
        model, firmware, revision: revision(rev),
        release: choice("release" + suffix, releases, releases[0]),
        client: choice("client" + suffix, Object.keys(clients), Object.keys(clients)[0])
      };
    }
    const a = setup("", profiles[0]);
    const b = setup("2", profiles.find(p => p.id !== a.model) || profiles[0]);
    const pair = params.has("model2") || !params.has("model");
    const group = choice("group", groups, "");
    const status = choice("status", Object.keys(statuses), "");
    const evidence = choice("evidence", ["none", "hardware", ...Object.keys(sources)], "");
    const query = (params.get("feature") || params.get("q") || "").slice(0, 80);
    return {a, b, pair, group, status, evidence, query, diff: pair && params.get("diff") === "1", corrected};
  }
  function encode(state) {
    const params = new URLSearchParams();
    function append(setup, suffix) {
      for (const key of ["model", "firmware", "client", "release"]) params.set(key + suffix, setup[key]);
      if (setup.revision) params.set("revision" + suffix, setup.revision);
    }
    append(state.a, "");
    if (state.pair) append(state.b, "2");
    if (state.pair && state.diff) params.set("diff", "1");
    for (const key of ["group", "status", "evidence"]) if (state[key]) params.set(key, state[key]);
    if (state.query.trim()) params.set("q", state.query.trim());
    return params.toString();
  }
  function includesEvidence(results, filter) {
    if (!filter) return true;
    if (filter === "none" || filter === "hardware") {
      const hardware = results.some(r => r.source === "community" || r.source === "maintainer");
      return filter === "hardware" ? hardware : !hardware;
    }
    return results.some(r => r.source === filter);
  }
  function rows(state) {
    const terms = normalize(state.query).split(/\s+/);
    const exact = features.find(f => f.id === state.query.trim());
    const rows = [];
    for (const feature of features) {
      if (exact && exact !== feature) continue;
      if (state.group && state.group !== feature.group) continue;
      const cells = [catalog.resolve(feature.id, state.a)];
      if (state.pair) {
        cells.push(catalog.resolve(feature.id, state.b));
        const [a, b] = cells;
        if (state.diff && a.status === b.status && a.reason === b.reason) continue;
      }
      if (!cells.some(c => (!state.status || state.status === c.status) && includesEvidence(c.evidence, state.evidence))) continue;
      const text = normalize([feature.name, feature.id, feature.group, ...cells.map(c => c.reason)].join(" "));
      if (terms.every(term => text.includes(term))) rows.push({feature, cells});
    }
    return rows;
  }
  return {statuses, sources, groups, profile, version, revision, read, encode, rows};
}

function mountComparison(catalog) {
  const view = comparison(catalog);
  const byId = id => document.getElementById(id);
  const explorer = byId("explorer");
  const group = byId("group"), status = byId("status"), evidence = byId("evidence");
  const query = byId("query"), diff = byId("diff");
  const message = byId("message");
  let pair, shareLink;
  function element(tag, text, style) {
    const node = document.createElement(tag);
    if (text) node.textContent = text;
    if (style) node.className = style;
    return node;
  }
  function options(select, entries) {
    for (const [id, name] of entries) select.add(new Option(name, id));
  }
  options(group, view.groups.map(name => [name, name]));
  options(status, Object.entries(view.statuses));

  function editor(letter, header) {
    const box = byId("setup").content.firstElementChild.cloneNode(true);
    const field = name => box.querySelector('[name="' + name + '"]');
    const model = field("model"), firmware = field("firmware");
    const client = field("client"), release = field("release");
    const revision = field("revision");
    const hint = box.querySelector(".hint");
    box.querySelector("legend").textContent = "Setup " + letter;
    hint.id = "hint-" + letter;
    firmware.setAttribute("aria-describedby", hint.id);
    options(model, catalog.profiles.map(p => [p.id, p.name]));
    options(client, Object.entries(catalog.clients));
    options(release, (catalog.builds || catalog.releases).map((v, i) => [v, i === 0 ? v + " · latest" : v]));
    model.onchange = () => {
      firmware.value = view.profile(model.value).baseline;
      revision.value = "";
    };
    byId("setups").append(box);
    function set(setup) {
      for (const [key, value] of Object.entries(setup)) field(key).value = value;
      box.querySelector(".revision").open = Boolean(setup.revision);
    }
    function current() {
      const p = view.profile(model.value);
      const value = view.version(firmware.value, p.id);
      const invalid = firmware.value.trim() && !value;
      const rev = view.revision(revision.value);
      const invalidRevision = revision.value.trim() && !rev;
      box.querySelector(".version-label").textContent = p.versionLabel;
      hint.classList.toggle("warn", Boolean(invalid || invalidRevision));
      hint.textContent = invalid ? "Enter a version like 1.10.0 or clear the field. Showing results for an unknown version."
        : invalidRevision ? "Enter a numeric revision like 1.2. Showing all revisions."
        : p.baseline ? "The guide covers " + p.baseline + ". Enter your exact version to match reports."
        : "We haven’t confirmed which features work on this model.";
      header.replaceChildren(element("span", letter + " · ", "letter"), document.createTextNode(p.name),
        element("small", (rev ? "Rev. " + rev + " · " : "") + (value || "Unknown version") + " · " + catalog.clients[client.value] + " · Cielo " + release.value));
      return {model: model.value, firmware: value, revision: rev, client: client.value, release: release.value};
    }
    return {box, header, set, current};
  }
  const a = editor("A", byId("left")), b = editor("B", byId("right"));

  function resultCell(result) {
    const cell = element("td");
    cell.append(element("strong", view.statuses[result.status], "status " + result.status));
    if (result.reason) cell.append(element("p", result.reason));
    if (result.evidence.length) {
      const report = element("details", "", "report");
      const n = result.evidence.length;
      const failed = result.evidence.filter(r => r.outcome === "fail").length;
      report.classList.toggle("warn", failed > 0);
      report.append(element("summary", (n === 1 ? "1 test result" : n + " test results") + (failed ? " · " + failed + " failed" : "")));
      for (const test of result.evidence) {
        const record = element("div", [
          view.sources[test.source], test.outcome === "pass" ? "Passed" : "Failed", test.date,
          test.revision && "Rev. " + test.revision, test.systemVersion && "System " + test.systemVersion,
          test.target && "Target " + test.target, test.extension
        ].filter(Boolean).join(" · "));
        if (Number.isSafeInteger(test.issue) && test.issue > 0) {
          const link = element("a", "Issue #" + test.issue, "link");
          link.href = "https://github.com/javipelopi/cielo-kvm/issues/" + test.issue;
          record.append(" · ", link);
        }
        report.append(record);
      }
      cell.append(report);
    }
    return cell;
  }
  function showResults(state) {
    const rows = view.rows(state);
    const fragment = document.createDocumentFragment();
    for (const group of view.groups) {
      const members = rows.filter(row => row.feature.group === group);
      if (!members.length) continue;
      const title = element("tr", "", "group");
      const heading = element("th", group);
      heading.colSpan = pair ? 3 : 2;
      title.append(heading);
      fragment.append(title);
      for (const {feature, cells} of members) {
        const row = element("tr", "", "feature");
        const name = element("th", feature.name);
        name.scope = "row";
        row.append(name, ...cells.map(resultCell));
        fragment.append(row);
      }
    }
    byId("rows").replaceChildren(fragment);
    byId("matrix").hidden = !rows.length;
    byId("count").textContent = rows.length + " of " + catalog.features.length + " features";
    const empty = byId("empty");
    empty.hidden = rows.length > 0;
    if (state.diff && !state.group && !state.evidence && !state.status && !state.query) {
      empty.textContent = "Both setups have the same documented support. Turn off Only differences to see all features.";
    } else if (state.evidence && state.evidence !== "none") {
      empty.textContent = "No reviewed results match these filters. Check the exact firmware or app version and try again.";
    } else {
      empty.textContent = "No features match. Try a different search or clear the filters.";
    }
  }
  function update() {
    message.textContent = "";
    byId("manual").hidden = true;
    explorer.classList.toggle("single", !pair);
    byId("single").setAttribute("aria-pressed", String(!pair));
    byId("compare").setAttribute("aria-pressed", String(pair));
    b.box.hidden = b.header.hidden = byId("diff-label").hidden = !pair;
    const state = {
      a: a.current(), b: b.current(), pair, diff: pair && diff.checked, group: group.value,
      status: status.value, evidence: evidence.value, query: query.value
    };
    showResults(state);
    const url = new URL(location.href);
    url.search = "";
    url.hash = view.encode(state);
    shareLink = url.href;
    // Keep setup choices local to this tab. Fragments are not sent to the web server.
    if (location.href !== shareLink) {
      try { history.replaceState(null, "", shareLink); } catch { /* Copy link still works if history is restricted. */ }
    }
  }
  function restore() {
    const state = view.read(new URLSearchParams(location.hash.includes("=") ? location.hash.slice(1) : location.search));
    a.set(state.a);
    b.set(state.b);
    pair = state.pair;
    group.value = state.group;
    status.value = state.status;
    evidence.value = state.evidence;
    query.value = state.query;
    diff.checked = state.diff;
    update();
    if (state.corrected) message.textContent = "This link had an unrecognized option. Check the selected devices and versions before using these results.";
  }
  byId("single").onclick = () => { pair = false; update(); };
  byId("compare").onclick = () => { pair = true; update(); };
  byId("clear").onclick = () => {
    query.value = group.value = status.value = evidence.value = "";
    diff.checked = false;
    update();
  };
  byId("copy").onclick = async () => {
    try {
      await navigator.clipboard.writeText(shareLink);
      message.textContent = "Link copied with your selected setups and filters.";
    } catch {
      byId("manual").hidden = false;
      byId("url").value = shareLink;
      byId("url").select();
    }
  };
  explorer.addEventListener("change", event => { if (event.target.matches('select,input[type="checkbox"]')) update(); });
  explorer.addEventListener("input", event => { if (event.target.matches('input[type="text"],input[type="search"]')) update(); });
  window.addEventListener("hashchange", () => { if (location.hash.includes("=")) restore(); });
  restore();
  explorer.hidden = false;
  byId("fallback").hidden = true;
}

if (typeof document !== "undefined" && typeof CieloCapabilities !== "undefined") mountComparison(CieloCapabilities);
