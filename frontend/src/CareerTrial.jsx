import RoleReason from "./RoleReason";
import React, { useRef } from "react";
import { assessmentItems, attendance, validAnswer } from "./careerTrials";
import "./career-trial.css";

export default function CareerTrial({
  results,
  draft,
  onChange,
  onChoose,
  pending,
}) {
  const dialog = useRef(null);
  const feedbackHeading = useRef(null);
  const items = assessmentItems(results);
  const answers = draft?.answers || {};
  const answered = items.filter(({ career, task }) => {
    const value = answers[career.id];
    return (
      validAnswer(task, value) && (typeof value !== "string" || value.trim())
    );
  }).length;
  const submitted = answered === items.length && draft?.submitted === true;
  const preferred = items.find(({ career }) => career.id === draft?.preference);

  function answer(id, value) {
    onChange({
      answers: { ...answers, [id]: value },
      preference: "",
      submitted: false,
    });
  }

  return (
    <>
      <button
        type="button"
        className="loom-cta"
        disabled={!!pending}
        onClick={() => dialog.current.showModal()}
      >
        Start career assessment
      </button>
      <dialog
        ref={dialog}
        className="career-dialog career-trial"
        aria-labelledby="assessment-title"
      >
        <div className="career-detail-content">
          <button
            type="button"
            className="close-career"
            aria-label="Close assessment"
            onClick={() => dialog.current.close()}
          >
            ×
          </button>
          <h2 id="assessment-title">Career assessment</h2>
          <p>
            Try one task for each career, then submit your answers for feedback.
          </p>
          {items.map(({ career, task }, i) => (
            <fieldset key={career.id}>
              <legend>
                {i + 1}. {career.title}
              </legend>
              {task.usesAttendance && (
                <table>
                  <caption>University attendance dashboard</caption>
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
              )}
              {task.options ? (
                <>
                  <p>{task.prompt}</p>
                  {task.options.map((option, index) => (
                    <label key={option}>
                      <input
                        type="radio"
                        name={"task-" + career.id}
                        checked={answers[career.id] === index}
                        onChange={() => answer(career.id, index)}
                      />
                      {option}
                    </label>
                  ))}
                </>
              ) : (
                <>
                  <p>{career.description}</p>
                  <label htmlFor={"response-" + career.id}>{task.prompt}</label>
                  <textarea
                    id={"response-" + career.id}
                    rows={3}
                    maxLength={1500}
                    value={answers[career.id] ?? ""}
                    onChange={(event) => answer(career.id, event.target.value)}
                  />
                </>
              )}
              {task.testFilter && Number.isInteger(answers[career.id]) && (
                <details key={answers[career.id]}>
                  <summary>Test this filter with Class B selected</summary>
                  <ul>
                    {task.testFilter(answers[career.id]).map((row) => (
                      <li key={row.group + row.week}>
                        Class {row.group}, week {row.week} · {row.rate}%
                      </li>
                    ))}
                  </ul>
                </details>
              )}
              <details>
                <summary>Why this career appeared</summary>
                {career.typical_task ? <RoleReason career={career} /> : <>
                  <p>{career.explanation || career.description}</p>
                  {career.profile_excerpt && <blockquote>{career.profile_excerpt}</blockquote>}
                </>}
              </details>
            </fieldset>
          ))}
          <p role="status">
            {answered} of {items.length} tasks answered
          </p>
          {!submitted && (
            <button
              type="button"
              className="loom-cta"
              disabled={answered !== items.length}
              onClick={() => {
                onChange({ answers, preference: "", submitted: true });
                requestAnimationFrame(() => feedbackHeading.current?.focus());
              }}
            >
              Submit assessment
            </button>
          )}
          {submitted && (
            <>
              <h3 ref={feedbackHeading} tabIndex={-1}>
                Your assessment feedback
              </h3>
              {items.map(({ career, task }) => (
                <p key={career.id}>
                  <strong>
                    {career.title} ·{" "}
                    {task.options
                      ? answers[career.id] === task.correct
                        ? "Correct"
                        : "Review"
                      : "Self-review"}
                  </strong>
                  <br />
                  {task.feedback}
                </p>
              ))}
              <fieldset>
                <legend>Which career would you like to explore first?</legend>
                {items.map(({ career }) => (
                  <label key={career.id}>
                    <input
                      type="radio"
                      name="assessment-preference"
                      checked={draft?.preference === career.id}
                      onChange={() =>
                        onChange({
                          answers,
                          preference: career.id,
                          submitted: true,
                        })
                      }
                    />
                    {career.title}
                  </label>
                ))}
              </fieldset>
              {preferred && (
                <>
                  <h3>Your next step</h3>
                  <p>{preferred.task.exercise}</p>
                  <button
                    type="button"
                    className="loom-cta"
                    disabled={!!pending}
                    onClick={() => {
                      dialog.current.close();
                      onChoose(preferred.career);
                    }}
                  >
                    Use this exercise in my roadmap
                  </button>
                </>
              )}
            </>
          )}
        </div>
      </dialog>
    </>
  );
}
