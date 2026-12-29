import type { FormulaAst } from "../app/formula/ast";
import { binary, lit, metricRef, ref, summaryRef } from "../app/formula/ast";
import type {
  ChartDefinition,
  FormulaDefinition,
  KkvState,
  NumericValue,
  Project,
  ProjectFieldDefinition,
  ProjectFieldTemplate,
  SummaryFormulaDefinition,
} from "../app/domain/types";
import { PROJECT_FIELD_BLUEPRINTS } from "./project-field-blueprints";
import { defaultProjectInformationFields } from "../app/domain/project-information";
import { buildTemplateFormulas, DEFAULT_PROJECT_FIELD_TEMPLATES } from "./project-field-templates";

export const DEMO_YEAR = 2026;

const PLAN_COLUMN_ID = "plan";
const ACTUAL_COLUMN_ID = "actual";
const allMonths = Array.from({ length: 12 }, (_, index) => index + 1);
const workingDays = [24, 17, 24, 21, 22, 24, 27, 23, 20, 24, 22, 25];

const formula = (
  id: string,
  ast: FormulaAst,
  businessExpression: string,
  columnId?: string,
): FormulaDefinition => ({
  id,
  columnId,
  ast,
  businessExpression,
  internalExpression: businessExpression,
});

const numeric = (numericValue: number | null): NumericValue => ({ numericValue });

const richText = (text: string) => ({
  type: "doc",
  content: [{ type: "paragraph", content: [{ type: "text", text }] }],
});

const current = (fieldId: string, columnId?: string): FormulaAst =>
  ref(fieldId, columnId, { kind: "current" });

const multiply = (...items: FormulaAst[]): FormulaAst =>
  items.slice(1).reduce((left, right) => binary("*", left, right), items[0]);

const monthlyFields: ProjectFieldDefinition[] = [
  monthlyField("productionQty", "Sản lượng thực tế", "manual", 100, "pcs"),
  monthlyField("actualCycle", "Cycle thực tế", "manual", 110, "giây/sp"),
  monthlyField("defectRate", "Tỷ lệ NG", "manual", 120, "%", 2),
  {
    ...monthlyField("workingDays", "Ngày làm việc", "manual", 130, "ngày"),
    scope: "calendar",
    ownerType: "system",
  },
  monthlyField("reductionPeople", "Nhân lực giảm", "manual", 140, "người"),
  monthlyField("cumulativeReductionPeople", "Lũy kế nhân lực giảm", "formula", 150, "người"),
  {
    ...monthlyField("savingHours", "Giờ cải thiện", "formula", 160, "giờ", 2),
    columnFormulas: [
      formula(
        "formula-saving-hours-plan",
        binary(
          "/",
          multiply(ref("plannedVolume"), binary("-", ref("baselineCycle"), ref("targetCycle"))),
          lit(3600),
        ),
        "[Sản lượng tháng] × ([Hiện trạng] − [Mục tiêu đạt được]) ÷ 3600",
        PLAN_COLUMN_ID,
      ),
      formula(
        "formula-saving-hours-actual",
        binary(
          "/",
          multiply(
            current("productionQty", ACTUAL_COLUMN_ID),
            binary("-", ref("baselineCycle"), current("actualCycle", ACTUAL_COLUMN_ID)),
          ),
          lit(3600),
        ),
        "[Sản lượng thực tế · Thực tế · Tháng hiện tại] × ([Hiện trạng] − [Cycle thực tế · Thực tế · Tháng hiện tại]) ÷ 3600",
        ACTUAL_COLUMN_ID,
      ),
    ],
  },
  {
    ...monthlyField("savingUsd", "Hiệu quả", "formula", 170, "USD", 2),
    columnFormulas: [
      formula(
        "formula-saving-usd-plan",
        multiply(current("savingHours", PLAN_COLUMN_ID), ref("laborCost")),
        "[Giờ cải thiện · Kế hoạch · Tháng hiện tại] × [Đơn giá USD]",
        PLAN_COLUMN_ID,
      ),
      formula(
        "formula-saving-usd-actual",
        multiply(current("savingHours", ACTUAL_COLUMN_ID), ref("laborCost")),
        "[Giờ cải thiện · Thực tế · Tháng hiện tại] × [Đơn giá USD]",
        ACTUAL_COLUMN_ID,
      ),
    ],
  },
  {
    ...monthlyField("cumulativeSaving", "Lũy kế hiệu quả", "formula", 180, "USD", 2),
    columnFormulas: [PLAN_COLUMN_ID, ACTUAL_COLUMN_ID].map((columnId) =>
      formula(
        `formula-cumulative-saving-${columnId}`,
        binary(
          "+",
          ref("cumulativeSaving", columnId, { kind: "previous" }),
          current("savingUsd", columnId),
        ),
        `[Lũy kế hiệu quả · ${columnId === PLAN_COLUMN_ID ? "Kế hoạch" : "Thực tế"} · Tháng trước] + [Hiệu quả · ${columnId === PLAN_COLUMN_ID ? "Kế hoạch" : "Thực tế"} · Tháng hiện tại]`,
        columnId,
      ),
    ),
  },
];

