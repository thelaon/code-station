"""Read student database bytes in a separate fresh interpreter, never in student globals."""
import base64
import json
import math
import sqlite3
import sys
from urllib.parse import quote


def identifier(value):
    return '"' + value.replace('"', '""') + '"'


def sqlite_name(value):
    return value.translate(str.maketrans("ABCDEFGHIJKLMNOPQRSTUVWXYZ", "abcdefghijklmnopqrstuvwxyz"))


def cell(value):
    if isinstance(value, bytes):
        return {"blob": base64.b64encode(value).decode("ascii")}
    if isinstance(value, int) and abs(value) > 9007199254740991:
        return {"integer": str(value)}
    if isinstance(value, float) and not math.isfinite(value):
        return {"real": repr(value)}
    return value


results = []
for spec in json.loads(sys.stdin.read()):
    result = {"file": spec["file"], "tables": []}
    connection = None
    try:
        connection = sqlite3.connect("file:" + quote("/station-files/" + spec["file"], safe="/") + "?mode=ro&immutable=1", uri=True)
        connection.execute("PRAGMA query_only=ON")
        connection.execute("PRAGMA trusted_schema=OFF")
        connection.setlimit(sqlite3.SQLITE_LIMIT_LENGTH, 65536)
        for table in spec["tables"]:
            item = {"name": table["name"], "columns": table["columns"], "rows": []}
            schema = connection.execute("SELECT type,sql FROM sqlite_schema WHERE name=? COLLATE NOCASE", (table["name"],)).fetchone()
            if not schema or schema[0] != "table" or not schema[1] or schema[1].lstrip().upper().startswith("CREATE VIRTUAL"):
                item["error"] = "missing_or_unsupported_table"
            else:
                columns = {sqlite_name(r[1]) for r in connection.execute("PRAGMA table_info(" + identifier(table["name"]) + ")")}
                if not {sqlite_name(c) for c in table["columns"]}.issubset(columns):
                    item["error"] = "missing_column"
                else:
                    sql = "SELECT " + ",".join(map(identifier, table["columns"])) + " FROM " + identifier(table["name"]) + " LIMIT 257"
                    item["rows"] = [[cell(v) for v in row] for row in connection.execute(sql)]
                    if len(item["rows"]) > 256:
                        item = {"name": table["name"], "error": "row_limit"}
            result["tables"].append(item)
    except (sqlite3.Error, ValueError, OverflowError):
        result = {"file": spec["file"], "error": "invalid_database"}
    finally:
        if connection is not None:
            connection.close()
    results.append(result)

output = json.dumps(results, ensure_ascii=False, separators=(",", ":"))
if len(output.encode("utf-8")) > 65535:
    output = json.dumps([{"file": r["file"], "error": "result_limit"} for r in results])
print(output)
