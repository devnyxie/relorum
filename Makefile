.DEFAULT_GOAL := help

COMPOSE := $(shell command -v docker-compose >/dev/null 2>&1 && echo docker-compose || echo docker compose)
API := cd server &&

.PHONY: help dev web api db db-stop db-reset install check test lint build stop

help: ## List targets
	@grep -E '^[a-z-]+:.*##' $(MAKEFILE_LIST) | awk -F':.*## ' '{printf "  make %-9s %s\n", $$1, $$2}'

dev: db ## Postgres + MinIO, then API (live reload) and web together; Ctrl-C stops both
	@trap 'kill 0' INT TERM EXIT; \
	($(API) air) & \
	pnpm dev & \
	wait

web: ## Next.js dev server only
	pnpm dev

api: db ## API only (live reload)
	$(API) air

db: ## Start Postgres and MinIO
	$(API) $(COMPOSE) up -d

db-stop: ## Stop Postgres and MinIO (data kept)
	$(API) $(COMPOSE) down

db-reset: ## Stop Postgres and MinIO and delete their data
	$(API) $(COMPOSE) down -v

install: ## Install frontend dependencies
	pnpm install

check: ## Typecheck, UI rules, go vet, go test
	pnpm exec tsc --noEmit
	pnpm check:ui
	$(API) go vet ./...
	$(API) go test ./...

test: ## Go tests
	$(API) go test ./...

lint: ## ESLint
	pnpm lint

build: ## Production build of the web app
	pnpm build

stop: ## Kill anything left on the dev ports (3000 web, 8090 API)
	-lsof -ti:3000,8090 -sTCP:LISTEN | xargs kill
