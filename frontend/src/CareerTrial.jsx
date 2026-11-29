import React, { useRef } from "react";
import { attendance, trialFor } from "./careerTrials";
import "./career-trial.css";

const empty = { answers: {}, preference: "" };

export default function CareerTrial({
  results,
  draft,
  onChange,
  onChoose,
  pending,
}) {
  const dialog = useRef(null);
  const top = results.slice(0, 3);
  const { answers, preference } = draft || empty;
  // Closely related catalogue entries can share the same authored exercise.
  const samples = [];
  for (const career of top) {
    const task = trialFor(career);
    if (!task) continue;
    const group = samples.find((item) => item.task === task);
    if (group) group.titles.push(career.title);
    else samples.push({ id: career.id, titles: [career.title], task });
  }
  const ready =
    samples.length > 0 &&
    samples.every(({ id }) => Number.isInteger(answers[id]));
  const preferredCareer =
    ready && top.find((career) => career.id === preference);

  return (
    <>
      <button
        type="button"
        className="story-small-button"
        disabled={!!pending}
        onClick={() => dialog.current.showModal()}
      >
        Compare my top careers
      </button>
      <dialog
        ref={dialog}
        className="career-dialog career-trial"
        aria-label="Compare my top careers"
      >
        <div className="career-detail-content">
          <button
            type="button"
            className="close-career"
            aria-label="Close comparison"
            onClick={() => dialog.current.close()}
          >
            ×
          </button>
          <h2>Your top career matches</h2>
          <p>
            {samples.length
              ? "Compare your matches and try the available work samples. Then choose which career to explore first."
              : "Compare the profile evidence and career descriptions. Work samples are currently available for selected computing careers."}
          </p>
          {top.map((career) => {
            const task = trialFor(career);
            return (
              <section className="trial-career" key={career.id}>
                <h3>{career.title}</h3>
                <p>{career.explanation || career.description}</p>
                {career.profile_excerpt && (
                  <blockquote>{career.profile_excerpt}</blockquote>
                )}
                {career.explanation && <p>{career.description}</p>}
                {career.closest_field === "listed skills" && (
                  <small>
                    For a more specific match, add a project where you used
                    these skills to your story.
                  </small>
                )}
                {!task && (
                  <small>Work sample unavailable for this career.</small>
                )}
              </section>
            );
          })}
          {samples.length > 0 && (
            <>
              <h3>University attendance dashboard</h3>
              <table>
                <caption>
                  Attendance as a percentage of enrolled students
                </caption>
                <thead>
                  <tr>
                    <th>Class</th>
                    <th>Week</th>
                    <th>Attendance</th>
                  </tr>
                </thead>
                <tbody>
                  {attendance.map((row) => (
                    <tr key={row.group + row.week}>
                      <th>{row.group}</th>
                      <td>{row.week}</td>
                      <td>{row.rate}%</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {samples.map(({ id, titles, task }) => {
                return (
                  <fieldset key={id}>
                    <legend>{titles.join(" / ")}</legend>
                    <p>{task.prompt}</p>
                    {task.options.map((answer, index) => (
                      <label key={answer}>
                        <input
                          type="radio"
                          name={"task-" + id}
                          checked={answers[id] === index}
                          onChange={() =>
                            onChange({
                              answers: { ...answers, [id]: index },
                              preference: "",
                            })
                          }
                        />
                        {answer}
                      </label>
                    ))}
                    {task.testFilter && Number.isInteger(answers[id]) && (
                      <details key={answers[id]}>
                        <summary>
                          Test this filter with Class B selected
                        </summary>
                        <ul>
                          {task.testFilter(answers[id]).map((row) => (
                            <li key={row.group + row.week}>
                              Class {row.group}, week {row.week} · {row.rate}%
                            </li>
                          ))}
                        </ul>
                      </details>
                    )}
                  </fieldset>
                );
              })}
              {ready && (
                <fieldset>
                  <legend>Which career would you like to explore first?</legend>
                  {top.map((career) => (
                    <label key={career.id}>
                      <input
                        type="radio"
                        name="trial-preference"
                        checked={preference === career.id}
                        onChange={() =>
                          onChange({ answers, preference: career.id })
                        }
                      />
                      {career.title}
                    </label>
                  ))}
                </fieldset>
              )}
              {preferredCareer && (
                <section aria-live="polite">
                  <h3>Your task feedback</h3>
                  {samples.map(({ id, titles, task }) => {
                    return (
                      <p key={id}>
                        <strong>
                          {titles.join(" / ")} ·{" "}
                          {answers[id] === task.correct ? "Correct" : "Review"}
                        </strong>
                        <br />
                        {task.feedback}
                      </p>
                    );
                  })}
                  <h3>Your next step</h3>
                  <p>You chose {preferredCareer.title}.</p>
                  <p>{trialFor(preferredCareer)?.exercise}</p>
                  <button
                    type="button"
                    className="loom-cta"
                    disabled={!!pending}
                    onClick={() => {
                      dialog.current.close();
                      onChoose(preferredCareer);
                    }}
                  >
                    {trialFor(preferredCareer)
                      ? "Use this exercise in my roadmap"
                      : "Explore this career"}
                  </button>
                </section>
              )}
            </>
          )}
        </div>
      </dialog>
    </>
  );
}
