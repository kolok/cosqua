/** Behaviour shared by every form bound to a Server Action (useKeepFormValues, useActionFeedback). */
import { act, fireEvent, screen, waitFor } from "@testing-library/react";
import { toast } from "sonner";
import { describe, expect, it, vi } from "vitest";
import { NewAuditForm } from "@/components/audit/new-audit-form";
import { LoginForm } from "@/components/auth/login-form";
import { ForgotPasswordForm, ResetPasswordForm } from "@/components/auth/password-forms";
import { SignupForm } from "@/components/auth/signup-form";
import { Comments } from "@/components/criteria/comments";
import { CriteriaManager } from "@/components/libraries/criteria-manager";
import { LibraryForm } from "@/components/libraries/library-form";
import { OrganizationForm } from "@/components/org/organization-form";
import { ProjectForm } from "@/components/projects/project-form";
import { ResourceDialog } from "@/components/projects/resource-dialog";
import { AIProvidersManager } from "@/components/settings/ai-providers";
import { Members } from "@/components/settings/members";
import { TagsManager } from "@/components/settings/tags";
import { saveAIProviderAction } from "@/server/actions/ai-providers";
import { createAuditAction } from "@/server/actions/audits";
import * as authActions from "@/server/actions/auth";
import { addCommentAction } from "@/server/actions/comments";
import { createLibraryAction, saveCriterionAction } from "@/server/actions/libraries";
import { addMemberAction } from "@/server/actions/members";
import { createProjectAction } from "@/server/actions/projects";
import { saveResourceAction } from "@/server/actions/resources";
import { saveTagAction } from "@/server/actions/tags";
import type { ActionResult } from "@/lib/action";
import en from "../../../messages/en.json";
import { messages, renderUi } from "../helpers/render";

vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("@/server/actions/ai-providers", () => ({ saveAIProviderAction: vi.fn() }));
vi.mock("@/server/actions/audits", () => ({ createAuditAction: vi.fn() }));
vi.mock("@/server/actions/auth", () => ({
  forgotPasswordAction: vi.fn(),
  loginAction: vi.fn(),
  logoutAction: vi.fn(),
  resetPasswordAction: vi.fn(),
  signupAction: vi.fn(),
}));
vi.mock("@/server/actions/comments", () => ({ addCommentAction: vi.fn() }));
vi.mock("@/server/actions/libraries", () => ({
  createLibraryAction: vi.fn(),
  saveCriterionAction: vi.fn(),
}));
vi.mock("@/server/actions/members", () => ({ addMemberAction: vi.fn() }));
vi.mock("@/server/actions/preferences", () => ({ setLocaleAction: vi.fn() }));
vi.mock("@/server/actions/projects", () => ({ createProjectAction: vi.fn() }));
vi.mock("@/server/actions/resources", () => ({ saveResourceAction: vi.fn() }));
vi.mock("@/server/actions/tags", () => ({ saveTagAction: vi.fn() }));

type FormAction = (prev: ActionResult | null, data: FormData) => Promise<ActionResult>;
const failure: ActionResult = { ok: false, error: "unexpected" };
const success: ActionResult = { ok: true, data: undefined };
const organizationAction = vi.fn<FormAction>();
const noop = () => {};

const field = (name: string) => document.querySelector<HTMLInputElement>(`form [name=${name}]`)!;
/** Submits like the browser would, native validation aside. */
const submit = (name: string) => act(async () => field(name).form!.requestSubmit());
const deferred = () => {
  let resolve!: (result: ActionResult) => void;
  const promise = new Promise<ActionResult>((r) => (resolve = r));
  return { promise, resolve };
};

const library = {
  id: "l1",
  name: "RGAA",
  description: "",
  criteriaCount: 1,
  isGlobal: false,
  alreadyActive: false,
};
const auditForm = (
  <NewAuditForm
    projectId="p1"
    projectSlug="site"
    libraries={[library, { ...library, id: "l2", name: "OWASP" }]}
  />
);
const membersForm = <Members members={[]} currentUserId="me" canManage />;

