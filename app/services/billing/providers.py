"""Платёжные провайдеры за одним интерфейсом.

Сервис создаёт ``Payment`` и просит провайдера выставить счёт; провайдер возвращает адрес,
куда отправить пользователя. Итог оплаты приходит событием ``ProviderEvent`` (у реального
провайдера — вебхук), его обрабатывает ``service.apply_event``.

``MockProvider`` ведёт на страницу сайта ``/billing/mock-checkout/<id>``: там пользователь
жмёт «Оплатить» или «Отказаться», и сайт присылает событие так же, как прислал бы провайдер.
"""

from __future__ import annotations

from dataclasses import dataclass, field
from typing import Literal, Protocol
from uuid import uuid4

from app.db.models.billing import Payment

EventType = Literal["payment.succeeded", "payment.canceled"]


@dataclass(frozen=True)
class CreatedPayment:
    provider_payment_id: str
    confirmation_url: str
    raw: dict = field(default_factory=dict)


@dataclass(frozen=True)
class ProviderEvent:
    provider: str
    event_id: str
    type: EventType
    provider_payment_id: str
    payload: dict = field(default_factory=dict)


class PaymentProvider(Protocol):
    name: str

    async def create_payment(self, payment: Payment, *, description: str) -> CreatedPayment: ...


class MockProvider:
    name = "mock"

    async def create_payment(self, payment: Payment, *, description: str) -> CreatedPayment:
        return CreatedPayment(
            provider_payment_id=f"mock_{uuid4().hex}",
            confirmation_url=f"/billing/mock-checkout/{payment.id}",
            raw={"description": description},
        )

    def event(self, provider_payment_id: str, outcome: Literal["succeeded", "canceled"]):
        return ProviderEvent(
            provider=self.name,
            event_id=f"mock_evt_{uuid4().hex}",
            type=f"payment.{outcome}",
            provider_payment_id=provider_payment_id,
            payload={"outcome": outcome},
        )


_PROVIDERS: dict[str, PaymentProvider] = {"mock": MockProvider()}


def get_provider(name: str) -> PaymentProvider:
    return _PROVIDERS[name]