const customProjectFields: ProjectFieldDefinition[] = [
  projectOwnedField("custom-baseline", "project-4", "Mức tiêu thụ hiện tại", "kWh/sản phẩm", 10),
  projectOwnedField("custom-target", "project-4", "Mức tiêu thụ mục tiêu", "kWh/sản phẩm", 20),
  projectOwnedField("custom-price", "project-4", "Đơn giá điện", "USD/kWh", 30),
];

const customMonthlyFields: ProjectFieldDefinition[] = [
  {
    ...monthlyField("custom-output", "Sản lượng", "manual", 10, "sản phẩm"),
    ownerType: "project",
    ownerId: "project-4",
  },
  {
    ...monthlyField("custom-saving", "Hiệu quả tiết kiệm điện", "formula", 20, "USD", 2),
    ownerType: "project",
    ownerId: "project-4",
    columnFormulas: [PLAN_COLUMN_ID, ACTUAL_COLUMN_ID].map((columnId) =>
      formula(
        `formula-custom-saving-${columnId}`,
        multiply(
          current("custom-output", columnId),
          binary("-", ref("custom-baseline"), ref("custom-target")),
          ref("custom-price"),
        ),
        `[Sản lượng · ${columnId === PLAN_COLUMN_ID ? "Kế hoạch" : "Thực tế"} · Tháng hiện tại] × ([Mức tiêu thụ hiện tại] − [Mức tiêu thụ mục tiêu]) × [Đơn giá điện]`,
        columnId,
      ),
    ),
  },
];

function monthlyField(
  id: string,
  label: string,
  inputMode: ProjectFieldDefinition["inputMode"],
  sortOrder: number,
  suffix?: string,
  displayPrecision?: number,
): ProjectFieldDefinition {
  return {
    id,
    code: id,
    label,
    scope: "monthly",
    ownerType: "library",
    columnType: "standalone",
    semanticType: "Number",
    displayMode: "number",
    displayPrecision,
    inputMode,
    suffix,
    rowIndex: 1,
    sortOrder,
  };
}

function projectOwnedField(
  id: string,
  ownerId: string,
  label: string,
  suffix: string,
  sortOrder: number,
): ProjectFieldDefinition {
  return {
    id,
    code: id,
    label,
    scope: "project",
    ownerType: "project",
    ownerId,
    columnType: "standalone",
    semanticType: "Number",
    displayMode: "number",
    inputMode: "manual",
    suffix,
    rowIndex: 1,
    sortOrder,
  };
}

function project(
  id: string,
  improvementItem: string,
  strategicMeasure: string,
  department: string,
  owner: string,
  targetName: string,
  templateId?: string,
  description = improvementItem,
): Project {
  return {
    id,
    year: DEMO_YEAR,
    name: `${improvementItem} · ${targetName}`,
    categoryId: "production",
    category: "Khối sản xuất",
    strategicMeasureId: seedCatalogId("strategicMeasure", strategicMeasure),
    improvementItemId: seedCatalogId("improvementItem", improvementItem),
    departmentId: seedCatalogId("department", department),
    targetCode: "",
    strategicMeasure,
    improvementItem,
    department,
    owner,
    targetName,
    description: richText(description),
    startMonth: 1,
    templateId,
  };
}

