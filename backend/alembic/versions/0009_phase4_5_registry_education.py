"""Migração das Fases 4 e 5: tabelas dos schemas registry e education com seed inicial.

Revision ID: 0009_phase4_5_registry_edu
Revises: 0008_phase3_weekly_hours
Create Date: 2026-12-03
"""

from __future__ import annotations

import json
from collections.abc import Sequence

import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

from alembic import op

revision: str = "0009_phase4_5_registry_edu"
down_revision: str | Sequence[str] | None = "0008_phase3_weekly_hours"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.execute(
        """
        DO $$
        BEGIN
            IF NOT EXISTS (
                SELECT 1
                FROM pg_type t
                JOIN pg_namespace n ON n.oid = t.typnamespace
                WHERE t.typname = 'disposal_status' AND n.nspname = 'registry'
            ) THEN
                CREATE TYPE registry.disposal_status AS ENUM (
                    'REPORTED_UNVERIFIED',
                    'VERIFIED_RECEIPT',
                    'CANCELLED'
                );
            END IF;

            IF NOT EXISTS (
                SELECT 1
                FROM pg_type t
                JOIN pg_namespace n ON n.oid = t.typnamespace
                WHERE t.typname = 'disposal_link_origin' AND n.nspname = 'registry'
            ) THEN
                CREATE TYPE registry.disposal_link_origin AS ENUM (
                    'AUTHENTICATED_SUBMIT',
                    'PROTOCOL_CLAIM'
                );
            END IF;

            IF NOT EXISTS (
                SELECT 1
                FROM pg_type t
                JOIN pg_namespace n ON n.oid = t.typnamespace
                WHERE t.typname = 'article_status' AND n.nspname = 'education'
            ) THEN
                CREATE TYPE education.article_status AS ENUM (
                    'DRAFT',
                    'PUBLISHED',
                    'ARCHIVED'
                );
            END IF;

            IF NOT EXISTS (
                SELECT 1
                FROM pg_type t
                JOIN pg_namespace n ON n.oid = t.typnamespace
                WHERE t.typname = 'article_category' AND n.nspname = 'education'
            ) THEN
                CREATE TYPE education.article_category AS ENUM (
                    'MEIO_AMBIENTE',
                    'SAUDE_SEGURANCA',
                    'ECONOMIA_CIRCULAR',
                    'SEPARACAO_MATERIAIS',
                    'SEGURANCA_DADOS'
                );
            END IF;
        END $$;
        """
    )

    material_unit_enum = postgresql.ENUM(
        "KG",
        "UNIT",
        "LITER",
        name="material_unit",
        schema="location",
        create_type=False,
    )
    disposal_status_enum = postgresql.ENUM(
        "REPORTED_UNVERIFIED",
        "VERIFIED_RECEIPT",
        "CANCELLED",
        name="disposal_status",
        schema="registry",
        create_type=False,
    )
    link_origin_enum = postgresql.ENUM(
        "AUTHENTICATED_SUBMIT",
        "PROTOCOL_CLAIM",
        name="disposal_link_origin",
        schema="registry",
        create_type=False,
    )
    article_status_enum = postgresql.ENUM(
        "DRAFT",
        "PUBLISHED",
        "ARCHIVED",
        name="article_status",
        schema="education",
        create_type=False,
    )
    article_category_enum = postgresql.ENUM(
        "MEIO_AMBIENTE",
        "SAUDE_SEGURANCA",
        "ECONOMIA_CIRCULAR",
        "SEPARACAO_MATERIAIS",
        "SEGURANCA_DADOS",
        name="article_category",
        schema="education",
        create_type=False,
    )

    op.create_table(
        "disposal_records",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True, nullable=False),
        sa.Column(
            "point_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("location.collection_points.id", ondelete="RESTRICT"),
            nullable=False,
        ),
        sa.Column(
            "material_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("location.materials.id", ondelete="RESTRICT"),
            nullable=False,
        ),
        sa.Column("quantity", sa.Numeric(12, 2), nullable=False),
        sa.Column("unit", material_unit_enum, nullable=False),
        sa.Column(
            "considered_reuse",
            sa.Boolean(),
            nullable=False,
            server_default=sa.text("false"),
        ),
        sa.Column(
            "acknowledged_data_safety_guidance",
            sa.Boolean(),
            nullable=False,
            server_default=sa.text("false"),
        ),
        sa.Column("notes", sa.String(length=280), nullable=True),
        sa.Column("receipt_hash", sa.String(length=64), nullable=False),
        sa.Column("receipt_prefix", sa.String(length=16), nullable=False),
        sa.Column(
            "status",
            disposal_status_enum,
            nullable=False,
            server_default=sa.text("'REPORTED_UNVERIFIED'"),
        ),
        sa.Column("cancelled_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.text("now()"),
        ),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.text("now()"),
        ),
        sa.CheckConstraint("quantity > 0", name="ck_registry_disposal_quantity_positive"),
        sa.UniqueConstraint("receipt_hash", name="uq_registry_disposal_receipt_hash"),
        schema="registry",
    )
    op.create_index(
        "ix_registry_disposal_point_created",
        "disposal_records",
        ["point_id", "created_at"],
        schema="registry",
    )
    op.create_index(
        "ix_registry_disposal_material_created",
        "disposal_records",
        ["material_id", "created_at"],
        schema="registry",
    )
    op.create_index(
        "ix_registry_disposal_status_created",
        "disposal_records",
        ["status", "created_at"],
        schema="registry",
    )

    op.create_table(
        "citizen_disposal_links",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True, nullable=False),
        sa.Column(
            "user_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("auth.users.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column(
            "disposal_record_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("registry.disposal_records.id", ondelete="RESTRICT"),
            nullable=False,
        ),
        sa.Column(
            "link_origin",
            link_origin_enum,
            nullable=False,
            server_default=sa.text("'AUTHENTICATED_SUBMIT'"),
        ),
        sa.Column(
            "linked_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.text("now()"),
        ),
        sa.UniqueConstraint("disposal_record_id", name="uq_registry_citizen_link_disposal"),
        schema="registry",
    )
    op.create_index(
        "ix_registry_citizen_links_user_linked",
        "citizen_disposal_links",
        ["user_id", "linked_at"],
        schema="registry",
    )

    op.create_table(
        "disposal_idempotency",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True, nullable=False),
        sa.Column("idempotency_key", sa.String(length=120), nullable=False),
        sa.Column("request_fingerprint", sa.String(length=64), nullable=False),
        sa.Column(
            "disposal_record_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("registry.disposal_records.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.text("now()"),
        ),
        sa.UniqueConstraint("idempotency_key", name="uq_registry_disposal_idempotency_key"),
        schema="registry",
    )

    op.create_table(
        "articles",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True, nullable=False),
        sa.Column("slug", sa.String(length=120), nullable=False),
        sa.Column("title", sa.String(length=180), nullable=False),
        sa.Column("subtitle", sa.String(length=260), nullable=False),
        sa.Column("category", article_category_enum, nullable=False),
        sa.Column("tag", sa.String(length=60), nullable=False),
        sa.Column(
            "badge_tone",
            sa.String(length=32),
            nullable=False,
            server_default=sa.text("'eco'"),
        ),
        sa.Column(
            "icon_type",
            sa.String(length=32),
            nullable=False,
            server_default=sa.text("'environment'"),
        ),
        sa.Column("summary", sa.String(length=500), nullable=False),
        sa.Column(
            "body_paragraphs",
            postgresql.JSONB(astext_type=sa.Text()),
            nullable=False,
        ),
        sa.Column(
            "key_recommendations",
            postgresql.JSONB(astext_type=sa.Text()),
            nullable=False,
        ),
        sa.Column("safety_alert", sa.String(length=400), nullable=True),
        sa.Column("source_reference", sa.String(length=240), nullable=False),
        sa.Column("technical_validation_note", sa.String(length=240), nullable=False),
        sa.Column(
            "publication_status",
            article_status_enum,
            nullable=False,
            server_default=sa.text("'DRAFT'"),
        ),
        sa.Column("published_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column(
            "reviewed_by",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("auth.users.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column(
            "created_by",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("auth.users.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column(
            "updated_by",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("auth.users.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.text("now()"),
        ),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.text("now()"),
        ),
        sa.UniqueConstraint("slug", name="uq_education_articles_slug"),
        schema="education",
    )
    op.create_index(
        "ix_education_articles_status_category",
        "articles",
        ["publication_status", "category", "published_at"],
        schema="education",
    )

    seed_articles = [
        {
            "id": "00000000-0000-4000-8000-000000000201",
            "slug": "riscos-ambientais-residuos-eletronicos",
            "title": "Riscos ambientais dos resíduos eletroeletrônicos (REEE)",
            "subtitle": (
                "Por que placas, baterias e lâmpadas exigem logística reversa separada"
            ),
            "category": "MEIO_AMBIENTE",
            "tag": "Meio ambiente",
            "badge_tone": "eco",
            "icon_type": "environment",
            "summary": (
                "Equipamentos eletroeletrônicos contêm metais pesados e substâncias tóxicas "
                "que contaminam solo e águas quando descartados no lixo comum."
            ),
            "body_paragraphs": [
                (
                    "Resíduos de equipamentos eletroeletrônicos (REEE) reúnem componentes de "
                    "alto valor material junto a elementos perigosos, como chumbo, mercúrio, "
                    "cádmio e retardantes de chama presentes em placas, soldas e baterias."
                ),
                (
                    "Quando dispostos em lixões ou aterros comuns, a degradação e a chuva "
                    "podem lixiviar essas substâncias para o solo e lençóis freáticos, além "
                    "de expor trabalhadores da coleta a riscos químicos e perfurocortantes."
                ),
                (
                    "A Política Nacional de Resíduos Sólidos (Lei nº 12.305/2010) prevê "
                    "responsabilidade compartilhada e logística reversa obrigatória para "
                    "pilhas, baterias, lâmpadas e produtos eletroeletrônicos."
                ),
            ],
            "key_recommendations": [
                (
                    "Nunca misture eletrônicos, pilhas ou lâmpadas ao lixo orgânico ou "
                    "reciclável comum."
                ),
                (
                    "Verifique na plataforma quais materiais cada ponto verificado aceita e "
                    "seus horários reais."
                ),
                "Priorize pontos habilitados de logística reversa ou ecopontos públicos.",
            ],
            "safety_alert": None,
            "source_reference": (
                "Lei nº 12.305/2010 (PNRS) e Ministério do Meio Ambiente (MMA)"
            ),
            "technical_validation_note": (
                "Conteúdo educativo público sem estimativas fictícias de impacto."
            ),
            "publication_status": "PUBLISHED",
        },
        {
            "id": "00000000-0000-4000-8000-000000000202",
            "slug": "cuidados-manuseio-pilhas-baterias-lampadas",
            "title": "Manuseio seguro de baterias, pilhas e lâmpadas",
            "subtitle": (
                "Como prevenir curto-circuito, vazamento químico e exposição a mercúrio"
            ),
            "category": "SAUDE_SEGURANCA",
            "tag": "Saúde & Segurança",
            "badge_tone": "alert",
            "icon_type": "safety",
            "summary": (
                "Baterias de lítio inchadas e lâmpadas fluorescentes exigem acondicionamento "
                "cuidadoso para evitar fogo, queimaduras químicas e inalação tóxica."
            ),
            "body_paragraphs": [
                (
                    "Baterias recarregáveis de íons de lítio podem entrar em fuga térmica se "
                    "forem perfuradas, amassadas, expostas ao calor ou colocadas em curto "
                    "pelo contato direto entre polos positivos e negativos."
                ),
                (
                    "Pilhas com vazamento liberam substâncias corrosivas irritantes à pele, "
                    "enquanto lâmpadas fluorescentes quebradas podem liberar pequenas quantidades "
                    "de vapor de mercúrio em ambientes fechados."
                ),
                (
                    "Ao transportar até um ponto compatível, mantenha os itens intactos, "
                    "separados por tipo e protegidos contra impacto físico."
                ),
            ],
            "key_recommendations": [
                (
                    "Isole contatos metálicos de pilhas e baterias com fita isolante antes "
                    "de guardar ou transportar."
                ),
                (
                    "Não tente furar, abrir, desamassar ou recarregar bateria que esteja "
                    "inchada ou aquecendo."
                ),
                "Use caixas rígidas para evitar quebra de lâmpadas até a entrega.",
            ],
            "safety_alert": (
                "Atenção: jamais incinere baterias nem transporte células inchadas junto a "
                "metais soltos. Se uma lâmpada quebrar, ventile o local e não use aspirador."
            ),
            "source_reference": (
                "ABNT NBR 10004 (Resíduos Sólidos) e orientações técnicas Fundacentro"
            ),
            "technical_validation_note": (
                "Protocolo preventivo de segurança doméstica e transporte cidadão."
            ),
            "publication_status": "PUBLISHED",
        },
        {
            "id": "00000000-0000-4000-8000-000000000203",
            "slug": "reuso-reparo-e-seguranca-de-dados",
            "title": "Hierarquia de reuso e limpeza segura de dados pessoais",
            "subtitle": (
                "Passo a passo antes de entregar celulares, notebooks e unidades de disco"
            ),
            "category": "SEGURANCA_DADOS",
            "tag": "Reuso & Dados",
            "badge_tone": "teal",
            "icon_type": "privacy",
            "summary": (
                "Antes do descarte final, avalie reparo ou doação para reuso e realize backup "
                "com restauração de fábrica para proteger seus dados pessoais."
            ),
            "body_paragraphs": [
                (
                    "Na ordem de prioridade da PNRS, a não geração, redução e reutilização "
                    "precedem o descarte e a reciclagem. Um aparelho funcional doado ou "
                    "consertado prolonga a vida útil dos componentes já fabricados."
                ),
                (
                    "Quando o equipamento não tem mais condição de uso, ele ainda pode conter "
                    "fotos, senhas, sessões bancárias e contatos em memória interna, cartões "
                    "microSD ou chips de operadora."
                ),
                (
                    "Apenas apagar pastas manualmente não garante remoção de credenciais em "
                    "cache; utilize os recursos oficiais de criptografia e restauração."
                ),
            ],
            "key_recommendations": [
                (
                    "Avalie conserto técnico ou doação responsável se o equipamento ainda "
                    "funcionar com segurança."
                ),
                (
                    "Faça backup necessário e remova contas vinculadas, chip SIM e cartões "
                    "de memória externos."
                ),
                "Execute a restauração para padrões de fábrica antes da entrega no ponto.",
            ],
            "safety_alert": (
                "Se o aparelho estiver com a bateria danificada ou não ligar, não force a "
                "recarga; entregue no ponto especializado ou busque suporte técnico."
            ),
            "source_reference": (
                "PNRS (Lei nº 12.305/2010), ODS 12 e Cartilha de Segurança CERT.br"
            ),
            "technical_validation_note": (
                "Alinhado às boas práticas de privacidade cidadã (LGPD) e economia circular."
            ),
            "publication_status": "PUBLISHED",
        },
        {
            "id": "00000000-0000-4000-8000-000000000204",
            "slug": "separacao-correta-categorias-reee",
            "title": "Como separar materiais eletrônicos por categoria de entrega",
            "subtitle": (
                "Organização prévia agiliza o recebimento e evita contaminação entre itens"
            ),
            "category": "SEPARACAO_MATERIAIS",
            "tag": "Separação",
            "badge_tone": "amber",
            "icon_type": "separation",
            "summary": (
                "Separar cabos, celulares, pilhas, eletrodomésticos pequenos e lâmpadas "
                "facilita a triagem nos pontos verificados e evita avarias no transporte."
            ),
            "body_paragraphs": [
                (
                    "Nem todo ponto de coleta recebe todas as linhas de resíduos. Pontos "
                    "comunitários costumam focar em itens portáteis como celulares, pilhas e "
                    "cabos, enquanto equipamentos maiores exigem centrais específicas."
                ),
                (
                    "Manter cabos enrolados separadamente de pilhas ou lâmpadas evita curtos "
                    "acidentais e reduz o risco de quebra durante o trajeto até o local."
                ),
                (
                    "Sempre confira na busca da EcoCircuito os materiais aceitos, o status "
                    "de capacidade e eventual custo de recebimento antes de se deslocar."
                ),
            ],
            "key_recommendations": [
                (
                    "Agrupe à parte: pilhas/baterias, cabos/carregadores, celulares/TI e "
                    "lâmpadas."
                ),
                "Confira na ficha do ponto se o material selecionado aparece como aceito.",
                "Leve os itens limpos e secos para preservar os recipientes de coleta.",
            ],
            "safety_alert": None,
            "source_reference": (
                "ABNT NBR 16156 (Logística Reversa de Eletroeletrônicos) e triagem REEE"
            ),
            "technical_validation_note": (
                "Compatível com o catálogo público de materiais da plataforma EcoCircuito."
            ),
            "publication_status": "PUBLISHED",
        },
    ]

    conn = op.get_bind()
    insert_stmt = sa.text(
        """
        INSERT INTO education.articles (
            id,
            slug,
            title,
            subtitle,
            category,
            tag,
            badge_tone,
            icon_type,
            summary,
            body_paragraphs,
            key_recommendations,
            safety_alert,
            source_reference,
            technical_validation_note,
            publication_status,
            published_at
        ) VALUES (
            CAST(:id AS uuid),
            :slug,
            :title,
            :subtitle,
            CAST(:category AS education.article_category),
            :tag,
            :badge_tone,
            :icon_type,
            :summary,
            CAST(:body_paragraphs AS jsonb),
            CAST(:key_recommendations AS jsonb),
            :safety_alert,
            :source_reference,
            :technical_validation_note,
            CAST(:publication_status AS education.article_status),
            now()
        )
        ON CONFLICT (slug) DO NOTHING
        """
    )
    for article in seed_articles:
        body_json = json.dumps(article["body_paragraphs"], ensure_ascii=False)
        recs_json = json.dumps(article["key_recommendations"], ensure_ascii=False)
        conn.execute(
            insert_stmt,
            {
                **article,
                "body_paragraphs": body_json,
                "key_recommendations": recs_json,
            },
        )


def downgrade() -> None:
    op.drop_index(
        "ix_education_articles_status_category",
        table_name="articles",
        schema="education",
    )
    op.drop_table("articles", schema="education")
    op.drop_table("disposal_idempotency", schema="registry")
    op.drop_index(
        "ix_registry_citizen_links_user_linked",
        table_name="citizen_disposal_links",
        schema="registry",
    )
    op.drop_table("citizen_disposal_links", schema="registry")
    op.drop_index(
        "ix_registry_disposal_status_created",
        table_name="disposal_records",
        schema="registry",
    )
    op.drop_index(
        "ix_registry_disposal_material_created",
        table_name="disposal_records",
        schema="registry",
    )
    op.drop_index(
        "ix_registry_disposal_point_created",
        table_name="disposal_records",
        schema="registry",
    )
    op.drop_table("disposal_records", schema="registry")
    op.execute("DROP TYPE IF EXISTS education.article_category")
    op.execute("DROP TYPE IF EXISTS education.article_status")
    op.execute("DROP TYPE IF EXISTS registry.disposal_link_origin")
    op.execute("DROP TYPE IF EXISTS registry.disposal_status")
