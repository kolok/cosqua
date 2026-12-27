import { screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { AuthShell } from "@/components/auth/auth-card";
import { GitHubButton, OrDivider } from "@/components/auth/github-button";
import { LoginForm } from "@/components/auth/login-form";
import { ForgotPasswordForm, ResetPasswordForm } from "@/components/auth/password-forms";
import { SignupForm } from "@/components/auth/signup-form";
import {
  forgotPasswordAction,
  githubLoginAction,
  loginAction,
  resetPasswordAction,
  signupAction,
} from "@/server/actions/auth";
import { messages, renderUi } from "../helpers/render";

vi.mock("@/server/actions/auth", () => ({
  forgotPasswordAction: vi.fn(),
  githubLoginAction: vi.fn(),
  loginAction: vi.fn(),
  resetPasswordAction: vi.fn(),
  signupAction: vi.fn(),
}));

const t = messages.auth;
const sent = (action: (...args: never[]) => unknown) =>
  Object.fromEntries(vi.mocked(action).mock.lastCall!.at(-1) as unknown as FormData);

describe("AuthShell", () => {
  it("shows the title, and the description and footer when given", () => {
    const { rerender } = renderUi(
      <AuthShell title="Titre" description="Aide" footer="Pied">
        contenu
      </AuthShell>,
    );
    expect(screen.getByRole("heading", { name: "Titre" })).toBeInTheDocument();
    expect(screen.getByText("Aide")).toBeInTheDocument();
    expect(screen.getByText("Pied")).toBeInTheDocument();
    rerender(<AuthShell title="Titre">contenu</AuthShell>);
    expect(screen.queryByText("Aide")).not.toBeInTheDocument();
    expect(screen.queryByText("Pied")).not.toBeInTheDocument();
  });
});

describe("GitHubButton and OrDivider", () => {
  it("submits the callback URL", async () => {
    const { user } = renderUi(await GitHubButton({ callbackUrl: "/projects" }));
    await user.click(screen.getByRole("button", { name: t.continueWithGithub }));
    expect(sent(githubLoginAction)).toEqual({ callbackUrl: "/projects" });
  });

  it("goes to the dashboard by default", async () => {
    const { container } = renderUi(await GitHubButton({}));
    expect(container.querySelector("input[name=callbackUrl]")).toHaveValue("/dashboard");
  });

  it("renders the divider", async () => {
    renderUi(await OrDivider());
    expect(screen.getByText(t.or)).toBeInTheDocument();
  });
});

describe("LoginForm", () => {
  it("submits the credentials and shows the returned error", async () => {
    vi.mocked(loginAction).mockResolvedValue({ ok: false, error: "invalid_credentials" });
    const { user } = renderUi(<LoginForm callbackUrl="/projects" />);
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    await user.type(screen.getByLabelText(t.email), "ada@example.test");
    await user.type(document.querySelector("#password")!, "secret-password");
    await user.click(screen.getByRole("button", { name: t.signIn }));
    expect(await screen.findByRole("alert")).toHaveTextContent(messages.errors.invalid_credentials);
    expect(sent(loginAction)).toEqual({
      callbackUrl: "/projects",
      email: "ada@example.test",
      password: "secret-password",
    });
  });

  it("shows the initial (OAuth) error, unknown codes falling back to a generic text", () => {
    renderUi(<LoginForm initialError="no_such_code" />);
    expect(screen.getByRole("alert")).toHaveTextContent(messages.errors.unexpected);
  });
});

describe("SignupForm", () => {
  async function submit() {
    const { user } = renderUi(<SignupForm />);
    await user.type(screen.getByLabelText(t.name), "Ada");
    await user.type(screen.getByLabelText(t.email), "ada@example.test");
    await user.type(screen.getByLabelText(t.password), "password-1");
    await user.type(screen.getByLabelText(t.confirmPassword), "password-2");
    await user.click(screen.getByRole("button", { name: t.createAccount }));
  }

  it("submits the form and shows field errors", async () => {
    vi.mocked(signupAction).mockResolvedValue({
      ok: false,
      error: "validation",
      fieldErrors: { confirm: ["password_mismatch"] },
    });
    await submit();
    expect(await screen.findByText(messages.validation.password_mismatch)).toBeInTheDocument();
    expect(sent(signupAction)).toEqual({
      name: "Ada",
      email: "ada@example.test",
      password: "password-1",
      confirm: "password-2",
    });
  });

  it("shows errors that concern no field", async () => {
    vi.mocked(signupAction).mockResolvedValue({ ok: false, error: "unexpected" });
    await submit();
    expect(await screen.findByRole("alert")).toHaveTextContent(messages.errors.unexpected);
  });
});

describe("ForgotPasswordForm", () => {
  it("confirms that the email was sent", async () => {
    vi.mocked(forgotPasswordAction).mockResolvedValue({ ok: true, data: undefined });
    const { user } = renderUi(<ForgotPasswordForm />);
    await user.type(screen.getByLabelText(t.email), "ada@example.test");
    await user.click(screen.getByRole("button", { name: t.sendResetLink }));
    expect(await screen.findByText(t.resetEmailSent)).toBeInTheDocument();
    expect(sent(forgotPasswordAction)).toEqual({ email: "ada@example.test" });
  });

  it("shows a validation error", async () => {
    vi.mocked(forgotPasswordAction).mockResolvedValue({
      ok: false,
      error: "validation",
      fieldErrors: { _: ["invalid_email"] },
    });
    const { user } = renderUi(<ForgotPasswordForm />);
    await user.type(screen.getByLabelText(t.email), "ada@example.test");
    await user.click(screen.getByRole("button", { name: t.sendResetLink }));
    expect(await screen.findByText(messages.validation.invalid_email)).toBeInTheDocument();
  });
});

describe("ResetPasswordForm", () => {
  async function submit() {
    const { user } = renderUi(<ResetPasswordForm token="tok-1234567890" />);
    await user.type(screen.getByLabelText(t.newPassword), "password-1");
    await user.type(screen.getByLabelText(t.confirmPassword), "password-1");
    await user.click(screen.getByRole("button", { name: t.updatePassword }));
    await waitFor(() => expect(resetPasswordAction).toHaveBeenCalled());
  }

  it("sends the token and links to the login page once updated", async () => {
    vi.mocked(resetPasswordAction).mockResolvedValue({ ok: true, data: undefined });
    await submit();
    expect(await screen.findByText(t.passwordUpdated)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: t.signIn })).toHaveAttribute("href", "/login");
    expect(sent(resetPasswordAction)).toMatchObject({ token: "tok-1234567890" });
  });

  it("shows an expired token", async () => {
    vi.mocked(resetPasswordAction).mockResolvedValue({ ok: false, error: "invalid_token" });
    await submit();
    expect(await screen.findByRole("alert")).toHaveTextContent(messages.errors.invalid_token);
  });

  it("shows field errors", async () => {
    vi.mocked(resetPasswordAction).mockResolvedValue({
      ok: false,
      error: "validation",
      fieldErrors: { password: ["password_too_short"] },
    });
    await submit();
    expect(await screen.findByText(messages.validation.password_too_short)).toBeInTheDocument();
  });
});
