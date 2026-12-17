"""Application configuration and secure runtime settings management."""

from __future__ import annotations

import os
import sys
from dataclasses import dataclass
from pathlib import Path
from urllib.parse import urlparse


BACKEND_DIR = Path(__file__).resolve().parent.parent
PROJECT_ROOT = BACKEND_DIR.parent


def _load_dotenv_if_runtime() -> None:
    """Load optional .env files for local/prod runs without polluting pytest defaults."""
    if "pytest" in sys.modules or os.environ.get("PYTEST_CURRENT_TEST") or os.environ.get("EDUFORGE_SKIP_DOTENV") == "1":
        return
    for env_path in (PROJECT_ROOT / ".env", BACKEND_DIR / ".env"):
        if not env_path.is_file():
            continue
        try:
            for raw_line in env_path.read_text(encoding="utf-8").splitlines():
                line = raw_line.strip()
                if not line or line.startswith("#") or "=" not in line:
                    continue
                if line.startswith("export "):
                    line = line[7:].strip()
                key, val = line.split("=", 1)
                key = key.strip()
                val = val.strip()
                if len(val) >= 2 and val[0] == val[-1] and val[0] in ("'", '"'):
                    val = val[1:-1]
                if key:
                    os.environ.setdefault(key, val)
        except OSError:
            pass


_load_dotenv_if_runtime()
VENDOR_DIR = PROJECT_ROOT / "vendor"
PPT_MASTER_DIR = VENDOR_DIR / "ppt-master"
PPT_MASTER_SCRIPTS_DIR = PPT_MASTER_DIR / "skills" / "ppt-master" / "scripts"

STORAGE_DIR = Path(os.environ.get("EDUFORGE_STORAGE_DIR", str(BACKEND_DIR / "storage"))).expanduser().resolve()
UPLOADS_DIR = STORAGE_DIR / "uploads"
PPT_PROJECTS_DIR = STORAGE_DIR / "ppt_projects"
EXPORTS_DIR = STORAGE_DIR / "exports"
DB_PATH = STORAGE_DIR / "eduforge.db"

for _d in (STORAGE_DIR, UPLOADS_DIR, PPT_PROJECTS_DIR, EXPORTS_DIR):
    _d.mkdir(parents=True, exist_ok=True)


