PY := venv/bin/python

setup:
	python3 -m venv venv && $(PY) -m pip install -r requirements-dev.txt

run:
	$(PY) run.py

test:
	$(PY) -m pytest tests -q

migrate:
	$(PY) -m flask db migrate

upgrade:
	$(PY) -m flask db upgrade

admin:
	$(PY) -m flask create-admin --email admin@example.com --password 'ChangeMe123!'

docker:
	docker compose up --build

.PHONY: setup run test migrate upgrade admin docker
