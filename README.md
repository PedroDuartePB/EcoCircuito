# Projeto de Reciclagem de Lixo Eletrônico

### 📖 Descrição do Projeto

O crescimento do consumo de dispositivos eletrônicos aumentou significativamente a quantidade de equipamentos, baterias e cabos descartados. Nossa plataforma busca solucionar esse problema ao aproximar a população dos pontos de coleta e melhorar o fluxo de informações sobre o descarte adequado de lixo eletrônico. Facilitar e incentivar o descarte correto de resíduos eletrônicos, conectando a população aos pontos de coleta. A longo prazo, esperamos que a plataforma contribua para a criação de uma cultura de descarte responsável, tornando mais simples para as pessoas identificar onde e como descartar seus equipamentos, promovendo cidades mais sustentáveis.

O sistema atende a dois públicos principais: os cidadãos, facilitando a localização de locais para descarte, e os responsáveis pelos pontos de coleta, auxiliando-os no acompanhamento do volume de resíduos recebidos para evitar situações de sobrecarga e desorganização.

### ⚙️ Funções e Capacidades Idealizadas

Para garantir a eficiência da solução, a plataforma contará com os seguintes recursos fundamentais:

- **Mapeamento e Localização:** Sistema para os cidadãos encontrarem pontos de coleta disponíveis e consultarem os tipos de resíduos aceitos por cada local.
- **Educação e Conscientização:** Disponibilização de informações e orientações claras sobre como realizar o procedimento de descarte adequado para diferentes equipamentos.
- **Registro de Descarte:** Funcionalidade que permite ao usuário registrar a realização de um descarte na plataforma.
- **Gestão de Capacidade:** Painel de gerenciamento para os responsáveis pelos pontos de coleta, permitindo a visualização da situação e capacidade de recebimento dos locais cadastrados.
- **Otimização do Fluxo:** Diminuição do encaminhamento de resíduos para pontos que estejam indisponíveis ou próximos de sua capacidade máxima.

### Links do Backlog

