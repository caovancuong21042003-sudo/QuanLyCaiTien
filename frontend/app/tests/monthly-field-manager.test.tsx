// @vitest-environment jsdom
import { act, useState } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import { createSeedState } from "../../test-data/seed";
import { MonthlyFieldManagerDialog } from "../components/projects/MonthlyFieldManagerDialog";
import { monthlyLayoutForProject } from "../domain/metadata";

vi.mock("../context/toast-context", () => ({ useToast: () => ({ showToast: vi.fn() }) }));

it(
  "appends a separate layout row for each newly created monthly field",
  { timeout: 15_000 },
  async () => {
    Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
    const initialState = createSeedState();
    const project = initialState.projects[0];
    const previousLayout = monthlyLayoutForProject(initialState, project.id, true);
    let latest = initialState;

    function Probe() {
      const [state, setState] = useState(initialState);
      latest = state;
      return (
        <MonthlyFieldManagerDialog
          open
          state={state}
          projectId={project.id}
          updateState={setState}
          onClose={vi.fn()}
          onConfigureFormula={vi.fn()}
        />
      );
    }

    const click = async (text: string) => {
      const button = [
        ...document.querySelectorAll<HTMLButtonElement>('[role="dialog"] button'),
      ].find((candidate) => candidate.textContent === text)!;
      await act(async () => button.click());
    };
    const createField = async (name: string) => {
      await click("Tạo trường riêng");
      const input = document.activeElement as HTMLInputElement;
      await act(async () => {
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(
          input,
          name,
        );
        input.dispatchEvent(new Event("input", { bubbles: true }));
      });
      await click("Tạo trường");
    };

    const host = document.createElement("div");
    document.body.append(host);
    const root = createRoot(host);
    try {
      await act(async () => root.render(<Probe />));
      await createField("Mức tiêu thụ điện");
      await createField("Đơn giá điện theo tháng");
      await click("Sắp xếp hiển thị");
      const layout = monthlyLayoutForProject(latest, project.id, true);
      expect(layout.rows.slice(0, -2)).toEqual(previousLayout.rows);
      expect(layout.placements.slice(0, -2)).toEqual(previousLayout.placements);
      const newFieldIds = latest.fieldDefinitions.slice(-2).map((field) => field.id);
      expect(layout.placements.slice(-2)).toEqual(
        layout.rows.slice(-2).map((row, index) => ({
          fieldId: newFieldIds[index],
          rowId: row.id,
          sortOrder: 10,
        })),
      );
      const cards = [...document.querySelectorAll('[role="dialog"] .MuiCard-root')];
      expect(cards.at(-2)?.textContent).toContain("Mức tiêu thụ điện");
      expect(cards.at(-1)?.textContent).toContain("Đơn giá điện theo tháng");
    } finally {
      await act(async () => root.unmount());
      host.remove();
    }
  },
);
