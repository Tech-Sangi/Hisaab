"""The assistant's one door to the model: an OpenAI-compatible chat/completions call (Nebius today).

Returns the reply message, token counts and timing, or raises ProviderError. It never sees the
database: callers pass plain messages and tool schemas, and run any tool calls themselves.
"""

import re
import time

import httpx

from ..config import settings


class ProviderError(Exception):
    pass


def configured() -> bool:
    return bool(settings.ai_base_url.startswith("https://") and settings.ai_api_key and settings.ai_model)


def strip_thinking(text: str | None) -> str:
    # Reasoning models may wrap their thinking in <think> tags, or run out of tokens inside them.
    return re.sub(r"<think>.*?(</think>|$)", "", text or "", flags=re.S).strip()


def chat(messages, tools, model, max_tokens=700, timeout=15.0):
    if not configured():
        raise ProviderError("The assistant's AI provider is not set up")
    started = time.monotonic()
    body = {"model": model, "messages": messages, "max_tokens": max_tokens, "temperature": 0}
    if tools:
        body |= {"tools": tools, "tool_choice": "auto"}
    try:
        with httpx.Client(timeout=timeout) as client:
            response = client.post(
                settings.ai_base_url.rstrip("/") + "/chat/completions",
                headers={"Authorization": f"Bearer {settings.ai_api_key}"},
                json=body,
            )
            response.raise_for_status()
            data = response.json()
        message = data["choices"][0]["message"]
    except (httpx.HTTPError, ValueError, KeyError, IndexError, TypeError) as error:
        raise ProviderError(f"The AI provider did not answer ({type(error).__name__})") from error
    usage = data.get("usage") or {}
    details = usage.get("prompt_tokens_details") or {}
    return {
        "content": strip_thinking(message.get("content")),
        "tool_calls": message.get("tool_calls") or [],
        "tokens_in": int(usage.get("prompt_tokens") or 0),
        "tokens_cached": int(details.get("cached_tokens") or 0),
        "tokens_out": int(usage.get("completion_tokens") or 0),
        "latency_ms": int((time.monotonic() - started) * 1000),
        "model": model,
    }


def cost(tokens_in, tokens_cached, tokens_out):
    """Estimated USD from the configured per-million prices; 0 until the owner copies them in."""
    fresh = max(tokens_in - tokens_cached, 0)
    return (
        fresh * settings.ai_price_input
        + tokens_cached * settings.ai_price_cached
        + tokens_out * settings.ai_price_output
    ) / 1_000_000
