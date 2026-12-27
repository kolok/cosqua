import { screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import ForbiddenPage from "@/app/(bare)/forbidden/page";
import OnboardingPage, * as onboarding from "@/app/(bare)/onboarding/page";
import ForgotPasswordPage, * as forgot from "@/app/(public)/forgot-password/page";
import LoginPage, * as login from "@/app/(public)/login/page";
import LandingPage from "@/app/(public)/page";
import ResetPasswordPage from "@/app/(public)/reset-password/[token]/page";
import SignupPage, * as signup from "@/app/(public)/signup/page";
import RootLayout, { metadata, viewport } from "@/app/layout";
import NotFound from "@/app/not-found";
import { GitHubButton } from "@/components/auth/github-button";
import { getCurrentUser, getOrgContext, requireUser } from "@/lib/session";
import { orgContext } from "../helpers/fixtures";
import { expectRedirect } from "../helpers/navigation";
import { messages, renderUi } from "../helpers/render";

const authModule = vi.hoisted(() => ({ githubEnabled: false }));

vi.mock("@/auth", () => authModule);
vi.mock("@/lib/session", () => ({
  getCurrentUser: vi.fn(),
  getOrgContext: vi.fn(),
  requireUser: vi.fn(),
}));
vi.mock("@/server/actions/auth", () => ({
  forgotPasswordAction: vi.fn(),
  loginAction: vi.fn(),
  resetPasswordAction: vi.fn(),
  signupAction: vi.fn(),
}));
vi.mock("@/server/actions/organizations", () => ({ createOrganizationAction: vi.fn() }));
// Async server components cannot be rendered as children on the client.
vi.mock("@/components/auth/github-button", () => ({
  GitHubButton: vi.fn(() => <button>GitHub</button>),
  OrDivider: () => null,
}));
vi.mock("next/font/google", () => ({
  Geist: () => ({ variable: "sans" }),
  Geist_Mono: () => ({ variable: "mono" }),
}));

const { user } = orgContext();
const loginProps = (searchParams: Record<string, string | string[]> = {}) => ({
  params: Promise.resolve({}),
  searchParams: Promise.resolve(searchParams),
});
const callbackInput = () => document.querySelector("input[name=callbackUrl]");

beforeEach(() => {
  authModule.githubEnabled = false;
});

describe("landing page", () => {
  it("presents the app to visitors", async () => {
    renderUi(await LandingPage());
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(messages.landing.title);
    expect(screen.getAllByRole("heading", { level: 2 })).toHaveLength(4);
    const signupLinks = screen.getAllByRole("link", { name: messages.landing.getStarted });
    for (const link of signupLinks) expect(link).toHaveAttribute("href", "/signup");
  });
});

it("landing, login and signup send signed-in users to the dashboard", async () => {
  vi.mocked(getCurrentUser).mockResolvedValue(user);
  await expectRedirect(LandingPage(), "/dashboard");
  await expectRedirect(LoginPage(loginProps()), "/dashboard");
  await expectRedirect(SignupPage(), "/dashboard");
});

describe("login page", () => {
  it("passes the callback URL to the form, without GitHub by default", async () => {
    renderUi(await LoginPage(loginProps({ callbackUrl: "/projects" })));
    expect(callbackInput()).toHaveValue("/projects");
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "GitHub" })).not.toBeInTheDocument();
  });

  it("offers GitHub when enabled", async () => {
    authModule.githubEnabled = true;
    renderUi(await LoginPage(loginProps({ callbackUrl: "/projects" })));
    expect(screen.getByRole("button", { name: "GitHub" })).toBeInTheDocument();
    expect(vi.mocked(GitHubButton).mock.lastCall![0]).toEqual({ callbackUrl: "/projects" });
  });

  it.each([
    ["OAuthAccountNotLinked", "account_not_linked"],
    ["Configuration", "oauth_error"],
  ])("maps the OAuth error %s to a code for the form", async (error, code) => {
    const page = await LoginPage(loginProps({ error, callbackUrl: ["/a", "/b"] }));
    const form = page.props.children.at(-1);
    expect(form.props).toEqual({ callbackUrl: undefined, initialError: code });
    renderUi(page);
    expect(screen.getByRole("alert")).toBeInTheDocument();
    expect(callbackInput()).toHaveValue("/dashboard");
  });
});

describe("signup page", () => {
  it("shows the form, and GitHub (towards onboarding) when enabled", async () => {
    const { unmount } = renderUi(await SignupPage());
    expect(screen.getByLabelText(messages.auth.confirmPassword)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "GitHub" })).not.toBeInTheDocument();
    unmount();
    authModule.githubEnabled = true;
    renderUi(await SignupPage());
    expect(vi.mocked(GitHubButton).mock.lastCall![0]).toEqual({ callbackUrl: "/onboarding" });
  });
});

describe("password pages", () => {
  it("forgot password links back to the login page", async () => {
    renderUi(await ForgotPasswordPage());
    expect(screen.getByLabelText(messages.auth.email)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: messages.auth.backToSignIn })).toHaveAttribute(
      "href",
      "/login",
    );
  });

  it("reset password uses the token of the URL", async () => {
    const page = await ResetPasswordPage({
      params: Promise.resolve({ token: "tok" }),
      searchParams: Promise.resolve({}),
    });
    renderUi(page);
    expect(document.querySelector("input[name=token]")).toHaveValue("tok");
  });
});

describe("onboarding page", () => {
  const t = messages.onboarding;

  it("welcomes users without organization", async () => {
    vi.mocked(getOrgContext).mockResolvedValue(null);
    renderUi(await OnboardingPage());
    expect(requireUser).toHaveBeenCalled();
    expect(screen.getByRole("heading", { name: t.title })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: t.backToApp })).not.toBeInTheDocument();
  });

  it("lets members create another organization or go back", async () => {
    vi.mocked(getOrgContext).mockResolvedValue(orgContext());
    renderUi(await OnboardingPage());
    expect(screen.getByRole("heading", { name: t.titleAnother })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: t.backToApp })).toHaveAttribute("href", "/dashboard");
  });
});

it("error pages link to the dashboard", async () => {
  for (const [Page, title] of [
    [ForbiddenPage, messages.errorsPage.forbiddenTitle],
    [NotFound, messages.errorsPage.notFoundTitle],
  ] as const) {
    const { unmount } = renderUi(await Page());
    expect(screen.getByRole("heading", { name: title })).toBeInTheDocument();
    expect(screen.getByRole("link")).toHaveAttribute("href", "/dashboard");
    unmount();
  }
});

it("translates the page titles", async () => {
  expect(await login.generateMetadata()).toEqual({ title: messages.auth.signIn });
  expect(await signup.generateMetadata()).toEqual({ title: messages.auth.signUp });
  expect(await forgot.generateMetadata()).toEqual({ title: messages.auth.forgotPassword });
  expect(await onboarding.generateMetadata()).toEqual({ title: messages.onboarding.title });
});

it("the root layout sets the language and the fonts", async () => {
  const html = await RootLayout({ children: "content", params: Promise.resolve({}) });
  expect(html.type).toBe("html");
  expect(html.props.lang).toBe("fr");
  expect(html.props.className).toContain("sans mono");
  expect(metadata.title).toMatchObject({ default: "COSQUA" });
  expect(viewport.themeColor).toHaveLength(2);
});
