import { screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { STATUS_DOT, STATUS_SOFT, StatusBadge, StatusDot } from "@/components/audit/status";
import { CRITERION_STATUSES } from "@/lib/kpi";
import { messages, renderUi } from "../../helpers/render";

describe("status styles", () => {
  it("styles every status", () => {
    for (const map of [STATUS_DOT, STATUS_SOFT])
      expect(Object.keys(map).sort()).toEqual([...CRITERION_STATUSES].sort());
  });
});

describe("StatusDot", () => {
  it("is decorative, coloured by status and extensible", () => {
    const { container } = renderUi(<StatusDot status="COMPLIANT" className="extra" />);
    expect(container.firstChild).toHaveAttribute("aria-hidden", "true");
    expect(container.firstChild).toHaveClass("bg-status-compliant", "extra");
  });
});

describe("StatusBadge", () => {
  it.each(CRITERION_STATUSES)("shows the translated label of %s", (status) => {
    renderUi(<StatusBadge status={status} className="extra" />);
    expect(screen.getByText(messages.status[status])).toHaveClass("extra");
  });
});
