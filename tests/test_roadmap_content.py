import unittest
from types import SimpleNamespace
from uuid import uuid4

from app.utils.roadmap_content import build_roadmap_detail


class RoadmapContentTests(unittest.TestCase):
    def test_preserves_step_order_empty_steps_and_explicit_question_order(self):
        roadmap_id, category_id = uuid4(), uuid4()
        first_id, second_id, missing_id = uuid4(), uuid4(), uuid4()
        roadmap = SimpleNamespace(
            id=roadmap_id,
            title="Python",
            slug="python",
            profession="Backend",
            description=None,
            is_active=True,
            created_at=None,
            updated_at=None,
        )
        steps = [
            SimpleNamespace(
                id=uuid4(),
                order=2,
                category_id=category_id,
                title="Selected",
                question_ids=[str(second_id), "legacy-invalid-id", str(missing_id), str(first_id)],
            ),
            SimpleNamespace(id=uuid4(), order=4, category_id=uuid4(), title=None, question_ids=[]),
        ]
        rows = {
            question_id: {
                "id": question_id,
                "title": str(question_id),
                "slug": "q",
                "difficulty": "easy",
                "category_id": category_id,
            }
            for question_id in (first_id, second_id)
        }

        result = build_roadmap_detail(roadmap, steps, {category_id: "Python"}, rows, {})

        self.assertEqual(result["steps_count"], 2)
        self.assertEqual(result["questions_count"], 2)
        self.assertEqual([step["order"] for step in result["steps"]], [2, 4])
        self.assertEqual(result["steps"][1]["title"], "Без категории")
        self.assertEqual([item["id"] for item in result["items"]], [str(second_id), str(first_id)])
        self.assertEqual(
            [item["item_id"] for item in result["items"]], [result["steps"][0]["id"]] * 2
        )

    def test_category_selection_keeps_source_order_and_repeated_questions_per_step(self):
        category_id = uuid4()
        question_id = uuid4()
        roadmap = SimpleNamespace(
            id=uuid4(),
            title="SQL",
            slug="sql",
            profession="Backend",
            description="",
            is_active=True,
            created_at=None,
            updated_at=None,
        )
        steps = [
            SimpleNamespace(
                id=uuid4(), order=1, category_id=category_id, title=None, question_ids=[]
            ),
            SimpleNamespace(
                id=uuid4(),
                order=2,
                category_id=category_id,
                title="Again",
                question_ids=[str(question_id)],
            ),
        ]
        question = {
            "id": question_id,
            "title": "Select",
            "slug": "select",
            "difficulty": "medium",
            "category_id": category_id,
        }

        result = build_roadmap_detail(
            roadmap,
            steps,
            {category_id: "SQL"},
            {question_id: question},
            {category_id: [question]},
        )

        self.assertEqual(result["questions_count"], 2)
        self.assertEqual([item["id"] for item in result["items"]], [str(question_id)] * 2)
        self.assertLess(result["items"][0]["order"], result["items"][1]["order"])
        self.assertEqual(result["steps"][0]["title"], "SQL")
        self.assertEqual(result["steps"][1]["title"], "Again")


if __name__ == "__main__":
    unittest.main()
