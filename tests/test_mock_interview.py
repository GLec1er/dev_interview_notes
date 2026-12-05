"""Собеседование «как в компании X на грейд Y»: подбор вопросов, ответы, отчёт, история."""

import random
from datetime import UTC, datetime
from uuid import uuid4

from app.db.models.ai_review import AIReview
from app.db.models.question import RoadmapItem
from app.db.models.question_utils import QuestionCompletion
from app.services.mock_interview import Candidate, pick_plan
from tests.factories import make_category, make_company, make_question


def cand(difficulty, category="algorithms", tier=0):
    return Candidate(uuid4(), difficulty, category, tier)


# ==================== Подбор вопросов (чистая функция) ====================


def test_middle_plan_takes_company_questions_first_then_similar_and_behavioral_last():
    company = [cand("easy"), cand("medium"), cand("medium"), cand("hard")]
    bank = [cand(d) for d in ("easy", "medium", "medium", "hard", "hard")] + [
        cand("medium", "behavioral")
    ]
    plan = pick_plan("middle", company, bank, random.Random(1))
    assert len(plan) == 7
    # 1 лёгкий, 3 средних, 2 сложных + поведенческий; от разминки к сложному
    assert [p.difficulty for p in plan] == [
        "easy",
        "medium",
        "medium",
        "medium",
        "hard",
        "hard",
        "medium",
    ]
    assert plan[-1].behavioral and plan[-1].source == "bank"
    assert {p.id for p in plan if p.source == "company"} == {c.id for c in company}
    assert sum(p.source == "bank" for p in plan) == 3
    assert len({p.id for p in plan}) == 7


def test_missing_difficulty_borrows_the_neighbour_before_the_bank():
    company = [cand("medium") for _ in range(6)]
    easy = cand("easy")
    plan = pick_plan("junior", company, [easy], random.Random(0))
    # лёгких у компании нет: берём её средние, банк — только когда своих не осталось
    assert [p.source for p in plan] == ["company"] * 6
    assert easy.id not in {p.id for p in plan}
    plan = pick_plan("junior", company[:4], [easy, cand("medium")], random.Random(0))
    assert [(p.difficulty, p.source) for p in plan] == [
        ("easy", "bank"),
        ("medium", "company"),
        ("medium", "company"),
        ("medium", "company"),
        ("medium", "company"),
        ("medium", "bank"),
    ]


def test_unseen_and_weak_questions_go_before_mastered_ones():
    passed = [cand("hard", tier=2) for _ in range(3)]
    weak = cand("hard", tier=1)
    fresh = cand("hard", tier=0)
    plan = pick_plan("senior", [*passed, weak, fresh], [], random.Random(3))
    hard = [p.id for p in plan if p.difficulty == "hard"]
    assert hard[:2] == [fresh.id, weak.id]


def test_company_behavioral_question_is_preferred_and_not_used_as_technical():
    own = cand("hard", "behavioral")
    plan = pick_plan("senior", [own, cand("hard")], [cand("hard", "behavioral")], random.Random(0))
    assert plan[-1].id == own.id and plan[-1].source == "company"
    assert sum(p.behavioral for p in plan) == 1


def test_empty_pools_give_an_empty_plan():
    assert pick_plan("middle", [], [], random.Random(0)) == []


# ==================== API ====================


async def setup_company(session):
    algo = await make_category(session, "Алгоритмы", slug="algorithms")
    beh = await make_category(session, "Поведенческие", slug="behavioral")
    other = await make_category(session, "Pandas", slug="pandas")
    co = await make_company(session, "Яндекс")
    own = [
        await make_question(session, algo, f"Свой {d}", difficulty=d, companies=[co])
        for d in ("easy", "medium", "medium", "hard")
    ]
    bank = [
        await make_question(session, algo, f"Банк {d}", difficulty=d)
        for d in ("easy", "medium", "medium", "hard", "hard")
    ]
    await make_question(session, beh, "Расскажите о конфликте", difficulty="medium")
    # другая категория в банк для Яндекса не попадает
    await make_question(session, other, "Pandas groupby", difficulty="medium")
    await make_question(session, algo, "Черновик", difficulty="hard", published=False)
    return co, own, bank


