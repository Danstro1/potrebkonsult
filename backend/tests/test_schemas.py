import pytest
from pydantic import ValidationError

from app.schemas.consultations import Vote


def test_negative_vote_keeps_reason_and_trims_comment() -> None:
    vote = Vote(helpful=False, reason="incomplete", comment="  мало деталей ")
    assert (vote.reason, vote.comment) == ("incomplete", "мало деталей")


def test_blank_comment_becomes_none() -> None:
    assert Vote(helpful=False, comment="   ").comment is None


@pytest.mark.parametrize("extra", [{"reason": "wrong"}, {"comment": "текст"}])
def test_positive_vote_rejects_details(extra: dict[str, str]) -> None:
    with pytest.raises(ValidationError):
        Vote.model_validate({"helpful": True, **extra})


def test_comment_length_is_limited() -> None:
    with pytest.raises(ValidationError):
        Vote(helpful=False, comment="я" * 501)
