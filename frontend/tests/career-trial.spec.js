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
  await button(page, "Start career assessment").click();
  const dialog = page.getByRole("dialog", { name: "Career assessment" });
  await expect(dialog.locator("fieldset")).toHaveCount(3);
  await dialog.getByText("Why this career appeared").first().click();
  await expect(
    dialog.getByText("Python, SQL, JavaScript").first(),
  ).toBeVisible();
  await dialog.getByLabel("Class B, by 15 percentage points").check();
  await dialog.getByLabel("Keep the first two rows").check();
  await dialog.getByText("Test this filter with Class B selected").click();
  await expect(dialog.getByText("Class A, week 1 · 90%")).toBeVisible();
  await expect(dialog.getByText("Your assessment feedback")).toHaveCount(0);
  await expect(
    dialog.getByText("Which career would you like to explore first?"),
  ).toHaveCount(0);
  await dialog
    .getByRole("radio", { name: "Class and week", exact: true })
    .check();
  await page.reload();
  await button(page, "Start career assessment").click();
  await expect(dialog.getByLabel("Keep the first two rows")).toBeChecked();
  await button(page, "Submit assessment").click();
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
  await button(page, "Start career assessment").click();
  await expect(
    dialog.getByText("Database Administrators · Correct"),
  ).toBeVisible();
});

test("the careers from the reported results each have a scored assessment", async ({
  page,
}) => {
  const titles = [
    "Computer Occupations, All Other",
    "database developer",
    "Computer Science Teachers, Postsecondary",
  ];
  await openAssessment(page, titles);
  await page
    .getByLabel(
      "Compare the same site on one affected and one working computer",
    )
    .check();
  await page.getByLabel("Class and week", { exact: true }).check();
  await page
    .getByLabel(
      "Change the input and ask students to predict and explain the output",
    )
    .check();
  await button(page, "Submit assessment").click();
  for (const title of titles)
    await expect(page.getByText(title + " · Correct")).toBeVisible();
});

async function openAssessment(page, titles) {
  const results = titles.map((title, i) => ({
    id: String(i),
    title,
    description: title + " activities.",
    source: "Test",
  }));
  await stubSkills(page);
  await page.route("**/api/careers/recommend", (route) =>
    route.fulfill({ json: { results } }),
  );
  await page.goto("http://127.0.0.1:5173");
  await studentToIdentity(page);
  await button(page, "Explore paths").click();
  await button(page, "Start career assessment").click();
}

test("written assessments survive refresh and prompt for self-review", async ({
  page,
}) => {
  await openAssessment(page, ["Museum Technicians", "Archivists", "Curators"]);
  const dialog = page.getByRole("dialog", { name: "Career assessment" });
  const written = dialog.getByRole("textbox");
  await expect(written).toHaveCount(3);
  await expect(button(page, "Submit assessment")).toBeDisabled();
  for (let i = 0; i < 3; i++)
    await written
      .nth(i)
      .fill("Document one item and verify its catalogue entry.");
  await page.reload();
  await button(page, "Start career assessment").click();
  await expect(written.first()).toHaveValue(
    "Document one item and verify its catalogue entry.",
  );
  await button(page, "Submit assessment").click();
  await expect(dialog.getByText("Curators · Self-review")).toBeVisible();
  await dialog.getByRole("radio", { name: "Curators", exact: true }).check();
  await expect(button(page, "Use this exercise in my roadmap")).toBeEnabled();
});

test("a beginner can give an interest and see its source beside the role's work", async ({
  page,
}) => {
  const interest = "I want to build a website for our club.";
  await stubSkills(page);
  await page.route("**/api/careers/recommend", (route) => {
    const payload = route.request().postDataJSON();
    expect(payload.interests).toBe(interest);
    expect(payload.experience).toBe("");
    return route.fulfill({
      json: {
        results: [
          {
            id: "web",
            title: "Web Developer",
            source: "ESCO",
            description: "Build websites.",
            typical_task: "Build websites.",
            closest_field: "interests",
            profile_excerpt: interest,
          },
        ],
      },
    });
  });
  await page.route("**/api/skill-gap", (route) =>
    route.fulfill({ json: { matched_skills: [], skill_gaps: [] } }),
  );
  await page.goto("http://127.0.0.1:5173");
  await studentToIdentity(page);
  await page.getByLabel("Optional detail").selectOption("interests");
  await page.getByLabel("What I would like to try").fill(interest);
  await button(page, "Explore paths").click();
  await button(page, "Explore this path: Web Developer").click();
  const detail = page.getByRole("dialog");
  await expect(detail.getByText("Typical work")).toBeVisible();
  await expect(detail.getByText("Based on your interest")).toBeVisible();
  await expect(detail.getByText(interest, { exact: false })).toBeVisible();
});
