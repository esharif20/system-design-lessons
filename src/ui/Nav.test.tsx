// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Footer } from "./Footer";
import { NAV_LINKS } from "./links";
import { Nav, authButton } from "./Nav";

afterEach(cleanup);

describe("nav", () => {
  it("offers GitHub sign-in until /api/me says otherwise", () => {
    expect(authButton(null).text).toBe("Sign in with GitHub");
    expect(authButton({ signedIn: false, owner: false }).text).toBe("Sign in with GitHub");
    expect(authButton({ signedIn: true, owner: false, login: "ada" }).text).toBe("@ada");
  });

  it("signs in with a POST, never a GET link the server would 404", async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ url: "https://github.com/login/oauth/authorize" })));
    vi.stubGlobal("fetch", fetchMock);
    const assign = vi.fn();
    vi.stubGlobal("location", { ...window.location, pathname: "/books", assign });
    render(<Nav initialMe={null} />);
    fireEvent.click(screen.getAllByText("Sign in with GitHub")[0]);
    await vi.waitFor(() => expect(assign).toHaveBeenCalledWith("https://github.com/login/oauth/authorize"));
    expect(fetchMock).toHaveBeenCalledWith("/api/auth/sign-in/social", expect.objectContaining({ method: "POST" }));
    vi.unstubAllGlobals();
  });

  it("renders every link on the server, so it works with JS off", () => {
    const html = renderToStaticMarkup(<Nav initialMe={null} />);
    for (const l of NAV_LINKS) expect(html).toContain(l.label);
    expect(html).toContain("Sign in with GitHub");
  });

  it("footer repeats the links", () => {
    const html = renderToStaticMarkup(<Footer />);
    for (const l of NAV_LINKS) expect(html).toContain(`href="${l.href}"`);
  });

  it("phone menu opens with all links and closes on Esc", () => {
    render(<Nav initialMe={null} />);
    const trigger = screen.getByRole("button", { name: "Open menu" });
    expect(trigger.getAttribute("aria-expanded")).toBe("false");
    expect(screen.queryByRole("dialog", { name: "Site navigation" })).toBeNull();

    fireEvent.click(trigger);
    const sheet = screen.getByRole("dialog", { name: "Site navigation" });
    expect(trigger.getAttribute("aria-expanded")).toBe("true");
    for (const l of NAV_LINKS) {
      const link = within(sheet).getByRole("link", { name: l.label });
      expect(link.getAttribute("href")).toBe(l.href);
    }

    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("dialog", { name: "Site navigation" })).toBeNull();
    expect(trigger.getAttribute("aria-expanded")).toBe("false");
  });

  it("account pill opens a menu with login and explicit Sign out", () => {
    render(<Nav initialMe={{ signedIn: true, owner: true, login: "dev-owner" }} />);
    const pill = screen.getByRole("button", { name: "@dev-owner" });
    expect(pill.getAttribute("aria-expanded")).toBe("false");
    expect(screen.queryByRole("menu", { name: "Account" })).toBeNull();

    fireEvent.click(pill);
    const menu = screen.getByRole("menu", { name: "Account" });
    expect(pill.getAttribute("aria-expanded")).toBe("true");
    expect(within(menu).getByText("@dev-owner")).toBeTruthy();

    const signOut = within(menu).getByRole("menuitem", { name: "Sign out" });
    expect(signOut.getAttribute("href")).toBe("/api/auth/sign-out");

    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("menu", { name: "Account" })).toBeNull();
  });
});
