.PHONY: dev db build-web

.DEFAULT_GOAL := dev

export APP_DATABASE_DSN ?= host=$(HOME)/.local/share/omwai/pgdata user=$(USER) dbname=postgres sslmode=disable
export APP_REDIS_ENABLED ?= false
export GOTOOLCHAIN ?= go1.27.0+auto
export APP_SERVER_PORT ?= 8081
export VITE_PROXY_TARGET ?= http://127.0.0.1:$(APP_SERVER_PORT)
export VITE_API_BASE_URL := /api/v1

export VITE_OMWAI_GATEWAY_URL ?= $(OMWAI_GATEWAY_URL)
export VITE_OMWAI_PLATFORM_ENABLED ?= $(if $(strip $(OMWAI_SERVICE_SECRET)),true,false)

dev:
	cd video-canvas && bash scripts/start.sh

build-web:
	bun run --cwd video-canvas/web build

db:
	$(HOME)/.cache/omwai/node_modules/@embedded-postgres/linux-x64/native/bin/postgres -D $(HOME)/.local/share/omwai/pgdata -k $(HOME)/.local/share/omwai/pgdata -h ''