function seedCatalogId(kind: string, label: string) {
  return `${kind}-${label
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-zA-Z0-9]+/g, "-")
    .slice(0, 60)}`;
}

function buildTemplates(fieldDefinitions: ProjectFieldDefinition[]): ProjectFieldTemplate[] {
  return DEFAULT_PROJECT_FIELD_TEMPLATES.filter((item) =>
    ["quality", "cycle", "custom"].includes(item.id),
  ).map((item) => {
    const template = structuredClone(item);
    template.fields = template.fields.map((field) => ({
      ...field,
      summaryMetricId: fieldDefinitions.some(
        (definition) =>
          definition.id === field.fieldId &&
          definition.scope === "monthly" &&
          definition.ownerType === "library",
      )
        ? field.fieldId
        : undefined,
    }));
    const formulas = buildTemplateFormulas(template, fieldDefinitions);
    if (template.id === "quality") {
      const percentageDifference = (actual: FormulaAst) =>
        binary("/", binary("-", ref("baselineCycle"), actual), lit(100));
      const qualityFormulas = [
        {
          fieldId: "savingUsd",
          columnId: PLAN_COLUMN_ID,
          formula: formula(
            "template-quality-saving-plan",
            multiply(
              ref("plannedVolume"),
              ref("laborCost"),
              percentageDifference(ref("targetCycle")),
            ),
            "[Sản lượng tháng] × [Đơn giá sản phẩm] × ([Tỷ lệ NG hiện tại] − [Tỷ lệ NG mục tiêu]) ÷ 100",
            PLAN_COLUMN_ID,
          ),
        },
        {
          fieldId: "savingUsd",
          columnId: ACTUAL_COLUMN_ID,
          formula: formula(
            "template-quality-saving-actual",
            multiply(
              current("productionQty", ACTUAL_COLUMN_ID),
              ref("laborCost"),
              percentageDifference(current("defectRate", ACTUAL_COLUMN_ID)),
            ),
            "[Sản lượng thực tế · Thực tế · Tháng hiện tại] × [Đơn giá sản phẩm] × ([Tỷ lệ NG hiện tại] − [Tỷ lệ NG · Thực tế · Tháng hiện tại]) ÷ 100",
            ACTUAL_COLUMN_ID,
          ),
        },
      ];
      return {
        ...template,
        formulas: [...formulas.filter((item) => item.fieldId !== "savingUsd"), ...qualityFormulas],
      };
    }
    return { ...template, formulas };
  });
}

