"""merge magnet links with upstream 0.33.0

Revision ID: 6bc3159ecfe1
Revises: 8817a3d16149, e23ae9ca4a36
Create Date: 2026-12-08 03:21:16.961653
"""

from collections.abc import Sequence

# revision identifiers, used by Alembic.
revision: str = "6bc3159ecfe1"
down_revision: str | None = ("8817a3d16149", "e23ae9ca4a36")
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    pass


def downgrade() -> None:
    pass
