import assert from "node:assert/strict";

const origin = process.env.KKV_TEST_ORIGIN ?? "http://localhost:5096";
const year = Number(process.argv[2] ?? 2026);
async function request(path, body, expected = 200, method = "POST") {
  const response = await fetch(`${origin}${path}`, body === undefined ? undefined : {
    method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
  });
  const result = await response.json();
  assert.equal(response.status, expected, JSON.stringify(result));
  return result;
}
const read = (view, id) => request(`/api/workspaces?${new URLSearchParams({ year: String(year), view, ...(id ? { projectId: id } : {}) })}`);
const save = (scope, changes, expected = 200) => request("/api/workspaces", { scope, changes }, expected, "PATCH");
const key = value => `${value.projectId}|${value.fieldId}|${value.year}|${value.month}|${value.columnId}`;
const list = await read("list");
assert.equal(list.data.monthlyValues.length, 0);
assert.equal(list.data.fieldValues.length, 0);
assert.equal((await read("charts")).data.monthlyValues.length, 0);
assert.ok(list.projects.length, "Seed at least one project before the HTTP test");
let initial;
for (const candidate of list.projects) {
  const loaded = await read("project", candidate.id);
  if (loaded.data.monthlyValues.filter(v => typeof v.value === "number").length >= 2) { initial = loaded; break; }
}
assert.ok(initial, "Seed numeric input cells in a project before the HTTP test");
const project = list.projects.find(p => p.id === initial.scope.projectId);
assert.ok(initial.data.monthlyValues.every(v => v.projectId === project.id && v.year === year));
const rows = initial.data.monthlyValues.filter(v => typeof v.value === "number").slice(0, 2);
assert.equal(rows.length, 2, "Seed two numeric cells before the HTTP test");
let metadataChanged = false;
let valuesChanged = false;
try {
  const owner = `${project.owner} HTTP test`;
  let document = await save(initial.scope, [{ collection: "projects", key: project.id, before: project, value: { ...project, owner } }]);
  metadataChanged = true;
  assert.equal(document.projects.find(p => p.id === project.id).owner, owner);
  await save(initial.scope, [{ collection: "projects", key: project.id, before: project, value: { ...project, owner: "stale" } }], 409);
  valuesChanged = true;
  // Actual simultaneous HTTP clients edit different cells from the same snapshot.
  await Promise.all(rows.map((row, index) => save(initial.scope, [{ collection: "monthlyValues", key: key(row), before: row, value: { ...row, value: 101 + index } }])));
  document = await read("project", project.id);
  for (const [index, row] of rows.entries()) assert.equal(document.data.monthlyValues.find(v => key(v) === key(row)).value, 101 + index);
  await save(initial.scope, [{ collection: "monthlyValues", key: key(rows[0]), before: rows[0], value: { ...rows[0], value: 303 } }], 409);
  const context = { kind: "field", projectId: project.id, fieldId: rows[0].fieldId, year, month: rows[0].month, columnId: rows[0].columnId };
  const projectVersions = Object.fromEntries(document.projects.map(p => [p.id, p.version]));
  const batch = { projectVersions, configurationVersion: document.configuration.version, dataVersion: document.data.version, queries: [context] };
  const calculated = await request("/api/calculations/batch", batch);
  assert.equal(Object.values(calculated.results)[0].value.value, 101);
  await request("/api/calculations/batch", { ...batch, projectVersions: { ...projectVersions, [project.id]: "stale" } }, 409);
  const results = await request("/api/calculations/evaluate", { projectVersions, configurationVersion: document.configuration.version, dataVersion: document.data.version, ast: { kind: "literal", value: 42 }, contexts: [context, { ...context, month: 12 }] });
  assert.deepEqual(results.map(result => result.value.value), [42, 42]);
  await request("/api/calculations/evaluate", { configurationVersion: "stale", dataVersion: document.data.version, ast: { kind: "literal", value: 42 }, contexts: [context] }, 409);
  await request("/api/calculations/evaluate", { projectVersions: { ...projectVersions, [project.id]: "stale" }, configurationVersion: document.configuration.version, dataVersion: document.data.version, ast: { kind: "literal", value: 42 }, contexts: [context] }, 409);
  console.log("PASS: HTTP scoped reads, metadata patch, concurrent independent cells, same-cell conflicts and versioned preview batch.");
} finally {
  const document = await read("project", project.id);
  const changes = [];
  if (metadataChanged) changes.push({ collection: "projects", key: project.id, before: document.projects.find(p => p.id === project.id), value: project });
  if (valuesChanged) for (const row of rows) changes.push({ collection: "monthlyValues", key: key(row), before: document.data.monthlyValues.find(v => key(v) === key(row)), value: row });
  if (changes.length) await save(initial.scope, changes);
  console.log("Restored original project metadata and input values.");
}
