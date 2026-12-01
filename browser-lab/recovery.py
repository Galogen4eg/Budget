"""Durable synthetic command ledger and bounded transport recovery."""
import json
import sqlite3
import time
import urllib.error

class Journal:
    def __init__(self, path, run, boot):
        self.db=sqlite3.connect(path)
        try:
            self.db.execute("PRAGMA synchronous=FULL")
            with self.db:
                self.db.execute("CREATE TABLE IF NOT EXISTS identity (run TEXT NOT NULL, boot TEXT NOT NULL)")
                self.db.execute("CREATE TABLE IF NOT EXISTS requests (id TEXT PRIMARY KEY, fingerprint TEXT NOT NULL, response TEXT NOT NULL, phase TEXT NOT NULL CHECK(phase IN ('PENDING','FINAL')))")
                identities=self.db.execute("SELECT run,boot FROM identity").fetchall()
                if not identities:
                    self.db.execute("INSERT INTO identity VALUES (?,?)",(run,boot))
                elif identities != [(run,boot)]:
                    raise RuntimeError("JOURNAL_IDENTITY_MISMATCH")
            # A reopened journal is evidence only: the original browser may be gone.
            self.recovery_only=bool(identities)
        except BaseException:
            self.db.close()
            raise
    def count(self):
        return self.db.execute("SELECT count(*) FROM requests").fetchone()[0]
    def get(self,id):
        row=self.db.execute("SELECT fingerprint,response FROM requests WHERE id=?",(id,)).fetchone()
        return (row[0],json.loads(row[1])) if row else None
    def begin(self,id,key,response):
        with self.db:
            self.db.execute("INSERT INTO requests VALUES (?,?,?,'PENDING')",(id,key,json.dumps(response)))
    def finish(self,id,response):
        with self.db:
            row=self.db.execute("UPDATE requests SET response=?,phase='FINAL' WHERE id=? AND phase='PENDING'",(json.dumps(response),id))
            if row.rowcount!=1:
                raise RuntimeError("JOURNAL_TRANSITION_INVALID")
    def summary(self):
        return dict(self.db.execute("SELECT phase,count(*) FROM requests GROUP BY phase").fetchall())
    def close(self):
        self.db.close()

def transient(exc):
    if isinstance(exc,urllib.error.HTTPError):
        return exc.code in {408,429,500,502,503,504}
    return isinstance(exc,(TimeoutError,ConnectionError,urllib.error.URLError))

def retry_read(read,sleep=time.sleep):
    for attempt in range(3):
        try:
            return read()
        except Exception as exc:
            if attempt==2 or not transient(exc):
                raise
            sleep(attempt+1)

def publish_confirmed(publish,read_comments,response,sleep=time.sleep):
    """Never re-POST an uncertain response. Search for the exact accepted result."""
    try:
        publish(response)
        return False
    except Exception as exc:
        if not transient(exc):
            raise
    for attempt in range(3):
        comments=retry_read(read_comments,sleep)
        for c in comments:
            user=c.get("user") or {}
            if user.get("login")!="github-actions[bot]" or user.get("type")!="Bot":
                continue
            try:
                if json.loads(c["body"])==response:
                    return True
            except (ValueError,TypeError,KeyError):
                continue
        if attempt<2:
            sleep(attempt+1)
    raise RuntimeError("PUBLICATION_UNVERIFIED")
