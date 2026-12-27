import { act, screen, waitFor } from "@testing-library/react";
import { toast } from "sonner";
import { describe, expect, it, vi } from "vitest";
import { StatusSelect } from "@/components/audit/status-select";
import type { ActionResult } from "@/lib/action";
import { setCriterionStatusAction } from "@/server/actions/audits";
import { router } from "../../helpers/navigation";
import { messages, renderUi } from "../../helpers/render";

vi.mock("@/server/actions/audits", () => ({ setCriterionStatusAction: vi.fn() }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

const t = messages.status;
const select = () => screen.getByRole("combobox", { name: t.label });

async function choose(result: ActionResult, onChanged = vi.fn()) {
  let resolve!: (value: ActionResult) => void;
  vi.mocked(setCriterionStatusAction).mockReturnValue(new Promise((r) => (resolve = r)) as never);
  const { user } = renderUi(
    <StatusSelect auditCriterionId="r1" status="NOT_HANDLED_YET" onChanged={onChanged} />,
  );
  await user.selectOptions(select(), "COMPLIANT");
  expect(select()).toHaveValue("COMPLIANT");
  expect(select()).toBeDisabled();
  await act(async () => resolve(result));
  await waitFor(() => expect(select()).toBeEnabled());
  return onChanged;
}

describe("StatusSelect", () => {
  it("offers every status", () => {
    renderUi(<StatusSelect auditCriterionId="r1" status="NOT_APPLICABLE" />);
    expect(screen.getAllByRole("option").map((o) => o.textContent)).toEqual([
      t.NOT_HANDLED_YET,
      t.NOT_COMPLIANT,
      t.PARTIALLY_COMPLIANT,
      t.COMPLIANT,
      t.NOT_APPLICABLE,
    ]);
    expect(select()).toHaveValue("NOT_APPLICABLE");
  });

  it("is a plain badge when disabled", () => {
    renderUi(<StatusSelect auditCriterionId="r1" status="COMPLIANT" disabled />);
    expect(screen.queryByRole("combobox")).not.toBeInTheDocument();
    expect(screen.getByText(t.COMPLIANT)).toBeInTheDocument();
  });

  it("applies the choice optimistically, then refreshes", async () => {
    const onChanged = await choose({ ok: true, data: undefined });
    expect(setCriterionStatusAction).toHaveBeenCalledWith("r1", "COMPLIANT");
    expect(onChanged).toHaveBeenCalledWith("COMPLIANT");
    expect(router.refresh).toHaveBeenCalled();
  });

  it("reverts and reports a failure", async () => {
    const onChanged = await choose({ ok: false, error: "audit_archived" });
    expect(select()).toHaveValue("NOT_HANDLED_YET");
    expect(toast.error).toHaveBeenCalledWith(messages.errors.audit_archived);
    expect(onChanged).not.toHaveBeenCalled();
    expect(router.refresh).not.toHaveBeenCalled();
  });
});
