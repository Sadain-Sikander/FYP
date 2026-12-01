from __future__ import annotations

from pathlib import Path
from typing import Any, Annotated
from contextlib import asynccontextmanager
import asyncio
import logging
import os
import re
import numpy as np
import pandas as pd
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field
from .resume import ResumeUploadLimitMiddleware, router as resume_router
from .resume_review import router as resume_review_router
from .skill_matching import MODEL_NAME, normalize_skill, skill_is_covered, match_skills
from .role_skills import catalogue, learning_targets
from .learning_plan import enhance_roadmap
from .document_writing import router as document_router
from .model_runtime import runtime as model_runtime, ModelLoadError, enabled

BASE_DIR = Path(__file__).resolve().parents[1]
DATA_DIR = BASE_DIR / "data"

CAREERS_PATH = DATA_DIR / "unified_careers.csv"
EMBEDDINGS_PATH = DATA_DIR / "career_embeddings.npy"
logger = logging.getLogger("uvicorn.error")

@asynccontextmanager
async def lifespan(app):
    if enabled(os.getenv("CAREERBRIDGE_PRELOAD_MODEL", "")):
        # Opt-in readiness: do not announce completed startup until weights and
        # a first inference are ready. The Windows launcher enables this.
        await asyncio.to_thread(model_runtime.get)
    yield


app = FastAPI(
    title="CareerBridge API",
    description="FYP starter API for career discovery, skill-gap analysis, and learning roadmaps.",
    version="0.1.0",
    lifespan=lifespan,
)

app.add_middleware(
    ResumeUploadLimitMiddleware,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        origin.strip().rstrip("/")
        for origin in os.environ.get(
            "CAREERBRIDGE_ALLOWED_ORIGINS",
            "http://localhost:5173,http://127.0.0.1:5173,http://localhost:4173,http://127.0.0.1:4173",
        ).split(",") if origin.strip()
    ],
    allow_methods=["*"],
    allow_headers=["*"],
)
app.include_router(resume_router)
app.include_router(resume_review_router)
app.include_router(document_router)

careers = pd.read_csv(CAREERS_PATH).fillna("")
career_embeddings = np.load(EMBEDDINGS_PATH)

if len(careers) != len(career_embeddings):
    raise RuntimeError(
        f"Career data and embeddings do not align: {len(careers)} careers, "
        f"{len(career_embeddings)} embeddings."
    )

# Embeddings supplied with the notebook are normalized. Normalize again defensively.
norms = np.linalg.norm(career_embeddings, axis=1, keepdims=True)
career_embeddings = career_embeddings / np.maximum(norms, 1e-12)

_data_cache: dict[str, pd.DataFrame] = {}

def get_model():
    """Load the same Sentence Transformers model used to create the career embeddings."""
    try:
        return model_runtime.get()
    except ModelLoadError as error:
        raise HTTPException(status_code=503, detail=str(error)) from None

def load_csv(filename: str) -> pd.DataFrame:
    if filename not in _data_cache:
        path = DATA_DIR / filename
        if not path.exists():
            raise HTTPException(status_code=500, detail=f"Required dataset is missing: {filename}")
        _data_cache[filename] = pd.read_csv(path).fillna("")
    return _data_cache[filename]

def clean_text(value: Any) -> str:
    return re.sub(r"\s+", " ", str(value or "")).strip()


class ProfileRequest(BaseModel):
    education: str = ""
    experience: str = ""
    skills: list[str] = Field(default_factory=list)
    interests: str = ""
    strengths: str = ""
    work_preferences: str = ""
    career_goals: str = ""
    preferred_industries: str = ""
    identity_statement: str = Field(default="", max_length=6000)
    top_k: int = Field(default=3, ge=1, le=25)

SkillText = Annotated[str, Field(min_length=1, max_length=200)]


class SkillGapRequest(BaseModel):
    career_id: str = Field(max_length=300)
    user_skills: list[SkillText] = Field(default_factory=list, max_length=80)
    experience: str = Field(default="", max_length=6000)
    education: str = Field(default="", max_length=6000)
    confirmed_skills: list[SkillText] = Field(default_factory=list, max_length=50)
    dismissed_skills: list[SkillText] = Field(default_factory=list, max_length=50)


class RoadmapRequest(SkillGapRequest):
    learning_skills: list[Annotated[str, Field(min_length=1, max_length=300)]] | None = Field(default=None, max_length=80)
    weeks: int = Field(default=4, ge=2, le=12)


