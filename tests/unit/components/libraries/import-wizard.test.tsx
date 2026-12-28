import { fireEvent, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { ImportWizard } from "@/components/libraries/import-wizard";
import { applyImportAction, previewImportAction } from "@/server/actions/libraries";
import type { ImportPlan } from "@/server/import";
import { messages, renderUi } from "../../helpers/render";

vi.mock("@/server/actions/libraries", () => ({
  applyImportAction: vi.fn(),
  previewImportAction: vi.fn(),
}));

const t = messages.import;
const libraries = [
  { id: "l1", name: "RGAA" },
  { id: "l2", name: "OWASP" },
];
const file = new File(["x".repeat(2000)], "criteria.csv", { type: "text/csv" });
const plan = (over: Partial<ImportPlan> = {}): ImportPlan => ({
  libraries: [
    { key: "a", name: "RGAA", isNew: false, toCreate: 2, toUpdate: 1, unchanged: 4 },
  ] as ImportPlan["libraries"],
  errors: [],
  totalRows: 7,
  ...over,
});
const sent = (action: typeof previewImportAction | typeof applyImportAction) =>
  Object.fromEntries(vi.mocked(action).mock.lastCall![0] as FormData);

function setup(props: Partial<React.ComponentProps<typeof ImportWizard>> = {}) {
  return renderUi(
    <ImportWizard scope="org" libraries={libraries} basePath="/libraries" {...props} />,
  );
}
const analyse = () => screen.getByRole("button", { name: t.analyse });
const confirmButton = () => screen.getByRole("button", { name: t.confirm });
const radio = (label: string) => screen.getByRole("radio", { name: new RegExp(label) });

async function preview(result: ImportPlan) {
  vi.mocked(previewImportAction).mockResolvedValue({ ok: true, data: result });
  const view = setup();
  await view.user.upload(screen.getByLabelText(t.dropzone, { selector: "input" }), file);
  await view.user.click(analyse());
  // Not the table: it appears while the button still holds its spinner ("Loading Importer").
  await screen.findByRole("button", { name: t.confirm });
  return view;
}

describe("ImportWizard: file step", () => {
  it("needs a file before analysing and shows its name and size", async () => {
    const { user } = setup();
    expect(analyse()).toBeDisabled();
    expect(screen.getByText(t.formats)).toBeInTheDocument();
    const input = screen.getByLabelText<HTMLInputElement>(t.dropzone, { selector: "input" });
    const click = vi.spyOn(input, "click");
    await user.click(screen.getByRole("button", { name: new RegExp(t.dropzone) }));
    expect(click).toHaveBeenCalled();
    await user.upload(input, file);
    expect(screen.getByText("criteria.csv")).toBeInTheDocument();
    expect(screen.getByText("2 kB")).toBeInTheDocument();
    expect(analyse()).toBeEnabled();
    fireEvent.change(input, { target: { files: null } });
    expect(analyse()).toBeDisabled();
  });

  it("accepts a dropped file, ignoring empty drops", () => {
    setup();
    const zone = screen.getByRole("button", { name: new RegExp(t.dropzone) });
    fireEvent.dragOver(zone);
    expect(zone).toHaveClass("bg-accent/40");
    fireEvent.dragLeave(zone);
    expect(zone).not.toHaveClass("bg-accent/40");
    fireEvent.drop(zone, { dataTransfer: { files: [] } });
    expect(analyse()).toBeDisabled();
    fireEvent.drop(zone, { dataTransfer: { files: [file] } });
    expect(screen.getByText("criteria.csv")).toBeInTheDocument();
    expect(analyse()).toBeEnabled();
  });

  it("disables the existing-library mode when there is no library", () => {
    setup({ libraries: [] });
    expect(radio(t.modeExisting)).toBeDisabled();
    expect(radio(t.modeFile)).toBeChecked();
  });

  it("requires a name for a new library and sends it", async () => {
    vi.mocked(previewImportAction).mockResolvedValue({ ok: true, data: plan() });
    const { user } = setup({ scope: "global" });
    await user.upload(screen.getByLabelText(t.dropzone, { selector: "input" }), file);
    await user.click(radio(t.modeNew));
    expect(analyse()).toBeDisabled();
    await user.type(screen.getByRole("textbox", { name: t.modeNew }), "RGAA 5");
    await user.click(analyse());
    await screen.findByRole("table");
    expect(sent(previewImportAction)).toMatchObject({
      scope: "global",
      mode: "new",
      newLibraryName: "RGAA 5",
      libraryId: "l1",
    });
  });

  it("preselects the initial library and lets another be chosen", async () => {
    vi.mocked(previewImportAction).mockResolvedValue({ ok: true, data: plan() });
    const { user } = setup({ initialLibraryId: "l2" });
    expect(radio(t.modeExisting)).toBeChecked();
    const select = screen.getByRole("combobox", { name: t.modeExisting });
    expect(select).toHaveValue("l2");
    await user.selectOptions(select, "l1");
    await user.upload(screen.getByLabelText(t.dropzone, { selector: "input" }), file);
    await user.click(analyse());
    await screen.findByRole("table");
    expect(sent(previewImportAction)).toMatchObject({ mode: "existing", libraryId: "l1" });
    expect((sent(previewImportAction).file as File).name).toBe("criteria.csv");
  });

  it.each<[string, Record<string, string[]> | undefined, string]>([
    ["unreadable_file", undefined, messages.errors.unreadable_file],
    ["validation", { file: ["validation"] }, messages.errors.validation],
    ["validation", { file: ["some_detail"] }, `${messages.errors.validation} — some_detail`],
    [
      "validation",
      { file: ["password_mismatch"] },
      `${messages.errors.validation} — ${messages.validation.password_mismatch}`,
    ],
  ])("shows the analysis error %s %o", async (error, fieldErrors, text) => {
    vi.mocked(previewImportAction).mockResolvedValue({ ok: false, error, fieldErrors });
    const { user } = setup();
    await user.upload(screen.getByLabelText(t.dropzone, { selector: "input" }), file);
    await user.click(analyse());
    expect(await screen.findByRole("alert")).toHaveTextContent(text);
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
  });
});

describe("ImportWizard: preview and result", () => {
  it("shows the plan, new libraries flagged, and goes back", async () => {
    const { user } = await preview(
      plan({
        libraries: [
          { key: "n", name: "Fresh", isNew: true, toCreate: 0, toUpdate: 0, unchanged: 0 },
        ] as ImportPlan["libraries"],
      }),
    );
    expect(screen.getByRole("row", { name: /Fresh/ })).toHaveTextContent(t.newLibrary);
    expect(confirmButton()).toBeEnabled();
    await user.click(screen.getByRole("button", { name: t.back }));
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
    expect(screen.getByText("criteria.csv")).toBeInTheDocument();
  });

  it("disables the import when nothing would change", async () => {
    await preview(plan({ libraries: [] }));
    expect(screen.getByText(t.nothingToImport)).toBeInTheDocument();
    expect(confirmButton()).toBeDisabled();
  });

  it("lists row errors (at most 200) and blocks the import", async () => {
    const errors = Array.from({ length: 201 }, (_, i) => ({
      line: i + 2,
      field: "name",
      code: i === 0 ? "password_mismatch" : "custom_code",
    })) as ImportPlan["errors"];
    await preview(plan({ errors }));
    expect(screen.getByRole("heading", { name: "201 erreurs" })).toBeInTheDocument();
    expect(screen.getByText("Ligne 2")).toBeInTheDocument();
    expect(screen.getByText(messages.validation.password_mismatch)).toBeInTheDocument();
    expect(screen.getAllByText("custom_code")).toHaveLength(199);
    expect(screen.queryByText("Ligne 202")).not.toBeInTheDocument();
    expect(confirmButton()).toBeDisabled();
  });

  it("imports, links to the libraries and allows another import", async () => {
    vi.mocked(applyImportAction).mockResolvedValue({
      ok: true,
      data: {
        created: 2,
        updated: 1,
        basePath: "/libraries",
        libraries: [{ id: "l1", name: "RGAA", slug: "rgaa" }],
      },
    });
    const { user } = await preview(plan());
    await user.click(confirmButton());
    expect(await screen.findByRole("heading", { name: t.doneTitle })).toBeInTheDocument();
    expect(screen.getByText("2 critère(s) créé(s), 1 mis à jour.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "RGAA" })).toHaveAttribute("href", "/libraries/rgaa");
    expect(screen.getByRole("link", { name: t.backToLibraries })).toHaveAttribute(
      "href",
      "/libraries",
    );
    expect(sent(applyImportAction)).toMatchObject({ scope: "org", mode: "file" });
    await user.click(screen.getByRole("button", { name: t.importAnother }));
    expect(screen.getByText(t.formats)).toBeInTheDocument();
    expect(analyse()).toBeDisabled();
  });

  it("shows an import failure and stays on the preview", async () => {
    vi.mocked(applyImportAction).mockResolvedValue({ ok: false, error: "forbidden" });
    const { user } = await preview(plan());
    await user.click(confirmButton());
    expect(await screen.findByRole("alert")).toHaveTextContent(messages.errors.forbidden);
    expect(screen.getByRole("table")).toBeInTheDocument();
  });
});
