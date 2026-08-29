PORT ?= 8000

.PHONY: help serve

help:
	@echo "make serve        — запустить сайт локально на http://localhost:$(PORT)"
	@echo "make serve PORT=X — то же самое, но на другом порту"

# Отдаёт папку как есть — ровно так же, как это будет делать Netlify.
serve:
	@echo "Сайт: http://localhost:$(PORT)  (Ctrl+C — остановить)"
	@python3 -m http.server $(PORT)
