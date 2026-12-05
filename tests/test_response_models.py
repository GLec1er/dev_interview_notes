import unittest

from tests.helpers import iter_api_routes

# Routes that legitimately return no body.
NO_BODY_STATUSES = {204}
# Routes that return raw bytes (images), not a serialized object.
BINARY_ROUTES = {"/api/v1/users/{user_id}/avatar"}


class ResponseModelGuard(unittest.TestCase):
    def test_every_route_declares_a_response_model(self):
        """Raw ORM objects must never be serialized by FastAPI directly (UX-3/ARC-3)."""
        missing = [
            f"{sorted(r.methods)} {r.path}"
            for r in iter_api_routes()
            if r.response_model is None
            and r.status_code not in NO_BODY_STATUSES
            and r.path not in BINARY_ROUTES
        ]
        self.assertEqual(missing, [], "routes without response_model")

    def test_guard_actually_sees_routes(self):
        self.assertGreater(len(list(iter_api_routes())), 50)


if __name__ == "__main__":
    unittest.main()