function createSummaryFormulas(
  fieldDefinitions: ProjectFieldDefinition[],
): SummaryFormulaDefinition[] {
  const columns = [PLAN_COLUMN_ID, ACTUAL_COLUMN_ID];
  const metricIds = fieldDefinitions
    .filter(
      (field) =>
        field.scope === "monthly" &&
        field.ownerType === "library" &&
        field.semanticType === "Number",
    )
    .map((field) => field.id);
  return [
    ...metricIds.flatMap((metricId) =>
      columns.map((columnId) => ({
        id: `summary-formula-year-${metricId}-${columnId}`,
        targetKind: "column" as const,
        summaryId: "summary-column-year",
        metricId,
        columnId,
        formula: formula(
          `formula-summary-year-${metricId}-${columnId}`,
          {
            kind: "function",
            name: metricId.startsWith("cumulative") ? "LAST" : "SUM",
            args: [metricRef(metricId, columnId, { kind: "range", from: 1, to: 12 })],
          },
          `${metricId.startsWith("cumulative") ? "LAST" : "SUM"}([${metricId} · ${columnId} · T1:T12])`,
        ),
      })),
    ),
    ...columns.flatMap((columnId) => [
      {
        id: `summary-formula-total-saving-${columnId}`,
        targetKind: "row" as const,
        summaryId: "summary-row-total",
        metricId: "savingUsd",
        columnId,
        formula: formula(
          `formula-summary-total-saving-${columnId}`,
          {
            kind: "function",
            name: "SUM",
            args: [metricRef("savingUsd", columnId, { kind: "current" }, "filtered")],
          },
          `SUM([Hiệu quả · ${columnId} · Tháng hiện tại])`,
        ),
      },
      {
        id: `summary-formula-cumulative-saving-${columnId}`,
        targetKind: "row" as const,
        summaryId: "summary-row-cumulative",
        metricId: "savingUsd",
        columnId,
        formula: formula(
          `formula-summary-cumulative-saving-${columnId}`,
          binary(
            "+",
            summaryRef("row", "summary-row-cumulative", "savingUsd", columnId, {
              kind: "previous",
            }),
            summaryRef("row", "summary-row-total", "savingUsd", columnId, { kind: "current" }),
          ),
          `[Lũy kế · ${columnId} · Tháng trước] + [Tổng cộng · ${columnId} · Tháng hiện tại]`,
        ),
      },
    ]),
    {
      id: "summary-formula-cumulative-variance-saving-actual",
      targetKind: "row",
      summaryId: "summary-row-cumulative-variance",
      metricId: "savingUsd",
      columnId: ACTUAL_COLUMN_ID,
      formula: formula(
        "formula-summary-cumulative-variance-saving-actual",
        binary(
          "-",
          summaryRef("row", "summary-row-cumulative", "savingUsd", ACTUAL_COLUMN_ID),
          summaryRef("row", "summary-row-cumulative", "savingUsd", PLAN_COLUMN_ID),
        ),
        "[Lũy kế · Hiệu quả · Thực tế] − [Lũy kế · Hiệu quả · Kế hoạch]",
      ),
    },
  ];
}

const chartDefinitions: ChartDefinition[] = [
  {
    id: "chart-monthly-saving",
    name: "Kế hoạch và thực tế theo tháng",
    description: "Tổng hiệu quả của các dự án theo từng tháng.",
    dashboardScope: "summary",
    categoryAxis: "month",
    presentation: "cartesian",
    filterScope: "followPageFilters",
    size: "full",
    height: "medium",
    orientation: "vertical",
    categorySort: "source",
    columnMode: "grouped",
    sortOrder: 10,
    series: [
      chartSeries("monthly-plan", "Kế hoạch", "summaryRow", "plan", "column", "#135D66", {
        summaryRowId: "summary-row-total",
        metricId: "savingUsd",
      }),
      chartSeries("monthly-actual", "Thực tế", "summaryRow", "actual", "column", "#E97836", {
        summaryRowId: "summary-row-total",
        metricId: "savingUsd",
      }),
    ],
  },
  {
    id: "chart-cumulative-saving",
    name: "Hiệu quả lũy kế",
    description: "So sánh kế hoạch và thực tế lũy kế.",
    dashboardScope: "summary",
    categoryAxis: "month",
    presentation: "cartesian",
    filterScope: "followPageFilters",
    size: "half",
    height: "medium",
    orientation: "vertical",
    categorySort: "source",
    columnMode: "grouped",
    sortOrder: 20,
    series: [
      chartSeries("cumulative-plan", "Kế hoạch lũy kế", "summaryRow", "plan", "line", "#4472C4", {
        summaryRowId: "summary-row-cumulative",
        metricId: "savingUsd",
      }),
      chartSeries(
        "cumulative-actual",
        "Thực tế lũy kế",
        "summaryRow",
        "actual",
        "line",
        "#C55A11",
        {
          summaryRowId: "summary-row-cumulative",
          metricId: "savingUsd",
        },
      ),
    ],
  },
  {
    id: "chart-project-saving-comparison",
    name: "So sánh hiệu quả theo dự án",
    description: "Hiệu quả thực tế cả năm của từng dự án.",
    dashboardScope: "summary",
    categoryAxis: "project",
    presentation: "cartesian",
    filterScope: "followPageFilters",
    size: "full",
    height: "medium",
    orientation: "horizontal",
    categorySort: "valueDesc",

    sortOrder: 30,
    series: [
      chartSeries(
        "project-saving",
        "Hiệu quả thực tế",
        "summaryColumn",
        "actual",
        "column",
        "#287271",
        {
          summaryColumnId: "summary-column-year",
          metricId: "savingUsd",
        },
      ),
    ],
  },
  {
    id: "chart-project-detail-monthly-saving",
    name: "Hiệu quả dự án theo tháng",
    description: "Kế hoạch và thực tế của dự án đang chọn.",
    dashboardScope: "project",
    categoryAxis: "month",
    presentation: "cartesian",
    filterScope: "followPageFilters",
    size: "full",
    height: "medium",
    orientation: "vertical",
    categorySort: "source",
    columnMode: "grouped",
    sortOrder: 40,
    series: [
      chartSeries("project-detail-plan", "Kế hoạch", "monthlyField", "plan", "column", "#135D66", {
        fieldId: "savingUsd",
      }),
      chartSeries(
        "project-detail-actual",
        "Thực tế",
        "monthlyField",
        "actual",
        "column",
        "#E97836",
        {
          fieldId: "savingUsd",
        },
      ),
    ],
  },
];