async def test_preview_and_create_build_the_plan_from_company_and_similar_questions(
    user_client, session
):
    co, own, _ = await setup_company(session)
    r = await user_client.get(f"/api/v1/companies/{co.id}/mock-interviews/preview?grade=middle")
    assert r.status_code == 200, r.text
    assert r.json() == {
        "preset": {
            "grade": "middle",
            "questions": 7,
            "minutes": 60,
            "question_minutes": 6,
            "pass_score": 7.0,
        },
        "total": 7,
        "company_count": 4,
        "bank_count": 3,
        "behavioral": True,
        "company_questions_total": 4,
    }

    r = await user_client.post(
        f"/api/v1/companies/{co.id}/mock-interviews", json={"grade": "middle"}
    )
    assert r.status_code == 201, r.text
    body = r.json()
    assert body["company_name"] == "Яндекс" and body["timer_mode"] == "soft" and body["follow_ups"]
    assert (body["question_seconds"], body["total_seconds"], body["extra_seconds"]) == (
        360,
        3600,
        0,
    )
    titles = [q["title"] for q in body["questions"]]
    assert titles[-1] == "Расскажите о конфликте"
    assert "Pandas groupby" not in titles and "Черновик" not in titles
    assert {q["title"] for q in body["questions"] if q["source"] == "company"} == {
        q.title for q in own
    }
    assert [q["position"] for q in body["questions"]] == list(range(7))
    assert all(q["score"] is None and not q["answered"] for q in body["questions"])


async def test_report_uses_server_side_ai_score_with_follow_ups_and_self_marks(
    user_client, session
):
    co, own, _ = await setup_company(session)
    interview = (
        await user_client.post(
            f"/api/v1/companies/{co.id}/mock-interviews",
            json={"grade": "junior", "timer_mode": "strict"},
        )
    ).json()
    qs = interview["questions"]
    assert len(qs) == 6
    first, second, third = qs[0]["question_id"], qs[1]["question_id"], qs[2]["question_id"]
    user = user_client.user

    # ИИ: основной ответ 8, уточнения 4 и «не знаю» → (16 + 4 + 0) / 4 = 5
    root = AIReview(
        user_id=user.id,
        question_id=first,
        model="m",
        status="completed",
        score=8,
        follow_up="А если данных в 100 раз больше?",
    )
    session.add(root)
    await session.flush()
    session.add_all(
        [
            AIReview(
                user_id=user.id,
                question_id=first,
                parent_id=root.id,
                kind="follow_up",
                model="m",
                status="completed",
                score=4,
                created_at=datetime(2026, 12, 5, 10, 0, 1, tzinfo=UTC),
                follow_up="Почему не хеш-таблица?",
            ),
            AIReview(
                user_id=user.id,
                question_id=first,
                parent_id=root.id,
                kind="follow_up",
                model="m",
                status="skipped",
                score=0,
                created_at=datetime(2026, 12, 5, 10, 0, 2, tzinfo=UTC),
            ),
        ]
    )
    await session.commit()

    base = f"/api/v1/mock-interviews/{interview['id']}/questions"
    # клиент присылает «10», но при review_id балл считает сервер
    r = await user_client.put(
        f"{base}/{first}",
        json={
            "review_id": str(root.id),
            "score": 10,
            "answered": True,
            "seconds_spent": 420,
            "overtime": True,
            "gaps": ["Нет оценки памяти", " ", "x" * 400],
        },
    )
    assert r.status_code == 200, r.text
    item = r.json()
    assert (item["score"], item["main_score"]) == (5, 8)
    assert [f["question"] for f in item["follow_ups"]] == [
        "А если данных в 100 раз больше?",
        "Почему не хеш-таблица?",
    ]
    assert item["follow_ups"][1]["skipped"] is True
    assert item["gaps"] == ["Нет оценки памяти", "x" * 300]

    await user_client.put(
        f"{base}/{second}", json={"self_mark": "knew", "answered": True, "seconds_spent": 100}
    )
    await user_client.put(
        f"{base}/{third}", json={"score": 7, "answered": True, "seconds_spent": 200}
    )

    r = await user_client.post(f"/api/v1/mock-interviews/{interview['id']}/finish")
    assert r.status_code == 200, r.text
    report = r.json()
    # (5 + 9 + 7 + 0 + 0 + 0) / 6 = 3.5: без ответа — ноль, как на настоящем собеседовании
    assert report["average"] == 3.5 and report["verdict"] == "fail" and report["pass_score"] == 6.0
    assert (report["answered"], report["scored"], report["self_assessed"]) == (3, 3, 1)
    assert (report["duration_seconds"], report["overtime_questions"]) == (720, 1)
    assert report["time_limit_seconds"] == 45 * 60
    assert report["interview"]["finished_at"] is not None
    assert [q["score"] for q in report["to_repeat"]][:3] == [None, None, None]
    assert {q["question_id"] for q in report["to_repeat"]} >= {first}
    assert second not in {q["question_id"] for q in report["to_repeat"]}
    assert report["weak_topics"][0]["topic"] == "Алгоритмы"

    # повторный finish не меняет время завершения
    again = (await user_client.post(f"/api/v1/mock-interviews/{interview['id']}/finish")).json()
    assert again["interview"]["finished_at"] == report["interview"]["finished_at"]

    history = (await user_client.get(f"/api/v1/companies/{co.id}/mock-interviews")).json()
    assert [(h["id"], h["grade"], h["answered"], h["average"], h["verdict"]) for h in history] == [
        (interview["id"], "junior", 3, 3.5, "fail")
    ]


