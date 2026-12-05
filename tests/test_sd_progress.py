"""Прогресс глав System Design симулятора: GET/PUT /me/sd-progress/{chapter}."""

from tests.conftest import _login

API = "/api/v1/me/sd-progress"


async def test_progress_roundtrip_and_overwrite(user_client):
    r = await user_client.get(f"{API}/ch7")
    assert r.status_code == 200
    assert r.json() == {"chapter": "ch7", "state": None, "updated_at": None}

    state = {
        "v": 1,
        "step": 3,
        "graph": {"nodes": [{"id": "n1", "type": "api", "x": 10, "y": 20}], "edges": []},
    }
    r = await user_client.put(f"{API}/ch7", json={"state": state})
    assert r.status_code == 200 and r.json()["state"] == state

    r = await user_client.put(f"{API}/ch7", json={"state": {"v": 1, "step": 5}})
    got = (await user_client.get(f"{API}/ch7")).json()
    assert got["state"] == {"v": 1, "step": 5} and got["updated_at"]
    # другая глава не задета
    assert (await user_client.get(f"{API}/ch8")).json()["state"] is None


async def test_progress_is_private(user_client, app, make_user):
    await user_client.put(f"{API}/ch1", json={"state": {"v": 1, "step": 2}})
    other = await make_user()
    c2 = await _login(app, other.email)
    try:
        assert (await c2.get(f"{API}/ch1")).json()["state"] is None
    finally:
        await c2.aclose()


async def test_progress_validation(user_client, client):
    assert (await user_client.get(f"{API}/ch0")).status_code == 422
    assert (await user_client.get(f"{API}/hotel")).status_code == 422
    assert (await user_client.put(f"{API}/ch7", json={"state": [1, 2]})).status_code == 422
    big = {"v": 1, "blob": "x" * (65 * 1024)}
    assert (await user_client.put(f"{API}/ch7", json={"state": big})).status_code == 400
    assert (await client.get(f"{API}/ch7")).status_code == 401


async def test_progress_list(user_client):
    assert (await user_client.get(API)).json() == {"items": []}
    await user_client.put(f"{API}/ch7", json={"state": {"v": 1, "step": 3, "done": 2}})
    await user_client.put(f"{API}/ch1", json={"state": {"v": 1, "step": "x", "done": True}})
    # React-лаба хранит done как {id шага: true}
    await user_client.put(
        f"{API}/ch2",
        json={"state": {"v": 1, "step": 4, "done": {"req": True, "est": True, "api": False}}},
    )
    items = (await user_client.get(API)).json()["items"]
    assert [(i["chapter"], i["step"], i["done"]) for i in items] == [
        ("ch2", 4, 2),
        ("ch1", 0, 0),
        ("ch7", 3, 2),
    ]
