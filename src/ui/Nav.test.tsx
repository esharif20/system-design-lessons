import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Footer } from "./Footer";
import { NAV_LINKS } from "./links";
import { Nav, authButton } from "./Nav";

describe("nav", () => {
  it("offers GitHub sign-in until /api/me says otherwise", () => {
    expect(authButton(null).text).toBe("Sign in with GitHub");
    expect(authButton({ signedIn: false, owner: false }).text).toBe("Sign in with GitHub");
    expect(authButton({ signedIn: true, owner: false, login: "ada" }).text).toBe("@ada");
  });

  it("renders every link on the server, so it works with JS off", () => {
    const html = renderToStaticMarkup(<Nav />);
    for (const l of NAV_LINKS) expect(html).toContain(l.label);
    expect(html).toContain("Sign in with GitHub");
  });

  it("footer repeats the links", () => {
    const html = renderToStaticMarkup(<Footer />);
    for (const l of NAV_LINKS) expect(html).toContain(`href="${l.href}"`);
  });
});