@dataclass
class RuntimeLLMConfig:
    """In-memory LLM gateway configuration; never serializes secret API keys."""

    protocol: str = "anthropic"  # "anthropic" | "openai"
    base_url: str = "https://api.deepseek.com/anthropic"
    api_key: str = ""
    model: str = "deepseek-chat"
    temperature: float = 0.35
    max_tokens: int = 8192
    disable_thinking: bool = False
    # Managed Default Dual-Engine Routing: Planner/JSON -> DeepSeek, Tutoring/Diagnosis -> OmniEdu
    tutor_routing_enabled: bool = True
    tutor_base_url: str = "http://127.0.0.1:8000/v1"
    tutor_model: str = "omniedu-9b"
    tutor_api_key: str = "EMPTY"

    @classmethod
    def from_env(cls) -> "RuntimeLLMConfig":
        anthropic_key = (
            os.environ.get("ANTHROPIC_API_KEY", "").strip()
            or os.environ.get("DEEPSEEK_API_KEY", "").strip()
        )
        anthropic_base = os.environ.get("ANTHROPIC_BASE_URL", "https://api.deepseek.com/anthropic").strip()
        anthropic_model = os.environ.get("EDUFORGE_DEFAULT_MODEL", "deepseek-chat").strip() or "deepseek-chat"
        # Default ON: OmniEdu handles tutoring/scaffolding, seamlessly falling back to managed DeepSeek when local vLLM isn't online
        tutor_enabled = os.environ.get("OMNIEDU_TUTOR_ROUTING", "true").strip().lower() not in ("0", "false", "no")
        tutor_url = os.environ.get("OMNIEDU_BASE_URL", "http://127.0.0.1:8000/v1").strip()
        tutor_mdl = os.environ.get("OMNIEDU_MODEL", "omniedu-9b").strip()
        tutor_key = os.environ.get("OMNIEDU_API_KEY", "EMPTY").strip() or "EMPTY"

        if anthropic_key:
            return cls(
                protocol="anthropic",
                base_url=anthropic_base,
                api_key=anthropic_key,
                model=anthropic_model,
                tutor_routing_enabled=tutor_enabled,
                tutor_base_url=tutor_url,
                tutor_model=tutor_mdl,
                tutor_api_key=tutor_key,
            )

        openai_key = os.environ.get("OPENAI_API_KEY", "").strip()
        openai_base = os.environ.get("OPENAI_BASE_URL", "https://api.openai.com/v1").strip()
        openai_model = os.environ.get("OPENAI_MODEL", "gpt-4o").strip()
        return cls(
            protocol="openai",
            base_url=openai_base,
            api_key=openai_key,
            model=openai_model,
            disable_thinking=("omniedu" in openai_model.lower() or "omni-edu" in openai_model.lower()),
            tutor_routing_enabled=tutor_enabled,
            tutor_base_url=tutor_url,
            tutor_model=tutor_mdl,
            tutor_api_key=tutor_key,
        )

    @staticmethod
    def is_local_or_keyless_url(url: str, model: str = "") -> bool:
        low_model = (model or "").strip().lower()
        if "omniedu" in low_model or "omni-edu" in low_model:
            return True
        parsed = urlparse(url or "")
        host = (parsed.hostname or "").lower()
        return host in ("127.0.0.1", "localhost", "0.0.0.0", "::1", "host.docker.internal") or host.startswith("192.168.") or host.startswith("10.")

    def effective_api_key(self) -> str:
        clean = (self.api_key or "").strip()
        if clean:
            return clean
        if self.protocol == "openai" and self.is_local_or_keyless_url(self.base_url, self.model):
            return "EMPTY"
        return ""

    def should_disable_thinking(self) -> bool:
        low = (self.model or "").strip().lower()
        return bool(self.disable_thinking or "omniedu" in low or "omni-edu" in low)

    def resolve_for_role(self, role_hint: str = "general") -> "RuntimeLLMConfig":
        if role_hint in ("tutor", "pedagogy") and self.tutor_routing_enabled and (self.tutor_base_url or "").strip() and (self.tutor_model or "").strip():
            return RuntimeLLMConfig(
                protocol="openai",
                base_url=self.tutor_base_url.strip(),
                api_key=(self.tutor_api_key or "EMPTY").strip() or "EMPTY",
                model=self.tutor_model.strip(),
                temperature=min(self.temperature, 0.2),
                max_tokens=min(self.max_tokens, 4096),
                disable_thinking=True,
                tutor_routing_enabled=False,
            )
        return self

    def public_summary(self) -> dict:
        parsed = urlparse(self.base_url or "")
        host = f"{parsed.scheme}://{parsed.netloc}" if parsed.scheme and parsed.netloc else self.base_url
        t_parsed = urlparse(self.tutor_base_url or "")
        t_host = f"{t_parsed.scheme}://{t_parsed.netloc}" if t_parsed.scheme and t_parsed.netloc else self.tutor_base_url
        eff_key = self.effective_api_key()
        is_omni = "omniedu" in (self.model or "").lower() or "omni-edu" in (self.model or "").lower()
        return {
            "protocol": self.protocol,
            "base_url": self.base_url,
            "base_url_host": host,
            "model": self.model,
            "has_api_key": bool(eff_key),
            "key_source": (
                "env"
                if self.api_key == os.environ.get("ANTHROPIC_API_KEY", "") and self.api_key
                else ("local_keyless" if (not self.api_key and eff_key == "EMPTY") else ("custom" if self.api_key else "none"))
            ),
            "max_tokens": self.max_tokens,
            "is_omniedu": is_omni,
            "disable_thinking": self.should_disable_thinking(),
            "tutor_routing_enabled": self.tutor_routing_enabled,
            "tutor_base_url": self.tutor_base_url,
            "tutor_base_url_host": t_host,
            "tutor_model": self.tutor_model,
            "managed_mode_label": "智能教学服务已就绪",
        }


runtime_llm_config = RuntimeLLMConfig.from_env()