def profile_to_text(profile: ProfileRequest) -> str:
    pieces = [
        f"Education and courses: {profile.education}",
        f"Work and project experience: {profile.experience}",
        f"Skills: {', '.join(profile.skills)}",
        f"Interests: {profile.interests}",
        f"Strengths and transferable abilities: {profile.strengths}",
        f"Preferred work environment: {profile.work_preferences}",
        f"Career goals: {profile.career_goals}",
        f"Preferred industries: {profile.preferred_industries}",
        f"Career identity: {profile.identity_statement}",
    ]
    return "\n".join(p for p in pieces if p.split(":", 1)[-1].strip())


def get_career(career_id: str) -> dict[str, Any]:
    rows = careers[careers["id"].astype(str) == str(career_id)]
    if rows.empty:
        raise HTTPException(status_code=404, detail="Career not found.")
    return rows.iloc[0].to_dict()


def get_role_skills(career):
    priorities, additional, supporting = catalogue(career, load_csv, careers, get_model)
    return priorities, additional + supporting


def build_gap_result(
    career_id: str,
    user_skills: list[str],
    experience: str = "",
    education: str = "",
    confirmed_skills: list[str] | None = None,
    dismissed_skills: list[str] | None = None,
) -> dict[str, Any]:
    career = get_career(career_id)
    essential, optional = get_role_skills(career)
    analysis = match_skills(
        essential + optional,
        user_skills,
        experience,
        education,
        confirmed_skills or [],
        dismissed_skills or [],
        get_model,
    )
    all_results = analysis.pop("skills")
    essential_results, optional_results = (
        all_results[: len(essential)],
        all_results[len(essential) :],
    )
    covered = [s for s in essential_results if s["status"] == "matched"]
    gaps = [s for s in essential_results if s["status"] != "matched"]
    return {
        "career": {
            "id": career_id,
            "title": career["title"],
            "source": career["source"],
        },
        "user_skills": user_skills,
        "essential_skills": essential_results,
        "matched_skills": covered,
        "skill_gaps": gaps,
        "suggested_matches": [
            s for s in essential_results if s["status"] == "needs_confirmation"
        ],
        "optional_skills": optional_results,
        "supporting_skills": [
            s for s in optional_results if s.get("category") == "foundation"
        ],
        "additional_skills": [
            s for s in optional_results if s.get("category") != "foundation"
        ],
        "matched_optional_skills": [
            s for s in optional_results if s["status"] == "matched"
        ],
        "coverage_percent": (
            round((len(covered) / len(essential)) * 100, 1) if essential else None
        ),
        **analysis,
        "note": "These are selected learning priorities, not a complete job specification or a proficiency score. Tools are workplace examples: choose those required by your target job. Skills not found in your profile are learning suggestions. Choose the ones relevant to your goals, or update your profile if you already have them.",
    }


@app.get("/")
def root():
    return {"message": "CareerBridge API is running", "docs": "/docs"}

@app.get("/api/health")
def health():
    return {"status": "ok", "career_records": int(len(careers)), "embedding_shape": list(career_embeddings.shape)}

@app.get("/api/data-status")
def data_status():
    return {
        "career_records": int(len(careers)),
        "embedding_rows": int(career_embeddings.shape[0]),
        "embedding_dimensions": int(career_embeddings.shape[1]),
        "source_counts": {str(k): int(v) for k, v in careers["source"].value_counts().items()},
        "model": MODEL_NAME,
        "model_loaded": model_runtime.status()["state"] == "ready",
    }


@app.get("/api/model-status")
def model_status():
    return model_runtime.status()

# O*NET and ESCO can name the same occupation in plural and singular form.
_WORKER_PLURAL = re.compile(r"\b([a-z]+(?:er|or|ist|ian|ant|yst))s\b")
_LEARNING_DESIGN = re.compile(
    r"\b(?:instructional design|curriculum design|educational technolog\w*|"
    r"learning management system|learning experience design|courseware|"
    r"e[- ]learning develop\w*|educational (?:app|game|software)\w*|"
    r"(?:built|build(?:ing)?|creat(?:e|ed|ing)|design(?:ed|ing)?|develop(?:ed|ing)?|"
    r"mak(?:e|ing)|made|author(?:ed|ing)?)\s+"
    r"(?:(?:a|an|the|my|our|interactive|online|digital|short|new)\s+){0,4}"
    r"(?:quiz(?:zes)?|lessons?|courses?|tutorials?|learning (?:materials?|platforms?|content)|"
    r"training modules?))\b",
    re.IGNORECASE,
)


