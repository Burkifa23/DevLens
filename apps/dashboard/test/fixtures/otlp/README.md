# OTLP fixtures

Real OTLP/protobuf requests used by `test/otlp-fixtures.test.ts`. Each was recorded from a small app instrumented with that language's official OpenTelemetry SDK. The app registers the same email (`a@b.c`) twice, so the second request fails on a unique constraint.

## How they were recorded

1. Start the capture server: `node scripts/otlp-capture.mjs <lang>.bin`.
2. Start the app with `OTEL_EXPORTER_OTLP_ENDPOINT=http://127.0.0.1:4318`, `OTEL_EXPORTER_OTLP_PROTOCOL=http/protobuf` and `OTEL_RESOURCE_ATTRIBUTES=devlens.repo_root=<app dir>`.
3. Send `POST /api/register` twice, then stop the app normally so it sends its last batch.

The app folder, host name and user name were then replaced with `/srv/app`, `build-host` and `demo`. Nothing else was changed.

## Version notes

- SQLAlchemy is 2.0 because `opentelemetry-instrumentation-sqlalchemy` 0.66b3 recorded no database spans with 2.1.
- The Node app is CommonJS because `--import …/register` recorded no HTTP spans on Node 26.
- There is no Go recording. Go's stack format is covered by `otlp-stack.test.ts`.

## python.bin

Python 3.12.7:
- Flask 3.1.3
- SQLAlchemy 2.0.58
- opentelemetry-sdk 1.45.3
- opentelemetry-exporter-otlp-proto-http 1.45.3
- opentelemetry-instrumentation-flask and -sqlalchemy 0.66b3

Run with `opentelemetry-instrument flask --app app run`.

```python
from flask import Flask, request
from sqlalchemy import Column, Integer, String, create_engine
from sqlalchemy.orm import declarative_base, Session

from services.registration import register_user

engine = create_engine("sqlite:///app.db")
Base = declarative_base()


class User(Base):
    __tablename__ = "users"
    id = Column(Integer, primary_key=True)
    email = Column(String, unique=True, nullable=False)


Base.metadata.create_all(engine)
app = Flask(__name__)


@app.post("/api/register")
def register():
    with Session(engine) as session:
        register_user(session, User, request.json["email"])
    return {"ok": True}, 201
```

`services/registration.py`:

```python
def register_user(session, User, email):
    session.add(User(email=email))
    session.commit()
```

## node.bin

Node 26.8:
- @opentelemetry/sdk-node 0.301.2
- @opentelemetry/auto-instrumentations-node 0.83.1

Run with `node --require @opentelemetry/auto-instrumentations-node/register src/server.cjs`. `OTEL_NODE_DISABLED_INSTRUMENTATIONS=fs`. The database span is created by the app with `node:sqlite`: the standard bundle has no SQLite instrumentation, and there was no database server.

```js
const { createServer } = require("node:http");
const { DatabaseSync } = require("node:sqlite");
const { registerUser } = require("./register.cjs");
const db = new DatabaseSync(":memory:");
db.exec("CREATE TABLE users (id INTEGER PRIMARY KEY, email TEXT UNIQUE NOT NULL)");
createServer((req, res) => {
  let body = "";
  req.on("data", (c) => (body += c));
  req.on("end", () => {
    try {
      registerUser(db, JSON.parse(body).email);
      res.writeHead(201).end();
    } catch {
      res.writeHead(500).end();
    }
  });
}).listen(5056);
```

`src/register.cjs`:

```js
const { trace, SpanStatusCode } = require("@opentelemetry/api");
const tracer = trace.getTracer("demo");
function registerUser(db, email) {
  return tracer.startActiveSpan("INSERT users", { kind: 3, attributes: { "db.system.name": "sqlite", "db.collection.name": "users", "db.operation.name": "INSERT", "db.query.text": "INSERT INTO users (email) VALUES (?)" } }, (span) => {
    try {
      db.prepare("INSERT INTO users (email) VALUES (?)").run(email);
    } catch (err) {
      span.recordException(err);
      span.setStatus({ code: SpanStatusCode.ERROR, message: err.message });
      throw err;
    } finally {
      span.end();
    }
  });
}
module.exports = { registerUser };
```

## java.bin

Temurin JDK 25:
- OpenTelemetry Java agent 2.34.0
- H2 2.3.232

Run with `java -javaagent:opentelemetry-javaagent.jar -cp out:h2.jar com.acme.App`. The JDK's own HTTP server is used.

```java
package com.acme;

import com.sun.net.httpserver.HttpServer;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.sql.Connection;
import java.sql.DriverManager;

public class App {
  public static void main(String[] args) throws Exception {
    Connection db = DriverManager.getConnection("jdbc:h2:mem:demo;DB_CLOSE_DELAY=-1");
    db.createStatement().execute("CREATE TABLE users (id INT AUTO_INCREMENT PRIMARY KEY, email VARCHAR(200) UNIQUE NOT NULL)");
    HttpServer server = HttpServer.create(new InetSocketAddress(5057), 0);
    server.createContext("/api/register", exchange -> {
      String email = new String(exchange.getRequestBody().readAllBytes(), StandardCharsets.UTF_8);
      int status = 201;
      try {
        RegistrationService.register(db, email);
      } catch (Exception e) {
        status = 500;
      }
      exchange.sendResponseHeaders(status, -1);
      exchange.close();
    });
    server.start();
  }
}
```

`RegistrationService.java`:

```java
package com.acme;

import java.sql.Connection;
import java.sql.PreparedStatement;

public class RegistrationService {
  public static void register(Connection db, String email) throws Exception {
    try (PreparedStatement insert = db.prepareStatement("INSERT INTO users (email) VALUES (?)")) {
      insert.setString(1, email);
      insert.executeUpdate();
    }
  }
}
```
