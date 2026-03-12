"""
config.py
---------
Centralised configuration loaded from environment variables / .env file.
"""

from ipaddress import ip_network, IPv4Network, IPv6Network

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    # Database
    DB_HOST: str = "localhost"
    DB_PORT: int = 3306
    DB_USER: str = "root"
    DB_PASSWORD: str = ""
    DB_NAME: str = "smart_attendance"

    # JWT
    SECRET_KEY: str = "change_me"
    ALGORITHM: str = "HS256"
    TOKEN_EXPIRE_MINUTES: int = 120

    # Teacher login
    TEACHER_USERNAME: str = "teacher"
    TEACHER_PASSWORD: str = "teacher123"

    # CORS
    ALLOWED_ORIGINS: str = "http://localhost:3000,http://127.0.0.1:3000"

    # Attendance network guard
    REQUIRE_COLLEGE_WIFI: bool = True
    COLLEGE_WIFI_CIDRS: str = "127.0.0.1/32,::1/128"

    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    @property
    def origins_list(self) -> list[str]:
        return [o.strip() for o in self.ALLOWED_ORIGINS.split(",")]

    @property
    def college_wifi_networks(self) -> list[IPv4Network | IPv6Network]:
        return [
            ip_network(network.strip(), strict=False)
            for network in self.COLLEGE_WIFI_CIDRS.split(",")
            if network.strip()
        ]


settings = Settings()
