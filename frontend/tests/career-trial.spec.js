import { test, expect } from "@playwright/test";
import { button, stubSkills, studentToIdentity } from "./discovery-helpers";

test("compare the top three work samples and build the preferred career's roadmap", async ({
  page,
}) => {
  const results = [
    "Data Analyst",
    "Software Developers",
    "Database Administrators",
    "Web Developers",
  ].map((title, index) => ({
    id: String(index + 1),
    title,
    source: "Test",
    description: title + " activities.",
    explanation: "Your listed skills are the closest profile section.",
    closest_field: "listed skills",
    profile_excerpt: "Python, SQL, JavaScript",
  }));
  await stubSkills(page);
  await page.route("**/api/careers/recommend", (route) => {
    expect(route.request().postDataJSON().top_k).toBe(3);
    return route.fulfill({ json: { results } });
  });
  await page.route("**/api/skill-gap", (route) =>
    route.fulfill({ json: { matched_skills: [], skill_gaps: [] } }),
  );
  await page.route("**/api/roadmap", (route) =>
    route.fulfill({
      json: {
        career: results[1],
        milestones: [
          { week: 1, title: "Practice", tasks: ["Review the data"] },
        ],
      },
    }),
  );
  await page.goto("http://127.0.0.1:5173");
  await studentToIdentity(page);
  await button(page, "Explore paths").click();
  await button(page, "Compare my top careers").click();
  const dialog = page.getByRole("dialog", { name: "Compare my top careers" });
  await expect(dialog.locator(".trial-career")).toHaveCount(3);
  await expect(
    dialog.getByText("Python, SQL, JavaScript").first(),
  ).toBeVisible();
  await dialog.getByLabel("Class B, by 15 percentage points").check();
  await dialog.getByLabel("Keep the first two rows").check();
  await dialog.getByText("Test this filter with Class B selected").click();
  await expect(dialog.getByText("Class A, week 1 · 90%")).toBeVisible();
  await expect(dialog.getByText("Your task feedback")).toHaveCount(0);
  await expect(
    dialog.getByText("Which career would you like to explore first?"),
  ).toHaveCount(0);
  await dialog
    .getByRole("radio", { name: "Class and week", exact: true })
    .check();
  await page.reload();
  await button(page, "Compare my top careers").click();
  await expect(dialog.getByLabel("Keep the first two rows")).toBeChecked();
  await dialog
    .getByRole("radio", { name: "Software Developers", exact: true })
    .check();
  await expect(dialog.getByText("Software Developers · Review")).toBeVisible();
  await expect(dialog.getByText("Data Analyst · Correct")).toBeVisible();
  await button(page, "Use this exercise in my roadmap").click();
  await button(page, "Build my roadmap").click();
  await expect(
    page.getByRole("checkbox", {
      name: "Build a dashboard filter that switches between Class A and Class B, then test both selections.",
    }),
  ).toBeVisible();
  await button(page, "Close career details").click();
  await button(page, "Compare my top careers").click();
  await expect(
    dialog.getByText("Database Administrators · Correct"),
  ).toBeVisible();
});

test("related careers share a task and an unsupported career remains available", async ({
  page,
}) => {
  const results = ["Software Developers", "Web Developers", "Teachers"].map(
    (title, i) => ({
      id: String(i),
      title,
      description: title + " activities.",
      source: "Test",
    }),
  );
  await stubSkills(page);
  await page.route("**/api/careers/recommend", (route) =>
    route.fulfill({ json: { results } }),
  );
  await page.route("**/api/skill-gap", (route) =>
    route.fulfill({ json: { matched_skills: [], skill_gaps: [] } }),
  );
  await page.goto("http://127.0.0.1:5173");
  await studentToIdentity(page);
  await button(page, "Explore paths").click();
  await button(page, "Compare my top careers").click();
  const dialog = page.getByRole("dialog", { name: "Compare my top careers" });
  await expect(
    dialog.getByText("Work sample unavailable for this career."),
  ).toBeVisible();
  await expect(dialog.getByRole("group")).toHaveCount(1);
  await dialog
    .getByLabel("Keep rows whose class matches the selected class")
    .check();
  await dialog.getByRole("radio", { name: "Teachers", exact: true }).check();
  await button(page, "Explore this career").click();
  await expect(
    page.getByRole("dialog").getByRole("heading", { name: "Teachers" }),
  ).toBeVisible();
  await expect(button(page, "Build my roadmap")).toBeEnabled();
});
