"""Artifact Vault API for listing, downloading, and deleting real exported files."""

from __future__ import annotations

from pathlib import Path
from typing import Any
from urllib.parse import quote

from fastapi import APIRouter, HTTPException
from fastapi.responses import FileResponse, Response

from core.database import delete_artifact, get_artifact, list_artifacts
from engines.pdf_compiler import compile_artifact_to_pdf

router = APIRouter(prefix="/api/artifacts", tags=["artifacts"])


@router.get("")
async def get_all_artifacts(module: str | None = None) -> dict[str, Any]:
    return {"ok": True, "artifacts": list_artifacts(module=module)}


@router.get("/{artifact_id}/download", response_model=None)
async def download_artifact(artifact_id: str, format: str | None = None) -> FileResponse | Response:
    art = get_artifact(artifact_id)
    if not art:
        raise HTTPException(status_code=404, detail="未找到该产出物记录")
    if format and format.lower() == "pdf":
        compiled = compile_artifact_to_pdf(artifact_id)
        if not compiled:
            raise HTTPException(status_code=404, detail="无法生成该产出物的 PDF 文件")
        pdf_bytes, pdf_filename = compiled
        encoded_pdf = quote(pdf_filename)
        return Response(
            content=pdf_bytes,
            media_type="application/pdf",
            headers={"Content-Disposition": f"attachment; filename*=UTF-8''{encoded_pdf}"},
        )
    path = Path(art["file_path"])
    if not path.is_file():
        raise HTTPException(status_code=404, detail="产出物文件已被移动或删除")
    encoded_name = quote(art["filename"])
    return FileResponse(
        path=str(path),
        media_type=art["mime_type"],
        headers={"Content-Disposition": f"attachment; filename*=UTF-8''{encoded_name}"},
    )


@router.delete("/{artifact_id}")
async def remove_artifact(artifact_id: str) -> dict[str, Any]:
    art = get_artifact(artifact_id)
    if not art:
        raise HTTPException(status_code=404, detail="产出物不存在")
    path = Path(art["file_path"])
    if path.is_file():
        path.unlink(missing_ok=True)
    delete_artifact(artifact_id)
    return {"ok": True, "deleted_id": artifact_id}
