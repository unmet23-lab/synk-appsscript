// Local SQL writers can change a project without incrementing its public
// revision. These connection-private markers roll back with the document.
// A commit from any other SQLite connection requires a fresh projection.
export function createCompanyDocumentChanges(db){
  const kinds="'clientProjects','users','teams','clientNotificationReads','pulseCustomerNotificationReads'";
  function mark(row){
    return `INSERT INTO company_document_changes(kind,project)
      SELECT ${row}.kind,CASE WHEN ${row}.kind='clientProjects' THEN ${row}.id ELSE '' END
      WHERE ${row}.kind IN (${kinds}) ON CONFLICT(kind,project) DO UPDATE SET version=excluded.version;`;
  }
  function forgetOld(condition){
    return `DELETE FROM company_document_changes WHERE OLD.kind='clientProjects' AND kind=OLD.kind AND project=OLD.id AND (${condition});
      INSERT INTO company_document_changes(kind,project) SELECT OLD.kind,'' WHERE OLD.kind IN (${kinds}) AND (${condition})
      ON CONFLICT(kind,project) DO UPDATE SET version=excluded.version;`;
  }
  db.exec(`CREATE TEMP TABLE IF NOT EXISTS company_document_changes (
      version INTEGER PRIMARY KEY AUTOINCREMENT, kind TEXT NOT NULL, project TEXT NOT NULL, UNIQUE(kind,project));
    CREATE TEMP TRIGGER IF NOT EXISTS company_document_insert AFTER INSERT ON main.documents WHEN NEW.kind IN (${kinds}) BEGIN ${mark('NEW')} END;
    CREATE TEMP TRIGGER IF NOT EXISTS company_document_delete AFTER DELETE ON main.documents WHEN OLD.kind IN (${kinds}) BEGIN ${forgetOld('1')} END;
    CREATE TEMP TRIGGER IF NOT EXISTS company_document_update AFTER UPDATE ON main.documents WHEN OLD.kind IN (${kinds}) OR NEW.kind IN (${kinds})
      BEGIN ${forgetOld('OLD.kind<>NEW.kind OR OLD.id<>NEW.id')} ${mark('NEW')} END;`);
  const latest=db.prepare('SELECT COALESCE((SELECT max(version) FROM temp.company_document_changes),0) AS version,data_version AS external FROM pragma_data_version');
  const modified=db.prepare('SELECT kind,project FROM temp.company_document_changes WHERE version>?');
  const directory=db.prepare("SELECT COALESCE((SELECT max(version) FROM temp.company_document_changes WHERE kind IN ('users','teams') AND project=''),0) AS version,data_version AS external FROM pragma_data_version");
  function directoryRevision(){
    if(db.isTransaction!==false)return null;
    const {version,external}=directory.get();
    return version+':'+external;
  }
  return {latest:()=>latest.get(),since:version=>modified.all(version),directoryRevision};
}
