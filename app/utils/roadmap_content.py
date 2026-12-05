"""Pure transformations for the public roadmap question payload."""

from uuid import UUID


def parse_question_id(value: str | UUID | None) -> UUID | None:
    if isinstance(value, UUID):
        return value
    try:
        return UUID(value) if value else None
    except (ValueError, TypeError, AttributeError):
        return None


def build_roadmap_detail(
    roadmap,
    ordered_steps,
    category_names: dict[UUID, str],
    questions_by_id: dict[UUID, dict],
    questions_by_category: dict[UUID, list[dict]],
) -> dict:
    """Build list/detail data from already batch-loaded, lightweight rows."""
    items = []
    steps = []
    for step in ordered_steps:
        category_name = category_names.get(step.category_id)
        steps.append(
            {
                "id": str(step.id),
                "title": step.title or category_name or "Без категории",
                "order": step.order,
                "link": step.link,
                "about": step.about,
            }
        )
        if step.question_ids:
            questions = []
            for question_id in step.question_ids:
                parsed_id = parse_question_id(question_id)
                question = questions_by_id.get(parsed_id) if parsed_id is not None else None
                if question is not None:
                    questions.append(question)
        elif step.category_id is not None:
            questions = questions_by_category.get(step.category_id, [])
        else:
            questions = []  # шаг-ссылка без вопросов

        for index, question in enumerate(questions):
            question_category_id = question["category_id"] or step.category_id
            items.append(
                {
                    "id": str(question["id"]),
                    "title": question["title"],
                    "slug": question["slug"],
                    "difficulty": question["difficulty"],
                    "order": step.order * 1_000_000 + index,
                    "category_id": str(question_category_id) if question_category_id else None,
                    "category_name": category_names.get(question_category_id),
                    "item_id": str(step.id),
                    "item_title": step.title,
                }
            )

    return {
        "id": str(roadmap.id),
        "title": roadmap.title,
        "slug": roadmap.slug,
        "profession": roadmap.profession,
        "description": roadmap.description,
        "is_active": roadmap.is_active,
        "items_count": len(items),
        "steps_count": len(steps),
        "questions_count": len(items),
        "steps": steps,
        "created_at": roadmap.created_at,
        "updated_at": roadmap.updated_at,
        "items": items,
    }
