import React from "react";

export default function RoleReason({ career }) {
  if (!career.typical_task) return null;
  const basis =
    {
      experience: "From your experience",
      interests: "Based on your interest",
      "career goals": "Based on your goal",
    }[career.closest_field] || `From your ${career.closest_field || "profile"}`;
  return (
    <div className="role-reason">
      <p>
        <strong>Typical work</strong>
        <br />
        {career.typical_task}
      </p>
      {career.profile_excerpt && (
        <p>
          <strong>{basis}</strong>
          <br />“{career.profile_excerpt}”
        </p>
      )}
    </div>
  );
}
