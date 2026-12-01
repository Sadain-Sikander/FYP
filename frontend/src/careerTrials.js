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
    usesAttendance: true,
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
    usesAttendance: true,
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
      "database developer",
      "database architects",
    ],
    usesAttendance: true,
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
  {
    titles: ["computer occupations, all other"],
    prompt:
      "A lab reports that some computers cannot open the registration site. Which first check would narrow down the cause?",
    options: [
      "Reinstall every lab computer",
      "Compare the same site on one affected and one working computer",
      "Order a faster server",
    ],
    correct: 1,
    feedback:
      "Comparing a working and failing setup gives you evidence about where the fault occurs before you change anything.",
    exercise:
      "Write a troubleshooting checklist for a website that works on some lab computers.",
  },
  {
    titles: ["computer systems analysts"],
    prompt:
      "Staff enter student details twice, once for registration and again for attendance. What should you do first?",
    options: [
      "Map how both teams use each field and identify the duplicate steps",
      "Remove the attendance form immediately",
      "Buy a new database server",
    ],
    correct: 0,
    feedback:
      "Mapping the current workflow lets you find duplicated work and check requirements with both teams.",
    exercise:
      "Sketch the current registration workflow and propose one change that avoids duplicate entry.",
  },
  {
    titles: ["computer and information systems managers"],
    prompt:
      "Registration opens tomorrow. Your team can fix either a login outage or a dashboard colour issue today. How would you allocate the team?",
    options: [
      "Split the day equally regardless of impact",
      "Finish the colour change because it is quicker",
      "Assign an owner to restore login, agree a recovery check and tell staff the plan",
    ],
    correct: 2,
    feedback:
      "Restoring login protects access to registration. An owner and a recovery check make the decision actionable.",
    exercise:
      "Prioritize three IT incidents and write a short staffing and communication plan.",
  },
  {
    titles: [
      "computer science teachers, postsecondary",
      "career/technical education teachers, secondary school",
    ],
    prompt:
      "A class can copy a loop from the board. Which activity best checks whether students understand how the loop works?",
    options: [
      "Ask them to copy the loop again",
      "Change the input and ask students to predict and explain the output",
      "Show the completed output and ask if everyone agrees",
    ],
    correct: 1,
    feedback:
      "A prediction and explanation reveal how students think each iteration changes the result.",
    exercise:
      "Design a short lesson with one prediction question and feedback for a common mistake.",
  },
  {
    titles: ["computer and information research scientists"],
    prompt:
      "A new search algorithm looks faster on one query. Which experiment would give stronger evidence?",
    options: [
      "Compare both algorithms on the same representative queries and hardware",
      "Time only the fastest example",
      "Run only the new algorithm on faster hardware",
    ],
    correct: 0,
    feedback:
      "A common benchmark and consistent conditions help isolate the effect of the algorithm.",
    exercise:
      "Design a small benchmark with a baseline, representative inputs and a measurable outcome.",
  },
];

const byTitle = new Map(
  trials.flatMap((trial) =>
    trial.titles.map((title) => [title.toLowerCase(), trial]),
  ),
);

const writtenTask = {
  prompt:
    "Choose one responsibility this career could involve. Describe a first assignment, what you would do and how you would check the result.",
  feedback:
    "Review your response. Did you identify a specific responsibility, describe a feasible action and give an observable sign of success?",
};

export function trialFor(career) {
  if (!career) return undefined;
  return (
    byTitle.get(career.title.trim().toLowerCase()) || {
      ...writtenTask,
      exercise:
        "Draft a one-page plan for a " +
        career.title +
        " assignment with an action and a success check.",
    }
  );
}

export function assessmentItems(results) {
  const used = new Set();
  return results.slice(0, 3).map((career) => {
    const task = trialFor(career);
    const item = used.has(task)
      ? { ...writtenTask, exercise: task.exercise }
      : task;
    used.add(task);
    return { career, task: item };
  });
}

export function validAnswer(task, answer) {
  return task.options
    ? Number.isInteger(answer) && answer >= 0 && answer < task.options.length
    : typeof answer === "string" && answer.length <= 1500;
}