async def test_topics_come_from_roadmap_steps(user_client, session):
    from app.db.models.question import Roadmap

    co, own, _ = await setup_company(session)
    roadmap = Roadmap(title="Алгоритмы", slug=f"r-{uuid4().hex[:6]}", profession="Dev")
    session.add(roadmap)
    await session.flush()
    session.add(
        RoadmapItem(
            roadmap_id=roadmap.id,
            category_id=own[0].category_id,
            title="Хеширование",
            question_ids=[str(q.id) for q in own],
            order=0,
        )
    )
    await session.commit()
    interview = (
        await user_client.post(
            f"/api/v1/companies/{co.id}/mock-interviews", json={"grade": "junior"}
        )
    ).json()
    topics = {q["title"]: q["topic"] for q in interview["questions"]}
    assert topics["Свой easy"] == "Хеширование"
    assert all(t in ("Хеширование", "Алгоритмы") for t in topics.values())

    for q in interview["questions"]:
        await user_client.put(
            f"/api/v1/mock-interviews/{interview['id']}/questions/{q['question_id']}",
            json={"score": 9 if q["topic"] == "Хеширование" else 3, "answered": True},
        )
    report = (await user_client.get(f"/api/v1/mock-interviews/{interview['id']}/report")).json()
    assert [t["topic"] for t in report["strong_topics"]] == ["Хеширование"]
    assert [t["topic"] for t in report["weak_topics"]] == ["Алгоритмы"]


async def test_someone_elses_interview_or_review_is_404(user_client, admin_client, session):
    co, _, _ = await setup_company(session)
    interview = (
        await user_client.post(
            f"/api/v1/companies/{co.id}/mock-interviews", json={"grade": "junior"}
        )
    ).json()
    qid = interview["questions"][0]["question_id"]
    assert (await admin_client.get(f"/api/v1/mock-interviews/{interview['id']}")).status_code == 404
    r = await admin_client.put(
        f"/api/v1/mock-interviews/{interview['id']}/questions/{qid}", json={}
    )
    assert r.status_code == 404

    foreign = AIReview(
        user_id=admin_client.user.id, question_id=qid, model="m", status="completed", score=10
    )
    other_q = AIReview(
        user_id=user_client.user.id,
        question_id=interview["questions"][1]["question_id"],
        model="m",
        status="completed",
        score=10,
    )
    session.add_all([foreign, other_q])
    await session.commit()
    base = f"/api/v1/mock-interviews/{interview['id']}/questions/{qid}"
    assert (await user_client.put(base, json={"review_id": str(foreign.id)})).status_code == 404
    # проверка другого вопроса к этому не привязывается
    assert (await user_client.put(base, json={"review_id": str(other_q.id)})).status_code == 404
    # вопроса нет в плане
    r = await user_client.put(
        f"/api/v1/mock-interviews/{interview['id']}/questions/{uuid4()}", json={}
    )
    assert r.status_code == 404


async def test_extend_adds_ten_minutes_up_to_half_an_hour(user_client, session):
    co, _, _ = await setup_company(session)
    interview = (
        await user_client.post(
            f"/api/v1/companies/{co.id}/mock-interviews", json={"grade": "senior"}
        )
    ).json()
    url = f"/api/v1/mock-interviews/{interview['id']}/extend"
    for expected in (600, 1200, 1800):
        assert (await user_client.post(url)).json()["extra_seconds"] == expected
    assert (await user_client.post(url)).status_code == 409


