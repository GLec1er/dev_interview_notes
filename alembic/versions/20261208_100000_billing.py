"""billing: plans, subscriptions, payments, payment_events, feature_access

Revision ID: e4a1c7d92b16
Revises: ebe2b06baa0b
Create Date: 2026-12-08 09:00:00

Этап 0 раздела «Вакансии» (docs/superpowers/plans/2026-12-05-interviewbox-jobs-autoapply.md):
каркас платной подписки. Добавляются два стартовых тарифа (цены — заглушки, меняются в
админке) и строка feature_access с режимом admin: раздел видит только администратор.
Downgrade удаляет таблицы вместе с подписками и платежами.
"""

from typing import Sequence

import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

from alembic import op

revision: str = "e4a1c7d92b16"
down_revision: str | Sequence[str] | None = "ebe2b06baa0b"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

_LIVE = "status IN ('trialing', 'active', 'past_due')"


def _ts(name: str, **kw) -> sa.Column:
    return sa.Column(name, sa.TIMESTAMP(timezone=True), **kw)


def upgrade() -> None:
    op.create_table(
        "plans",
        sa.Column("code", sa.String(length=40), nullable=False),
        sa.Column("title", sa.String(length=120), nullable=False),
        sa.Column("description", sa.Text(), nullable=True),
        sa.Column("price_minor", sa.Integer(), nullable=False),
        sa.Column("currency", sa.String(length=3), nullable=False),
        sa.Column("period_days", sa.SmallInteger(), nullable=False),
        sa.Column("features", postgresql.ARRAY(sa.String(length=40)), nullable=False),
        sa.Column("limits", postgresql.JSONB(astext_type=sa.Text()), nullable=False),
        sa.Column("is_active", sa.Boolean(), nullable=False),
        sa.Column("sort", sa.SmallInteger(), nullable=False),
        _ts("created_at", server_default=sa.text("now()"), nullable=False),
        _ts("updated_at", server_default=sa.text("now()"), nullable=False),
        sa.CheckConstraint("price_minor >= 0", name="ck_plans_price_non_negative"),
        sa.CheckConstraint("period_days > 0", name="ck_plans_period_positive"),
        sa.PrimaryKeyConstraint("code", name="plans_pkey"),
    )

    op.create_table(
        "subscriptions",
        sa.Column("id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("user_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("plan_code", sa.String(length=40), nullable=False),
        sa.Column("status", sa.String(length=16), nullable=False),
        _ts("current_period_start", nullable=False),
        _ts("current_period_end", nullable=False),
        sa.Column("cancel_at_period_end", sa.Boolean(), nullable=False),
        sa.Column(
            "provider",
            sa.String(length=20),
            nullable=False,
            comment="mock | manual (выдал админ) | реальный провайдер",
        ),
        sa.Column("provider_subscription_id", sa.String(length=120), nullable=True),
        sa.Column("granted_by", postgresql.UUID(as_uuid=True), nullable=True),
        _ts("created_at", server_default=sa.text("now()"), nullable=False),
        _ts("updated_at", server_default=sa.text("now()"), nullable=False),
        sa.CheckConstraint(
            "status IN ('trialing', 'active', 'past_due', 'canceled', 'expired')",
            name="ck_subscriptions_status",
        ),
        sa.CheckConstraint(
            "current_period_end > current_period_start", name="ck_subscriptions_period_order"
        ),
        sa.ForeignKeyConstraint(
            ["user_id"], ["users.id"], ondelete="CASCADE", name="subscriptions_user_id_fkey"
        ),
        sa.ForeignKeyConstraint(
            ["plan_code"], ["plans.code"], ondelete="RESTRICT", name="subscriptions_plan_code_fkey"
        ),
        sa.ForeignKeyConstraint(
            ["granted_by"], ["users.id"], ondelete="SET NULL", name="subscriptions_granted_by_fkey"
        ),
        sa.PrimaryKeyConstraint("id", name="subscriptions_pkey"),
    )
    op.create_index("ix_subscriptions_user_id", "subscriptions", ["user_id"])
    op.create_index(
        "uq_subscriptions_user_live",
        "subscriptions",
        ["user_id"],
        unique=True,
        postgresql_where=sa.text(_LIVE),
    )

    op.create_table(
        "payments",
        sa.Column("id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("user_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("plan_code", sa.String(length=40), nullable=False),
        sa.Column("subscription_id", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("amount_minor", sa.Integer(), nullable=False),
        sa.Column("currency", sa.String(length=3), nullable=False),
        sa.Column("status", sa.String(length=16), nullable=False),
        sa.Column("provider", sa.String(length=20), nullable=False),
        sa.Column("provider_payment_id", sa.String(length=120), nullable=True),
        sa.Column("idempotency_key", sa.String(length=64), nullable=False),
        sa.Column("confirmation_url", sa.Text(), nullable=True),
        _ts("created_at", server_default=sa.text("now()"), nullable=False),
        _ts("paid_at", nullable=True),
        sa.Column(
            "raw",
            postgresql.JSONB(astext_type=sa.Text()),
            nullable=True,
            comment="Последний ответ/событие провайдера",
        ),
        sa.CheckConstraint(
            "status IN ('pending', 'succeeded', 'canceled', 'refunded')",
            name="ck_payments_status",
        ),
        sa.CheckConstraint("amount_minor >= 0", name="ck_payments_amount_non_negative"),
        sa.ForeignKeyConstraint(
            ["user_id"], ["users.id"], ondelete="CASCADE", name="payments_user_id_fkey"
        ),
        sa.ForeignKeyConstraint(
            ["plan_code"], ["plans.code"], ondelete="RESTRICT", name="payments_plan_code_fkey"
        ),
        sa.ForeignKeyConstraint(
            ["subscription_id"],
            ["subscriptions.id"],
            ondelete="SET NULL",
            name="payments_subscription_id_fkey",
        ),
        sa.PrimaryKeyConstraint("id", name="payments_pkey"),
        sa.UniqueConstraint("idempotency_key", name="payments_idempotency_key_key"),
        sa.UniqueConstraint("provider", "provider_payment_id", name="uq_payments_provider_payment"),
    )
    op.create_index("idx_payments_user_created", "payments", ["user_id", "created_at"])

    op.create_table(
        "payment_events",
        sa.Column("id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("provider", sa.String(length=20), nullable=False),
        sa.Column("provider_event_id", sa.String(length=120), nullable=False),
        sa.Column("event_type", sa.String(length=40), nullable=False),
        sa.Column("provider_payment_id", sa.String(length=120), nullable=True),
        sa.Column("payload", postgresql.JSONB(astext_type=sa.Text()), nullable=False),
        _ts("received_at", server_default=sa.text("now()"), nullable=False),
        sa.PrimaryKeyConstraint("id", name="payment_events_pkey"),
        sa.UniqueConstraint(
            "provider", "provider_event_id", name="uq_payment_events_provider_event"
        ),
    )

    op.create_table(
        "feature_access",
        sa.Column("id", sa.SmallInteger(), autoincrement=False, nullable=False),
        sa.Column("jobs_mode", sa.String(length=10), nullable=False),
        _ts("updated_at", server_default=sa.text("now()"), nullable=False),
        sa.Column("updated_by", postgresql.UUID(as_uuid=True), nullable=True),
        sa.CheckConstraint("id = 1", name="ck_feature_access_single_row"),
        sa.CheckConstraint(
            "jobs_mode IN ('off', 'admin', 'paid', 'all')", name="ck_feature_access_jobs_mode"
        ),
        sa.ForeignKeyConstraint(
            ["updated_by"], ["users.id"], ondelete="SET NULL", name="feature_access_updated_by_fkey"
        ),
        sa.PrimaryKeyConstraint("id", name="feature_access_pkey"),
    )

    op.execute(
        """
        INSERT INTO plans (code, title, description, price_minor, currency, period_days,
                           features, limits, is_active, sort)
        VALUES
          ('pro_month', 'Pro · месяц',
           'Подбор вакансий, очередь откликов и трекер', 49000, 'RUB', 30,
           ARRAY['jobs.feed', 'jobs.queue'], '{"jobs.queue.daily": 10}', true, 10),
          ('pro_quarter', 'Pro · 3 месяца',
           'То же, что Pro · месяц, со скидкой', 129000, 'RUB', 90,
           ARRAY['jobs.feed', 'jobs.queue'], '{"jobs.queue.daily": 10}', true, 20)
        """
    )
    op.execute("INSERT INTO feature_access (id, jobs_mode) VALUES (1, 'admin')")


def downgrade() -> None:
    op.drop_table("feature_access")
    op.drop_table("payment_events")
    op.drop_index("idx_payments_user_created", table_name="payments")
    op.drop_table("payments")
    op.drop_index("uq_subscriptions_user_live", table_name="subscriptions")
    op.drop_index("ix_subscriptions_user_id", table_name="subscriptions")
    op.drop_table("subscriptions")
    op.drop_table("plans")