- Documento de planejamento: [Documento_Visao_de_Produto](https://docs.google.com/document/d/1f__PDKJ6EY8oc-C98-EyopkQSdKQ53_a/edit?usp=sharing&ouid=102241940562202442801&rtpof=true&sd=true)
- Modelos de tela: [Protótipo da Sprint 2 no Figma](https://www.figma.com/make/c4iQIDExXi95yOSjJgDkAZ/Interface-mobile-EcoCircuito?p=f&fullscreen=1) | [Dashboard administrativo no Figma](https://www.figma.com/make/jHKbOCM2zRY9DPyRCN4D7x/Admin-Dashboard-for-EcoCircuito?p=f&fullscreen=1)
- Slides par o Pitch: https://www.canva.com/design/DAHYljSkhKA/8PfgxTDi45SFGeacyvkGYA/edit

### Integrantes

| Integrante | E-mail | Responsabilidade | Perfil / contato |
| --- | --- | --- | --- |
| Hugo Alexsanderson | [hugo.soares@dcx.ufpb.br](mailto:hugo.soares@dcx.ufpb.br) | A definir | adicionar link |
| João Gilberto | [joao.claudino@dcx.ufpb.br](mailto:joao.claudino@dcx.ufpb.br) | A definir | adicionar link |
| José Vinicius | [jose.moura@dcx.ufpb.br](mailto:jose.moura@dcx.ufpb.br) | A definir | adicionar link |
| Rafael Domingos | [rafael.domingos@dcx.ufpb.br](mailto:rafael.domingos@dcx.ufpb.br) | A definir | adicionar link |
| Pedro Duarte | [pedro.lima@dcx.ufpb.br](mailto:pedro.lima@dcx.ufpb.br) | A definir | adicionar link |

---

## 🛠️ Setup Técnico, Estrutura e Execução do EcoCircuito

A arquitetura implementada segue o padrão de **Monólito Modular Orientado a Eventos (Clean Architecture)** com **FastAPI (Python)**, **PostgreSQL + PostGIS** (uma única instância física com schemas lógicos separados: `location` para Location DB, `geo` para GeoDB, além de `auth`, `registry`, `education` e `shared`), e **React + Vite + TypeScript** em mesma origem lógica via proxy `/api`.

O sistema está organizado em módulos independentes por responsabilidade. A comunicação de eventos utiliza **Outbox Transacional**, com persistência no banco de dados; o processamento assíncrono por broker ainda não está ativo nesta versão.

> Consulte os detalhes em [docs/architecture/module-boundaries.md](docs/architecture/module-boundaries.md), [docs/architecture/ADRs.md](docs/architecture/ADRs.md), [docs/security/phase0-baseline.md](docs/security/phase0-baseline.md), [docs/security/phase1-implemented-guide.md](docs/security/phase1-implemented-guide.md) e [docs/security/phase2-capacity-guide.md](docs/security/phase2-capacity-guide.md). Para contratos de API, veja [docs/api/contracts-pre-phase1.md](docs/api/contracts-pre-phase1.md).

### 📁 Estrutura de Pastas do Projeto

O EcoCircuito separa código-fonte, testes automatizados, migrations, documentação técnica e artefatos de planejamento.

```text
EcoCircuito/
│
├── Backlog/                          # Planejamento e requisitos
│   ├── UserStories.md
│   ├── PlaningPoker.md
│   ├── ModelosPersona.md
│   ├── EntrevistasPersonas.md
│   ├── SprintReview.md
│   ├── SprintRetrospective.md
│   ├── UML/
│   └── Prototipo/
│
├── backend/                          # API FastAPI / Python
│   ├── app/
│   │   ├── main.py                   # Entrada da aplicação
│   │   ├── bootstrap.py              # Inicialização dos módulos
│   │   ├── core/                     # Configuração, banco e segurança
│   │   ├── shared/                   # Contratos e recursos compartilhados
│   │   │
│   │   └── modules/
│   │       ├── auth/                 # Autenticação e usuários
│   │       ├── capacity/             # Pontos de coleta e capacidade
│   │       ├── search/               # Busca e geolocalização
│   │       ├── registry/             # Registro de descartes
│   │       └── education/            # Educação ambiental
│   │
│   ├── tests/
│   │   ├── unit/                     # Testes unitários — Pytest
│   │   │   ├── test_architecture_boundaries.py
│   │   │   ├── test_auth_security_unit.py
│   │   │   ├── test_capacity_domain_unit.py
│   │   │   ├── test_core_foundation.py
│   │   │   ├── test_db_connection_and_safety.py
│   │   │   ├── test_registry_and_education_domain_unit.py
│   │   │   └── test_search_domain_unit.py
│   │   │
│   │   ├── integration/              # Testes de integração — Pytest
│   │   │   ├── test_phase0_postgis.py
│   │   │   ├── test_phase1_auth.py
│   │   │   ├── test_phase2_capacity.py
│   │   │   ├── test_phase2_point_requests.py
│   │   │   ├── test_phase3_search_and_suggestions.py
│   │   │   ├── test_phase4_5_registry_and_education.py
│   │   │   ├── test_phase4_5_validation_claim_points.py
│   │   │   └── test_phase4_final_refinement.py
│   │   │
│   │   ├── conftest.py               # Configuração dos testes
│   │   └── db_guard.py               # Proteção do banco de testes
│   │
│   ├── alembic/
│   │   └── versions/                # Migrations do banco
│   └── pyproject.toml                # Dependências Python
│
├── frontend/                         # Interface React / TypeScript
│   ├── src/
│   │   ├── app/                     # Rotas da aplicação
│   │   ├── api/                     # Cliente HTTP da API
│   │   ├── features/
│   │   │   ├── auth/                # Login, cadastro e sessão
│   │   │   ├── capacity/            # Painéis e capacidade
│   │   │   ├── search/              # Busca de pontos
│   │   │   ├── registry/            # Registro de descartes
│   │   │   └── education/           # Conteúdo educativo
│   │   ├── shared/                  # Componentes compartilhados
│   │   └── test/                    # Testes Vitest
│   └── package.json                 # Dependências JavaScript
│
├── docs/
│   ├── architecture/                # Arquitetura e ADRs
│   ├── security/                    # Documentação de segurança
│   └── api/                         # Contratos da API
│
├── .env.example                      # Exemplo de variáveis
└── README.md                         # Documentação do projeto
```

#### Organização interna dos módulos do backend

Os módulos de negócio seguem uma divisão em quatro camadas:

```text
backend/app/modules/
└── nome_do_modulo/
    ├── domain/            # Entidades e regras de negócio
    ├── application/       # Casos de uso
    ├── infrastructure/    # Repositórios e persistência
    └── presentation/      # Rotas e contratos HTTP
```

Essa organização utiliza princípios de **Clean Architecture**, com regras de domínio separadas dos frameworks. A inversão de dependências está implementada de forma mais completa nos módulos `registry` e `education`, enquanto `auth`, `capacity` e `search` ainda possuem alguns acoplamentos na camada de aplicação.

### 🔐 Localização do Código de Autenticação e Segurança

A autenticação fica principalmente em:

```text
backend/app/
├── core/
│   ├── auth.py                           # Dependências de autenticação e RBAC
│   └── security_headers.py              # Headers de segurança
│
└── modules/
    └── auth/
        ├── domain/                       # Regras de autenticação
        ├── application/
        │   └── use_cases.py             # Cadastro, login e sessões
        ├── infrastructure/
        │   ├── security.py              # Argon2id, JWT, CSRF e tokens
        │   └── cli.py                   # Provisionamento administrativo
        └── presentation/
            ├── router.py                # Endpoints da API
            └── dependencies.py          # Cookies e dependências HTTP
```

Os testes relacionados estão em:

- `backend/tests/unit/test_auth_security_unit.py`
- `backend/tests/integration/test_phase1_auth.py`
- `frontend/src/test/auth_integration.test.tsx`
- `frontend/src/test/security_and_ux.test.tsx`

### 🧪 Organização dos Testes Automatizados

O projeto utiliza **Pytest** para testes de backend e **Vitest com React Testing Library** para testes de frontend.

| Tipo de teste | Caminho | Finalidade |
|---|---|---|
| Unitários | `backend/tests/unit/` | Validar funções isoladas, regras de negócio e mecanismos de segurança |
| Integração | `backend/tests/integration/` | Validar API FastAPI, PostgreSQL/PostGIS, autenticação e transações |
| Frontend | `frontend/src/test/` | Validar componentes React, formulários, navegação e regressões |

#### Testes unitários por funcionalidade

| Arquivo | Funcionalidade testada |
|---|---|
| `test_auth_security_unit.py` | Hash de senhas Argon2id, JWT, HMAC, CSRF e segurança de autenticação |
| `test_capacity_domain_unit.py` | Estados e limites de capacidade dos pontos de coleta |
| `test_search_domain_unit.py` | Regras da busca, geolocalização e validação de parâmetros |
| `test_registry_and_education_domain_unit.py` | Protocolos ECO/CLM, validação de materiais, limites e pontuação |
| `test_architecture_boundaries.py` | Restrições de dependência entre módulos e camadas |
| `test_core_foundation.py` | Configurações, segurança da aplicação e endpoints de saúde |
| `test_db_connection_and_safety.py` | Proteções na configuração e conexão com o banco de testes |

Os testes unitários do backend são executados sem necessidade de conexão ao PostgreSQL. Já os testes de integração utilizam o banco isolado `ecocircuito_test`, com verificações de segurança no arquivo `backend/tests/db_guard.py`.

A última auditoria completa da versão integrada registrou:

- **45 testes unitários** no backend.
- **29 testes de integração** no backend.
- **71 testes automatizados** no frontend.
- **145 testes aprovados no total** naquela execução.

Esses valores representam o resultado auditado daquela versão. O projeto não possui percentual de cobertura de código medido.

### 🐳 Execução com Docker Compose (Windows PowerShell e Linux/macOS)

1. Copie o arquivo de variáveis de ambiente de exemplo:

   **Windows (PowerShell):**

   ```powershell
   Copy-Item .env.example .env
   ```

   **Linux / macOS:**

   ```bash
   cp .env.example .env
   ```

2. Suba a stack completa (`db` PostGIS, `migrate` Alembic, `api` FastAPI e `web` React/Vite):

   ```bash
   docker compose up --build
   ```

3. Verifique os endpoints e a mesma origem:

   - Frontend (React): `http://localhost:5173/`
   - Health Live via proxy (mesma origem): `http://localhost:5173/api/v1/health/live`
   - Health Ready (PostgreSQL + PostGIS + schemas `location` e `geo`): `http://localhost:5173/api/v1/health/ready`
   - OpenAPI da API (direto): `http://localhost:8000/docs` (habilitado apenas em desenvolvimento)

### 🧪 Execução Local de Testes e Linters (sem Docker para testes unitários)

**Backend (Windows PowerShell):**

```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -e ".[dev]"
ruff check app tests alembic
mypy app
pytest -m "not integration"
```

**Backend (Linux / macOS):**

```bash
cd backend
python3 -m venv .venv
source .venv/bin/activate
pip install -e ".[dev]"
ruff check app tests alembic
mypy app
pytest -m "not integration"
```

**Execução de testes unitários específicos:**

Para executar todos os testes unitários:

```bash
cd backend
python -m pytest tests/unit -v
```

Para executar somente os testes de autenticação e segurança:

```bash
python -m pytest tests/unit/test_auth_security_unit.py -v
```

Para executar somente os testes de capacidade:

```bash
python -m pytest tests/unit/test_capacity_domain_unit.py -v
```

Para executar somente os testes de registro de descartes e educação:

```bash
python -m pytest tests/unit/test_registry_and_education_domain_unit.py -v
```

**Testes de Integração PostGIS e Auth (requer banco `ecocircuito_test` ativo):**

```bash
cd backend
alembic upgrade head
pytest -m integration
```

> **Atenção:** antes de executar `alembic upgrade head`, confira a URL de conexão configurada para o Alembic. A migração deve atingir o banco pretendido. Para a execução da suíte de integração, utilize exclusivamente `ecocircuito_test`, nunca o banco principal `ecocircuito`.

**Provisionamento administrativo inicial (`ADMIN` / `POINT_MANAGER`, explícito e sem senha padrão):**

```bash
cd backend
python -m app.modules.auth.infrastructure.cli --email admin@seu-dominio.org --role ADMIN
```

**Frontend (Windows e Linux/macOS):**

```bash
cd frontend
npm install
npm run lint
npm run typecheck
npm test
npm run build
```

Para executar os testes do frontend uma única vez:

```bash
cd frontend
npm test -- --run
```

### 📚 Documentação Técnica Complementar

- **Arquitetura e decisões técnicas:** `docs/architecture/`
- **Segurança e autenticação:** `docs/security/`
- **Contratos de API:** `docs/api/`
- **User Stories e critérios de aceitação:** `Backlog/UserStories.md`
- **Planejamento das sprints:** `Backlog/`
- **Diagramas e UML:** `Backlog/UML/`
- **Testes unitários:** `backend/tests/unit/`
- **Testes de integração:** `backend/tests/integration/`
- **Testes de interface:** `frontend/src/test/`

A estrutura permite localizar tanto as funcionalidades implementadas quanto os testes correspondentes, facilitando o estudo, a manutenção e a verificação dos requisitos de Engenharia de Software.