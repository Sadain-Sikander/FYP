export const attendance = [
  { group: "A", week: 1, rate: 90 },
  { group: "A", week: 2, rate: 80 },
  { group: "B", week: 1, rate: 95 },
  { group: "B", week: 2, rate: 80 },
];

// Exact catalogue titles keep the pilot from assigning a task to an unrelated occupation.
const trials = [
  {
    titles: [
      "data analyst",
      "data scientist",
      "data scientists",
      "business intelligence analysts",
    ],
    prompt: "Which class had the larger drop in attendance rate?",
    options: [
      "Class A, by 10 percentage points",
      "Class B, by 15 percentage points",
      "Both dropped by the same amount",
    ],
    correct: 1,
    feedback:
      "Class A fell from 90% to 80%, a 10-point drop. Class B fell from 95% to 80%, a 15-point drop.",
    exercise:
      "Chart the attendance rates for both classes and explain the larger change in one sentence.",
  },
  {
    titles: [
      "software developer",
      "software developers",
      "web developer",
      "web developers",
      "ICT application developer",
      "computer programmers",
    ],
    prompt:
      "You select Class B, but the dashboard still shows Class A. Which filter would you test?",
    options: [
      "Keep rows whose class matches the selected class",
      "Keep the first two rows",
      "Sort every row by attendance",
    ],
    correct: 0,
    testFilter(answer) {
      if (answer === 0) return attendance.filter((row) => row.group === "B");
      if (answer === 1) return attendance.slice(0, 2);
      return [...attendance].sort((a, b) => a.rate - b.rate);
    },
    feedback:
      "Filtering by the selected class returns only Class B’s rows. Sorting changes their order, and taking the first two rows still shows Class A.",
    exercise:
      "Build a dashboard filter that switches between Class A and Class B, then test both selections.",
  },
  {
    titles: [
      "database administrator",
      "database administrators",
      "database designer",
      "database architects",
    ],
    prompt:
      "Each class should have one summary per week. Which pair of fields should uniquely identify a record?",
    options: [
      "Class and attendance rate",
      "Week and attendance rate",
      "Class and week",
    ],
    correct: 2,
    feedback:
      "Class and week identify one summary. Rates can repeat across classes and can change when a record is corrected.",
    exercise:
      "Create a weekly attendance table with a unique class-and-week rule and test a duplicate insertion.",
  },
];

const byTitle = new Map(
  trials.flatMap((trial) =>
    trial.titles.map((title) => [title.toLowerCase(), trial]),
  ),
);

export function trialFor(career) {
  return byTitle.get(career?.title?.trim().toLowerCase());
}
