import { createServer } from "vite";
import { writeFile } from "node:fs/promises";

const server = await createServer({ configFile: false, server: { middlewareMode: true } });
try {
  const { createSeedState } = await server.ssrLoadModule("/test-data/seed.ts");
  const { FormulaEngine } = await server.ssrLoadModule("/app/formula/formula-engine.ts");
  const { calculationQueries } = await server.ssrLoadModule("/app/services/calculations-api.ts");
  const { configurationData } = await server.ssrLoadModule("/app/services/configuration-api.ts");
  const { projectData } = await server.ssrLoadModule("/app/services/project-data-api.ts");
  const { monthlyFieldForSummaryMetric } = await server.ssrLoadModule("/app/domain/metadata.ts");
  const scenarios = [];
  const reference = (metricId, period, projectScope = "filtered") => ({
    kind: "metricReference",
    metricId,
    period,
    projectScope,
    columnId: "actual",
  });
  const fn = (name, ...args) => ({ kind: "function", name, args });
  function add(name, state, filteredProjectIds, previews = []) {
    const engine = new FormulaEngine(state, { filteredProjectIds });
    const cases = calculationQueries(state).map((query) => {
      const {
        projectId: p,
        fieldId: f,
        year: y,
        month: m,
        columnId: c,
        summaryId: s,
        summaryColumnId: sc,
      } = query;
      const expected =
        query.kind === "metric"
          ? engine.calculateMetric(p, f, y, m, c)
          : query.kind === "summaryColumn"
            ? engine.calculateSummaryColumn(p, s, f, y, c)
            : query.kind === "summaryRow"
              ? engine.calculateSummaryRowAtMonth(p, s, f, y, m, c)
              : query.kind === "summaryIntersection"
                ? engine.calculateSummaryRowAtSummaryColumn(p, s, f, y, sc, c)
                : engine.calculate(p, f, y, m, c);
      return { query, expected };
    });
    const query = {
      kind: "summaryRow",
      projectId: state.projects[0].id,
      fieldId: "savingUsd",
      year: state.selectedYear,
      month: 5,
      columnId: "actual",
    };
    scenarios.push({
      name,
      configuration: configurationData(state),
      data: projectData(state),
      projects: state.projects,
      filteredProjectIds,
      cases,
      previews: previews.map((ast) => ({
        query,
        ast,
        expected: engine.evaluate(query.projectId, ast, query.year, query.month, query.columnId),
      })),
    });
  }
  const seed = createSeedState();
  add("all", seed, undefined, [
    fn("SUM", reference("savingUsd", { kind: "ytd" })),
    fn("AVERAGE", reference("savingUsd", { kind: "selected", months: [1, 3, 5] })),
    fn("SUM", reference("savingUsd", { kind: "current" }, "all")),
  ]);
  add("filtered-one", seed, [seed.projects[0].id]);
  add("filtered-empty", seed, []);
  const override = createSeedState();
  const field = monthlyFieldForSummaryMetric(override, override.projects[0].id, "savingUsd");
  override.projectMonthlyFieldConfigs.push({
    projectId: override.projects[0].id,
    fieldId: field.id,
    summaryMetricId: null,
  });
  add("explicit-no-summary", override, [override.projects[0].id]);
  const circular = createSeedState();
  const row = circular.summaryFormulas.find((f) => f.targetKind === "row");
  row.formula.ast = {
    kind: "summaryReference",
    summaryKind: "row",
    summaryId: row.summaryId,
    metricId: row.metricId,
    columnId: row.columnId,
    period: { kind: "current" },
  };
  add("circular-row", circular, undefined);
  const custom = createSeedState();
  const source = monthlyFieldForSummaryMetric(custom, custom.projects[0].id, "savingUsd");
  custom.projectMonthlyFieldConfigs.push({
    projectId: custom.projects[0].id,
    fieldId: source.id,
    summaryMetricId: null,
  });
  custom.fieldDefinitions.push({
    ...source,
    id: "private-summary-source",
    code: "privateSummarySource",
    ownerType: "project",
    ownerId: custom.projects[0].id,
    inputMode: "manual",
    formula: undefined,
    columnFormulas: undefined,
  });
  custom.projectMonthlyFieldConfigs.push({
    projectId: custom.projects[0].id,
    fieldId: "private-summary-source",
    visible: true,
    summaryMetricId: "savingUsd",
    allowedColumnIds: ["plan", "actual"],
  });
  custom.monthlyValues.push({
    projectId: custom.projects[0].id,
    fieldId: "private-summary-source",
    year: custom.selectedYear,
    month: 1,
    columnId: "actual",
    value: 123,
  });
  add("private-mapping", custom, [custom.projects[0].id]);
  const advanced = createSeedState();
  const baseColumn = advanced.summaryColumns[0];
  advanced.summaryColumns.push({
    ...baseColumn,
    id: "summary-half",
    code: "half",
    role: undefined,
    label: "Nửa năm",
    months: [1, 2, 3, 4, 5, 6],
  });
  const baseRow = advanced.summaryRows[0];
  for (const id of ["average-row", "mirror-row", "ratio-row"])
    advanced.summaryRows.push({
      ...baseRow,
      id,
      code: id,
      label: id,
      summaryColumnIds: advanced.summaryColumns.map((c) => c.id),
    });
  const summaryReference = (kind, id, period, scope) => ({
    kind: "summaryReference",
    summaryKind: kind,
    summaryId: id,
    metricId: "savingUsd",
    columnId: "actual",
    period,
    projectScope: scope,
  });
  const define = (targetKind, summaryId, ast) =>
    advanced.summaryFormulas.push({
      id: `advanced-${summaryId}`,
      targetKind,
      summaryId,
      metricId: "savingUsd",
      columnId: "actual",
      formula: { id: `formula-${summaryId}`, ast, businessExpression: "", internalExpression: "" },
    });
  define(
    "column",
    "summary-half",
    fn("SUM", reference("savingUsd", { kind: "selected", months: [1, 3, 5] }, "current")),
  );
  define("row", "average-row", fn("AVERAGE", reference("savingUsd", { kind: "current" })));
  define("row", "mirror-row", summaryReference("row", baseRow.id));
  define("row", "ratio-row", {
    kind: "binary",
    operator: "/",
    left: fn("SUM", reference("savingUsd", { kind: "current" })),
    right: fn("SUM", reference("savingUsd", { kind: "current" }, "all")),
  });
  add(
    "advanced-filtered",
    advanced,
    [advanced.projects[0].id, advanced.projects[2].id],
    [
      fn("SUM", summaryReference("column", "summary-half", undefined, "filtered")),
      fn("LAST", summaryReference("row", baseRow.id, { kind: "ytd" })),
      fn("SUMPRODUCT", reference("savingUsd", { kind: "range", from: 1, to: 3 }), {
        kind: "literal",
        value: 2,
      }),
    ],
  );
  await writeFile(process.argv[2], JSON.stringify({ scenarios }), "utf8");
  console.log(
    `Exported ${scenarios.reduce((n, s) => n + s.cases.length + s.previews.length, 0)} parity cases.`,
  );
} finally {
  await server.close();
}
