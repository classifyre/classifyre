import { NextRequest } from "next/server";
import { GET } from "@/app/auth/no-tenant/route";
import { LOCALES } from "@/lib/locale-detection";
import { REFUSED_REASONS } from "./refused-reasons";

const page = (reason: string, language: string) =>
  GET(
    new NextRequest(`http://localhost/auth/no-tenant/?reason=${reason}`, {
      headers: { "accept-language": language },
    }),
  ).text();

describe("the page for people sign-in lets no further", () => {
  it.each(REFUSED_REASONS)("says why and what to do, in every language: %s", async (reason) => {
    for (const language of LOCALES) {
      const html = await page(reason, language);
      expect(html).toContain(`<html lang="${language}">`);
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
