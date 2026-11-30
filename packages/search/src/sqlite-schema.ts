import type { SearchDatabase } from './sqlite-types.js';
export function initializeIndex(db: SearchDatabase) {
  db.exec(`CREATE TABLE IF NOT EXISTS saplings_documents(tenant TEXT NOT NULL,id TEXT NOT NULL,text TEXT NOT NULL,item TEXT NOT NULL,readers TEXT NOT NULL,facets TEXT NOT NULL,UNIQUE(tenant,id));
  CREATE VIRTUAL TABLE IF NOT EXISTS saplings_terms USING fts5(text,content='saplings_documents',content_rowid='rowid');
  CREATE TRIGGER IF NOT EXISTS saplings_terms_insert AFTER INSERT ON saplings_documents BEGIN INSERT INTO saplings_terms(rowid,text) VALUES(new.rowid,new.text); END;
  CREATE TRIGGER IF NOT EXISTS saplings_terms_delete AFTER DELETE ON saplings_documents BEGIN INSERT INTO saplings_terms(saplings_terms,rowid,text) VALUES('delete',old.rowid,old.text); END;
  CREATE TRIGGER IF NOT EXISTS saplings_terms_update AFTER UPDATE OF text ON saplings_documents BEGIN INSERT INTO saplings_terms(saplings_terms,rowid,text) VALUES('delete',old.rowid,old.text); INSERT INTO saplings_terms(rowid,text) VALUES(new.rowid,new.text); END;`);
}