function chartSeries(
  id: string,
  label: string,
  sourceKind: KkvState["chartDefinitions"][number]["series"][number]["sourceKind"],
  columnId: string,
  renderer: KkvState["chartDefinitions"][number]["series"][number]["renderer"],
  color: string,
  source: Partial<KkvState["chartDefinitions"][number]["series"][number]>,
) {
  return {
    id,
    label,
    sourceKind,
    columnId,
    renderer,
    valueAxis: "left" as const,
    color,
    showValue: false,
    ...source,
  };
}

export function createSeedState(): KkvState {
  const projects = [
    project(
      "project-1",
      "Giảm lỗi",
      "Nâng cao năng suất",
      "Sản xuất",
      "An",
      "Vỏ A-YY8 VN082311-0060",
      "quality",
      "Lắp tấm chịu áp, kiểm tra tiếp xúc và bổ sung Oni land.",
    ),
    project(
      "project-2",
      "Giảm lỗi",
      "Nâng cao năng suất",
      "Chất lượng",
      "Bình",
      "HOUSING, MCV, EV",
      "quality",
      "Khi khởi động, giảm số shot loại bỏ.",
    ),
    project(
      "project-3",
      "Rút ngắn chu kỳ",
      "Nâng cao năng suất",
      "Kỹ thuật",
      "Cường",
      "COVER FRONT CONTAINER COLOR ASSY(XH)",
      "cycle",
      "Cải tiến thao tác, đồ gá và dây chuyền lắp ráp.",
    ),
    project(
      "project-4",
      "Giảm sử dụng máy nén khí nhà máy",
      "Tiết kiệm năng lượng",
      "Bảo trì",
      "Dũng",
      "Hệ thống khí nén",
      undefined,
      "Xác nhận hiệu quả bằng thiết bị phát hiện rò khí.",
    ),
  ];
  const fieldDefinitions = [
    ...structuredClone(PROJECT_FIELD_BLUEPRINTS),
    ...structuredClone(monthlyFields),
    ...structuredClone(customProjectFields),
    ...structuredClone(customMonthlyFields),
  ];
  const projectFieldTemplates = buildTemplates(fieldDefinitions);
  const monthlyColumns = [
    { id: PLAN_COLUMN_ID, role: "plan" as const, code: "plan", label: "Kế hoạch", sortOrder: 10 },
    {
      id: ACTUAL_COLUMN_ID,
      role: "actual" as const,
      code: "actual",
      label: "Thực tế",
      sortOrder: 20,
    },
  ];
  const monthlySummaryMetrics = fieldDefinitions
    .filter(
      (field) =>
        field.scope === "monthly" &&
        field.ownerType === "library" &&
        field.semanticType === "Number",
    )
    .map((field) => ({
      id: field.id,
      code: field.code,
      label: field.label,
      semanticType: field.semanticType,
      displayMode: field.displayMode,
      displayPrecision: field.displayPrecision,
      prefix: field.prefix,
      suffix: field.suffix,
      sortOrder: field.sortOrder,
      enabled: true,
    }));

  const fieldValues: KkvState["fieldValues"] = [
    ...templateProjectValues("project-1", 1.2, 0.6, 100000, 0.5, 1000, "A"),
    ...templateProjectValues("project-2", 2.1, 1.1, 80000, 0.65, 1500, "B"),
    ...templateProjectValues("project-3", 45, 36, 50000, 3, 5000, "A"),
    { projectId: "project-4", fieldId: "custom-baseline", value: numeric(0.42) },
    { projectId: "project-4", fieldId: "custom-target", value: numeric(0.34) },
    { projectId: "project-4", fieldId: "custom-price", value: numeric(0.11) },
  ];

  const monthlyValues: KkvState["monthlyValues"] = [];
  allMonths.forEach((month) => {
    const quality1Production = 90000 + month * 1000;
    const quality2Production = 70000 + month * 900;
    const cycleProduction = 45000 + month * 500;
    addMonthly(
      monthlyValues,
      "project-1",
      "productionQty",
      month,
      ACTUAL_COLUMN_ID,
      quality1Production,
    );
    addMonthly(monthlyValues, "project-1", "defectRate", month, PLAN_COLUMN_ID, 0.6);
    addMonthly(
      monthlyValues,
      "project-1",
      "defectRate",
      month,
      ACTUAL_COLUMN_ID,
      Math.max(0.55, 1.15 - month * 0.04),
    );
    addMonthly(
      monthlyValues,
      "project-2",
      "productionQty",
      month,
      ACTUAL_COLUMN_ID,
      quality2Production,
    );
    addMonthly(monthlyValues, "project-2", "defectRate", month, PLAN_COLUMN_ID, 1.1);
    addMonthly(
      monthlyValues,
      "project-2",
      "defectRate",
      month,
      ACTUAL_COLUMN_ID,
      Math.max(1, 2 - month * 0.07),
    );
    addMonthly(
      monthlyValues,
      "project-3",
      "productionQty",
      month,
      ACTUAL_COLUMN_ID,
      cycleProduction,
    );
    addMonthly(
      monthlyValues,
      "project-3",
      "actualCycle",
      month,
      ACTUAL_COLUMN_ID,
      Math.max(36, 44 - month * 0.6),
    );
    addMonthly(monthlyValues, "project-4", "custom-output", month, PLAN_COLUMN_ID, 12000);
    addMonthly(
      monthlyValues,
      "project-4",
      "custom-output",
      month,
      ACTUAL_COLUMN_ID,
      10500 + month * 150,
    );
  });

  return {
    selectedYear: DEMO_YEAR,
    projectInformationFields: defaultProjectInformationFields(),
    projectCatalogItems: [
      {
        id: "production",
        kind: "category" as const,
        code: "production",
        label: "Khối sản xuất",
        sortOrder: 10,
        enabled: true,
        parentId: null,
      },
      ...new Map(
        projects
          .flatMap((p) => [
            {
              id: p.strategicMeasureId!,
              kind: "strategicMeasure" as const,
              code: p.strategicMeasureId!,
              label: p.strategicMeasure,
              parentId: p.categoryId,
              sortOrder: 10,
              enabled: true,
            },
            {
              id: p.improvementItemId!,
              kind: "improvementItem" as const,
              code: p.improvementItemId!,
              label: p.improvementItem,
              parentId: p.strategicMeasureId,
              sortOrder: 10,
              enabled: true,
            },
            {
              id: p.departmentId!,
              kind: "department" as const,
              code: p.departmentId!,
              label: p.department,
              parentId: null,
              sortOrder: 10,
              enabled: true,
            },
          ])
          .map((item) => [item.id, item]),
      ).values(),
    ],
    availableYears: [DEMO_YEAR],
    projects,
    fieldDefinitions,
    fieldValues,
    projectMonthlyLayouts: [
      {
        projectId: "project-4",
        rows: [
          { id: "custom-row-output", sortOrder: 10 },
          { id: "custom-row-saving", sortOrder: 20 },
        ],
        placements: [
          { fieldId: "custom-output", rowId: "custom-row-output", sortOrder: 10 },
          { fieldId: "custom-saving", rowId: "custom-row-saving", sortOrder: 20 },
        ],
      },
    ],
    projectFieldConfigs: customProjectFields.map((field) => ({
      projectId: "project-4",
      fieldId: field.id,
      visible: true,
      sortOrder: field.sortOrder,
    })),
    projectMonthlyFieldConfigs: [
      {
        projectId: "project-4",
        fieldId: "custom-output",
        visible: true,
        allowedColumnIds: [PLAN_COLUMN_ID, ACTUAL_COLUMN_ID],
      },
      {
        projectId: "project-4",
        fieldId: "custom-saving",
        visible: true,
        allowedColumnIds: [PLAN_COLUMN_ID, ACTUAL_COLUMN_ID],
        summaryMetricId: "savingUsd",
      },
    ],
    projectFieldTemplates,
    monthlySummaryMetrics,
    summaryProjectColumns: PROJECT_FIELD_BLUEPRINTS.map((field) => ({
      id: `summary-project-column-${field.id}`,
      code: field.id,
      label: field.label,
      parentId: field.parentId,
      columnType: field.columnType,
      sortOrder: field.sortOrder,
      enabled: true,
    })),
    columnGroups: [
      {
        id: "g-target-effect",
        code: "mucTieuHieuQuaThang",
        label: "Mục tiêu hiệu quả tháng",
        sortOrder: 70,
      },
    ],
    monthlyColumns,
    summaryColumns: [
      {
        id: "summary-column-year",
        role: "annual",
        code: "annualTotal",
        label: "Tổng năm",
        months: [...allMonths],
        columnIds: [PLAN_COLUMN_ID, ACTUAL_COLUMN_ID],
        sortOrder: 10,
        enabled: true,
      },
    ],
    summaryRows: [
      {
        id: "summary-row-total",
        code: "grandTotal",
        label: "Tổng cộng",
        showInMonthlyColumns: true,
        summaryColumnIds: ["summary-column-year"],
        sortOrder: 10,
        enabled: true,
      },
      {
        id: "summary-row-cumulative",
        code: "cumulativeTotal",
        label: "Lũy kế",
        showInMonthlyColumns: true,
        summaryColumnIds: ["summary-column-year"],
        sortOrder: 20,
        enabled: true,
      },
      {
        id: "summary-row-cumulative-variance",
        code: "cumulativeVariance",
        label: "Chênh lệch lũy kế",
        showInMonthlyColumns: true,
        summaryColumnIds: ["summary-column-year"],
        sortOrder: 30,
        enabled: true,
      },
    ],
    summaryFormulas: createSummaryFormulas(fieldDefinitions),
    monthlyValues,
    calendarValues: allMonths.map((month) => ({
      fieldId: "workingDays",
      year: DEMO_YEAR,
      month,
      value: workingDays[month - 1],
    })),
    periods: allMonths.map((month) => ({ month, label: `Tháng ${month}` })),
    formulaOverrides: [],
    projectFormulaOverrides: [],
    chartDefinitions,
  };
}

function templateProjectValues(
  projectId: string,
  baseline: number,
  target: number,
  plannedVolume: number,
  laborCost: number,
  budget: number,
  difficulty: string,
): KkvState["fieldValues"] {
  return [
    { projectId, fieldId: "baselineCycle", value: numeric(baseline) },
    { projectId, fieldId: "targetCycle", value: numeric(target) },
    { projectId, fieldId: "plannedVolume", value: numeric(plannedVolume) },
    { projectId, fieldId: "laborCost", value: numeric(laborCost) },
    { projectId, fieldId: "budget", value: numeric(budget) },
    { projectId, fieldId: "targetMonthlyReduction", value: numeric(baseline - target) },
    {
      projectId,
      fieldId: "targetMonthlySaving",
      value: numeric((plannedVolume * laborCost * (baseline - target)) / 100),
    },
    { projectId, fieldId: "difficulty", value: difficulty },
  ];
}

function addMonthly(
  target: KkvState["monthlyValues"],
  projectId: string,
  fieldId: string,
  month: number,
  columnId: string,
  value: number,
) {
  target.push({ projectId, fieldId, year: DEMO_YEAR, month, columnId, value });
}
