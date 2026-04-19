# SEVERUS — Directives de Construction Système
> **Fichier de référence absolu pour l'agent de développement.**
> Chaque étape doit être complétée et validée avant de passer à la suivante.
> Ne jamais sauter une étape. Ne jamais supposer. Toujours vérifier.

---

## Table des Matières

1. [Stack & Versions Exactes](#1-stack--versions-exactes)
2. [Structure du Monorepo](#2-structure-du-monorepo)
3. [Variables d'Environnement](#3-variables-denvironnement)
4. [Phase 1 — Infrastructure & Base de Données](#4-phase-1--infrastructure--base-de-données)
5. [Phase 2 — Backend NestJS : Fondations](#5-phase-2--backend-nestjs--fondations)
6. [Phase 3 — Modules Backend (domaine par domaine)](#6-phase-3--modules-backend-domaine-par-domaine)
7. [Phase 4 — Frontend React](#7-phase-4--frontend-react)
8. [Phase 5 — Intégration & Tests](#8-phase-5--intégration--tests)
9. [Phase 6 — PWA & Déploiement](#9-phase-6--pwa--déploiement)
10. [Règles Globales Non Négociables](#10-règles-globales-non-négociables)
11. [Schéma Complet Prisma](#11-schéma-complet-prisma)
12. [Checklist de Validation par Phase](#12-checklist-de-validation-par-phase)

---

## 1. Stack & Versions Exactes

### Backend
| Package | Version | Raison |
|---|---|---|
| Node.js | 20 LTS | Stabilité long terme |
| NestJS | 10.x | Framework modulaire TypeScript |
| Fastify adapter | `@nestjs/platform-fastify` | Performance > Express |
| Prisma | 5.x | ORM type-safe PostgreSQL |
| PostgreSQL | 15 | JSONB, UUID natif, triggers |
| Redis | 7 | Cache, sessions, queues |
| BullMQ | 5.x | Jobs asynchrones |
| Passport JWT | `@nestjs/passport` + `passport-jwt` | Auth |
| bcrypt | 5.x | Hash mots de passe |
| Zod | 3.x | Validation DTOs backend |
| Winston | 3.x | Logs structurés |
| class-transformer | 0.5.x | Sérialisation réponses |

### Frontend
| Package | Version | Raison |
|---|---|---|
| React | 18.x | UI |
| TypeScript | 5.x | Typage strict |
| Vite | 5.x | Build rapide |
| Tailwind CSS | 3.x | Utilitaire CSS |
| TanStack Query | 5.x | Cache serveur |
| Zustand | 4.x | État global |
| React Router | 6.x | Navigation |
| React Hook Form | 7.x | Formulaires |
| Zod | 3.x | Validation formulaires |
| jsPDF + html2canvas | latest | Export bulletins PDF |
| Recharts | 2.x | Graphiques |
| Workbox | 7.x | PWA Service Worker |

### Infrastructure
| Outil | Usage |
|---|---|
| Docker + Docker Compose | Conteneurisation |
| Nginx | Reverse proxy + static |
| PM2 | Process manager |
| Minio | Stockage fichiers |
| GitHub Actions | CI/CD |

---

## 2. Structure du Monorepo

```
severus/
├── apps/
│   ├── api/                        # NestJS backend
│   │   ├── src/
│   │   │   ├── main.ts
│   │   │   ├── app.module.ts
│   │   │   ├── common/
│   │   │   │   ├── decorators/
│   │   │   │   │   ├── roles.decorator.ts
│   │   │   │   │   └── current-user.decorator.ts
│   │   │   │   ├── guards/
│   │   │   │   │   ├── jwt-auth.guard.ts
│   │   │   │   │   └── roles.guard.ts
│   │   │   │   ├── filters/
│   │   │   │   │   └── http-exception.filter.ts
│   │   │   │   ├── interceptors/
│   │   │   │   │   ├── logging.interceptor.ts
│   │   │   │   │   └── audit.interceptor.ts
│   │   │   │   ├── pipes/
│   │   │   │   │   └── zod-validation.pipe.ts
│   │   │   │   └── utils/
│   │   │   │       ├── pagination.ts
│   │   │   │       └── ranking.ts
│   │   │   ├── modules/
│   │   │   │   ├── auth/
│   │   │   │   ├── users/
│   │   │   │   ├── academic/
│   │   │   │   ├── students/
│   │   │   │   ├── evaluations/
│   │   │   │   ├── exams/
│   │   │   │   ├── attendance/
│   │   │   │   ├── finance/
│   │   │   │   ├── report-cards/
│   │   │   │   ├── notifications/
│   │   │   │   └── audit/
│   │   │   └── prisma/
│   │   │       ├── prisma.service.ts
│   │   │       └── prisma.module.ts
│   │   ├── prisma/
│   │   │   ├── schema.prisma
│   │   │   ├── migrations/
│   │   │   └── seed.ts
│   │   ├── test/
│   │   ├── Dockerfile
│   │   ├── package.json
│   │   └── tsconfig.json
│   │
│   └── web/                        # React frontend
│       ├── src/
│       │   ├── main.tsx
│       │   ├── App.tsx
│       │   ├── router/
│       │   │   ├── index.tsx
│       │   │   └── ProtectedRoute.tsx
│       │   ├── lib/
│       │   │   ├── api.ts              # Axios instance
│       │   │   ├── query-client.ts
│       │   │   └── utils.ts
│       │   ├── store/
│       │   │   └── auth.store.ts       # Zustand
│       │   ├── hooks/
│       │   │   ├── useAuth.ts
│       │   │   └── usePagination.ts
│       │   ├── types/
│       │   │   └── index.ts            # Types partagés
│       │   ├── components/
│       │   │   ├── ui/                 # Composants atomiques
│       │   │   │   ├── Button.tsx
│       │   │   │   ├── Input.tsx
│       │   │   │   ├── Table.tsx
│       │   │   │   ├── Modal.tsx
│       │   │   │   ├── Badge.tsx
│       │   │   │   ├── Card.tsx
│       │   │   │   └── Spinner.tsx
│       │   │   └── layout/
│       │   │       ├── Sidebar.tsx
│       │   │       ├── Topbar.tsx
│       │   │       └── AppLayout.tsx
│       │   └── pages/
│       │       ├── auth/
│       │       ├── dashboard/
│       │       ├── academic/
│       │       ├── students/
│       │       ├── evaluations/
│       │       ├── exams/
│       │       ├── finance/
│       │       ├── report-cards/
│       │       └── admin/
│       ├── public/
│       │   ├── manifest.json
│       │   └── icons/
│       ├── Dockerfile
│       ├── nginx.conf
│       ├── vite.config.ts
│       ├── tailwind.config.ts
│       └── package.json
│
├── packages/
│   └── shared/                     # Types partagés frontend/backend
│       ├── src/
│       │   ├── types/
│       │   │   ├── user.types.ts
│       │   │   ├── academic.types.ts
│       │   │   ├── evaluation.types.ts
│       │   │   ├── finance.types.ts
│       │   │   └── index.ts
│       │   └── constants/
│       │       ├── roles.ts
│       │       └── enums.ts
│       └── package.json
│
├── docker/
│   ├── docker-compose.yml
│   ├── docker-compose.prod.yml
│   └── nginx/
│       └── nginx.conf
├── .github/
│   └── workflows/
│       └── ci.yml
├── package.json                    # Workspace root (pnpm)
├── pnpm-workspace.yaml
└── turbo.json
```

---

## 3. Variables d'Environnement

### `apps/api/.env`
```env
# Application
NODE_ENV=development
PORT=3001
API_PREFIX=api/v1

# Base de données
DATABASE_URL=postgresql://severus:severus_pwd@localhost:5432/severus_db
DATABASE_POOL_MIN=2
DATABASE_POOL_MAX=10

# Redis
REDIS_HOST=localhost
REDIS_PORT=6379
REDIS_PASSWORD=redis_pwd

# JWT
JWT_ACCESS_SECRET=CHANGE_ME_ACCESS_SECRET_256BIT
JWT_REFRESH_SECRET=CHANGE_ME_REFRESH_SECRET_256BIT
JWT_ACCESS_EXPIRES_IN=15m
JWT_REFRESH_EXPIRES_IN=7d

# Bcrypt
BCRYPT_ROUNDS=12

# Minio
MINIO_ENDPOINT=localhost
MINIO_PORT=9000
MINIO_ACCESS_KEY=minio_access
MINIO_SECRET_KEY=minio_secret
MINIO_BUCKET_NAME=severus

# App
FRONTEND_URL=http://localhost:5173
RATE_LIMIT_MAX=100
RATE_LIMIT_WINDOW_MS=60000
```

### `apps/web/.env`
```env
VITE_API_BASE_URL=http://localhost:3001/api/v1
VITE_APP_NAME=SEVERUS
VITE_APP_VERSION=1.0.0
```

---

## 4. Phase 1 — Infrastructure & Base de Données

### 4.1 Docker Compose

**Fichier : `docker/docker-compose.yml`**

```yaml
version: '3.9'
services:
  postgres:
    image: postgres:15-alpine
    container_name: severus_postgres
    environment:
      POSTGRES_USER: severus
      POSTGRES_PASSWORD: severus_pwd
      POSTGRES_DB: severus_db
    ports:
      - "5432:5432"
    volumes:
      - postgres_data:/var/lib/postgresql/data
    healthcheck:
      test: ["CMD-SHELL", "pg_isready -U severus"]
      interval: 10s
      timeout: 5s
      retries: 5

  redis:
    image: redis:7-alpine
    container_name: severus_redis
    command: redis-server --requirepass redis_pwd
    ports:
      - "6379:6379"
    volumes:
      - redis_data:/data

  minio:
    image: minio/minio:latest
    container_name: severus_minio
    command: server /data --console-address ":9001"
    environment:
      MINIO_ROOT_USER: minio_access
      MINIO_ROOT_PASSWORD: minio_secret
    ports:
      - "9000:9000"
      - "9001:9001"
    volumes:
      - minio_data:/data

volumes:
  postgres_data:
  redis_data:
  minio_data:
```

**Commande de démarrage :**
```bash
docker compose -f docker/docker-compose.yml up -d
```

### 4.2 Initialisation du Monorepo

```bash
# À la racine du projet
npm install -g pnpm turbo
pnpm init
```

**`pnpm-workspace.yaml` :**
```yaml
packages:
  - 'apps/*'
  - 'packages/*'
```

**`turbo.json` :**
```json
{
  "$schema": "https://turbo.build/schema.json",
  "pipeline": {
    "build": { "dependsOn": ["^build"], "outputs": ["dist/**"] },
    "dev": { "cache": false, "persistent": true },
    "test": { "dependsOn": ["build"] },
    "lint": {}
  }
}
```

**`package.json` (root) :**
```json
{
  "name": "severus",
  "private": true,
  "scripts": {
    "dev": "turbo run dev",
    "build": "turbo run build",
    "test": "turbo run test",
    "lint": "turbo run lint"
  },
  "devDependencies": {
    "turbo": "latest"
  }
}
```

### 4.3 Initialisation Backend NestJS

```bash
cd apps
npx @nestjs/cli new api --package-manager pnpm --skip-git
cd api
pnpm add @nestjs/platform-fastify
pnpm add @prisma/client
pnpm add -D prisma
pnpm add @nestjs/jwt @nestjs/passport passport passport-jwt
pnpm add bcrypt
pnpm add zod
pnpm add @nestjs/cache-manager cache-manager
pnpm add ioredis
pnpm add bullmq @nestjs/bullmq
pnpm add winston nest-winston
pnpm add class-transformer class-validator
pnpm add @nestjs/config
pnpm add @nestjs/throttler
pnpm add uuid
pnpm add -D @types/passport-jwt @types/bcrypt @types/uuid
pnpm prisma init
```

### 4.4 Initialisation Frontend React

```bash
cd apps
pnpm create vite web --template react-ts
cd web
pnpm add react-router-dom
pnpm add @tanstack/react-query @tanstack/react-query-devtools
pnpm add zustand
pnpm add react-hook-form @hookform/resolvers zod
pnpm add axios
pnpm add recharts
pnpm add jspdf html2canvas
pnpm add lucide-react
pnpm add clsx tailwind-merge
pnpm add -D tailwindcss postcss autoprefixer
pnpm add -D @types/node
npx tailwindcss init -p
```

---

## 5. Phase 2 — Backend NestJS : Fondations

> Construire ces éléments dans cet ordre exact. Chacun est un prérequis du suivant.

### 5.1 `prisma/prisma.service.ts`

```typescript
import { Injectable, OnModuleInit, OnModuleDestroy } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';

@Injectable()
export class PrismaService extends PrismaClient implements OnModuleInit, OnModuleDestroy {
  async onModuleInit() {
    await this.$connect();
  }
  async onModuleDestroy() {
    await this.$disconnect();
  }
}
```

### 5.2 `prisma/prisma.module.ts`

```typescript
import { Global, Module } from '@nestjs/common';
import { PrismaService } from './prisma.service';

@Global()
@Module({
  providers: [PrismaService],
  exports: [PrismaService],
})
export class PrismaModule {}
```

### 5.3 `common/pipes/zod-validation.pipe.ts`

```typescript
import { PipeTransform, BadRequestException } from '@nestjs/common';
import { ZodSchema } from 'zod';

export class ZodValidationPipe implements PipeTransform {
  constructor(private schema: ZodSchema) {}
  transform(value: unknown) {
    const result = this.schema.safeParse(value);
    if (!result.success) {
      throw new BadRequestException(result.error.flatten().fieldErrors);
    }
    return result.data;
  }
}
```

### 5.4 `common/decorators/roles.decorator.ts`

```typescript
import { SetMetadata } from '@nestjs/common';
export const ROLES_KEY = 'roles';
export type Role = 'admin' | 'teacher' | 'parent' | 'student' | 'accountant' | 'titular';
export const Roles = (...roles: Role[]) => SetMetadata(ROLES_KEY, roles);
```

### 5.5 `common/decorators/current-user.decorator.ts`

```typescript
import { createParamDecorator, ExecutionContext } from '@nestjs/common';
export const CurrentUser = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext) => {
    const request = ctx.switchToHttp().getRequest();
    return request.user;
  },
);
```

### 5.6 `common/guards/jwt-auth.guard.ts`

```typescript
import { Injectable, UnauthorizedException } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';

@Injectable()
export class JwtAuthGuard extends AuthGuard('jwt') {
  handleRequest(err: any, user: any) {
    if (err || !user) throw new UnauthorizedException('Token invalide ou expiré');
    return user;
  }
}
```

### 5.7 `common/guards/roles.guard.ts`

```typescript
import { Injectable, CanActivate, ExecutionContext, ForbiddenException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { ROLES_KEY, Role } from '../decorators/roles.decorator';

@Injectable()
export class RolesGuard implements CanActivate {
  constructor(private reflector: Reflector) {}
  canActivate(context: ExecutionContext): boolean {
    const requiredRoles = this.reflector.getAllAndOverride<Role[]>(ROLES_KEY, [
      context.getHandler(), context.getClass(),
    ]);
    if (!requiredRoles) return true;
    const { user } = context.switchToHttp().getRequest();
    if (!requiredRoles.includes(user?.role)) {
      throw new ForbiddenException('Accès refusé : rôle insuffisant');
    }
    return true;
  }
}
```

### 5.8 `common/filters/http-exception.filter.ts`

```typescript
import { ExceptionFilter, Catch, ArgumentsHost, HttpException, HttpStatus, Logger } from '@nestjs/common';

@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly logger = new Logger(AllExceptionsFilter.name);
  catch(exception: unknown, host: ArgumentsHost) {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse();
    const request = ctx.getRequest();
    const status = exception instanceof HttpException
      ? exception.getStatus() : HttpStatus.INTERNAL_SERVER_ERROR;
    const message = exception instanceof HttpException
      ? exception.getResponse() : 'Erreur interne du serveur';
    this.logger.error(`${request.method} ${request.url} — ${status}`, exception instanceof Error ? exception.stack : '');
    response.status(status).send({
      statusCode: status,
      timestamp: new Date().toISOString(),
      path: request.url,
      message,
    });
  }
}
```

### 5.9 `common/interceptors/audit.interceptor.ts`

```typescript
import { Injectable, NestInterceptor, ExecutionContext, CallHandler } from '@nestjs/common';
import { Observable, tap } from 'rxjs';
import { PrismaService } from '../../prisma/prisma.service';

@Injectable()
export class AuditInterceptor implements NestInterceptor {
  constructor(private prisma: PrismaService) {}
  intercept(context: ExecutionContext, next: CallHandler): Observable<any> {
    const request = context.switchToHttp().getRequest();
    const { method, url, user, ip } = request;
    const auditableMethods = ['POST', 'PUT', 'PATCH', 'DELETE'];
    return next.handle().pipe(
      tap(async (data) => {
        if (user && auditableMethods.includes(method)) {
          await this.prisma.auditLog.create({
            data: {
              userId: user.id,
              action: method,
              entityType: url,
              entityId: data?.id ?? 'N/A',
              newValue: data ?? {},
              ipAddress: ip,
            },
          });
        }
      }),
    );
  }
}
```

### 5.10 `common/utils/pagination.ts`

```typescript
export interface PaginationQuery {
  page?: number;
  limit?: number;
}

export interface PaginatedResult<T> {
  data: T[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

export function paginate(query: PaginationQuery) {
  const page = Math.max(1, query.page ?? 1);
  const limit = Math.min(100, Math.max(1, query.limit ?? 20));
  return { skip: (page - 1) * limit, take: limit, page, limit };
}

export function toPaginatedResult<T>(data: T[], total: number, page: number, limit: number): PaginatedResult<T> {
  return { data, total, page, limit, totalPages: Math.ceil(total / limit) };
}
```

### 5.11 `common/utils/ranking.ts`

```typescript
export interface RankableItem {
  studentId: string;
  percentage: number;
}

export function computeRankings(items: RankableItem[]): Map<string, number> {
  const sorted = [...items].sort((a, b) => b.percentage - a.percentage);
  const ranks = new Map<string, number>();
  let rank = 1;
  sorted.forEach((item, index) => {
    if (index > 0 && item.percentage < sorted[index - 1].percentage) {
      rank = index + 1;
    }
    ranks.set(item.studentId, rank);
  });
  return ranks;
}
```

### 5.12 `main.ts`

```typescript
import { NestFactory } from '@nestjs/core';
import { FastifyAdapter, NestFastifyApplication } from '@nestjs/platform-fastify';
import { AppModule } from './app.module';
import { AllExceptionsFilter } from './common/filters/http-exception.filter';

async function bootstrap() {
  const app = await NestFactory.create<NestFastifyApplication>(AppModule, new FastifyAdapter({ logger: false }));
  app.setGlobalPrefix(process.env.API_PREFIX ?? 'api/v1');
  app.enableCors({ origin: process.env.FRONTEND_URL, credentials: true });
  app.useGlobalFilters(new AllExceptionsFilter());
  await app.listen(process.env.PORT ?? 3001, '0.0.0.0');
  console.log(`SEVERUS API running on port ${process.env.PORT ?? 3001}`);
}
bootstrap();
```

---

## 6. Phase 3 — Modules Backend (domaine par domaine)

> Chaque module suit la même structure :
> `module.ts` → `controller.ts` → `service.ts` → `dto/` → `schemas/` (Zod)
> Construire dans l'ordre indiqué ci-dessous.

---

### MODULE 1 : AuthModule

**Fichiers à créer :**
```
src/modules/auth/
├── auth.module.ts
├── auth.controller.ts
├── auth.service.ts
├── strategies/
│   ├── jwt.strategy.ts
│   └── jwt-refresh.strategy.ts
└── dto/
    ├── login.dto.ts
    └── refresh-token.dto.ts
```

**`auth.service.ts` — Logique obligatoire :**
- `login(email, password)` → vérifie hash bcrypt → génère access_token (15min) + refresh_token (7j) → stocke refresh_token hashé en DB
- `refreshTokens(userId, refreshToken)` → vérifie token en DB → génère nouvelle paire → rotation (invalide l'ancien)
- `logout(userId)` → supprime refresh_token de la DB
- Ne jamais retourner `password_hash` dans aucune réponse

**`jwt.strategy.ts` :**
```typescript
import { Injectable, UnauthorizedException } from '@nestjs/common';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { PrismaService } from '../../prisma/prisma.service';

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy, 'jwt') {
  constructor(private prisma: PrismaService) {
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      secretOrKey: process.env.JWT_ACCESS_SECRET,
    });
  }
  async validate(payload: { sub: string; role: string }) {
    const user = await this.prisma.user.findUnique({ where: { id: payload.sub, isActive: true } });
    if (!user) throw new UnauthorizedException();
    return { id: user.id, email: user.email, role: user.role };
  }
}
```

**Endpoints :**
```
POST /auth/login           → { accessToken, refreshToken, user }
POST /auth/refresh         → { accessToken, refreshToken }
POST /auth/logout          → 200 OK
GET  /auth/me              → user courant (JWT requis)
```

---

### MODULE 2 : UsersModule

**Fichiers à créer :**
```
src/modules/users/
├── users.module.ts
├── users.controller.ts
├── users.service.ts
└── dto/
    ├── create-user.dto.ts
    └── update-user.dto.ts
```

**Règles obligatoires :**
- `createUser()` → hash password avec bcrypt (rounds=12) AVANT insertion
- `updateUser()` → interdit de modifier `role` sans être admin
- `deactivateUser()` → soft delete uniquement : `isActive = false`, jamais de DELETE SQL
- Jamais exposer `passwordHash` ni `refreshTokenHash` dans les réponses
- Filtrer par rôle possible : `GET /users?role=teacher`

**Endpoints :**
```
GET    /users                  → liste paginée [admin]
GET    /users/:id              → détail utilisateur [admin | self]
POST   /users                  → créer [admin]
PATCH  /users/:id              → modifier [admin]
DELETE /users/:id              → désactiver (soft) [admin]
```

---

### MODULE 3 : AcademicModule

**Fichiers à créer :**
```
src/modules/academic/
├── academic.module.ts
├── controllers/
│   ├── academic-years.controller.ts
│   ├── levels.controller.ts
│   ├── sections.controller.ts
│   ├── classes.controller.ts
│   └── subjects.controller.ts
├── services/
│   ├── academic-years.service.ts
│   ├── levels.service.ts
│   ├── sections.service.ts
│   ├── classes.service.ts
│   └── subjects.service.ts
└── dto/
    ├── create-academic-year.dto.ts
    ├── create-class.dto.ts
    ├── create-section.dto.ts
    └── create-subject.dto.ts
```

**Règles obligatoires :**

**AcademicYear :**
- Statuts : `draft → active → closed` (transition irréversible)
- Une seule année peut être `active` à la fois → vérifier avant activation
- `closeYear()` → passe statut à `closed` → toutes les données liées passent en lecture seule
- Bloquer toute modification si `academic_year.status === 'closed'`

**Classes :**
- `name` unique par niveau + année académique (ex: pas deux "3A" dans Grade 3 la même année)
- `titular_id` → doit être un utilisateur avec `role = 'teacher'` ou `'titular'`
- `capacity` → par défaut 40, max 80

**Subjects :**
- `isGlobal = true` → disponible à toutes les sections
- `isGlobal = false` → `sectionId` obligatoire
- `maxScore` → stocké en DB, utilisé pour normalisation en %
- `coefficient` → utilisé dans le calcul de la moyenne générale pondérée

**Endpoints :**
```
# Années académiques
GET    /academic-years
POST   /academic-years                [admin]
PATCH  /academic-years/:id/activate   [admin]
PATCH  /academic-years/:id/close      [admin]

# Niveaux (préconfigurés, pas de création libre)
GET    /levels

# Sections
GET    /sections?academicYearId=...
POST   /sections                      [admin]

# Classes
GET    /classes?levelId=...&academicYearId=...
POST   /classes                       [admin]
PATCH  /classes/:id                   [admin]
GET    /classes/:id/students

# Cours
GET    /subjects?sectionId=...
POST   /subjects                      [admin]
PATCH  /subjects/:id                  [admin]
```

---

### MODULE 4 : StudentsModule

**Fichiers à créer :**
```
src/modules/students/
├── students.module.ts
├── students.controller.ts
├── students.service.ts
├── enrollments.controller.ts
├── enrollments.service.ts
└── dto/
    ├── create-student.dto.ts
    └── create-enrollment.dto.ts
```

**Règles obligatoires :**
- `matricule` → unique, généré automatiquement si non fourni : format `YYYY-NNNNNN` (année + séquence)
- `createStudent()` → crée aussi un `User` avec `role = 'student'` et mot de passe temporaire = matricule
- Un élève ne peut être inscrit que dans **une seule classe** par année académique → vérifier avant insertion dans `enrollments`
- `transferStudent(studentId, newClassId)` → met `status = 'transferred'` sur l'ancienne inscription, crée une nouvelle
- Parents : liaison via `parent_student` table → un parent peut avoir plusieurs enfants
- `linkParent(parentId, studentId, relationship)` → vérifier que le parent a `role = 'parent'`

**Endpoints :**
```
GET    /students?classId=...&academicYearId=...
POST   /students                          [admin]
GET    /students/:id
PATCH  /students/:id                      [admin]
POST   /students/:id/enroll              [admin]
PATCH  /students/:id/transfer            [admin]
POST   /students/:id/parents             [admin]
GET    /students/:id/grades
GET    /students/:id/attendance
GET    /students/:id/fees
```

---

### MODULE 5 : TeacherAssignmentsModule (sous AcademicModule)

**Règles obligatoires :**
- Un enseignant ne peut pas être assigné deux fois au même cours + même classe + même année
- Vérifier que `teacherId` a `role = 'teacher'` ou `'titular'`
- Désassignation → soft : `isActive = false`, pas de DELETE

**Endpoints :**
```
GET    /teacher-assignments?teacherId=...&academicYearId=...
POST   /teacher-assignments               [admin]
PATCH  /teacher-assignments/:id/deactivate [admin]
```

---

### MODULE 6 : EvaluationsModule

**Fichiers à créer :**
```
src/modules/evaluations/
├── evaluations.module.ts
├── controllers/
│   ├── evaluation-types.controller.ts
│   ├── evaluations.controller.ts
│   └── grades.controller.ts
└── services/
    ├── evaluation-types.service.ts
    ├── evaluations.service.ts
    └── grades.service.ts
```

**Règles absolues — aucune exception :**

**EvaluationTypes :**
- Configurer au début de l'année : `QUIZ (20%)`, `DEVOIR (20%)`, `EXAM (50%)`, `ATTENDANCE (10%)`
- Total des poids = exactement 100% → vérifier à la création/modification

**Evaluations :**
- `isLocked = false` par défaut → l'enseignant peut saisir/modifier les notes
- `isLocked = true` → **aucune modification possible**, ni par l'enseignant, ni par quiconque sauf via `grade_corrections`
- Seul l'admin peut verrouiller : `PATCH /evaluations/:id/lock`
- Vérifier que `classId` est dans les assignments de l'enseignant créateur

**Grades :**
- `score` peut être `null` si `status = 'absent'` → le système calcule 0 automatiquement
- `status = 'excused'` → uniquement si une absence excusée validée existe pour cet élève cette date
- `percentage = (score / evaluation.maxScore) * 100` → calculé et stocké en DB
- **Vérifier `evaluation.isLocked` avant toute écriture** → rejeter avec 403 si verrouillé
- Saisie en lot : `POST /grades/bulk` → `[{ studentId, score, status }]` pour toute une classe

**Calcul de moyenne par matière (service `GradesService.computeSubjectAverage`) :**
```
1. Récupérer toutes les grades de l'élève pour la matière dans le terme
2. Grouper par type d'évaluation
3. Pour chaque groupe : moyenne des scores en %
4. Appliquer les poids : (avgQuiz * 0.20) + (avgDevoir * 0.20) + (examScore * 0.50) + (attendanceScore * 0.10)
5. Résultat en % sur 100
```

**GradeCorrections :**
- Création : `requested_by` = enseignant, statut = `pending`
- Approbation : `approved_by` = admin uniquement
- À l'approbation : mettre à jour `grades.score` ET créer l'entrée `grade_corrections`
- L'entrée originale dans `grades` n'est jamais supprimée

**Endpoints :**
```
GET    /evaluation-types                         [admin, teacher]
POST   /evaluation-types                         [admin]

GET    /evaluations?classId=...&termId=...
POST   /evaluations                              [teacher]
PATCH  /evaluations/:id                          [teacher] (si non verrouillé)
PATCH  /evaluations/:id/lock                     [admin]

GET    /evaluations/:id/grades
POST   /grades/bulk                              [teacher]
PATCH  /grades/:id                               [teacher] (si non verrouillé)

POST   /grade-corrections                        [teacher]
GET    /grade-corrections?status=pending         [admin]
PATCH  /grade-corrections/:id/approve            [admin]
PATCH  /grade-corrections/:id/reject             [admin]
```

---

### MODULE 7 : AttendanceModule

**Règles obligatoires :**
- `status` par défaut = `'unexcused'`
- Passer à `'excused'` → requiert `validated_by` = admin + `validated_at`
- Une absence excusée valide doit exister AVANT de marquer une note comme `'excused'`
- `GET /absences/stats?studentId=...&termId=...` → nombre total, excusées, non excusées

**Endpoints :**
```
GET    /absences?studentId=...&classId=...&termId=...
POST   /absences                                 [teacher]
PATCH  /absences/:id/validate                    [admin]
GET    /absences/stats
```

---

### MODULE 8 : ExamsModule

**Fichiers à créer :**
```
src/modules/exams/
├── exams.module.ts
├── controllers/
│   ├── exam-sessions.controller.ts
│   ├── exams.controller.ts
│   └── rooms.controller.ts
└── services/
    ├── exam-sessions.service.ts
    ├── exams.service.ts
    ├── rooms.service.ts
    └── exam-planner.service.ts      ← CRITIQUE : algorithme de planification
```

**`exam-planner.service.ts` — Algorithme de répartition :**
```
Fonction generateExamPlan(sessionId):
  1. Récupérer tous les examens de la session
  2. Pour chaque examen :
     a. Récupérer la liste des élèves de la classe (enrollments actifs)
     b. Mélanger aléatoirement (Fisher-Yates shuffle)
     c. Récupérer les salles disponibles pour ce créneau (date + heure)
     d. Répartir les élèves dans les salles en respectant la capacité
     e. RÈGLE : ne pas regrouper plus de 50% d'élèves de la même classe dans une salle
     f. Assigner un numéro de place séquentiel dans chaque salle
     g. Créer les entrées exam_assignments en masse (upsert)
  3. Retourner le planning complet
```

**Règles obligatoires :**
- Vérifier les conflits de salles avant assignation (même salle, même créneau, session différente)
- Vérifier les conflits d'élèves (même élève, deux examens simultanés)
- Un enseignant surveillant ne peut pas surveiller un examen de sa propre matière dans sa propre classe
- `attendance_status` → mis à jour pendant l'examen : `present | absent | excused`
- Si `absent` → créer automatiquement une note `0` dans `grades` pour cet examen

**Endpoints :**
```
GET    /rooms
POST   /rooms                                    [admin]

GET    /exam-sessions?academicYearId=...
POST   /exam-sessions                            [admin]
PATCH  /exam-sessions/:id                        [admin]

GET    /exams?sessionId=...
POST   /exams                                    [teacher]
PATCH  /exams/:id                                [teacher]

POST   /exam-sessions/:id/generate-plan          [admin] ← déclenche l'algorithme
GET    /exam-sessions/:id/plan                   → planning complet
PATCH  /exam-assignments/:id/attendance          [teacher] ← saisie présences
POST   /exams/:id/supervisors                    [admin]
```

---

### MODULE 9 : FinanceModule

**Fichiers à créer :**
```
src/modules/finance/
├── finance.module.ts
├── controllers/
│   ├── fee-structures.controller.ts
│   ├── student-fees.controller.ts
│   └── payments.controller.ts
└── services/
    ├── fee-structures.service.ts
    ├── student-fees.service.ts
    ├── payments.service.ts
    └── receipt.service.ts           ← génération numéros de reçu
```

**`receipt.service.ts` — Numéros de reçu :**
```
Format : REC-YYYY-NNNNNN
Exemple : REC-2025-000142
Séquence : auto-incrémentée par année, jamais réutilisée
```

**Règles obligatoires :**

**FeeStructures :**
- Créées par l'admin, liées à une année académique + niveau (+ section optionnelle)
- Après création, générer automatiquement les `student_fees` pour tous les élèves du niveau concerné

**StudentFees :**
- `status` calculé automatiquement via trigger Prisma middleware :
  - `amount_paid = 0` → `unpaid`
  - `0 < amount_paid < amount_due` → `partial`
  - `amount_paid >= amount_due` → `paid`
  - `amount_paid < amount_due AND due_date < NOW()` → `overdue`
- `GET /student-fees/overdue?classId=...` → liste impayés triée par classe

**Payments :**
- À chaque paiement : mettre à jour `student_fees.amount_paid` ET `student_fees.status`
- Générer un `receipt_number` unique via `ReceiptService`
- Jamais de modification ou suppression d'un paiement enregistré → passer par un remboursement tracé

**Endpoints :**
```
GET    /fee-structures?academicYearId=...
POST   /fee-structures                           [admin]
POST   /fee-structures/:id/assign-to-students    [admin] ← génération en masse

GET    /student-fees?studentId=...
GET    /student-fees/overdue?classId=...
GET    /student-fees/overdue?sectionId=...

POST   /payments                                 [accountant]
GET    /payments?studentId=...
GET    /payments/:id/receipt                     → PDF reçu
```

---

### MODULE 10 : ReportCardsModule

**Fichiers à créer :**
```
src/modules/report-cards/
├── report-cards.module.ts
├── report-cards.controller.ts
└── services/
    ├── report-cards.service.ts
    └── report-card-generator.service.ts   ← CRITIQUE : logique de calcul
```

**`report-card-generator.service.ts` — Algorithme de génération :**

```
Fonction generateReportCard(studentId, termId):

ÉTAPE 1 — Validation préalable
  - Vérifier que le terme existe et est terminé (end_date < today)
  - Vérifier que toutes les évaluations du terme sont verrouillées (isLocked = true)
  - Si non → rejeter avec erreur explicite listant les évaluations non verrouillées

ÉTAPE 2 — Calcul par matière
  Pour chaque matière assignée à la classe de l'élève dans ce terme :
    a. Récupérer toutes les grades de l'élève pour cette matière dans ce terme
    b. Grouper par evaluation_type (QUIZ, DEVOIR, EXAM, ATTENDANCE)
    c. Calculer la moyenne de chaque groupe en pourcentage
    d. Appliquer les poids (ex: QUIZ*0.20 + DEVOIR*0.20 + EXAM*0.50 + ATTENDANCE*0.10)
    e. score_final = résultat * subject.maxScore / 100 (pour l'affichage en note brute)
    f. percentage = résultat (sur 100)
    g. Créer une entrée report_card_lines

ÉTAPE 3 — Calcul total général
  - total_score = SUM(report_card_lines.finalScore * subject.coefficient)
  - max_total = SUM(subject.maxScore * subject.coefficient)
  - percentage = (total_score / max_total) * 100

ÉTAPE 4 — Calcul du rang
  - Récupérer les percentages de TOUS les élèves de la même classe pour ce terme
  - Appliquer computeRankings() (tri décroissant, égalités partagent le même rang)
  - Stocker rank + class_size dans report_cards

ÉTAPE 5 — Appréciation
  - percentage >= 80% → "Très Bien"
  - percentage >= 70% → "Bien"
  - percentage >= 60% → "Assez Bien"
  - percentage >= 50% → "Passable"
  - percentage < 50%  → "Faible"

ÉTAPE 6 — Persistance
  - Upsert report_card (si regénéré, écraser sauf si published_at est défini)
  - Un bulletin publié ne peut pas être regénéré sans dépublication préalable (admin)

ÉTAPE 7 — Publication
  - PATCH /report-cards/:id/publish [admin]
  - Définit published_at → rend le bulletin visible aux parents et élèves
```

**Endpoints :**
```
POST   /report-cards/generate?studentId=...&termId=...   [admin]
POST   /report-cards/generate-class?classId=...&termId=... [admin] ← en masse
GET    /report-cards/:studentId/:termId                  [admin, teacher, parent (own), student (own)]
PATCH  /report-cards/:id/publish                         [admin]
PATCH  /report-cards/:id/unpublish                       [admin]
GET    /report-cards/:studentId/:termId/pdf              → PDF généré
GET    /classes/:id/rankings/:termId                     → classement complet
```

---

### MODULE 11 : NotificationsModule

**Types de notifications à implémenter :**
```typescript
type NotificationType =
  | 'payment_overdue'       // frais en retard
  | 'payment_received'      // paiement enregistré
  | 'grade_locked'          // notes verrouillées (notifie l'enseignant)
  | 'report_card_published' // bulletin disponible (notifie parents + élève)
  | 'exam_schedule'         // planning examen publié
  | 'absence_excused'       // absence validée
  | 'grade_correction_approved'; // correction de note approuvée
```

**Règles :**
- Toutes les notifications créées en base (table `notifications`)
- Distribuer via BullMQ (job asynchrone) → ne jamais bloquer la réponse API
- `GET /notifications` → notifications non lues de l'utilisateur courant
- `PATCH /notifications/:id/read` → marquer comme lu
- `PATCH /notifications/read-all` → tout marquer comme lu

---

### MODULE 12 : AuditModule

**Règles :**
- Table `audit_logs` → **jamais de UPDATE, jamais de DELETE**
- Recherche : `GET /audit-logs?userId=...&entity=...&from=...&to=...` [admin uniquement]
- Pagination obligatoire (max 100 par page)
- Index sur `(user_id, timestamp)` et `(entity_type, entity_id)` → créer dans migration Prisma

---

## 7. Phase 4 — Frontend React

> Construire dans cet ordre. Ne pas commencer un écran avant que ses hooks API soient prêts.

### 7.1 Configuration Tailwind

**`tailwind.config.ts` :**
```typescript
export default {
  content: ['./src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        primary: {
          DEFAULT: '#1A6B3C',
          light: '#E8F5EE',
          dark: '#0F4023',
        },
        accent: {
          DEFAULT: '#B8860B',
          light: '#FDF5DC',
        },
      },
      fontFamily: {
        sans: ['Inter', 'Arial', 'sans-serif'],
      },
    },
  },
};
```

### 7.2 `lib/api.ts` — Instance Axios

```typescript
import axios from 'axios';
import { useAuthStore } from '../store/auth.store';

const api = axios.create({
  baseURL: import.meta.env.VITE_API_BASE_URL,
});

api.interceptors.request.use((config) => {
  const token = useAuthStore.getState().accessToken;
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

api.interceptors.response.use(
  (res) => res,
  async (error) => {
    const original = error.config;
    if (error.response?.status === 401 && !original._retry) {
      original._retry = true;
      try {
        const refreshToken = useAuthStore.getState().refreshToken;
        const { data } = await axios.post(`${import.meta.env.VITE_API_BASE_URL}/auth/refresh`, { refreshToken });
        useAuthStore.getState().setTokens(data.accessToken, data.refreshToken);
        original.headers.Authorization = `Bearer ${data.accessToken}`;
        return api(original);
      } catch {
        useAuthStore.getState().logout();
        window.location.href = '/login';
      }
    }
    return Promise.reject(error);
  }
);

export default api;
```

### 7.3 `store/auth.store.ts`

```typescript
import { create } from 'zustand';
import { persist } from 'zustand/middleware';

interface AuthState {
  user: { id: string; email: string; role: string; firstName: string; lastName: string } | null;
  accessToken: string | null;
  refreshToken: string | null;
  setAuth: (user: AuthState['user'], accessToken: string, refreshToken: string) => void;
  setTokens: (accessToken: string, refreshToken: string) => void;
  logout: () => void;
}

export const useAuthStore = create<AuthState>()(
  persist(
    (set) => ({
      user: null,
      accessToken: null,
      refreshToken: null,
      setAuth: (user, accessToken, refreshToken) => set({ user, accessToken, refreshToken }),
      setTokens: (accessToken, refreshToken) => set({ accessToken, refreshToken }),
      logout: () => set({ user: null, accessToken: null, refreshToken: null }),
    }),
    { name: 'severus-auth', partialize: (s) => ({ user: s.user, refreshToken: s.refreshToken }) }
  )
);
```

### 7.4 `router/index.tsx` — Routes par Rôle

```typescript
// Structure des routes :
// /login                         → public
// /dashboard                     → tous les rôles connectés
// /academic/*                    → admin
// /students/*                    → admin, teacher, titular
// /evaluations/*                 → admin, teacher
// /exams/*                       → admin, teacher
// /finance/*                     → admin, accountant
// /report-cards/*                → tous (filtré par rôle côté API)
// /admin/*                       → admin uniquement
// /my-grades                     → student
// /my-children                   → parent

// ProtectedRoute.tsx :
// - Vérifier accessToken dans store
// - Vérifier que user.role est dans la liste des rôles autorisés
// - Rediriger vers /login sinon
// - Rediriger vers /unauthorized si mauvais rôle
```

### 7.5 Pages à Construire (dans l'ordre)

#### Groupe 1 — Auth
- `pages/auth/LoginPage.tsx`
  - Formulaire email + password
  - Appel `POST /auth/login`
  - Stocker tokens + user dans Zustand
  - Rediriger selon `user.role` vers dashboard adapté

#### Groupe 2 — Layout
- `components/layout/AppLayout.tsx` → sidebar + topbar + outlet
- `components/layout/Sidebar.tsx` → navigation filtrée selon le rôle
- `components/layout/Topbar.tsx` → nom utilisateur + notifications + logout

#### Groupe 3 — Dashboard
- `pages/dashboard/AdminDashboard.tsx` → stats globales (élèves, classes, impayés, examens à venir)
- `pages/dashboard/TeacherDashboard.tsx` → mes cours, évaluations récentes, classes assignées
- `pages/dashboard/ParentDashboard.tsx` → résultats enfants, état paiements
- `pages/dashboard/StudentDashboard.tsx` → mes notes récentes, rang, bulletins

#### Groupe 4 — Académique (admin)
- `pages/academic/AcademicYearsPage.tsx`
  - Liste des années avec statut badge
  - Bouton Activer / Fermer avec confirmation modale
- `pages/academic/ClassesPage.tsx`
  - Tableau filtré par niveau + section
  - Formulaire création/édition dans modal
  - Afficher titulaire assigné
- `pages/academic/SubjectsPage.tsx`
  - Toggle global / spécifique section
  - Afficher coefficient et maxScore
- `pages/academic/SectionsPage.tsx`

#### Groupe 5 — Élèves
- `pages/students/StudentsListPage.tsx`
  - Tableau paginé avec recherche nom/matricule
  - Filtre par classe, niveau, section
- `pages/students/StudentDetailPage.tsx`
  - Onglets : Profil | Notes | Absences | Paiements | Bulletins
- `pages/students/EnrollmentPage.tsx` → assignation à une classe
- `pages/students/ParentLinkPage.tsx` → lier un parent à un élève

#### Groupe 6 — Évaluations
- `pages/evaluations/EvaluationsListPage.tsx` → filtre par classe + terme
- `pages/evaluations/EvaluationDetailPage.tsx`
  - Tableau de saisie des notes (tous les élèves de la classe)
  - Champ score + status (present/absent/excused) par élève
  - Bouton "Soumettre" → `POST /grades/bulk`
  - Badge "Verrouillé" si `isLocked = true`
- `pages/evaluations/GradeCorrectionsPage.tsx` → liste des demandes de correction [admin]

#### Groupe 7 — Examens
- `pages/exams/ExamSessionsPage.tsx`
- `pages/exams/ExamPlanPage.tsx`
  - Bouton "Générer le Planning" → appel API + spinner
  - Afficher planning sous forme de tableau : salle | élève | place | heure
- `pages/exams/AttendancePage.tsx` → saisie présences exam en temps réel

#### Groupe 8 — Finance
- `pages/finance/FeeStructuresPage.tsx`
- `pages/finance/StudentFeesPage.tsx`
  - Vue par élève ou par classe
  - Badge statut coloré : Payé (vert) / Partiel (orange) / Impayé (rouge) / En retard (rouge foncé)
- `pages/finance/PaymentsPage.tsx` → enregistrement paiement + impression reçu
- `pages/finance/OverdueListPage.tsx` → liste imprimable des impayés

#### Groupe 9 — Bulletins
- `pages/report-cards/GeneratePage.tsx` → déclencher génération par classe + terme [admin]
- `pages/report-cards/ReportCardViewPage.tsx`
  - Affichage complet du bulletin conforme au modèle national
  - Bouton "Télécharger PDF" → jsPDF
  - Bouton "Publier" [admin]

#### Groupe 10 — Admin
- `pages/admin/UsersPage.tsx` → gestion de tous les utilisateurs
- `pages/admin/AuditLogPage.tsx` → journal complet avec filtres

### 7.6 Composants UI Obligatoires

Chaque composant doit être fait une fois, bien, et réutilisé partout.

**`components/ui/Table.tsx`**
- Props : `columns`, `data`, `isLoading`, `pagination`
- Afficher skeleton lors du chargement
- Ligne cliquable optionnelle

**`components/ui/Modal.tsx`**
- Props : `isOpen`, `onClose`, `title`, `children`
- Overlay cliquable ferme le modal
- Trap focus pour accessibilité

**`components/ui/Badge.tsx`**
- Props : `status` → couleur automatique selon valeur
- Statuts financiers, académiques, de présence

**`components/ui/ConfirmDialog.tsx`**
- Pour toutes les actions destructives ou irréversibles
- Demander saisie de texte de confirmation pour actions critiques (fermeture année)

**`components/ui/Pagination.tsx`**
- Props : `page`, `totalPages`, `onPageChange`

---

## 8. Phase 5 — Intégration & Tests

### 8.1 Tests Backend (Jest)

**Pour chaque service, tester obligatoirement :**

```
AuthService:
  ✓ login avec credentials valides retourne deux tokens
  ✓ login avec mauvais mot de passe → UnauthorizedException
  ✓ refresh avec token révoqué → UnauthorizedException
  ✓ logout invalide le refresh token

GradesService:
  ✓ saisie de note sur évaluation non verrouillée → succès
  ✓ saisie de note sur évaluation verrouillée → ForbiddenException
  ✓ note absent → score = 0 automatique
  ✓ note excusée sans absence validée → BadRequestException
  ✓ calcul pourcentage correct (score / maxScore * 100)

ReportCardGeneratorService:
  ✓ génération échoue si évaluations non verrouillées
  ✓ calcul moyenne pondérée correct
  ✓ rang calculé correctement pour 5 élèves
  ✓ égalité → même rang partagé

FinanceService:
  ✓ paiement met à jour student_fee.amount_paid
  ✓ statut passe à 'paid' quand amount_paid >= amount_due
  ✓ statut passe à 'partial' quand paiement partiel
  ✓ receipt_number unique et format correct

AcademicYearsService:
  ✓ impossible d'activer deux années simultanément
  ✓ année fermée → toutes opérations retournent 403
```

### 8.2 Tests E2E (Supertest)

**Scénarios obligatoires :**
```
Scénario 1 : Cycle complet d'une note
  POST /auth/login (enseignant)
  POST /evaluations (créer)
  POST /grades/bulk (saisir notes)
  PATCH /evaluations/:id/lock (admin)
  PATCH /grades/:id (→ 403 attendu)
  POST /grade-corrections (correction tracée)
  PATCH /grade-corrections/:id/approve (admin)

Scénario 2 : Cycle financier complet
  POST /fee-structures
  POST /fee-structures/:id/assign-to-students
  GET /student-fees/:id (vérifier statut = 'unpaid')
  POST /payments
  GET /student-fees/:id (vérifier statut = 'paid')

Scénario 3 : Génération bulletin
  (Toutes évaluations verrouillées)
  POST /report-cards/generate-class
  GET /report-cards/:studentId/:termId (vérifier rang + %)
  PATCH /report-cards/:id/publish
  (Se connecter en tant que parent)
  GET /report-cards/:studentId/:termId → visible
```

---

## 9. Phase 6 — PWA & Déploiement

### 9.1 Service Worker (Workbox)

**`vite.config.ts` avec VitePWA :**
```typescript
import { VitePWA } from 'vite-plugin-pwa';
export default {
  plugins: [
    VitePWA({
      registerType: 'autoUpdate',
      workbox: {
        globPatterns: ['**/*.{js,css,html,ico,png,svg,woff2}'],
        runtimeCaching: [
          { urlPattern: /^https:\/\/.*\/api\/v1\//, handler: 'NetworkFirst',
            options: { cacheName: 'api-cache', networkTimeoutSeconds: 10 } }
        ],
      },
    }),
  ],
};
```

**`public/manifest.json` :**
```json
{
  "name": "SEVERUS - Gestion Scolaire",
  "short_name": "SEVERUS",
  "theme_color": "#1A6B3C",
  "background_color": "#FFFFFF",
  "display": "standalone",
  "start_url": "/",
  "icons": [
    { "src": "icons/icon-192.png", "sizes": "192x192", "type": "image/png" },
    { "src": "icons/icon-512.png", "sizes": "512x512", "type": "image/png" }
  ]
}
```

### 9.2 Dockerfiles

**`apps/api/Dockerfile` :**
```dockerfile
FROM node:20-alpine AS builder
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY . .
RUN npx prisma generate
RUN npm run build

FROM node:20-alpine
WORKDIR /app
COPY --from=builder /app/dist ./dist
COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/prisma ./prisma
EXPOSE 3001
CMD ["node", "dist/main.js"]
```

**`apps/web/Dockerfile` :**
```dockerfile
FROM node:20-alpine AS builder
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY . .
RUN npm run build

FROM nginx:alpine
COPY --from=builder /app/dist /usr/share/nginx/html
COPY nginx.conf /etc/nginx/conf.d/default.conf
EXPOSE 80
```

**`apps/web/nginx.conf` :**
```nginx
server {
  listen 80;
  root /usr/share/nginx/html;
  index index.html;
  gzip on;
  gzip_types text/plain text/css application/json application/javascript;

  location / {
    try_files $uri $uri/ /index.html;
  }

  location /api/ {
    proxy_pass http://api:3001;
    proxy_set_header Host $host;
    proxy_set_header X-Real-IP $remote_addr;
  }
}
```

### 9.3 `docker/docker-compose.prod.yml`

```yaml
version: '3.9'
services:
  api:
    build: ../apps/api
    env_file: ../apps/api/.env.production
    depends_on:
      postgres: { condition: service_healthy }
      redis: { condition: service_started }
    restart: unless-stopped

  web:
    build: ../apps/web
    ports:
      - "80:80"
      - "443:443"
    depends_on: [api]
    restart: unless-stopped

  postgres:
    image: postgres:15-alpine
    volumes:
      - postgres_prod:/var/lib/postgresql/data
    env_file: .env.postgres
    healthcheck:
      test: ["CMD-SHELL", "pg_isready -U severus"]
      interval: 10s
      retries: 5

  redis:
    image: redis:7-alpine
    command: redis-server --requirepass ${REDIS_PASSWORD}
    restart: unless-stopped

volumes:
  postgres_prod:
```

### 9.4 Migration & Seed de Démarrage

**`prisma/seed.ts` — Données initiales obligatoires :**
```typescript
// 1. Créer le compte admin par défaut
// 2. Créer les niveaux scolaires (maternelle 1-3, grade 1-8, humanité 1-4)
// 3. Créer les types d'évaluation par défaut (QUIZ 20%, DEVOIR 20%, EXAM 50%, ATTENDANCE 10%)

async function main() {
  // Admin
  await prisma.user.upsert({
    where: { email: 'admin@severus.cd' },
    update: {},
    create: {
      email: 'admin@severus.cd',
      firstName: 'Super',
      lastName: 'Admin',
      passwordHash: await bcrypt.hash('Admin@Severus2025!', 12),
      role: 'admin',
    },
  });

  // Niveaux
  const levels = [
    { name: '1ère Maternelle', cycle: 'maternelle', orderIndex: 1 },
    { name: '2ème Maternelle', cycle: 'maternelle', orderIndex: 2 },
    { name: '3ème Maternelle', cycle: 'maternelle', orderIndex: 3 },
    { name: 'Grade 1', cycle: 'primaire', orderIndex: 4 },
    // ... Grade 2 à 6
    { name: 'Grade 7', cycle: 'base', orderIndex: 10 },
    { name: 'Grade 8', cycle: 'base', orderIndex: 11 },
    { name: 'Humanité 1', cycle: 'humanites', orderIndex: 12 },
    // ... Humanité 2, 3, 4
  ];
  for (const level of levels) {
    await prisma.level.upsert({ where: { name: level.name }, update: {}, create: level });
  }
}
main().catch(console.error).finally(() => prisma.$disconnect());
```

**Commandes de déploiement :**
```bash
# Migrations
npx prisma migrate deploy

# Seed initial
npx ts-node prisma/seed.ts

# Démarrage production
docker compose -f docker/docker-compose.prod.yml up -d --build
```

---

## 10. Règles Globales Non Négociables

### Sécurité
```
[ ] Tous les endpoints (sauf /auth/login) → JwtAuthGuard obligatoire
[ ] Tous les endpoints sensibles → RolesGuard avec @Roles() explicite
[ ] Jamais exposer passwordHash dans une réponse API
[ ] Validation Zod sur TOUS les corps de requête
[ ] Rate limiting activé sur /auth/login (max 10/min par IP)
[ ] Headers de sécurité Fastify (Helmet activé)
```

### Base de Données
```
[ ] Jamais de DELETE SQL sur des données métier → soft delete uniquement
[ ] Toutes les FK avec onDelete: Restrict (pas de cascade accidentelle)
[ ] Index sur toutes les FK et colonnes de recherche fréquente
[ ] Transactions Prisma pour toute opération multi-tables
[ ] Jamais de requête N+1 → utiliser include/select Prisma consciencieusement
```

### Immutabilité
```
[ ] Vérifier evaluation.isLocked AVANT toute écriture dans grades
[ ] Vérifier academic_year.status === 'closed' AVANT toute écriture
[ ] Bulletin publié → bloqué sauf dépublication admin explicite
[ ] audit_logs → aucun UPDATE, aucun DELETE autorisé (retirer même l'accès Prisma)
[ ] payments → aucune modification après création
```

### Frontend
```
[ ] Tout appel API via TanStack Query (pas de fetch/axios direct dans les composants)
[ ] Optimistic updates pour les actions non critiques (marquer notification lue)
[ ] Afficher skeleton loader pendant chargement, pas de spinner global bloquant
[ ] Tous les formulaires validés côté client (Zod) avant envoi
[ ] Erreurs API affichées à l'utilisateur (toast ou inline), jamais silencieuses
[ ] Navigation protégée → redirection automatique si token expiré
[ ] Responsive : fonctionnel sur tablette (min-width: 768px)
```

### Gestion des Erreurs
```
Codes HTTP à respecter strictement :
200 → succès avec données
201 → ressource créée
204 → succès sans données (DELETE/PATCH sans retour)
400 → erreur de validation
401 → non authentifié
403 → authentifié mais non autorisé
404 → ressource introuvable
409 → conflit (doublon, contrainte)
422 → données valides mais logique métier rejetée (ex: année déjà active)
500 → erreur serveur (loggée, jamais exposée en détail au client)
```

---

## 11. Schéma Complet Prisma

> Copier exactement dans `apps/api/prisma/schema.prisma`

```prisma
generator client {
  provider = "prisma-client-js"
}

datasource db {
  provider = "postgresql"
  url      = env("DATABASE_URL")
}

// ─── ENUMS ────────────────────────────────────────────────────────────────────

enum UserRole {
  admin
  teacher
  titular
  accountant
  parent
  student
}

enum AcademicYearStatus {
  draft
  active
  closed
}

enum LevelCycle {
  maternelle
  primaire
  base
  humanites
}

enum EnrollmentStatus {
  active
  transferred
  withdrawn
}

enum AttendanceStatus {
  present
  absent
  excused
}

enum ExamAttendanceStatus {
  pending
  present
  absent
  excused
}

enum ExamSessionStatus {
  planned
  active
  completed
}

enum FeeStatus {
  unpaid
  partial
  paid
  overdue
}

enum PaymentMethod {
  cash
  mobile_money
  bank_transfer
}

enum NotificationType {
  payment_overdue
  payment_received
  grade_locked
  report_card_published
  exam_schedule
  absence_excused
  grade_correction_approved
}

// ─── USERS ────────────────────────────────────────────────────────────────────

model User {
  id           String   @id @default(uuid())
  firstName    String   @map("first_name")
  lastName     String   @map("last_name")
  email        String   @unique
  phone        String?
  passwordHash String   @map("password_hash")
  refreshTokenHash String? @map("refresh_token_hash")
  role         UserRole
  isActive     Boolean  @default(true) @map("is_active")
  avatarUrl    String?  @map("avatar_url")
  createdAt    DateTime @default(now()) @map("created_at")
  updatedAt    DateTime @updatedAt @map("updated_at")
  deletedAt    DateTime? @map("deleted_at")

  studentProfile    Student?
  taughtClasses     TeacherAssignment[]
  titularClass      Class[]            @relation("TitularTeacher")
  academicYearsCreated AcademicYear[]
  evaluationsCreated Evaluation[]
  gradesEntered     Grade[]
  absencesRecorded  Absence[]
  absencesValidated Absence[]          @relation("AbsenceValidator")
  correctionsRequested GradeCorrection[] @relation("CorrectionRequester")
  correctionsApproved  GradeCorrection[] @relation("CorrectionApprover")
  paymentsReceived  Payment[]
  examSessionsCreated ExamSession[]
  reportCardsPublished ReportCard[]
  notifications     Notification[]
  auditLogs         AuditLog[]

  @@map("users")
}

// ─── ACADEMIC YEARS ───────────────────────────────────────────────────────────

model AcademicYear {
  id        String             @id @default(uuid())
  name      String             @unique
  startDate DateTime           @map("start_date") @db.Date
  endDate   DateTime           @map("end_date") @db.Date
  status    AcademicYearStatus @default(draft)
  createdBy String             @map("created_by")
  createdAt DateTime           @default(now()) @map("created_at")
  updatedAt DateTime           @updatedAt @map("updated_at")

  creator   User       @relation(fields: [createdBy], references: [id])
  sections  Section[]
  classes   Class[]
  terms     Term[]
  teacherAssignments TeacherAssignment[]
  feeStructures FeeStructure[]
  examSessions  ExamSession[]
  evaluationTypes EvaluationType[]

  @@map("academic_years")
}

// ─── LEVELS ───────────────────────────────────────────────────────────────────

model Level {
  id         String     @id @default(uuid())
  name       String     @unique
  cycle      LevelCycle
  orderIndex Int        @map("order_index")
  isActive   Boolean    @default(true) @map("is_active")

  classes      Class[]
  feeStructures FeeStructure[]

  @@map("levels")
}

// ─── SECTIONS ─────────────────────────────────────────────────────────────────

model Section {
  id             String @id @default(uuid())
  name           String
  description    String?
  academicYearId String @map("academic_year_id")
  isActive       Boolean @default(true) @map("is_active")
  createdAt      DateTime @default(now()) @map("created_at")

  academicYear AcademicYear @relation(fields: [academicYearId], references: [id])
  classes      Class[]
  subjects     Subject[]
  feeStructures FeeStructure[]

  @@unique([name, academicYearId])
  @@map("sections")
}

// ─── CLASSES ──────────────────────────────────────────────────────────────────

model Class {
  id             String  @id @default(uuid())
  name           String
  levelId        String  @map("level_id")
  sectionId      String? @map("section_id")
  academicYearId String  @map("academic_year_id")
  titularId      String? @map("titular_id")
  capacity       Int     @default(40)
  isActive       Boolean @default(true) @map("is_active")
  createdAt      DateTime @default(now()) @map("created_at")
  updatedAt      DateTime @updatedAt @map("updated_at")

  level        Level         @relation(fields: [levelId], references: [id])
  section      Section?      @relation(fields: [sectionId], references: [id])
  academicYear AcademicYear  @relation(fields: [academicYearId], references: [id])
  titular      User?         @relation("TitularTeacher", fields: [titularId], references: [id])
  enrollments  Enrollment[]
  assignments  TeacherAssignment[]
  evaluations  Evaluation[]
  exams        Exam[]
  reportCards  ReportCard[]

  @@unique([name, levelId, academicYearId])
  @@map("classes")
}

// ─── SUBJECTS ─────────────────────────────────────────────────────────────────

model Subject {
  id          String  @id @default(uuid())
  name        String
  code        String  @unique
  maxScore    Decimal @map("max_score") @db.Decimal(6, 2)
  isGlobal    Boolean @default(true) @map("is_global")
  sectionId   String? @map("section_id")
  coefficient Decimal @default(1) @db.Decimal(4, 2)
  isActive    Boolean @default(true) @map("is_active")
  createdAt   DateTime @default(now()) @map("created_at")

  section     Section?    @relation(fields: [sectionId], references: [id])
  assignments TeacherAssignment[]
  evaluations Evaluation[]
  exams       Exam[]
  absences    Absence[]
  reportCardLines ReportCardLine[]

  @@map("subjects")
}

// ─── TEACHER ASSIGNMENTS ──────────────────────────────────────────────────────

model TeacherAssignment {
  id             String  @id @default(uuid())
  teacherId      String  @map("teacher_id")
  subjectId      String  @map("subject_id")
  classId        String  @map("class_id")
  academicYearId String  @map("academic_year_id")
  isActive       Boolean @default(true) @map("is_active")
  assignedAt     DateTime @default(now()) @map("assigned_at")

  teacher      User         @relation(fields: [teacherId], references: [id])
  subject      Subject      @relation(fields: [subjectId], references: [id])
  class        Class        @relation(fields: [classId], references: [id])
  academicYear AcademicYear @relation(fields: [academicYearId], references: [id])

  @@unique([teacherId, subjectId, classId, academicYearId])
  @@map("teacher_assignments")
}

// ─── STUDENTS ─────────────────────────────────────────────────────────────────

model Student {
  id           String  @id @default(uuid())
  userId       String  @unique @map("user_id")
  matricule    String  @unique
  dateOfBirth  DateTime @map("date_of_birth") @db.Date
  placeOfBirth String? @map("place_of_birth")
  gender       String  @db.Char(1)
  nationality  String  @default("Congolaise")
  photoUrl     String? @map("photo_url")
  createdAt    DateTime @default(now()) @map("created_at")
  updatedAt    DateTime @updatedAt @map("updated_at")

  user        User         @relation(fields: [userId], references: [id])
  enrollments Enrollment[]
  grades      Grade[]
  absences    Absence[]
  parents     ParentStudent[]
  studentFees StudentFee[]
  examAssignments ExamAssignment[]
  reportCards ReportCard[]

  @@map("students")
}

// ─── ENROLLMENTS ──────────────────────────────────────────────────────────────

model Enrollment {
  id             String           @id @default(uuid())
  studentId      String           @map("student_id")
  classId        String           @map("class_id")
  academicYearId String           @map("academic_year_id")
  enrolledAt     DateTime         @map("enrolled_at") @db.Date
  status         EnrollmentStatus @default(active)

  student      Student  @relation(fields: [studentId], references: [id])
  class        Class    @relation(fields: [classId], references: [id])

  @@unique([studentId, academicYearId])
  @@map("enrollments")
}

// ─── PARENT STUDENT ───────────────────────────────────────────────────────────

model ParentStudent {
  parentId     String  @map("parent_id")
  studentId    String  @map("student_id")
  relationship String
  isPrimary    Boolean @default(false) @map("is_primary")

  student Student @relation(fields: [studentId], references: [id])

  @@id([parentId, studentId])
  @@map("parent_student")
}

// ─── TERMS ────────────────────────────────────────────────────────────────────

model Term {
  id             String   @id @default(uuid())
  academicYearId String   @map("academic_year_id")
  name           String
  termType       String   @map("term_type")
  startDate      DateTime @map("start_date") @db.Date
  endDate        DateTime @map("end_date") @db.Date
  isPublished    Boolean  @default(false) @map("is_published")

  academicYear AcademicYear @relation(fields: [academicYearId], references: [id])
  evaluations  Evaluation[]
  examSessions ExamSession[]
  reportCards  ReportCard[]

  @@map("terms")
}

// ─── EVALUATION TYPES ─────────────────────────────────────────────────────────

model EvaluationType {
  id             String  @id @default(uuid())
  name           String
  code           String  @unique
  weightPct      Decimal @map("weight_pct") @db.Decimal(5, 2)
  isAttendance   Boolean @default(false) @map("is_attendance")
  academicYearId String  @map("academic_year_id")

  academicYear AcademicYear @relation(fields: [academicYearId], references: [id])
  evaluations  Evaluation[]

  @@map("evaluation_types")
}

// ─── EVALUATIONS ──────────────────────────────────────────────────────────────

model Evaluation {
  id             String   @id @default(uuid())
  title          String
  typeId         String   @map("type_id")
  subjectId      String   @map("subject_id")
  classId        String   @map("class_id")
  termId         String   @map("term_id")
  maxScore       Decimal  @map("max_score") @db.Decimal(6, 2)
  evaluationDate DateTime @map("evaluation_date") @db.Date
  createdBy      String   @map("created_by")
  isLocked       Boolean  @default(false) @map("is_locked")
  lockedAt       DateTime? @map("locked_at")
  lockedBy       String?  @map("locked_by")
  createdAt      DateTime @default(now()) @map("created_at")

  type    EvaluationType @relation(fields: [typeId], references: [id])
  subject Subject        @relation(fields: [subjectId], references: [id])
  class   Class          @relation(fields: [classId], references: [id])
  term    Term           @relation(fields: [termId], references: [id])
  creator User           @relation(fields: [createdBy], references: [id])
  grades  Grade[]

  @@map("evaluations")
}

// ─── GRADES ───────────────────────────────────────────────────────────────────

model Grade {
  id           String           @id @default(uuid())
  studentId    String           @map("student_id")
  evaluationId String           @map("evaluation_id")
  score        Decimal?         @db.Decimal(6, 2)
  status       AttendanceStatus @default(present)
  percentage   Decimal?         @db.Decimal(5, 2)
  enteredBy    String           @map("entered_by")
  enteredAt    DateTime         @default(now()) @map("entered_at")

  student    Student    @relation(fields: [studentId], references: [id])
  evaluation Evaluation @relation(fields: [evaluationId], references: [id])
  enterer    User       @relation(fields: [enteredBy], references: [id])
  corrections GradeCorrection[]

  @@unique([studentId, evaluationId])
  @@map("grades")
}

// ─── GRADE CORRECTIONS ────────────────────────────────────────────────────────

model GradeCorrection {
  id          String    @id @default(uuid())
  gradeId     String    @map("grade_id")
  oldScore    Decimal   @map("old_score") @db.Decimal(6, 2)
  newScore    Decimal   @map("new_score") @db.Decimal(6, 2)
  reason      String
  requestedBy String    @map("requested_by")
  approvedBy  String?   @map("approved_by")
  requestedAt DateTime  @default(now()) @map("requested_at")
  approvedAt  DateTime? @map("approved_at")
  status      String    @default("pending")

  grade     Grade @relation(fields: [gradeId], references: [id])
  requester User  @relation("CorrectionRequester", fields: [requestedBy], references: [id])
  approver  User? @relation("CorrectionApprover", fields: [approvedBy], references: [id])

  @@map("grade_corrections")
}

// ─── ABSENCES ─────────────────────────────────────────────────────────────────

model Absence {
  id          String   @id @default(uuid())
  studentId   String   @map("student_id")
  subjectId   String?  @map("subject_id")
  absenceDate DateTime @map("absence_date") @db.Date
  status      String   @default("unexcused")
  reason      String?
  validatedBy String?  @map("validated_by")
  validatedAt DateTime? @map("validated_at")
  recordedBy  String   @map("recorded_by")
  recordedAt  DateTime @default(now()) @map("recorded_at")

  student   Student  @relation(fields: [studentId], references: [id])
  subject   Subject? @relation(fields: [subjectId], references: [id])
  recorder  User     @relation(fields: [recordedBy], references: [id])
  validator User?    @relation("AbsenceValidator", fields: [validatedBy], references: [id])

  @@map("absences")
}

// ─── EXAM SESSIONS ────────────────────────────────────────────────────────────

model ExamSession {
  id             String            @id @default(uuid())
  name           String
  academicYearId String            @map("academic_year_id")
  termId         String            @map("term_id")
  startDate      DateTime          @map("start_date") @db.Date
  endDate        DateTime          @map("end_date") @db.Date
  status         ExamSessionStatus @default(planned)
  createdBy      String            @map("created_by")
  createdAt      DateTime          @default(now()) @map("created_at")

  academicYear AcademicYear @relation(fields: [academicYearId], references: [id])
  term         Term         @relation(fields: [termId], references: [id])
  creator      User         @relation(fields: [createdBy], references: [id])
  exams        Exam[]

  @@map("exam_sessions")
}

// ─── ROOMS ────────────────────────────────────────────────────────────────────

model Room {
  id          String  @id @default(uuid())
  name        String  @unique
  capacity    Int
  building    String?
  isAvailable Boolean @default(true) @map("is_available")

  exams ExamAssignment[]

  @@map("rooms")
}

// ─── EXAMS ────────────────────────────────────────────────────────────────────

model Exam {
  id        String   @id @default(uuid())
  sessionId String   @map("session_id")
  subjectId String   @map("subject_id")
  classId   String   @map("class_id")
  examDate  DateTime @map("exam_date") @db.Date
  startTime DateTime @map("start_time") @db.Time
  endTime   DateTime @map("end_time") @db.Time
  maxScore  Decimal  @map("max_score") @db.Decimal(6, 2)
  createdBy String   @map("created_by")
  createdAt DateTime @default(now()) @map("created_at")

  session     ExamSession      @relation(fields: [sessionId], references: [id])
  subject     Subject          @relation(fields: [subjectId], references: [id])
  class       Class            @relation(fields: [classId], references: [id])
  creator     User             @relation(fields: [createdBy], references: [id])
  assignments ExamAssignment[]
  supervisors ExamSupervisor[]

  @@map("exams")
}

// ─── EXAM ASSIGNMENTS ─────────────────────────────────────────────────────────

model ExamAssignment {
  id               String               @id @default(uuid())
  examId           String               @map("exam_id")
  studentId        String               @map("student_id")
  roomId           String?              @map("room_id")
  seatNumber       String?              @map("seat_number")
  attendanceStatus ExamAttendanceStatus @default(pending) @map("attendance_status")
  assignedAt       DateTime             @default(now()) @map("assigned_at")

  exam    Exam    @relation(fields: [examId], references: [id])
  student Student @relation(fields: [studentId], references: [id])
  room    Room?   @relation(fields: [roomId], references: [id])

  @@unique([examId, studentId])
  @@map("exam_assignments")
}

// ─── EXAM SUPERVISORS ─────────────────────────────────────────────────────────

model ExamSupervisor {
  examId     String   @map("exam_id")
  teacherId  String   @map("teacher_id")
  assignedAt DateTime @default(now()) @map("assigned_at")

  exam Exam @relation(fields: [examId], references: [id])

  @@id([examId, teacherId])
  @@map("exam_supervisors")
}

// ─── FEE STRUCTURES ───────────────────────────────────────────────────────────

model FeeStructure {
  id             String  @id @default(uuid())
  academicYearId String  @map("academic_year_id")
  levelId        String  @map("level_id")
  sectionId      String? @map("section_id")
  name           String
  currency       String  @default("CDF")
  createdAt      DateTime @default(now()) @map("created_at")

  academicYear AcademicYear @relation(fields: [academicYearId], references: [id])
  level        Level        @relation(fields: [levelId], references: [id])
  section      Section?     @relation(fields: [sectionId], references: [id])
  feeItems     FeeItem[]

  @@map("fee_structures")
}

// ─── FEE ITEMS ────────────────────────────────────────────────────────────────

model FeeItem {
  id                String   @id @default(uuid())
  structureId       String   @map("structure_id")
  name              String
  amount            Decimal  @db.Decimal(12, 2)
  dueDate           DateTime @map("due_date") @db.Date
  installmentNumber Int      @map("installment_number")
  isMandatory       Boolean  @default(true) @map("is_mandatory")

  structure   FeeStructure @relation(fields: [structureId], references: [id])
  studentFees StudentFee[]

  @@map("fee_items")
}

// ─── STUDENT FEES ─────────────────────────────────────────────────────────────

model StudentFee {
  id         String    @id @default(uuid())
  studentId  String    @map("student_id")
  feeItemId  String    @map("fee_item_id")
  amountDue  Decimal   @map("amount_due") @db.Decimal(12, 2)
  amountPaid Decimal   @default(0) @map("amount_paid") @db.Decimal(12, 2)
  status     FeeStatus @default(unpaid)
  createdAt  DateTime  @default(now()) @map("created_at")
  updatedAt  DateTime  @updatedAt @map("updated_at")

  student  Student  @relation(fields: [studentId], references: [id])
  feeItem  FeeItem  @relation(fields: [feeItemId], references: [id])
  payments Payment[]

  @@map("student_fees")
}

// ─── PAYMENTS ─────────────────────────────────────────────────────────────────

model Payment {
  id            String        @id @default(uuid())
  studentFeeId  String        @map("student_fee_id")
  amount        Decimal       @db.Decimal(12, 2)
  paymentMethod PaymentMethod @map("payment_method")
  reference     String?
  receiptNumber String        @unique @map("receipt_number")
  paidAt        DateTime      @default(now()) @map("paid_at")
  receivedBy    String        @map("received_by")
  note          String?

  studentFee StudentFee @relation(fields: [studentFeeId], references: [id])
  receiver   User       @relation(fields: [receivedBy], references: [id])

  @@map("payments")
}

// ─── REPORT CARDS ─────────────────────────────────────────────────────────────

model ReportCard {
  id          String    @id @default(uuid())
  studentId   String    @map("student_id")
  termId      String    @map("term_id")
  classId     String    @map("class_id")
  totalScore  Decimal   @map("total_score") @db.Decimal(8, 2)
  maxTotal    Decimal   @map("max_total") @db.Decimal(8, 2)
  percentage  Decimal   @db.Decimal(5, 2)
  rank        Int
  classSize   Int       @map("class_size")
  appreciation String?
  generatedAt DateTime  @default(now()) @map("generated_at")
  publishedAt DateTime? @map("published_at")
  publishedBy String?   @map("published_by")

  student   Student        @relation(fields: [studentId], references: [id])
  term      Term           @relation(fields: [termId], references: [id])
  class     Class          @relation(fields: [classId], references: [id])
  publisher User?          @relation(fields: [publishedBy], references: [id])
  lines     ReportCardLine[]

  @@unique([studentId, termId])
  @@map("report_cards")
}

// ─── REPORT CARD LINES ────────────────────────────────────────────────────────

model ReportCardLine {
  id           String  @id @default(uuid())
  reportCardId String  @map("report_card_id")
  subjectId    String  @map("subject_id")
  scoreAttendance Decimal? @map("score_attendance") @db.Decimal(6, 2)
  scoreQuiz    Decimal? @map("score_quiz") @db.Decimal(6, 2)
  scoreHomework Decimal? @map("score_homework") @db.Decimal(6, 2)
  scoreExam    Decimal? @map("score_exam") @db.Decimal(6, 2)
  finalScore   Decimal  @map("final_score") @db.Decimal(6, 2)
  maxScore     Decimal  @map("max_score") @db.Decimal(6, 2)
  percentage   Decimal  @db.Decimal(5, 2)
  subjectRank  Int?     @map("subject_rank")

  reportCard ReportCard @relation(fields: [reportCardId], references: [id])
  subject    Subject    @relation(fields: [subjectId], references: [id])

  @@map("report_card_lines")
}

// ─── NOTIFICATIONS ────────────────────────────────────────────────────────────

model Notification {
  id         String           @id @default(uuid())
  userId     String           @map("user_id")
  type       NotificationType
  title      String
  body       String
  isRead     Boolean          @default(false) @map("is_read")
  entityType String?          @map("entity_type")
  entityId   String?          @map("entity_id")
  createdAt  DateTime         @default(now()) @map("created_at")
  readAt     DateTime?        @map("read_at")

  user User @relation(fields: [userId], references: [id])

  @@index([userId, isRead])
  @@map("notifications")
}

// ─── AUDIT LOGS ───────────────────────────────────────────────────────────────

model AuditLog {
  id         BigInt   @id @default(autoincrement())
  userId     String   @map("user_id")
  action     String
  entityType String   @map("entity_type")
  entityId   String   @map("entity_id")
  oldValue   Json?    @map("old_value")
  newValue   Json?    @map("new_value")
  ipAddress  String?  @map("ip_address")
  userAgent  String?  @map("user_agent")
  timestamp  DateTime @default(now())

  user User @relation(fields: [userId], references: [id])

  @@index([userId, timestamp])
  @@index([entityType, entityId])
  @@map("audit_logs")
}
```

---

## 12. Checklist de Validation par Phase

### Phase 1 — Infrastructure
```
[ ] docker compose up -d → tous les services démarrent sans erreur
[ ] PostgreSQL accessible sur localhost:5432
[ ] Redis accessible sur localhost:6379
[ ] Minio accessible sur localhost:9000
[ ] pnpm install → pas d'erreurs de dépendances
[ ] npx prisma migrate dev → migration appliquée avec succès
[ ] npx ts-node prisma/seed.ts → données initiales créées
[ ] Admin peut se connecter : POST /api/v1/auth/login → 200 + tokens
```

### Phase 2 — Fondations Backend
```
[ ] Tous les guards compilent sans erreur TypeScript
[ ] JwtAuthGuard bloque une route protégée sans token → 401
[ ] RolesGuard bloque un rôle non autorisé → 403
[ ] ZodValidationPipe rejette un body invalide → 400 avec détails
[ ] AllExceptionsFilter capture toutes les erreurs → réponse structurée
[ ] AuditInterceptor crée une entrée après chaque mutation
[ ] PrismaService se connecte et se déconnecte proprement
```

### Phase 3 — Modules Backend
```
[ ] POST /auth/login → retourne accessToken + refreshToken
[ ] POST /auth/refresh → rotation des tokens
[ ] POST /auth/logout → refresh token invalidé
[ ] POST /users → crée utilisateur, mot de passe hashé
[ ] Aucune réponse ne contient passwordHash
[ ] POST /academic-years → créée en statut 'draft'
[ ] PATCH /academic-years/:id/activate → une seule active à la fois
[ ] Année 'closed' → toute mutation retourne 403
[ ] POST /students → crée Student + User lié + matricule unique
[ ] Un élève dans deux classes même année → 409
[ ] POST /grades/bulk → refusé si isLocked = true → 403
[ ] Correction de note → workflow complet fonctionnel
[ ] POST /exam-sessions/:id/generate-plan → répartition sans conflits
[ ] POST /payments → student_fee.status mis à jour
[ ] Numéro de reçu unique et formaté correctement
[ ] POST /report-cards/generate → échoue si évaluations non verrouillées
[ ] Calcul de rang correct (égalités partagent le rang)
[ ] PATCH /report-cards/:id/publish → visible aux parents
```

### Phase 4 — Frontend
```
[ ] Login → stocke tokens + user → redirige selon rôle
[ ] Token expiré → refresh automatique transparent
[ ] Logout → vide le store + redirige /login
[ ] Route protégée sans connexion → redirect /login
[ ] Mauvais rôle → redirect /unauthorized
[ ] Table avec pagination fonctionnelle
[ ] Skeleton loader pendant chargement API
[ ] Formulaire de saisie notes → validation côté client
[ ] Note sur évaluation verrouillée → feedback erreur visible
[ ] Bulletin PDF → téléchargeable
[ ] Badge statuts financiers → couleurs correctes
[ ] Sidebar filtrée selon le rôle
[ ] Responsive tablette (768px)
```

### Phase 5 — Tests
```
[ ] pnpm test → tous les tests passent
[ ] Couverture services critiques > 80%
[ ] Scénarios E2E complets passent
[ ] Pas de requêtes N+1 (vérifier les logs Prisma en mode verbose)
```

### Phase 6 — Déploiement
```
[ ] docker compose -f docker/docker-compose.prod.yml up --build → succès
[ ] Nginx sert le frontend sur port 80
[ ] /api/v1/* proxié vers le container API
[ ] Sauvegarde PostgreSQL automatique configurée
[ ] Variables d'environnement production différentes du dev
[ ] HTTPS configuré (certificat TLS)
[ ] PWA installable depuis le navigateur mobile
```

---

*Fin des directives SEVERUS v2.0 — Aucune étape ne doit être omise.*
