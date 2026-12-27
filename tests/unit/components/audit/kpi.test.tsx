import { screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import {
  AuditKpiPanel,
  CompactKpi,
  formatPercent,
  StatusBar,
  StatusLegend,
} from "@/components/audit/kpi";
import type { AuditKpis } from "@/lib/kpi";
import { renderUi } from "../../helpers/render";

const kpis: AuditKpis = {
  counts: {
    ALL: 10,
    COMPLIANT: 4,
    PARTIALLY_COMPLIANT: 2,
    NOT_COMPLIANT: 1,
    NOT_APPLICABLE: 0,
    NOT_HANDLED_YET: 3,
  },
  completion: 70,
  compliance: { compliant: 57.14, partiallyCompliant: 28.57 } as AuditKpis["compliance"],
};
const empty: AuditKpis = {
  ...kpis,
  counts: {
    ALL: 0,
    COMPLIANT: 0,
    PARTIALLY_COMPLIANT: 0,
    NOT_COMPLIANT: 0,
    NOT_APPLICABLE: 0,
    NOT_HANDLED_YET: 0,
  },
};

describe("formatPercent", () => {
  it.each([
    [0, "0 %"],
    [100, "100 %"],
    [57.14, "57.1 %"],
  ])("formats %s", (value, text) => expect(formatPercent(value)).toBe(text));
});

describe("StatusBar", () => {
  it("describes every status and draws one segment per non-empty one", () => {
    renderUi(<StatusBar kpis={kpis} />);
    const bar = screen.getByRole("img");
    expect(bar).toHaveAccessibleName(
      "Conforme: 4, Partiellement conforme: 2, Non conforme: 1, Non applicable: 0, À traiter: 3",
    );
    expect([...bar.children].map((s) => (s as HTMLElement).style.width)).toEqual([
      "40%",
      "20%",
      "10%",
      "30%",
    ]);
  });

  it("is empty for an audit without criteria", () => {
    renderUi(<StatusBar kpis={empty} />);
    expect(screen.getByRole("img")).toBeEmptyDOMElement();
  });
});

describe("StatusLegend", () => {
  it("lists all statuses with their count", () => {
    renderUi(<StatusLegend kpis={kpis} />);
    expect(screen.getAllByRole("listitem").map((i) => i.textContent)).toEqual([
      "À traiter 3",
      "Non conforme 1",
      "Partiellement conforme 2",
      "Conforme 4",
      "Non applicable 0",
    ]);
  });
});

describe("AuditKpiPanel and CompactKpi", () => {
  it("shows the headline figures", () => {
    renderUi(<AuditKpiPanel kpis={kpis} />);
    for (const text of ["70 %", "7 / 10 critères traités", "57.1 %", "28.6 %", "critères"])
      expect(screen.getByText(text)).toBeInTheDocument();
    expect(screen.getByText("Non conformes").nextSibling).toHaveTextContent("1");
    expect(screen.getByRole("img")).toBeInTheDocument();
  });

  it("shows the short summary", () => {
    renderUi(<CompactKpi kpis={kpis} />);
    expect(screen.getByText("70 % traités")).toBeInTheDocument();
    expect(screen.getByText("57.1 % conformes")).toBeInTheDocument();
  });
});