@app.post("/api/careers/recommend")
def recommend_careers(profile: ProfileRequest):
    logger.info("[recommendations] Request received; preparing the encoder.")
    profile_text = profile_to_text(profile)
    # Encode each distinct profile field separately so a long resume section
    # cannot truncate skills, interests, or an edited identity that follows it.
    sections = [
        ("education", profile.education), ("experience", profile.experience),
        ("listed skills", ", ".join(s.strip() for s in profile.skills if s.strip())),
        ("interests", profile.interests), ("strengths", profile.strengths),
        ("work preferences", profile.work_preferences), ("career goals", profile.career_goals),
        ("preferred industries", profile.preferred_industries),
        ("career identity", profile.identity_statement),
    ]
    fields = {}
    for label, value in sections:
        text = clean_text(value)
        if text:
            fields.setdefault(text, label)
    if not fields:
        raise HTTPException(status_code=422, detail="Please enter some education, experience, skills, interests, or career goals.")

    vectors = get_model().encode(list(fields), normalize_embeddings=True, convert_to_numpy=True)
    if vectors.shape[1] != career_embeddings.shape[1]:
        raise HTTPException(status_code=500, detail="Query model dimensions do not match the saved career embeddings.")
    field_similarities = career_embeddings @ vectors.T
    # Give work examples and stated interests a collective voice alongside
    # the background fields, regardless of how many background boxes are filled.
    direct = np.array([label in {"experience", "interests", "career goals"} for label in fields.values()])
    similarities = field_similarities.mean(axis=1)
    if direct.any() and not direct.all():
        similarities = (field_similarities[:, direct].mean(axis=1)
                        + field_similarities[:, ~direct].mean(axis=1)) / 2
    field_labels = list(fields.values())
    field_texts = list(fields)

    results = []
    seen_titles = set()
    learning_design = _LEARNING_DESIGN.search("\n".join(field_texts))
    seen_ids = set()
    # The supplied ESCO data contains four occupation IDs duplicated in the unified CSV.
    # Keep the highest-ranked occurrence of each ID so users do not see duplicate cards.
    # Break equal weighted scores by the full-profile mean, then catalogue order.
    order = np.lexsort((-field_similarities.mean(axis=1), -similarities))
    for idx in order:
        row = careers.iloc[int(idx)]
        career_id = str(row["id"])
        title = clean_text(row["title"]).casefold()
        title_key = _WORKER_PLURAL.sub(r"\1", title)
        if not title or title.endswith(", all other") or title_key in seen_titles:
            continue
        if title == "e-learning developer" and not learning_design:
            continue
        if career_id in seen_ids:
            continue
        seen_ids.add(career_id)
        seen_titles.add(title_key)
        closest = int(field_similarities[idx].argmax())
        excerpt = field_texts[closest]
        results.append({
            "closest_field": field_labels[closest],
            "typical_task": re.split(r"(?<=[.!?])\s+(?=[A-Z])", clean_text(row["description"]), maxsplit=1)[0],
            "profile_excerpt": excerpt if len(excerpt) <= 240 else excerpt[:240].rstrip() + "…",
            "id": career_id,
            "title": str(row["title"]),
            "description": str(row["description"]),
            "source": str(row["source"]),
            "semantic_similarity": round(float(similarities[idx]), 4),
            "explanation": f"Your {field_labels[closest]} is the closest part of your profile to this occupation’s title and description.",
        })
        if len(results) >= profile.top_k:
            break
    return {
        "profile_summary": profile_text,
        "results": results,
        "note": "Semantic similarity is a ranking signal, not a probability of job success or a calibrated employability score.",
    }

class DiscoverySkillsRequest(BaseModel):
    role: str = Field(default="", max_length=50)
    education: str = Field(default="", max_length=6000)
    experience: str = Field(default="", max_length=6000)
    offset: int = Field(default=0, ge=0, le=1000)


