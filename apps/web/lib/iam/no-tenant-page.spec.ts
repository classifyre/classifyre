import { NextRequest } from "next/server";
import { GET } from "@/app/auth/no-tenant/route";

const page = (reason: string, language: string) =>
  GET(
    new NextRequest(`http://localhost/auth/no-tenant/?reason=${reason}`, {
      headers: { "accept-language": language },
    }),
  ).text();

describe("the page for people sign-in lets no further", () => {
  it.each([
    "NO_TENANT",
    "CHOOSE_TENANT",
    "TENANT_SUSPENDED",
    "TENANT_DELETED",
    "TENANT_REPLACED",
    "DIRECTORY_SIGN_IN_REQUIRED",
  ])("says why and what to do, in both languages: %s", async (reason) => {
    for (const language of ["en", "de"]) {
      const html = await page(reason, language);
      expect(html).toMatch(/<h1>[^<]+<\/h1>\s*<p>[^<]+<\/p>\s*<p>[^<]+<\/p>/);
    }
  });

  it("only offers signing out when a new directory sign-in is needed", async () => {
    // "Try again" would go on with the same session, which does not count.
    const html = await page("DIRECTORY_SIGN_IN_REQUIRED", "en");
    expect(html).toContain("Sign in through your company again");
    expect(html).not.toContain("/auth/login/");
    expect(html).toContain('<button type="submit" class="primary">Sign out');
    expect(await page("TENANT_SUSPENDED", "en")).toContain("/auth/login/");
  });
});
