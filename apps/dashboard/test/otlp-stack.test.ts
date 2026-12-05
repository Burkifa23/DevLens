import { expect, test } from "vitest";
import { sourceFromStacktrace } from "@/lib/otlp/stack";

test("python: skips site-packages, returns the innermost app frame", () => {
  const st = `Traceback (most recent call last):
  File "/srv/app/routes.py", line 10, in register
  File "/srv/app/services/registration.py", line 42, in register_user
  File "/usr/lib/python3.12/site-packages/sqlalchemy/engine/base.py", line 1967, in _exec_single_context
sqlalchemy.exc.IntegrityError: UNIQUE constraint failed: users.email`;
  expect(sourceFromStacktrace(st, "/srv/app")).toEqual({
    file: "services/registration.py",
    line: 42,
  });
});

test("java: skips framework packages; frames carry only a file name, which is accepted", () => {
  const st = `org.h2.jdbc.JdbcSQLIntegrityConstraintViolationException: Unique index or primary key violation
\tat org.h2.message.DbException.getJdbcSQLException(DbException.java:520)
\tat com.acme.RegistrationService.register(RegistrationService.java:57)
\tat com.acme.RegistrationController.post(RegistrationController.java:21)`;
  // Java frames have no path to tell library code by, so known framework packages are skipped.
  expect(sourceFromStacktrace(st)).toEqual({ file: "RegistrationService.java", line: 57 });
});

test("dotnet: 'in <path>:line N' made relative to repoRoot", () => {
  const st = `Microsoft.Data.Sqlite.SqliteException: SQLite Error 19: 'UNIQUE constraint failed: Users.Email'.
   at Microsoft.Data.Sqlite.SqliteException.ThrowExceptionForRC(Int32 rc, sqlite3 db)
   at Acme.Registration.Register() in /src/Acme/Registration.cs:line 31`;
  expect(sourceFromStacktrace(st, "/src")).toEqual({ file: "Acme/Registration.cs", line: 31 });
});

test("go: skips the Go runtime, returns the first app frame", () => {
  const st = `goroutine 1 [running]:
database/sql.(*DB).ExecContext(...)
\t/usr/local/go/src/database/sql/sql.go:1676 +0x7c
main.registerUser(...)
\t/home/ci/app/internal/register.go:88 +0x1d`;
  expect(sourceFromStacktrace(st, "/home/ci/app")).toEqual({
    file: "internal/register.go",
    line: 88,
  });
});

test("node: skips node_modules, returns the first app frame", () => {
  const st = `Error: duplicate key value violates unique constraint "users_email_key"
    at Parser.parseErrorMessage (/app/node_modules/pg-protocol/dist/parser.js:283:98)
    at registerUser (/app/src/register.ts:14:11)
    at async handler (/app/src/server.ts:30:5)`;
  expect(sourceFromStacktrace(st, "/app")).toEqual({ file: "src/register.ts", line: 14 });
});

test("ruby: skips gems, returns the first app frame", () => {
  const st = `/usr/local/bundle/gems/activerecord-7.1.0/lib/active_record/persistence.rb:42:in \`save!'
/app/app/models/user.rb:12:in \`register'
/app/app/controllers/users_controller.rb:5:in \`create'`;
  expect(sourceFromStacktrace(st, "/app")).toEqual({ file: "app/models/user.rb", line: 12 });
});

test("php: skips vendor, returns the first app frame", () => {
  const st = `#0 /var/www/vendor/doctrine/dbal/src/Connection.php(1938): Doctrine\\DBAL\\Driver\\API\\ExceptionConverter->convert()
#1 /var/www/src/Registration.php(23): App\\Db->insert()
#2 {main}`;
  expect(sourceFromStacktrace(st, "/var/www")).toEqual({ file: "src/Registration.php", line: 23 });
});

test("absolute path outside repoRoot, or no repoRoot, is never returned", () => {
  expect(sourceFromStacktrace(`  File "/etc/app/x.py", line 3, in f`, "/srv/app")).toBeUndefined();
  expect(sourceFromStacktrace(`  File "/srv/app/x.py", line 3, in f`)).toBeUndefined();
});

test("repoRoot with a trailing slash and Windows separators still work", () => {
  expect(sourceFromStacktrace(`   at A.B() in C:\\src\\Acme\\Reg.cs:line 9`, "C:\\src\\")).toEqual({
    file: "Acme/Reg.cs",
    line: 9,
  });
});

test("garbage and empty input give undefined", () => {
  expect(sourceFromStacktrace("")).toBeUndefined();
  expect(sourceFromStacktrace("Error: boom")).toBeUndefined();
});

test("pseudo-files in angle brackets (<string>, <sqlalchemy generated …>) are not source files", () => {
  const st = `Traceback (most recent call last):
  File "/srv/app/services/registration.py", line 3, in register_user
  File "<string>", line 2, in _flush
  File "<sqlalchemy generated warned() wrapper for sqlalchemy.orm.session.Session._flush>", line 2, in _flush
sqlalchemy.exc.IntegrityError: (sqlite3.IntegrityError) UNIQUE constraint failed: users.email`;
  expect(sourceFromStacktrace(st, "/srv/app")).toEqual({
    file: "services/registration.py",
    line: 3,
  });
});

test("node ES modules: file:// URLs in frames are read as paths", () => {
  const st = `Error: UNIQUE constraint failed: users.email
    at StatementSync.run (node:internal/sqlite:1:1)
    at registerUser (file:///srv/app/src/register.js:9:47)
    at file:///srv/app/src/server.js:12:7`;
  expect(sourceFromStacktrace(st, "/srv/app")).toEqual({ file: "src/register.js", line: 9 });
  // Percent-encoded characters (a space in a folder name) are decoded.
  expect(sourceFromStacktrace("    at f (file:///srv/my%20app/x.js:3:1)", "/srv/my app")).toEqual({
    file: "x.js",
    line: 3,
  });
});

test("a hostile 1 MiB single-line stack trace is handled quickly (no regex blow-up)", () => {
  const lines = [
    "   at a" + "( in )".repeat(150_000),
    "    at " + "a (".repeat(300_000),
    "x".repeat(1_000_000),
  ];
  const started = performance.now();
  for (const l of lines) sourceFromStacktrace(l, "/srv/app");
  expect(performance.now() - started).toBeLessThan(200);
});
