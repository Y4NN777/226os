# AI-use records are one file each in docs/ai-usage/; AI_USAGE.md ends with a block generated from them (so no two pull
# requests touch the same lines). The owner rebuilds it before the submission; the check is not part of `make quality`.
ai-usage: ## Rewrite the generated block of AI_USAGE.md from docs/ai-usage/*.md (owner, before the submission)
	python3 -I scripts/ai-usage.py build

ai-usage-check: ## Fail when AI_USAGE.md is not what `make ai-usage` would write (stale)
	python3 -I scripts/ai-usage.py check
