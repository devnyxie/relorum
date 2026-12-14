.DEFAULT_GOAL := help

API := cd server &&
DEV_DB := docker compose -f compose.dev.yml
TEST_DB ?= postgres://relorum:relorum@localhost:5432/relorum_test?sslmode=disable

.PHONY: help dev web api db db-stop db-reset install check test build images stop

help: ## List targets
	@grep -E '^[a-z-]+:.*##' $(MAKEFILE_LIST) | awk -F':.*## ' '{printf "  make %-9s %s\n", $$1, $$2}'

dev: db ## Postgres, then API (live reload) and web together; Ctrl-C stops both
	@trap 'kill 0' INT TERM EXIT; \
	($(API) air) & \
	pnpm dev & \
	wait

web: ## Next.js dev server only
	pnpm dev

api: db ## API only (live reload)
	$(API) air

db: ## Start the development Postgres
	$(DEV_DB) up -d --wait

db-stop: ## Stop it (data kept)
	$(DEV_DB) down

db-reset: ## Stop it and delete its data
	$(DEV_DB) down -v

install: ## Install frontend dependencies
	pnpm install

check: ## Typecheck, lint, unit tests, go vet, go tests
	pnpm exec tsc --noEmit
	pnpm lint
	pnpm test
	$(API) go vet ./...
	$(MAKE) test

test: ## Go tests, against the relorum_test database only
	$(API) TEST_DATABASE_URL="$(TEST_DB)" go test ./...

build: ## Production build of the web app
	pnpm build

images: ## Build both images as :dev (run them with RELORUM_VERSION=dev)
	docker build -t ghcr.io/devnyxie/relorum-web:dev --build-arg VERSION=dev .
	docker build -t ghcr.io/devnyxie/relorum-api:dev --build-arg VERSION=dev server

stop: ## Kill anything left on the dev ports (3000 web, 8090 API)
	-lsof -ti:3000,8090 -sTCP:LISTEN | xargs kill
