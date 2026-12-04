from typing import Literal
from pydantic import BaseModel, Field


class SimulateRequest(BaseModel):
    hour: int = Field(..., ge=0, le=23, description="Hora del dia entre 0 y 23")
    weather: Literal["despejado", "nublado", "lluvia"] | None = Field(
        default=None,
        description="Clima opcional; si no se envia, consulta Open-Meteo o usa respaldo local",
    )
    is_weekend: bool = Field(default=False, description="Indica si corresponde a fin de semana")
    latitude: float = Field(default=6.2442, ge=-90.0, le=90.0)
    longitude: float = Field(default=-75.5812, ge=-180.0, le=180.0)