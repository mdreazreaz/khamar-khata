export interface Env {
  DB: D1Database;
  LEDGER_ROOM: DurableObjectNamespace;
  BACKUPS?: R2Bucket;
}
