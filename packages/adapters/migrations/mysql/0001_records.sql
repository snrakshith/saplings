-- Run as a separate migration owner. Runtime needs scoped DML only.
CREATE TABLE IF NOT EXISTS sapling_tenant_locks (
  tenant_id VARBINARY(512) PRIMARY KEY
) ENGINE=InnoDB;
CREATE TABLE IF NOT EXISTS sapling_records (
  tenant_id VARBINARY(512) NOT NULL,
  collection VARBINARY(512) NOT NULL,
  id VARBINARY(512) NOT NULL,
  body LONGTEXT NOT NULL,
  PRIMARY KEY (tenant_id, collection, id),
  CHECK (JSON_VALID(body))
) ENGINE=InnoDB;
-- Apply once using a migration tool that handles DELIMITER statements.
DELIMITER //
CREATE TRIGGER sapling_audit_update BEFORE UPDATE ON sapling_records
FOR EACH ROW BEGIN
  IF OLD.collection = 'audit' THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Audit is append-only';
  END IF;
END//
CREATE TRIGGER sapling_audit_delete BEFORE DELETE ON sapling_records
FOR EACH ROW BEGIN
  IF OLD.collection = 'audit' THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Audit is append-only';
  END IF;
END//
DELIMITER ;
