"""Test-only Python backend for e2e/otlp.spec.ts (OpenTelemetry ingest, Task 6). Not part of DevLens.

Flask + SQLAlchemy/SQLite, auto-instrumented by `opentelemetry-instrument`, which exports traces to
the dashboard's OTLP endpoint. It serves a page running the real DevLens browser SDK (static/sdk.js,
bundled by start.mts), whose fetch carries `traceparent`, so browser and Python spans form one trace.
Registering the same email twice fails on the unique email: a real IntegrityError.
"""
import os
import tempfile

from flask import Flask, request, send_from_directory
from sqlalchemy import Column, Integer, String, create_engine
from sqlalchemy.orm import Session, declarative_base

engine = create_engine(f"sqlite:///{os.path.join(tempfile.mkdtemp(), 'app.db')}")
Base = declarative_base()


class User(Base):
    __tablename__ = "users"
    id = Column(Integer, primary_key=True)
    email = Column(String, unique=True, nullable=False)


Base.metadata.create_all(engine)
app = Flask(__name__, static_folder="static")


def register_user(email):
    with Session(engine) as session:
        session.add(User(email=email))
        session.commit()


@app.get("/")
def index():
    return send_from_directory("static", "index.html")


@app.get("/health")
def health():
    return {"ok": True}


@app.post("/api/register")
def register():
    register_user(request.json["email"])
    return {"ok": True}, 201
