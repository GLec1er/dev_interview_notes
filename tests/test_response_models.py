import unittest

from fastapi.routing import APIRoute

from app.core.main import app

# Routes that legitimately return no body.
NO_BODY_STATUSES = {204}


class ResponseModelGuard(unittest.TestCase):
    def test_every_route_declares_a_response_model(self):
        """Raw ORM objects must never be serialized by FastAPI directly (UX-3/ARC-3)."""
        missing = [
            f"{sorted(r.methods)} {r.path}"
            for r in app.routes
            if isinstance(r, APIRoute)
            and r.response_model is None
            and r.status_code not in NO_BODY_STATUSES
        ]
        self.assertEqual(missing, [], "routes without response_model")


if __name__ == "__main__":
    unittest.main()