@app.post("/api/discovery/skills")
def discovery_skills(request: DiscoverySkillsRequest):
    """Suggest occupational skill labels; never assert that the user has them."""
    logger.info("[skills] Request received; preparing the encoder.")
    role = clean_text(request.role)
    # A student's subject is more informative than the generic role "Student".
    if role.lower() in {"student", "learner", "graduate"} and request.education.strip():
        role = ""
    context = "\n".join(filter(None, [
        role, clean_text(request.education), clean_text(request.experience)
    ]))
    if len(context) < 3:
        raise HTTPException(status_code=422, detail="Add a role or subject to find relevant skills.")
    model = get_model()
    query = model.encode([context], normalize_embeddings=True, convert_to_numpy=True)[0]
    if query.shape[0] != career_embeddings.shape[1]:
        raise HTTPException(status_code=500, detail="Query model dimensions do not match the saved career embeddings.")
    similarities = career_embeddings @ query
    candidates = {}
    foundation_keys = set()
    seen_careers = set()
    for idx in np.argsort(similarities)[::-1]:
        career = careers.iloc[int(idx)].to_dict()
        if career["id"] in seen_careers:
            continue
        seen_careers.add(career["id"])
        essential, optional = get_role_skills(career)
        # Balance general abilities with concrete software and subject skills.
        all_skills = essential + optional
        foundations = [skill for skill in all_skills if skill.get("category") == "foundation"]
        seen_skills = set()
        for group in [essential[:14], optional[:8], foundations[:4]]:
            for rank, skill in enumerate(group):
                label = skill["name"]
                key = normalize_skill(label)
                if not key or len(label) > 100:
                    continue
                if skill.get("category") == "foundation":
                    foundation_keys.add(key)
                if key in seen_skills:
                    continue
                seen_skills.add(key)
                weight = max(0.01, float(similarities[idx])) / (1 + rank * 0.12)
                existing = candidates.setdefault(key, {"name": label, "score": 0, "sources": set()})
                existing["score"] += weight
                existing["sources"].add(str(skill.get("source") or career["source"]))
        if len(seen_careers) >= 8:
            break
    ranked = sorted(candidates.values(), key=lambda skill: (-skill["score"], skill["name"]))
    if not ranked:
        return {"skills": [], "next_offset": 0, "note": "No suggestions found. Add your own skills."}
    # Reserve up to three first-page places for transferable skills. Keep the
    # full list in one stable order so requesting another batch still works.
    featured = [s for s in ranked if normalize_skill(s["name"]) in foundation_keys][:3]
    featured_keys = {normalize_skill(s["name"]) for s in featured}
    others = [s for s in ranked if normalize_skill(s["name"]) not in featured_keys]
    first_page = featured_keys | {normalize_skill(s["name"]) for s in others[:12 - len(featured)]}
    ranked.sort(key=lambda s: normalize_skill(s["name"]) not in first_page)
    start = request.offset % len(ranked)
    rotated = ranked[start:] + ranked[:start]
    chosen = rotated[:12]
    return {
        "skills": [{"name": item["name"], "sources": sorted(item["sources"])} for item in chosen],
        "next_offset": (start + len(chosen)) % len(ranked),
        "note": "Suggested from related O*NET and ESCO occupations. Select only skills that reflect your experience.",
    }


@app.post("/api/skill-gap")
def skill_gap(request: SkillGapRequest):
    return build_gap_result(**request.model_dump())

@app.post("/api/roadmap")
def generate_roadmap(request: RoadmapRequest):
    gap_result = build_gap_result(**request.model_dump(exclude={"weeks", "learning_skills"}))
    career_title = gap_result["career"]["title"]
    if request.learning_skills is not None:
        selected_names = set(request.learning_skills)
        available = {skill["name"] for skill in gap_result["skill_gaps"]}
        if not selected_names.issubset(available):
            raise HTTPException(422, "Choose learning skills from the current missing-skills list.")
        gaps = [skill for skill in gap_result["skill_gaps"] if skill["name"] in selected_names]
    else:
        gaps = learning_targets(gap_result["skill_gaps"])
    if not gaps and request.learning_skills is None:
        gaps = [s for s in gap_result["optional_skills"] if s["status"] != "matched"][:4]

    weeks = request.weeks
    phases = []
    phases.append({
        "week": 1,
        "title": "Understand the role and build foundations",
        "tasks": [
            f"Review the role requirements for {career_title}.",
            "Choose the highest-priority skill gaps listed below.",
            "Study core concepts and write short notes in your own words.",
        ],
    })
    phases.append({
        "week": min(2, weeks),
        "title": "Guided practice",
        "tasks": [
            f"Practice: {', '.join(s['name'] for s in gaps[:3]) or 'the role’s core skills'}.",
            "Complete small exercises and record what you can do independently.",
        ],
    })
    phases.append({
        "week": min(3, weeks),
        "title": "Apply skills in a practical project",
        "tasks": [
            f"Build a small project or work sample related to {career_title}.",
            "Document your approach, decisions, and results.",
            "Ask for feedback and revise the work.",
        ],
    })
    phases.append({
        "week": weeks,
        "title": "Review and prepare evidence",
        "tasks": [
            "Compare your project against the role requirements.",
            "Update your portfolio and resume with only verified work you completed.",
            "Reassess the remaining skill gaps and plan the next learning cycle.",
        ],
    })
    # Merge phases when a short roadmap causes duplicate week numbers.
    merged = {}
    for phase in phases:
        merged.setdefault(phase["week"], {"week": phase["week"], "title": phase["title"], "tasks": []})
        merged[phase["week"]]["tasks"].extend(phase["tasks"])
    starter = {
        "career": gap_result["career"],
        "duration_weeks": weeks,
        "priority_skill_gaps": gaps,
        "milestones": [merged[k] for k in sorted(merged)],
        "note": "This starter roadmap uses fixed learning stages with your role and skill gaps. Adjust the tasks and pace to your situation.",
    }
    return enhance_roadmap(starter, request.model_dump(exclude={"weeks", "career_id", "learning_skills"}))
