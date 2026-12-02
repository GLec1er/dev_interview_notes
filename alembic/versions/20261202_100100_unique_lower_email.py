"""case-insensitive unique email

Revision ID: d9e2b6a35c18
Revises: c4d8a1f07e35
Create Date: 2026-12-02 10:01:00.000000

Fails (without changing data) if two accounts differ only by email case:
merge or rename them by hand, then rerun the migration.
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = 'd9e2b6a35c18'
down_revision: Union[str, Sequence[str], None] = 'c4d8a1f07e35'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    bind = op.get_bind()
    dupes = bind.execute(sa.text(
        "SELECT lower(email) AS e, count(*) AS n FROM users "
        "GROUP BY lower(email) HAVING count(*) > 1"
    )).fetchall()
    if dupes:
        listing = ", ".join(f"{r.e} x{r.n}" for r in dupes)
        raise RuntimeError(
            "Cannot create unique index on lower(email): duplicate accounts "
            f"differing only by case: {listing}. Resolve them manually first."
        )
    op.execute("UPDATE users SET email = lower(email) WHERE email <> lower(email)")
    op.execute("CREATE UNIQUE INDEX uq_users_email_lower ON users (lower(email))")


def downgrade() -> None:
    # Lower-casing of existing emails is not reversible.
    op.execute("DROP INDEX IF EXISTS uq_users_email_lower")
