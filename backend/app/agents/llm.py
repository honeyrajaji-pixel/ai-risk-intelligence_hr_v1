"""Shared LLM client for agent operations."""

import json
import time
import structlog
from openai import OpenAI, RateLimitError, APITimeoutError, APIConnectionError

from app.config import get_settings

logger = structlog.get_logger()
settings = get_settings()


def get_openai_client() -> OpenAI:
    return OpenAI(api_key=settings.OPENAI_API_KEY, timeout=60.0)


def call_llm(
    prompt: str,
    model: str | None = None,
    temperature: float = 0.1,
    max_tokens: int = 1024,
    max_retries: int = 3,
) -> dict:
    """Call OpenAI and parse JSON response with retry on rate limits."""
    client = get_openai_client()
    model = model or settings.OPENAI_MODEL_BULK

    for attempt in range(max_retries + 1):
        try:
            response = client.chat.completions.create(
                model=model,
                messages=[{"role": "user", "content": prompt}],
                temperature=temperature,
                max_tokens=max_tokens,
                response_format={"type": "json_object"},
            )

            content = response.choices[0].message.content
            try:
                return json.loads(content)
            except json.JSONDecodeError:
                logger.error("llm_json_parse_error", content=content[:200])
                return {"error": "Failed to parse LLM response", "raw": content[:500]}

        except RateLimitError as e:
            if attempt < max_retries:
                wait = 2 ** attempt * 2  # 2s, 4s, 8s
                logger.warning("llm_rate_limited", attempt=attempt + 1, wait=wait)
                time.sleep(wait)
            else:
                logger.error("llm_rate_limit_exhausted", attempts=max_retries + 1)
                raise

        except (APITimeoutError, APIConnectionError) as e:
            if attempt < max_retries:
                wait = 2 ** attempt * 1.5  # 1.5s, 3s, 6s
                logger.warning("llm_api_error", error=str(e)[:100], attempt=attempt + 1, wait=wait)
                time.sleep(wait)
            else:
                raise

    return {"error": "LLM call failed after retries"}


def call_llm_complex(prompt: str, **kwargs) -> dict:
    """Call with the complex model (GPT-4o) for reasoning-heavy tasks."""
    return call_llm(prompt, model=settings.OPENAI_MODEL_COMPLEX, **kwargs)
