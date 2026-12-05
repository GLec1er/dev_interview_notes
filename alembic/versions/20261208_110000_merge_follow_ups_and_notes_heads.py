"""merge follow-ups and notes heads

PR #52 (notes) and PR #53 (follow-ups) both revise question_hints, so main had two heads.
Empty merge revision: safe whichever of the two is already applied.

Revision ID: ebe2b06baa0b
Revises: e1a8c4d72b16, e1a4b7c92d36
Create Date: 2026-12-08 11:00:00

"""

from collections.abc import Sequence

revision: str = "ebe2b06baa0b"
down_revision: str | Sequence[str] | None = ("e1a8c4d72b16", "e1a4b7c92d36")
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    pass


def downgrade() -> None:
    pass