async def test_senior_fails_with_a_weak_hard_question_even_with_a_good_average(
    user_client, session
):
    co, _, _ = await setup_company(session)
    interview = (
        await user_client.post(
            f"/api/v1/companies/{co.id}/mock-interviews", json={"grade": "senior"}
        )
    ).json()
    hard_seen = False
    for q in interview["questions"]:
        score = 10
        if q["difficulty"] == "hard" and not hard_seen:
            score, hard_seen = 4, True
        await user_client.put(
            f"/api/v1/mock-interviews/{interview['id']}/questions/{q['question_id']}",
            json={"score": score, "answered": True},
        )
    report = (await user_client.get(f"/api/v1/mock-interviews/{interview['id']}/report")).json()
    assert report["average"] >= 7.5 and report["verdict"] != "pass"


async def test_mastered_questions_are_asked_last(user_client, session):
    algo = await make_category(session, "Алгоритмы", slug="algorithms")
    co = await make_company(session, "Авито")
    qs = [
        await make_question(session, algo, f"Q{i}", difficulty="easy", companies=[co])
        for i in range(5)
    ]
    session.add_all(
        QuestionCompletion(user_id=user_client.user.id, question_id=q.id, level="passed")
        for q in qs[:3]
    )
    await session.commit()
    interview = (
        await user_client.post(
            f"/api/v1/companies/{co.id}/mock-interviews", json={"grade": "junior"}
        )
    ).json()
    ids = [q["question_id"] for q in interview["questions"]]
    assert set(ids[:2]) == {str(qs[3].id), str(qs[4].id)}


async def test_unknown_company_or_grade(user_client, session):
    assert (
        await user_client.post(
            f"/api/v1/companies/{uuid4()}/mock-interviews", json={"grade": "junior"}
        )
    ).status_code == 404
    co = await make_company(session, "Пустая")
    assert (
        await user_client.post(f"/api/v1/companies/{co.id}/mock-interviews", json={"grade": "lead"})
    ).status_code == 422
    r = await user_client.post(
        f"/api/v1/companies/{co.id}/mock-interviews", json={"grade": "junior"}
    )
    assert r.status_code == 409


async def test_finished_interview_is_frozen(user_client, session):
    co, _, _ = await setup_company(session)
    interview = (
        await user_client.post(
            f"/api/v1/companies/{co.id}/mock-interviews", json={"grade": "junior"}
        )
    ).json()
    base = f"/api/v1/mock-interviews/{interview['id']}"
    qid = interview["questions"][0]["question_id"]
    await user_client.put(f"{base}/questions/{qid}", json={"score": 8, "answered": True})
    report = (await user_client.post(f"{base}/finish")).json()
    # после завершения отчёт не меняется: ни итоги, ни продление
    r = await user_client.put(f"{base}/questions/{qid}", json={"score": 2, "answered": True})
    assert r.status_code == 409
    assert (await user_client.post(f"{base}/extend")).status_code == 409
    again = (await user_client.get(f"{base}/report")).json()
    assert again["average"] == report["average"]


async def test_ai_score_stays_under_the_hints_cap(user_client, session):
    co, _, _ = await setup_company(session)
    interview = (
        await user_client.post(
            f"/api/v1/companies/{co.id}/mock-interviews", json={"grade": "junior"}
        )
    ).json()
    qid = interview["questions"][0]["question_id"]
    # ответ на 10 с двумя подсказками (потолок 6) и уточнение на 10: итог всё равно 6
    root = AIReview(
        user_id=user_client.user.id,
        question_id=qid,
        model="m",
        status="completed",
        score=10,
        hints=2,
        follow_up="А если данных в 100 раз больше?",
    )
    session.add(root)
    await session.flush()
    session.add(
        AIReview(
            user_id=user_client.user.id,
            question_id=qid,
            parent_id=root.id,
            kind="follow_up",
            model="m",
            status="completed",
            score=10,
        )
    )
    await session.commit()
    r = await user_client.put(
        f"/api/v1/mock-interviews/{interview['id']}/questions/{qid}",
        json={"review_id": str(root.id), "answered": True},
    )
    assert r.status_code == 200, r.text
    assert (r.json()["score"], r.json()["main_score"]) == (6, 6)