describe("a failed save keeps what the user typed", () => {
  it.each<[string, React.ReactNode, FormAction, string, string?]>([
    ["LoginForm", <LoginForm key="f" />, authActions.loginAction, "email"],
    ["SignupForm", <SignupForm key="f" />, authActions.signupAction, "name"],
    [
      "ForgotPasswordForm",
      <ForgotPasswordForm key="f" />,
      authActions.forgotPasswordAction,
      "email",
    ],
    [
      "ResetPasswordForm",
      <ResetPasswordForm key="f" token="t" />,
      authActions.resetPasswordAction,
      "password",
    ],
    [
      "OrganizationForm",
      <OrganizationForm key="f" action={organizationAction} submitLabel="OK" />,
      organizationAction,
      "name",
    ],
    ["ProjectForm", <ProjectForm key="f" cancelHref="/" />, createProjectAction, "name"],
    [
      "ResourceForm",
      <ResourceDialog key="f" projectId="p1" open onOpenChange={noop} />,
      saveResourceAction,
      "name",
    ],
    ["LibraryForm", <LibraryForm key="f" scope="org" />, createLibraryAction, "name"],
    [
      "CriterionForm",
      <CriteriaManager key="f" libraryId="l1" criteria={[]} editable />,
      saveCriterionAction,
      "publicId",
      messages.criteria.new,
    ],
    ["TagForm", <TagsManager key="f" tags={[]} />, saveTagAction, "name"],
    ["AddMemberForm", membersForm, addMemberAction, "email"],
    [
      "ProviderForm",
      <AIProvidersManager key="f" providers={[]} />,
      saveAIProviderAction,
      "name",
      messages.aiProviders.add,
    ],
  ])("%s", async (_name, ui, action, name, openLabel) => {
    vi.mocked(action).mockResolvedValue(failure);
    const { user } = renderUi(ui);
    if (openLabel) await user.click(screen.getAllByRole("button", { name: openLabel })[0]);
    field(name).form!.noValidate = true;
    fireEvent.change(field(name), { target: { value: "typed@example.test" } });
    await submit(name);
    await waitFor(() => expect(action).toHaveBeenCalledOnce());
    expect(field(name)).toHaveValue("typed@example.test");
  });

  it("the provider type sent again is the one displayed", async () => {
    vi.mocked(saveAIProviderAction).mockResolvedValue(failure);
    const { user } = renderUi(<AIProvidersManager providers={[]} />);
    await user.click(screen.getAllByRole("button", { name: messages.aiProviders.add })[0]);
    field("name").form!.noValidate = true;
    await user.selectOptions(field("type"), "OPENAI_COMPATIBLE");
    await submit("name");
    await submit("name");
    expect(field("type")).toHaveValue("OPENAI_COMPATIBLE");
    const types = vi.mocked(saveAIProviderAction).mock.calls.map(([, data]) => data.get("type"));
    expect(types).toEqual(["OPENAI_COMPATIBLE", "OPENAI_COMPATIBLE"]);
  });
});

describe("the result of an action is announced once", () => {
  it("an error is not repeated by later interactions", async () => {
    vi.mocked(createAuditAction).mockResolvedValue(failure);
    const { user } = renderUi(auditForm);
    await user.click(screen.getByRole("radio", { name: /RGAA/ }));
    await submit("projectId");
    await user.click(screen.getByRole("radio", { name: /OWASP/ }));
    await user.click(screen.getByRole("radio", { name: /RGAA/ }));
    expect(toast.error).toHaveBeenCalledExactlyOnceWith(messages.errors.unexpected);
  });

  it("a success clears the form once, not the next value being typed", async () => {
    vi.mocked(addMemberAction).mockResolvedValue(success);
    const { rerender } = renderUi(membersForm);
    const type = (value: string) => fireEvent.change(field("email"), { target: { value } });
    type("ada@example.test");
    await submit("email");
    expect(field("email")).toHaveValue("");
    type("bob@");
    rerender(<Members members={[]} currentUserId="me" canManage />);
    expect(field("email")).toHaveValue("bob@");
    expect(toast.success).toHaveBeenCalledOnce();
  });

  it("the same error is announced again after another attempt", async () => {
    vi.mocked(createProjectAction).mockImplementation(async () => ({ ...failure }));
    renderUi(<ProjectForm cancelHref="/" />);
    field("name").form!.noValidate = true;
    await submit("name");
    await submit("name");
    expect(toast.error).toHaveBeenCalledTimes(2);
  });
});

it("a form cannot be submitted twice while pending", async () => {
  const pending = deferred();
  vi.mocked(createAuditAction).mockReturnValue(pending.promise);
  const { user } = renderUi(auditForm);
  await user.click(screen.getByRole("radio", { name: /RGAA/ }));
  const button = screen.getByRole("button", { name: messages.audits.start });
  expect(button).toBeEnabled();
  await user.click(button);
  expect(button).toBeDisabled();
  await act(async () => pending.resolve(failure));
  expect(button).toBeEnabled();
});

it.each(["account_not_linked", "oauth_error"] as const)("explains the login error %s", (code) => {
  renderUi(<LoginForm initialError={code} />);
  expect(messages.errors[code]).toBeTruthy();
  expect(en.errors[code]).toBeTruthy();
  expect(screen.getByRole("alert")).toHaveTextContent(messages.errors[code]);
});

describe("Ctrl+Enter in a comment", () => {
  const editor = () => screen.getByRole("textbox");
  const ctrlEnter = () =>
    act(async () => void fireEvent.keyDown(editor(), { key: "Enter", ctrlKey: true }));
  const show = () =>
    renderUi(
      <Comments
        auditCriterionId="ac1"
        comments={[]}
        currentUserId="me"
        canCreate
        canModerate={false}
      />,
    );

  it("does not send an empty comment", async () => {
    show();
    fireEvent.change(editor(), { target: { value: "  " } });
    await ctrlEnter();
    expect(addCommentAction).not.toHaveBeenCalled();
  });

  it("does not send the same comment twice", async () => {
    const pending = deferred();
    vi.mocked(addCommentAction).mockReturnValue(pending.promise);
    show();
    fireEvent.change(editor(), { target: { value: "Hello" } });
    await ctrlEnter();
    await ctrlEnter();
    expect(addCommentAction).toHaveBeenCalledExactlyOnceWith("ac1", "Hello");
    await act(async () => pending.resolve(success));
    expect(editor()).toHaveValue("");
  });
});
